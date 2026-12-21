#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# interfaces/package-index/vectors/make_vectors.py
#
# Writes the package-index conformance vectors (../SPEC.md §11) from the case lists below, so every signature is a
# real Ed25519 signature over the exact bytes of the index.json beside it. Run it after changing a case:
#
#   python3 interfaces/package-index/vectors/make_vectors.py
#
# The signing keys are TEST KEYS ONLY. Each private key is derived from a seed written in this file, so anyone can
# regenerate the vectors; nothing here can sign a real index. Needs `cryptography` (the backend's venv has it).
# Output is deterministic: Ed25519 signatures are, and the JSON is written with fixed formatting.

from __future__ import annotations

import base64
import copy
import hashlib
import json
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

HERE = Path(__file__).resolve().parent
INDEX_ID = "thingstudio-extras"

# -- test keys -------------------------------------------------------------------------------------------------


def _key(label: str) -> Ed25519PrivateKey:
    seed = hashlib.sha256(f"thingstudio package-index TEST KEY {label}".encode()).digest()
    return Ed25519PrivateKey.from_private_bytes(seed)


KEYS = {"main": _key("main"), "spare": _key("spare")}
STRANGER = _key("stranger")  # signs the unknown-key case; not in test-keys.json


def _pub(key: Ed25519PrivateKey) -> str:
    raw = key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return base64.b64encode(raw).decode()


def _sig(key_id: str, key: Ed25519PrivateKey, body: bytes) -> bytes:
    envelope = {"keyId": key_id, "signature": base64.b64encode(key.sign(body)).decode()}
    return (json.dumps(envelope, indent=2) + "\n").encode()


def _dump(obj) -> bytes:
    return (json.dumps(obj, indent=2, ensure_ascii=False) + "\n").encode()


# -- building blocks -------------------------------------------------------------------------------------------

VL_REQUIRES = {
    "node-descriptor": "2.0",
    "node-compile-context": "1.0",
    "library-format": "1.0",
    "runtime-api": "1.0",
    "flow-file": "1.0",
}

# The installable files of the vl53l0x set in the install layout (../SPEC.md §5). Contents are short stand-ins:
# the installer checks structure, not what a file says (§7.4).
VL_FILES = {
    "README.md": "# VL53L0X\n",
    "custom-nodes/vl53l0x/vl53l0x.node.json": '{"type": "vl53l0x/vl53l0x"}\n',
    "custom-nodes/vl53l0x/vl53l0x.node.py": "# node\n",
    "custom-nodes/vl53l0x/vl53l0x.compile.py": "# hook\n",
    "custom-nodes/vl53l0x/lib/vl53l0x.py": "# driver\n",
    "custom-nodes/vl53l0x/README.md": "# VL53L0X node\n",
    "custom-nodes/vl53l0x/LICENSE-vl53l0x-arduino.txt": "MIT\n",
    "examples/distance-debug.flow.json": '{"formatVersion": 1}\n',
}


def vl_version(**over) -> dict:
    v = {
        "version": "1.0.0",
        "requires": dict(VL_REQUIRES),
        "contains": ["custom-nodes", "examples"],
        "hasCode": True,
        "url": "https://github.com/mkarliner/ThingStudioExtras/releases/download/vl53l0x-1.0.0/vl53l0x-1.0.0.zip",
        "sha256": "",  # filled from the good zip
        "size": 0,
    }
    v.update(over)
    return v


def vl_package(**over) -> dict:
    p = {
        "id": "vl53l0x",
        "name": "VL53L0X distance sensor",
        "summary": "A node that reads distance in millimetres from a VL53L0X time-of-flight sensor over I2C.",
        "docs": "https://github.com/mkarliner/ThingStudioExtras/tree/main/vl53l0x",
        "versions": [vl_version()],
    }
    p.update(over)
    return p


