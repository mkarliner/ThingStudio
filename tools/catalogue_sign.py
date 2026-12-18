#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# tools/catalogue_sign.py
#
# Signs the firmware catalogue that installs fetch from docs.thingstudio.net (decisions/firmware-catalogue.md,
# 2026-11-06). The signature is detached: firmware/builds.json.sig holds a key id and the Ed25519 signature of
# builds.json's exact bytes. Installs ship the public keys (firmware/catalogue-keys.json) and refuse a fetched
# catalogue that does not verify, or whose serial is older than one they already accepted.
#
#   keygen <key-id>    make a key pair: the private key, passphrase-encrypted, under ~/.thingstudio-signing/, and
#                      the public key added to firmware/catalogue-keys.json. Run twice at setup: "main" to sign
#                      with, and "spare", kept offline and never used unless the main key is lost or leaked.
#   sign [--key-id ID] raise builds.json's serial by one, then sign it. After every catalogue change.
#   verify [--warn]    does builds.json.sig sign builds.json, by a listed key? CI warns; the Docs workflow only
#                      publishes a catalogue that verifies.
#
# Any other file, such as a package index (interfaces/package-index/SPEC.md §3.4), is signed the same way with
# --file and --keys, which go together. The file is signed as it is (no serial is raised: that is its author's
# job) and the envelope is written beside it as <file>.sig:
#
#   keygen <key-id> --keys <keys.json>               add a key pair to that keys file; the private key is
#                                                    <keys file name>-<key-id>.pem under ~/.thingstudio-signing/
#   sign --file <file> --keys <keys.json> [--key-id ID]
#   verify --file <file> --keys <keys.json> [--warn]
#
# Without --file and --keys, every command works on the firmware catalogue exactly as above.
# The private key never enters the repository or CI: signing happens on the maintainer's machine, after the images
# are tested, like the image builds themselves. Needs `cryptography` (pip install cryptography; the backend's own
# environment already has it).

from __future__ import annotations

import argparse
import base64
import getpass
import json
import os
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
CATALOGUE = REPO / "firmware" / "builds.json"
SIGNATURE = REPO / "firmware" / "builds.json.sig"
KEYS = REPO / "firmware" / "catalogue-keys.json"
KEY_DIR = Path(os.environ.get("THINGSTUDIO_SIGNING_DIR", Path.home() / ".thingstudio-signing"))


class SignError(Exception):
    pass


def _crypto():
    try:
        from cryptography.exceptions import InvalidSignature
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
    except ImportError as exc:
        raise SignError("needs the cryptography package: pip install cryptography (or use the backend's venv)") from exc
    return InvalidSignature, serialization, Ed25519PrivateKey, Ed25519PublicKey


def _is_default(keys_path: Path | None) -> bool:
    return keys_path is None or keys_path.resolve() == KEYS.resolve()


def _keys_path(keys_path: Path | None) -> Path:
    return KEYS if keys_path is None else keys_path


def _shown(keys_path: Path | None) -> str:
    return "firmware/catalogue-keys.json" if _is_default(keys_path) else str(keys_path)


def private_key_path(key_id: str, keys_path: Path | None = None) -> Path:
    """Where a key's private half lives: catalogue-<id>.pem for the firmware keys, <keys file name>-<id>.pem else."""
    if _is_default(keys_path):
        return KEY_DIR / f"catalogue-{key_id}.pem"
    return KEY_DIR / f"{keys_path.stem}-{key_id}.pem"


def load_keys(path: Path | None = None) -> dict[str, str]:
    path = _keys_path(path)
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return dict((data.get("keys") or {}).items())


