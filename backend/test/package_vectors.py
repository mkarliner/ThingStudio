# SPDX-License-Identifier: Apache-2.0
# backend/test/package_vectors.py
#
# What the add-on tests share: the package-index vectors (interfaces/package-index/vectors/README.md) and the zips
# built from them.

import hashlib
import io
import json
import zipfile
from pathlib import Path

from thingstudio_backend import signed_fetch
from thingstudio_backend.json_schema import Schemas
from thingstudio_backend.package_index import ConfiguredIndex, Rules, load_rules

VECTORS = Path(__file__).resolve().parents[2] / "interfaces" / "package-index" / "vectors"
INDEX_ID = "thingstudio-extras"
URL = "https://index.example/index.json"
CONFIGURED = ConfiguredIndex(INDEX_ID, "ThingStudio Extras", URL)

# The vectors are written for an App with SPEC §4.2's table, node-descriptor 2.0 (spec-minor-newer and
# older-version-for-older-app need it older than 2.1). interfaces/versions.json has moved on since, so the table is
# fixed here; a case's own appSpecs still go on top.
SPEC_TABLE = {
    "package-index": "1.0", "node-descriptor": "2.0", "node-compile-context": "1.0", "library-format": "1.0",
    "board-descriptor": "1.0", "runtime-api": "1.0", "flow-file": "1.0",
}


def schemas() -> Schemas:
    return load_rules().schemas


def rules(**overrides) -> Rules:
    return Rules(schemas(), {**SPEC_TABLE, **overrides})


def test_keys() -> dict[str, bytes]:
    return signed_fetch.load_keys(VECTORS / "test-keys.json", "test")


test_keys.__test__ = False  # a helper, not a test


def index_cases() -> list[str]:
    return sorted(p.name for p in (VECTORS / "index").iterdir())


def index_files(case: str) -> tuple[bytes, bytes]:
    folder = VECTORS / "index" / case
    return (folder / "index.json").read_bytes(), (folder / "index.json.sig").read_bytes()


def zip_cases() -> list[dict]:
    return json.loads((VECTORS / "packages.json").read_text(encoding="utf-8"))


def build_zip(entries: list[dict]) -> bytes:
    """vectors/README.md, "Building a zip from `zip`"."""
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_STORED) as z:
        for e in entries:
            for n in range(1, e.get("repeat", 1) + 1):
                name = e["name"].replace("{n}", str(n)) if "repeat" in e else e["name"]
                info = zipfile.ZipInfo(name, date_time=(1980, 1, 1, 0, 0, 0))
                if "symlink" in e:
                    info.external_attr = 0o120777 << 16
                    data = e["symlink"].encode()
                elif "json" in e:
                    data = json.dumps(e["json"], indent=2).encode() + b"\n"
                elif "zeros" in e:
                    info.compress_type, data = zipfile.ZIP_DEFLATED, bytes(e["zeros"])
                elif "lines" in e:
                    info.compress_type = zipfile.ZIP_DEFLATED
                    data = b"".join(b"%08d" % i + b" " * 40 + b"\n" for i in range(e["lines"]))
                else:
                    data = e["text"].encode()
                z.writestr(info, data, compresslevel=6)
                if e.get("encrypted"):
                    info.flag_bits |= 0x1  # in the central directory, which is written on close
    return buf.getvalue()


def sha256(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()