def wol_package(**over) -> dict:
    p = {
        "id": "wake-on-lan",
        "name": "Wake-on-LAN",
        "summary": "A node that sends a Wake-on-LAN magic packet to wake a computer on the board's network.",
        "docs": "https://github.com/mkarliner/ThingStudioExtras/tree/main/wake-on-lan",
        "versions": [
            {
                "version": "1.2.0",
                "requires": {"node-descriptor": "2.0", "runtime-api": "1.0", "flow-file": "1.0"},
                "contains": ["custom-nodes", "examples"],
                "hasCode": True,
                "url": "https://github.com/mkarliner/ThingStudioExtras/releases/download/wake-on-lan-1.2.0/wake-on-lan-1.2.0.zip",
                "sha256": hashlib.sha256(b"wake-on-lan-1.2.0").hexdigest(),
                "size": 9113,
            }
        ],
    }
    p.update(over)
    return p


def index(*packages, serial: int = 7, **over) -> dict:
    i = {
        "formatVersion": "1.0",
        "id": INDEX_ID,
        "name": "ThingStudio Extras",
        "serial": serial,
        "packages": list(packages) if packages else [vl_package(), wol_package()],
    }
    i.update(over)
    return i


def manifest(ver: dict, package: dict | None = None, **over) -> dict:
    package = package or vl_package()
    m = {
        "formatVersion": "1.0",
        "id": package["id"],
        "name": package["name"],
        "summary": package["summary"],
        "docs": package["docs"],
        "version": ver["version"],
        "requires": ver["requires"],
        "contains": ver["contains"],
        "hasCode": ver["hasCode"],
    }
    m.update(over)
    return m


# -- index cases (one folder each under index/) ------------------------------------------------------------------
# Setup keys: sign ("main" | "spare" | "stranger" | "tampered"), savedSerial, keys ("test" | "none"),
# configuredId, appSpecs (overrides of ../../versions.json). Expect: index (accepted | refused + reason), and
# entries: id -> {schema, outcome (listed | refused), reason}.

ALL_LISTED = {"vl53l0x": {"schema": "valid", "outcome": "listed"}, "wake-on-lan": {"schema": "valid", "outcome": "listed"}}