def write_keys(keys: dict[str, str], path: Path | None = None) -> None:
    default = _is_default(path)
    path = _keys_path(path)
    comment = None
    if path.is_file():
        comment = json.loads(path.read_text(encoding="utf-8")).get("$comment")
    if comment is None:
        comment = ("Public keys that sign firmware/builds.json (tools/catalogue_sign.py). Installs ship this file "
                   "and use the docs site's catalogue only when one of these keys signed it." if default else
                   "Public keys made by tools/catalogue_sign.py keygen. Ship this file with whatever checks the "
                   "signatures; the private keys stay with whoever signs.")
    data = {"$comment": comment, "keys": dict(sorted(keys.items()))}
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def keygen(key_id: str, passphrase: str | None = None, keys_path: Path | None = None) -> Path:
    _, serialization, Ed25519PrivateKey, _ = _crypto()
    if not key_id.replace("-", "").isalnum():
        raise SignError(f"key id {key_id!r}: letters, digits and '-' only")
    keys = load_keys(keys_path)
    if key_id in keys:
        raise SignError(f"{_shown(keys_path)} already has a key {key_id!r}")
    private_path = private_key_path(key_id, keys_path)
    if private_path.exists():
        raise SignError(f"{private_path} exists; not overwriting a private key")
    if passphrase is None:
        passphrase = getpass.getpass(f"passphrase for {private_path.name}: ")
        if passphrase != getpass.getpass("again: "):
            raise SignError("the passphrases differ")
    if len(passphrase) < 12:
        raise SignError("use a passphrase of 12 characters or more")
    key = Ed25519PrivateKey.generate()
    pem = key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.BestAvailableEncryption(passphrase.encode()),
    )
    KEY_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(private_path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as fh:
        fh.write(pem)
    public = key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    keys[key_id] = base64.b64encode(public).decode()
    write_keys(keys, keys_path)
    return private_path


def _private_key(key_id: str, passphrase: str | None, keys_path: Path | None):
    _, serialization, _, _ = _crypto()
    if key_id not in load_keys(keys_path):
        raise SignError(f"{_shown(keys_path)} has no key {key_id!r}: nothing could check the signature")
    private_path = private_key_path(key_id, keys_path)
    if not private_path.is_file():
        raise SignError(f"no private key at {private_path}")
    if passphrase is None:
        passphrase = getpass.getpass(f"passphrase for {private_path.name}: ")
    try:
        return serialization.load_pem_private_key(private_path.read_bytes(), passphrase.encode())
    except (ValueError, TypeError) as exc:
        raise SignError(f"cannot open {private_path.name}: wrong passphrase?") from exc


def _envelope(key_id: str, signature: bytes) -> str:
    return json.dumps({"keyId": key_id, "signature": base64.b64encode(signature).decode()}, indent=2) + "\n"


def signature_path(path: Path) -> Path:
    return path.with_name(path.name + ".sig")


def sign(key_id: str, passphrase: str | None = None) -> int:
    key = _private_key(key_id, passphrase, None)
    catalogue = json.loads(CATALOGUE.read_text(encoding="utf-8"))
    serial = catalogue.get("serial", 0)
    if not isinstance(serial, int) or isinstance(serial, bool) or serial < 0:
        raise SignError(f"builds.json serial {serial!r} is not a whole number")
    catalogue = {"schema": catalogue.get("schema", 1), "serial": serial + 1,
                 **{k: v for k, v in catalogue.items() if k not in ("schema", "serial")}}
    body = (json.dumps(catalogue, indent=2, ensure_ascii=False) + "\n").encode("utf-8")
    CATALOGUE.write_bytes(body)
    SIGNATURE.write_text(_envelope(key_id, key.sign(body)), encoding="utf-8")
    return serial + 1


def sign_file(path: Path, keys_path: Path, key_id: str = "main", passphrase: str | None = None) -> Path:
    """Sign the file's exact bytes, as they are, and write the envelope to <file>.sig. Returns that path."""
    if not path.is_file():
        raise SignError(f"no file {path}")
    key = _private_key(key_id, passphrase, keys_path)
    out = signature_path(path)
    out.write_text(_envelope(key_id, key.sign(path.read_bytes())), encoding="utf-8")
    return out


def verify(path: Path | None = None, keys_path: Path | None = None) -> str:
    """'' when the .sig signs the file by a listed key; else the reason. Without arguments, the firmware catalogue."""
    InvalidSignature, _, _, Ed25519PublicKey = _crypto()
    firmware = path is None
    path = CATALOGUE if firmware else path
    sig_path = SIGNATURE if firmware else signature_path(path)
    keys = load_keys(None if firmware else keys_path)
    shown_keys = _shown(None if firmware else keys_path)
    if not keys:
        return f"no keys in {shown_keys} (signing not set up yet)"
    if not sig_path.is_file():
        return f"no {'firmware/builds.json.sig' if firmware else sig_path}"
    if not path.is_file():
        return f"no {path}"
    try:
        envelope = json.loads(sig_path.read_text(encoding="utf-8"))
        key = base64.b64decode(keys[envelope["keyId"]], validate=True)
        signature = base64.b64decode(envelope["signature"], validate=True)
    except KeyError as exc:
        return f"{sig_path.name} names a key not in {Path(shown_keys).name} ({exc})"
    except (ValueError, json.JSONDecodeError) as exc:
        return f"{sig_path.name} unreadable ({exc})"
    try:
        Ed25519PublicKey.from_public_bytes(key).verify(signature, path.read_bytes())
    except InvalidSignature:
        how = "tools/catalogue_sign.py sign" if firmware else "tools/catalogue_sign.py sign --file"
        return f"{path.name} changed since it was signed -- run {how}"
    return ""


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Sign the firmware catalogue installs fetch from the docs site, or any file with --file and --keys.")
    sub = parser.add_subparsers(dest="cmd", required=True)
    kg = sub.add_parser("keygen", help="make a signing key pair")
    kg.add_argument("key_id")
    kg.add_argument("--keys", type=Path, help="keys file to add the public key to (default firmware/catalogue-keys.json)")
    sg = sub.add_parser("sign", help="raise the serial and sign builds.json, or sign --file as it is")
    sg.add_argument("--key-id", default="main")
    vf = sub.add_parser("verify", help="check builds.json.sig, or --file's .sig")
    vf.add_argument("--warn", action="store_true", help="report, but exit 0")
    for p in (sg, vf):
        p.add_argument("--file", type=Path, help="the file to sign or check, instead of firmware/builds.json")
        p.add_argument("--keys", type=Path, help="its keys file (needed with --file)")
    args = parser.parse_args(argv)
    if args.cmd != "keygen" and (args.file is None) != (args.keys is None):
        parser.error("--file and --keys go together")
    try:
        if args.cmd == "keygen":
            path = keygen(args.key_id, keys_path=args.keys)
            print(f"catalogue_sign: private key {path} (back it up with its passphrase); public key added to "
                  f"{_shown(args.keys)} -- commit that file")
        elif args.cmd == "sign" and args.file is not None:
            out = sign_file(args.file, args.keys, args.key_id)
            print(f"catalogue_sign: signed {args.file} with {args.key_id!r}, wrote {out}. Publish both; any change to "
                  f"{args.file.name} after this breaks the signature.")
        elif args.cmd == "sign":
            serial = sign(args.key_id)
            print(f"catalogue_sign: builds.json at serial {serial}, signed with {args.key_id!r}. Commit "
                  f"firmware/builds.json and firmware/builds.json.sig; the Docs workflow publishes them.")
        else:
            problem = verify(args.file, args.keys)
            name = "builds.json" if args.file is None else args.file.name
            if problem:
                if args.warn:
                    tag = "::warning::" if "GITHUB_ACTIONS" in os.environ else "warning: "
                    print(f"{tag}catalogue_sign: {problem}")
                    return 0
                print(f"catalogue_sign: {problem}", file=sys.stderr)
                return 1
            print(f"catalogue_sign: {name}.sig signs {name}")
        return 0
    except SignError as exc:
        print(f"catalogue_sign: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
