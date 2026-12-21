# SPDX-License-Identifier: Apache-2.0
# backend/test/test_signed_fetch.py
#
# signed_fetch.fetch() against a real HTTPS server on loopback: redirects to HTTPS only, the size cap, the overall
# time limit. Signatures and keys are covered by test_catalogue_source.py and test_package_conformance.py.

import datetime
import http.server
import ipaddress
import json
import ssl
import threading
import time

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import NameOID

from thingstudio_backend import signed_fetch


class _Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # noqa: N802
        routes = {"/to-https": "/file", "/to-http": "http://127.0.0.1:9/file", "/to-file": "file:///etc/passwd"}
        if self.path in routes:
            self.send_response(302)
            self.send_header("Location", routes[self.path])
            self.end_headers()
        elif self.path == "/file":
            self.send_response(200)
            self.send_header("Content-Length", "10")
            self.end_headers()
            self.wfile.write(b"0123456789")
        elif self.path == "/short":
            self.send_response(200)
            self.send_header("Content-Length", "100")
            self.end_headers()
            self.wfile.write(b"0123456789")
        elif self.path == "/drip":
            self.send_response(200)
            self.end_headers()
            try:
                for _ in range(50):
                    self.wfile.write(b".")
                    self.wfile.flush()
                    time.sleep(0.05)
            except OSError:
                pass  # the client gave up, as it should
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass


@pytest.fixture(scope="module")
def server(tmp_path_factory):
    folder = tmp_path_factory.mktemp("tls")
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "127.0.0.1")])
    now = datetime.datetime.now(datetime.timezone.utc)
    cert = (
        x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key())
        .serial_number(1).not_valid_before(now - datetime.timedelta(days=1)).not_valid_after(now + datetime.timedelta(days=1))
        .add_extension(x509.SubjectAlternativeName([x509.IPAddress(ipaddress.ip_address("127.0.0.1"))]), critical=False)
        .sign(key, hashes.SHA256())
    )
    pem = folder / "cert.pem"
    pem.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    (folder / "key.pem").write_bytes(key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Handler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(pem, folder / "key.pem")
    httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"https://127.0.0.1:{httpd.server_port}", pem
    httpd.shutdown()


@pytest.fixture
def get(server, monkeypatch):
    base, pem = server
    monkeypatch.setenv("SSL_CERT_FILE", str(pem))
    for name in ("https_proxy", "HTTPS_PROXY", "all_proxy", "ALL_PROXY"):
        monkeypatch.delenv(name, raising=False)
    return lambda path, limit=1000, total=5.0: signed_fetch.fetch(base + path, limit, timeout=2.0, total=total)


def test_a_redirect_to_https_is_followed(get) -> None:
    assert get("/to-https") == b"0123456789"


@pytest.mark.parametrize("path", ["/to-http", "/to-file"])
def test_a_redirect_anywhere_else_is_refused(get, path) -> None:
    with pytest.raises(OSError) as refused:
        get(path)
    if path == "/to-http":
        assert "isn't HTTPS" in signed_fetch.why(refused.value)


def test_a_plain_http_address_is_refused_without_asking() -> None:
    with pytest.raises(OSError, match="not an HTTPS address"):
        signed_fetch.fetch("http://127.0.0.1:9/x", 10, timeout=1.0, total=1.0)


def test_no_more_than_one_byte_over_the_limit_is_read(get) -> None:
    assert get("/file", limit=4) == b"01234"
    assert get("/file", limit=10) == b"0123456789"


def test_a_dropped_connection_is_a_failed_fetch_not_a_short_file(get) -> None:
    with pytest.raises(OSError, match="10 of 100 bytes"):
        get("/short")


def test_a_server_that_drips_runs_out_of_time(get) -> None:
    started = time.monotonic()
    with pytest.raises(OSError) as refused:
        get("/drip", total=0.3)
    assert signed_fetch.why(refused.value) == "timed out" and time.monotonic() - started < 2


def test_an_http_error_is_named(get) -> None:
    with pytest.raises(OSError) as refused:
        get("/nope")
    assert signed_fetch.why(refused.value) == "HTTP 404"


@pytest.mark.parametrize("sig", [b"", b"\xff", b"[]", b"{}", b'{"keyId": "main", "signature": "@@"}', b"[" * 200_000,
                                 json.dumps({"keyId": "main", "signature": ""}).encode()])
def test_an_unreadable_signature_file_refuses_and_never_crashes(sig) -> None:
    with pytest.raises(signed_fetch.SignatureRefused) as refused:
        signed_fetch.check_signature(b"x", sig, {"main": bytes(32)})
    assert refused.value.code == "signature-invalid"