def index_cases(good_sha: str, good_size: int) -> list[dict]:
    def good_vl(**over):
        return vl_package(versions=[vl_version(sha256=good_sha, size=good_size, **over)])

    base = index(good_vl(), wol_package())
    cases = [
        {"name": "good", "about": "The worked example of SPEC.md §10: two packages, signed by main.",
         "index": base, "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"}, "entries": ALL_LISTED}},
        {"name": "good-spare-key", "about": "Signed by the spare key, which the keys file also lists.",
         "index": base, "setup": {"sign": "spare"},
         "expect": {"index": {"outcome": "accepted"}, "entries": ALL_LISTED}},
        {"name": "bad-signature", "about": "index.json was changed after signing (one byte of the name).",
         "index": base, "setup": {"sign": "tampered"},
         "expect": {"index": {"outcome": "refused", "reason": "signature-invalid"}}},
        {"name": "unknown-key", "about": "Signed by a key id this App's keys file for the index does not list.",
         "index": base, "setup": {"sign": "stranger"},
         "expect": {"index": {"outcome": "refused", "reason": "unknown-key"}}},
        {"name": "no-keys", "about": "No keys shipped for this index: the App doesn't fetch it and says Add-ons aren't available yet.",
         "index": base, "setup": {"sign": "main", "keys": "none"},
         "expect": {"index": {"outcome": "refused", "reason": "no-keys"}}},
        {"name": "older-serial", "about": "Serial 7, but this App has already accepted serial 8.",
         "index": base, "setup": {"sign": "main", "savedSerial": 8},
         "expect": {"index": {"outcome": "refused", "reason": "serial-older"}}},
        {"name": "equal-serial", "about": "The same serial as the saved copy is accepted (the firmware catalogue's rule).",
         "index": base, "setup": {"sign": "main", "savedSerial": 7},
         "expect": {"index": {"outcome": "accepted"}, "entries": ALL_LISTED}},
        {"name": "id-mismatch", "about": "Fetched from the URL configured for thingstudio-extras, but the index says another id.",
         "index": index(good_vl(), wol_package(), id="someone-else"), "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "refused", "reason": "id-mismatch"}}},
        {"name": "format-major", "about": "formatVersion 2.0: this App implements package-index 1.x.",
         "index": index(good_vl(), wol_package(), formatVersion="2.0"), "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "refused", "reason": "format-major"}}},
        {"name": "format-minor-unknown-fields", "about": "formatVersion 1.1 with fields this App doesn't know, at every level: all ignored.",
         "index": index(
             vl_package(icon="https://example.org/vl.png",
                        versions=[vl_version(sha256=good_sha, size=good_size, releaseNotes="First release.")]),
             wol_package(), formatVersion="1.1", homepage="https://github.com/mkarliner/ThingStudioExtras"),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"}, "entries": ALL_LISTED}},
        {"name": "index-invalid", "about": "serial is a string: the top level fails the schema, so the whole index is refused.",
         "index": index(good_vl(), wol_package(), serial="7"), "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "refused", "reason": "index-invalid", "schema": "invalid"}}},
        {"name": "unknown-contains", "about": "wake-on-lan declares a content kind this App doesn't know: listed greyed with the reason, not installable.",
         "index": index(good_vl(), wol_package(versions=[dict(wol_package()["versions"][0], contains=["custom-nodes", "firmware"])])),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed", "installable": False, "reason": "unknown-contains"}}}},
        {"name": "unknown-spec", "about": "requires names a spec this App has never heard of: listed greyed with the reason, not installable.",
         "index": index(good_vl(), wol_package(versions=[dict(wol_package()["versions"][0], requires={"node-descriptor": "2.0", "sound-format": "1.0"})])),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed", "installable": False, "reason": "unknown-spec"}}}},
        {"name": "spec-minor-newer", "about": "vl53l0x needs node-descriptor 2.1; this App has 2.0. Listed greyed with the reason, not installable.",
         "index": index(vl_package(versions=[vl_version(sha256=good_sha, size=good_size, requires=dict(VL_REQUIRES, **{"node-descriptor": "2.1"}))]), wol_package()),
         "setup": {"sign": "main", "appSpecs": {"node-descriptor": "2.0"}},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed", "installable": False, "reason": "spec-too-new"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed"}}}},
        {"name": "spec-major-different", "about": "vl53l0x needs runtime-api 2.0; this App has 1.0.",
         "index": index(vl_package(versions=[vl_version(sha256=good_sha, size=good_size, requires=dict(VL_REQUIRES, **{"runtime-api": "2.0"}))]), wol_package()),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed", "installable": False, "reason": "spec-too-new"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed"}}}},
        {"name": "older-version-for-older-app", "about": "Two versions listed; this App has node-descriptor 2.0, so it offers 1.0.0, not 1.1.0.",
         "index": index(vl_package(versions=[
             vl_version(version="1.1.0", sha256=good_sha, size=good_size,
                        url="https://github.com/mkarliner/ThingStudioExtras/releases/download/vl53l0x-1.1.0/vl53l0x-1.1.0.zip",
                        requires=dict(VL_REQUIRES, **{"node-descriptor": "2.1"})),
             vl_version(sha256=good_sha, size=good_size)]), wol_package()),
         "setup": {"sign": "main", "appSpecs": {"node-descriptor": "2.0"}},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed", "offered": "1.0.0"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed"}}}},
        {"name": "unknown-in-newer-version", "about": "vl53l0x 1.1.0 has a kind and 1.2.0 a spec this App doesn't know: it offers 1.0.0.",
         "index": index(vl_package(versions=[
             vl_version(version="1.2.0", sha256=good_sha, size=good_size,
                        url="https://github.com/mkarliner/ThingStudioExtras/releases/download/vl53l0x-1.2.0/vl53l0x-1.2.0.zip",
                        requires=dict(VL_REQUIRES, **{"sound-format": "1.0"})),
             vl_version(version="1.1.0", sha256=good_sha, size=good_size,
                        url="https://github.com/mkarliner/ThingStudioExtras/releases/download/vl53l0x-1.1.0/vl53l0x-1.1.0.zip",
                        contains=["custom-nodes", "examples", "firmware"]),
             vl_version(sha256=good_sha, size=good_size)]), wol_package()),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed", "offered": "1.0.0"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed"}}}},
        {"name": "duplicate-package-id", "about": "Two entries with the id vl53l0x: both refused, by name; wake-on-lan still listed.",
         "index": index(good_vl(), good_vl(), wol_package()), "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "refused", "reason": "duplicate-id"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed"}}}},
        {"name": "duplicate-version", "about": "vl53l0x lists 1.0.0 twice: that add-on is refused.",
         "index": index(vl_package(versions=[vl_version(sha256=good_sha, size=good_size)] * 2), wol_package()),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "refused", "reason": "duplicate-version"},
                                "wake-on-lan": {"schema": "valid", "outcome": "listed"}}}},
        {"name": "entry-bad-id", "about": "An entry whose id has capitals fails the entry schema: refused (named by position), the rest listed.",
         "index": index(good_vl(), wol_package(id="Wake-On-LAN")), "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed"},
                                "#2": {"schema": "invalid", "outcome": "refused", "reason": "entry-invalid"}}}},
        {"name": "entry-not-https", "about": "A zip URL over plain http fails the entry schema.",
         "index": index(good_vl(), wol_package(versions=[dict(wol_package()["versions"][0], url="http://example.org/wake-on-lan-1.2.0.zip")])),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed"},
                                "wake-on-lan": {"schema": "invalid", "outcome": "refused", "reason": "entry-invalid"}}}},
        {"name": "entry-too-large", "about": "A zip declared over 10 MB fails the entry schema, so it is refused before any download.",
         "index": index(good_vl(), wol_package(versions=[dict(wol_package()["versions"][0], size=10_485_761)])),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed"},
                                "wake-on-lan": {"schema": "invalid", "outcome": "refused", "reason": "entry-invalid"}}}},
        {"name": "entry-prerelease-version", "about": "version 1.2.0-rc1: suffixes aren't allowed in an index.",
         "index": index(good_vl(), wol_package(versions=[dict(wol_package()["versions"][0], version="1.2.0-rc1")])),
         "setup": {"sign": "main"},
         "expect": {"index": {"outcome": "accepted"},
                    "entries": {"vl53l0x": {"schema": "valid", "outcome": "listed"},
                                "wake-on-lan": {"schema": "invalid", "outcome": "refused", "reason": "entry-invalid"}}}},
    ]
    return cases


