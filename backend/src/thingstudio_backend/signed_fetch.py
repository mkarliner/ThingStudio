# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/signed_fetch.py
#
# The trust code shared by everything the App fetches and then believes: the firmware catalogue
# (catalogue_source.py) and the add-on indexes (package_index.py, interfaces/package-index/SPEC.md §3.4). Three
# parts, none of which knows what the signed file says:
#
#   load_keys   key id -> raw Ed25519 public key, from a keys file shipped with the install
#   check_signature   a detached signature {"keyId", "signature"} over a file's exact bytes
#   fetch       the bytes at an HTTPS URL, bounded in size and in time, redirects followed to HTTPS only
#
# Which keys file, which serial is too old and what to fall back to belong to the caller: a firmware key must never
# vouch for an add-on index, or the other way round.

from __future__ import annotations

import base64
import json
import logging
import time
import urllib.error
import urllib.request
from pathlib import Path

logger = logging.getLogger(__name__)

_BLOCK = 64 * 1024


class SignatureRefused(Exception):
    """The signature doesn't vouch for the file. `code` is the package-index SPEC §8 reason."""

    def __init__(self, code: str, message: str, key_id: str | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.key_id = key_id


def load_keys(path: Path, what: str) -> dict[str, bytes]:
    """Key id -> raw 32-byte Ed25519 public key. A missing file means signing is not set up: no keys. `what` names
    the thing these keys sign, for the log."""
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError, RecursionError) as exc:
        logger.warning("%s keys %s unreadable (%s); nothing fetched will be trusted", what, path, exc)
        return {}
    listed = raw.get("keys") if isinstance(raw, dict) else None
    keys: dict[str, bytes] = {}
    for key_id, b64 in listed.items() if isinstance(listed, dict) else []:
        try:
            key = base64.b64decode(str(b64), validate=True)
        except ValueError:
            logger.warning("%s key %r is not base64; ignored", what, key_id)
            continue
        if len(key) == 32:
            keys[str(key_id)] = key
        else:
            logger.warning("%s key %r is not a 32-byte Ed25519 key; ignored", what, key_id)
    return keys


def check_signature(body: bytes, sig: bytes, keys: dict[str, bytes]) -> str:
    """The id of the key that signed exactly `body`; raises SignatureRefused when `sig` doesn't verify."""
    from cryptography.exceptions import InvalidSignature
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

    try:
        envelope = json.loads(sig.decode("utf-8"))
        key_id = str(envelope["keyId"])
        signature = base64.b64decode(str(envelope["signature"]), validate=True)
    # RecursionError: this file is parsed before anything vouches for it, so deeply nested junk must refuse, not crash.
    except (ValueError, KeyError, TypeError, RecursionError) as exc:
        raise SignatureRefused("signature-invalid", f"signature file unreadable ({exc.__class__.__name__})") from exc
    key = keys.get(key_id)
    if key is None:
        raise SignatureRefused("unknown-key", f"signed by key {key_id!r}, which this install does not know", key_id)
    try:
        Ed25519PublicKey.from_public_bytes(key).verify(signature, body)
    except InvalidSignature as exc:
        raise SignatureRefused("signature-invalid", f"signature does not match (key {key_id})", key_id) from exc
    return key_id


class _HttpsRedirectsOnly(urllib.request.HTTPRedirectHandler):
    """urllib follows a redirect from https to http without a word. A GitHub release asset answers with a 302 to
    another host, so redirects are needed; leaving HTTPS is not."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: ANN001, ANN201 -- urllib's signature
        if not newurl.lower().startswith("https://"):
            raise urllib.error.URLError(f"redirected to an address that isn't HTTPS: {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def fetch(url: str, max_bytes: int, *, timeout: float, total: float, user_agent: str = "ThingStudio") -> bytes:
    """The bytes at `url`: all of them, or the first `max_bytes` + 1 when there are more, so the caller can tell and
    say which limit it was. `timeout` bounds each wait on the network and `total` the whole transfer, so a server
    that drips a byte at a time can't hold a request open. Raises OSError (incl. URLError) on any failure."""
    if not url.lower().startswith("https://"):
        raise urllib.error.URLError(f"not an HTTPS address: {url}")
    deadline = time.monotonic() + total
    opener = urllib.request.build_opener(_HttpsRedirectsOnly())
    request = urllib.request.Request(url, headers={"User-Agent": user_agent})
    body = bytearray()
    try:
        with opener.open(request, timeout=timeout) as response:
            while len(body) <= max_bytes:
                block = response.read1(min(_BLOCK, max_bytes + 1 - len(body)))
                if not block:
                    break
                body += block
                if time.monotonic() > deadline:
                    raise TimeoutError(f"timed out after {total:g} s")
            # read1() ends quietly when the connection drops, so a short body would look like a tampered one.
            declared = response.headers.get("Content-Length", "")
            if declared.isdigit() and len(body) < min(int(declared), max_bytes + 1):
                raise OSError(f"the connection closed after {len(body)} of {declared} bytes")
    except ValueError as exc:  # http.client on a malformed address or answer
        raise OSError(f"{exc.__class__.__name__}: {exc}") from exc
    except OSError:
        raise
    except Exception as exc:  # http.client.HTTPException isn't an OSError (a cut-off or malformed answer)
        raise OSError(f"{exc.__class__.__name__}: {exc}") from exc
    return bytes(body)


def why(exc: BaseException) -> str:
    """A failed fetch in a few words, for a message."""
    if isinstance(exc, urllib.error.HTTPError):
        return f"HTTP {exc.code}"
    reason = exc.reason if isinstance(exc, urllib.error.URLError) else exc
    if isinstance(reason, TimeoutError):
        return "timed out"
    return str(reason) or reason.__class__.__name__
