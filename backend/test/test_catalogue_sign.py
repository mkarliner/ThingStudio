# SPDX-License-Identifier: Apache-2.0
# backend/test/test_catalogue_sign.py
#
# tools/catalogue_sign.py: keygen writes an encrypted private key outside the repo and the public key into
# catalogue-keys.json; sign raises the serial and signs the exact bytes; verify catches a catalogue changed after
# signing. The backend's catalogue_source.verify accepts what the tool signs -- the two ends agree.

import importlib.util
import json
import stat
from pathlib import Path

import pytest

from thingstudio_backend import catalogue_source as cs

REPO = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location("catalogue_sign", REPO / "tools" / "catalogue_sign.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)

PASS = "correct horse battery"


@pytest.fixture
def repo(tmp_path, monkeypatch):
    fw = tmp_path / "firmware"
    fw.mkdir()
    (fw / "builds.json").write_text(json.dumps({"schema": 1, "serial": 4, "builds": []}, indent=2) + "\n")
    monkeypatch.setattr(tool, "CATALOGUE", fw / "builds.json")
    monkeypatch.setattr(tool, "SIGNATURE", fw / "builds.json.sig")
    monkeypatch.setattr(tool, "KEYS", fw / "catalogue-keys.json")
    monkeypatch.setattr(tool, "KEY_DIR", tmp_path / "signing")
    return fw


def test_keygen_keeps_the_private_key_out_of_the_repo_and_encrypted(repo):
    path = tool.keygen("main", PASS)
    assert path.parent.name == "signing" and stat.S_IMODE(path.stat().st_mode) == 0o600
    assert b"ENCRYPTED" in path.read_bytes()
    assert list(tool.load_keys()) == ["main"]
    with pytest.raises(tool.SignError):
        tool.keygen("main", PASS)
    with pytest.raises(tool.SignError):
        tool.keygen("spare", "short")


def test_sign_raises_the_serial_and_the_backend_accepts_it(repo):
    tool.keygen("main", PASS)
    assert tool.sign("main", PASS) == 5
    assert tool.verify() == ""
    keys = cs.load_keys(repo / "catalogue-keys.json")
    data = cs.verify((repo / "builds.json").read_bytes(), (repo / "builds.json.sig").read_bytes(), keys)
    assert data["serial"] == 5 and list(data)[:2] == ["schema", "serial"]


def test_verify_catches_a_change_after_signing(repo):
    tool.keygen("main", PASS)
    tool.sign("main", PASS)
    (repo / "builds.json").write_text((repo / "builds.json").read_text().replace('"builds": []', '"builds": [{}]'))
    assert "changed since it was signed" in tool.verify()


def test_the_wrong_passphrase_and_an_unlisted_key_are_refused(repo):
    tool.keygen("main", PASS)
    with pytest.raises(tool.SignError, match="passphrase"):
        tool.sign("main", "not the passphrase")
    with pytest.raises(tool.SignError, match="no key 'spare'"):
        tool.sign("spare", PASS)


def test_verify_without_keys_says_signing_is_not_set_up(repo):
    assert "not set up" in tool.verify()


# -- any file, with --file and --keys (a package index: interfaces/package-index/SPEC.md §3.4) --------------------

VECTORS = REPO / "interfaces" / "package-index" / "vectors"


def _test_key_pem(tmp_path, label: str, passphrase: str) -> bytes:
    # The vectors' test keys, derived from the seeds in make_vectors.py, as an encrypted PEM like keygen writes.
    import hashlib

    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    seed = hashlib.sha256(f"thingstudio package-index TEST KEY {label}".encode()).digest()
    return Ed25519PrivateKey.from_private_bytes(seed).private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
        serialization.BestAvailableEncryption(passphrase.encode()))


def test_signs_the_package_index_vector_exactly_as_the_spec_does(repo, tmp_path):
    work = tmp_path / "index"
    work.mkdir()
    body = (VECTORS / "index" / "good" / "index.json").read_bytes()
    (work / "index.json").write_bytes(body)
    keys = work / "test-keys.json"
    keys.write_bytes((VECTORS / "test-keys.json").read_bytes())
    tool.KEY_DIR.mkdir()
    tool.private_key_path("main", keys).write_bytes(_test_key_pem(tmp_path, "main", PASS))
    assert tool.private_key_path("main", keys).name == "test-keys-main.pem"

    out = tool.sign_file(work / "index.json", keys, "main", PASS)
    assert out == work / "index.json.sig"
    assert (work / "index.json").read_bytes() == body
    assert out.read_bytes() == (VECTORS / "index" / "good" / "index.json.sig").read_bytes()
    assert tool.verify(work / "index.json", keys) == ""
    assert cs.verify(body, out.read_bytes(), cs.load_keys(keys))["serial"] == 7

    (work / "index.json").write_bytes(body.replace(b'"serial": 7', b'"serial": 8'))
    assert "changed since it was signed" in tool.verify(work / "index.json", keys)


def test_keygen_with_named_keys_leaves_the_firmware_keys_alone(repo, tmp_path):
    keys = tmp_path / "thingstudio-extras.json"
    path = tool.keygen("main", PASS, keys)
    assert path.name == "thingstudio-extras-main.pem" and stat.S_IMODE(path.stat().st_mode) == 0o600
    assert list(tool.load_keys(keys)) == ["main"]
    assert not (repo / "catalogue-keys.json").exists()
    tool.keygen("main", PASS)
    assert tool.private_key_path("main").name == "catalogue-main.pem"

    target = tmp_path / "index.json"
    target.write_text('{"serial": 1}\n')
    tool.sign_file(target, keys, "main", PASS)
    assert tool.verify(target, keys) == ""
    assert tool.verify(target, repo / "catalogue-keys.json") != ""
    with pytest.raises(tool.SignError, match="no key 'spare'"):
        tool.sign_file(target, keys, "spare", PASS)


def test_cli_needs_file_and_keys_together(repo, tmp_path, capsys):
    with pytest.raises(SystemExit):
        tool.main(["sign", "--file", str(tmp_path / "index.json")])
    with pytest.raises(SystemExit):
        tool.main(["verify", "--keys", str(tmp_path / "k.json")])
    keys = tmp_path / "k.json"
    target = tmp_path / "index.json"
    target.write_text("{}\n")
    assert tool.main(["verify", "--file", str(target), "--keys", str(keys)]) == 1
    assert "no keys in" in capsys.readouterr().err