# -- package (zip) cases, all in packages.json -------------------------------------------------------------------
# Each is installed from the good index's vl53l0x entry unless `version` overrides fields of it. `zip` lists the
# archive's entries; the installer conformance test (step 3) builds the zip from them, so size and sha256 are the
# built zip's unless `override` replaces them.


def vl_zip(*, drop=(), extra=(), manifest_over=None, version=None, root="vl53l0x") -> list[dict]:
    version = version or vl_version()
    entries = [{"name": f"{root}/package.json", "json": manifest(version, **(manifest_over or {}))}]
    entries += [{"name": f"{root}/{path}", "text": text} for path, text in VL_FILES.items() if path not in drop]
    entries += list(extra)
    return entries


BOARDS_PKG = {
    "id": "ai-thinker-boards",
    "name": "AI Thinker boards",
    "summary": "Board definitions for AI Thinker ESP32 modules.",
    "docs": "https://github.com/mkarliner/ThingStudioExtras/tree/main/ai-thinker-boards",
}
BOARDS_VERSION = {"version": "1.0.0", "requires": {"board-descriptor": "1.0"}, "contains": ["boards"], "hasCode": False}


def package_cases() -> list[dict]:
    installed_vl = sorted(["package.json", *VL_FILES])
    return [
        {"name": "good", "about": "The vl53l0x zip of the worked example: installs these files under packages/thingstudio-extras/vl53l0x/.",
         "zip": vl_zip(), "expect": {"outcome": "installed", "files": installed_vl}},
        {"name": "has-code-true-but-none", "about": "hasCode true with no code inside: allowed (it only over-warns).",
         "package": BOARDS_PKG, "version": dict(BOARDS_VERSION, hasCode=True),
         "zip": [{"name": "ai-thinker-boards/package.json", "json": manifest(dict(BOARDS_VERSION, hasCode=True), BOARDS_PKG)},
                 {"name": "ai-thinker-boards/boards/esp32-cam.json", "text": "{}\n"}],
         "expect": {"outcome": "installed", "files": ["boards/esp32-cam.json", "package.json"]}},
        {"name": "size-mismatch", "about": "The download is not the size the index declares.",
         "zip": vl_zip(), "override": {"size": 1}, "expect": {"outcome": "refused", "reason": "size-mismatch"}},
        {"name": "hash-mismatch", "about": "Right size, wrong sha256.",
         "zip": vl_zip(), "override": {"sha256": "0" * 64}, "expect": {"outcome": "refused", "reason": "hash-mismatch"}},
        {"name": "dotdot-path", "about": "An entry climbs out of the package folder.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/../evil.py", "text": "x\n"}]), "expect": {"outcome": "refused", "reason": "path-outside"}},
        {"name": "absolute-path", "about": "An entry with an absolute path.",
         "zip": vl_zip(extra=[{"name": "/etc/evil", "text": "x\n"}]), "expect": {"outcome": "refused", "reason": "path-absolute"}},
        {"name": "backslash-path", "about": "A Windows separator in an entry name.",
         "zip": vl_zip(extra=[{"name": "vl53l0x\\examples\\x.flow.json", "text": "{}\n"}]), "expect": {"outcome": "refused", "reason": "path-invalid"}},
        {"name": "drive-letter", "about": "A drive letter in an entry name.",
         "zip": vl_zip(extra=[{"name": "C:/evil.py", "text": "x\n"}]), "expect": {"outcome": "refused", "reason": "path-invalid"}},
        {"name": "symlink", "about": "A symlink entry, even one pointing inside the folder.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/examples/link.flow.json", "symlink": "distance-debug.flow.json"}]),
         "expect": {"outcome": "refused", "reason": "not-regular"}},
        {"name": "encrypted-entry", "about": "An entry with the zip encryption flag set.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/examples/secret.flow.json", "text": "{}\n", "encrypted": True}]),
         "expect": {"outcome": "refused", "reason": "encrypted"}},
        {"name": "two-top-level-folders", "about": "A second folder beside the package's.",
         "zip": vl_zip(extra=[{"name": "other/x.txt", "text": "x\n"}]), "expect": {"outcome": "refused", "reason": "layout"}},
        {"name": "wrong-folder-name", "about": "The one top-level folder isn't named after the package id.",
         "zip": vl_zip(root="vl53l0x-1.0.0"), "expect": {"outcome": "refused", "reason": "layout"}},
        {"name": "duplicate-entry", "about": "The same name twice.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/README.md", "text": "again\n"}]), "expect": {"outcome": "refused", "reason": "duplicate-name"}},
        {"name": "case-only-duplicate", "about": "Two names differing only in case collide on macOS.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/readme.md", "text": "x\n"}]), "expect": {"outcome": "refused", "reason": "duplicate-name"}},
        {"name": "macos-junk", "about": "A .DS_Store entry (a zip made in Finder; __MACOSX/ is refused the same way).",
         "zip": vl_zip(extra=[{"name": "vl53l0x/.DS_Store", "text": "x"}]), "expect": {"outcome": "refused", "reason": "junk-entry"}},
        {"name": "pycache", "about": "A __pycache__ folder.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/custom-nodes/vl53l0x/__pycache__/vl53l0x.cpython-312.pyc", "text": "x"}]),
         "expect": {"outcome": "refused", "reason": "junk-entry"}},
        {"name": "too-many-entries", "about": "2,001 entries.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/examples/e{n}.flow.json", "text": "{}\n", "repeat": 1992}]),
         "expect": {"outcome": "refused", "reason": "too-many-entries"}},
        {"name": "unpacked-too-large", "about": "About 3 MB that unpacks to 54 MB: eleven entries of 4.9 MB, each about 19:1, so only the total trips.",
         "zip": vl_zip(extra=[{"name": f"vl53l0x/examples/big{n}.flow.json", "lines": 100_000} for n in range(11)]),
         "expect": {"outcome": "refused", "reason": "unpacked-too-large"}},
        {"name": "ratio", "about": "One entry that expands more than 100:1.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/examples/bomb.flow.json", "zeros": 1_000_000}]),
         "expect": {"outcome": "refused", "reason": "ratio"}},
        {"name": "has-code-false-but-code", "about": "hasCode false, but a .node.py is inside: refused, whatever folder it is in.",
         "version": {"hasCode": False}, "zip": vl_zip(version=vl_version(hasCode=False)),
         "expect": {"outcome": "refused", "reason": "has-code-mismatch"}},
        {"name": "has-code-false-but-mpy", "about": "hasCode false on a boards-only package hiding an .mpy file.",
         "package": BOARDS_PKG, "version": BOARDS_VERSION,
         "zip": [{"name": "ai-thinker-boards/package.json", "json": manifest(BOARDS_VERSION, BOARDS_PKG)},
                 {"name": "ai-thinker-boards/boards/esp32-cam.json", "text": "{}\n"},
                 {"name": "ai-thinker-boards/boards/helper.mpy", "text": "M"}],
         "expect": {"outcome": "refused", "reason": "has-code-mismatch"}},
        {"name": "undeclared-folder", "about": "A presets/ folder that contains doesn't declare.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/presets/vl53l0x/vl53l0x/desk.json", "text": "{}\n"}]),
         "expect": {"outcome": "refused", "reason": "contains-mismatch"}},
        {"name": "declared-folder-missing", "about": "contains says examples, but there is no examples/ folder.",
         "zip": vl_zip(drop=("examples/distance-debug.flow.json",)), "expect": {"outcome": "refused", "reason": "contains-mismatch"}},
        {"name": "unexpected-top-level-file", "about": "A file at the top that isn't one of the allowed few.",
         "zip": vl_zip(extra=[{"name": "vl53l0x/install.sh", "text": "rm -rf ~\n"}]), "expect": {"outcome": "refused", "reason": "layout"}},
        {"name": "no-manifest", "about": "No package.json.",
         "zip": [e for e in vl_zip() if not e["name"].endswith("/package.json")], "expect": {"outcome": "refused", "reason": "no-manifest"}},
        {"name": "manifest-version-differs", "about": "package.json says 1.0.1; the index entry says 1.0.0.",
         "zip": vl_zip(manifest_over={"version": "1.0.1"}), "expect": {"outcome": "refused", "reason": "manifest-mismatch"}},
        {"name": "manifest-requires-differs", "about": "package.json's requires differs from the index entry's.",
         "zip": vl_zip(manifest_over={"requires": {"node-descriptor": "2.0"}}), "expect": {"outcome": "refused", "reason": "manifest-mismatch"}},
        {"name": "manifest-display-differs", "about": "Only the summary differs: allowed, the index wins in the dialog.",
         "zip": vl_zip(manifest_over={"summary": "Distance in mm."}), "expect": {"outcome": "installed", "files": installed_vl}},
        {"name": "manifest-invalid", "about": "package.json fails its schema (hasCode is a string).",
         "zip": vl_zip(manifest_over={"hasCode": "yes"}), "expect": {"outcome": "refused", "reason": "manifest-invalid", "manifestSchema": "invalid"}},
    ]


# -- write ---------------------------------------------------------------------------------------------------------


def main() -> None:
    # The good zip's size and sha256 go into every index that lists the good vl53l0x version. The installer test
    # rebuilds the zip from packages.json and must get the same bytes, so the zip is built here by the same rules
    # (README.md, "Building a zip from `zip`"): entries in list order, stored (no compression), date 1980-01-01.
    import io
    import zipfile

    def build(entries: list[dict]) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
            for e in entries:
                info = zipfile.ZipInfo(e["name"], date_time=(1980, 1, 1, 0, 0, 0))
                body = json.dumps(e["json"], indent=2).encode() + b"\n" if "json" in e else e["text"].encode()
                z.writestr(info, body)
        return buf.getvalue()

    good = build(vl_zip())
    good_sha, good_size = hashlib.sha256(good).hexdigest(), len(good)

    (HERE / "test-keys.json").write_bytes(_dump({
        "$comment": "TEST KEYS ONLY: the public half of the keys make_vectors.py derives from published seeds. In the shape of an App's package-index/keys/<index id>.json. Never ship these.",
        "keys": {kid: _pub(k) for kid, k in KEYS.items()},
    }))

    for case in index_cases(good_sha, good_size):
        folder = HERE / "index" / case["name"]
        folder.mkdir(parents=True, exist_ok=True)
        body = _dump(case["index"])
        sign = case["setup"]["sign"]
        if sign == "stranger":
            sig = _sig("stranger", STRANGER, body)
        elif sign == "tampered":
            sig = _sig("main", KEYS["main"], body)
            body = body.replace(b"ThingStudio Extras", b"ThingStudio Extraz", 1)
        else:
            sig = _sig(sign, KEYS[sign], body)
        (folder / "index.json").write_bytes(body)
        (folder / "index.json.sig").write_bytes(sig)
        setup = {"configuredId": INDEX_ID, "keys": "test", "savedSerial": None, "appSpecs": {}}
        setup.update({k: v for k, v in case["setup"].items() if k != "sign"})
        setup["signedBy"] = sign
        (folder / "case.json").write_bytes(_dump({"name": case["name"], "about": case["about"], "setup": setup, "expect": case["expect"]}))

    cases = []
    good_entry = vl_package()
    for case in package_cases():
        out = {"name": case["name"], "about": case["about"]}
        pkg = case.get("package")
        if pkg:
            out["package"] = dict(pkg, versions=[dict(case["version"], url=f"https://github.com/mkarliner/ThingStudioExtras/releases/download/{pkg['id']}-1.0.0/{pkg['id']}-1.0.0.zip")])
        elif "version" in case:
            out["package"] = vl_package(versions=[vl_version(**case["version"])])
        else:
            out["package"] = copy.deepcopy(good_entry)
        for v in out["package"]["versions"]:
            v.pop("sha256", None)
            v.pop("size", None)
        if "override" in case:
            out["override"] = case["override"]
        out["zip"] = case["zip"]
        out["expect"] = case["expect"]
        cases.append(out)
    (HERE / "packages.json").write_bytes(_dump(cases))
    _refresh_docs(good_sha, good_size, cases)
    print(f"good zip: {good_size} bytes, sha256 {good_sha}")


def _refresh_docs(good_sha: str, good_size: int, cases: list[dict]) -> None:
    """Copy the good vectors into SPEC.md §10 and the good zip's hash into README.md, so they can't drift."""
    import re

    spec_path = HERE.parent / "SPEC.md"
    spec = spec_path.read_text(encoding="utf-8")
    manifest_json = next(e for e in next(c for c in cases if c["name"] == "good")["zip"] if e["name"] == "vl53l0x/package.json")["json"]
    blocks = {
        "vectors/index/good/index.json": (HERE / "index/good/index.json").read_text(encoding="utf-8"),
        "vectors/index/good/index.json.sig": (HERE / "index/good/index.json.sig").read_text(encoding="utf-8"),
        "packages.json good vl53l0x/package.json": json.dumps(manifest_json, indent=2) + "\n",
    }
    for marker, body in blocks.items():
        pattern = re.compile(r"(<!-- vector: " + re.escape(marker) + r" -->\n```json\n)[\s\S]*?(```)")
        spec, n = pattern.subn(lambda m: m.group(1) + body + m.group(2), spec)
        if n != 1:
            raise SystemExit(f"SPEC.md: marker for {marker} found {n} times")
    spec = re.sub(r"The App downloads [\d,]+ bytes", f"The App downloads {good_size:,} bytes", spec)
    spec_path.write_text(spec, encoding="utf-8")

    readme_path = HERE / "README.md"
    readme = readme_path.read_text(encoding="utf-8")
    readme = re.sub(r"is [\d,]+ bytes with sha256\n`[0-9a-f]{64}`", f"is {good_size:,} bytes with sha256\n`{good_sha}`", readme)
    readme_path.write_text(readme, encoding="utf-8")


if __name__ == "__main__":
    main()
