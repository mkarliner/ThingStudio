# SPDX-License-Identifier: Apache-2.0
# backend/test/test_package_conformance.py
#
# The behavioural half of the package-index conformance check (interfaces/package-index/SPEC.md §11): every index and
# zip vector gives its expected result. editor/test/package-index-schema.test.ts is the schema half.

import copy
import warnings

import pytest

import package_vectors as pv
from thingstudio_backend.package_index import Entry, PackageRefused, Version, choose_index
from thingstudio_backend.package_manager import PackageManager
from thingstudio_backend.signed_fetch import check_signature

ZIP_CASES = {c["name"]: c for c in pv.zip_cases()}


def _write_saved(folder, serial: int) -> None:
    """A copy accepted earlier, at `serial`: the good index re-serialised and signed by the vectors' test key."""
    import base64
    import hashlib
    import json

    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    key = Ed25519PrivateKey.from_private_bytes(hashlib.sha256(b"thingstudio package-index TEST KEY main").digest())
    data = json.loads(pv.index_files("good")[0])
    data["serial"] = serial
    body = json.dumps(data).encode()
    folder.mkdir(parents=True)
    (folder / "index.json").write_bytes(body)
    (folder / "index.json.sig").write_text(
        json.dumps({"keyId": "main", "signature": base64.b64encode(key.sign(body)).decode()}))


@pytest.mark.parametrize("case", pv.index_cases())
def test_index_vector(case, tmp_path) -> None:
    import json

    vector = json.loads((pv.VECTORS / "index" / case / "case.json").read_text(encoding="utf-8"))
    setup, expect = vector["setup"], vector["expect"]
    assert setup["configuredId"] == pv.INDEX_ID
    body, sig = pv.index_files(case)
    asked = []

    def fetcher(url, _max_bytes):
        asked.append(url)
        return {pv.URL: body, pv.URL + ".sig": sig}[url]

    saved = tmp_path / ".index"
    if setup["savedSerial"] is not None:
        _write_saved(saved, setup["savedSerial"])
    state = choose_index(
        pv.CONFIGURED, saved, keys=pv.test_keys() if setup["keys"] == "test" else {},
        rules=pv.rules(**setup["appSpecs"]), fetcher=fetcher)

    if expect["index"]["outcome"] == "refused":
        assert state.refusal is not None and state.refusal.code == expect["index"]["reason"]
        assert state.source == ("saved" if setup["savedSerial"] is not None else None)
        if setup["savedSerial"] is None:
            assert not saved.exists()  # a refused index is never saved
        assert (asked == []) == (setup["keys"] == "none")
        return
    assert state.refusal is None and state.source == "fetched"
    assert (saved / "index.json").read_bytes() == body and (saved / "index.json.sig").read_bytes() == sig
    index = state.index
    assert set(index.entries) | set(index.refused) == set(expect["entries"])
    for key, want in expect["entries"].items():
        if want["outcome"] == "refused":
            assert index.refused[key].code == want["reason"], key
            continue
        entry = index.entries[key]
        if want.get("installable", True):
            assert entry.offered is not None, key
            assert entry.offered.version == want.get("offered", entry.offered.version), key
        else:
            assert entry.offered is None and entry.versions[0].problem.code == want["reason"], key


def _entry_for(case: dict, body: bytes) -> Entry:
    package = copy.deepcopy(case["package"])
    v = {**package["versions"][0], "sha256": pv.sha256(body), "size": len(body), **case.get("override", {})}
    version = Version(v["version"], v["requires"], tuple(v["contains"]), v["hasCode"], v["url"], v["sha256"], v["size"], None)
    return Entry(package["id"], package["name"], package["summary"], package["docs"], (version,))


@pytest.mark.parametrize("name", ZIP_CASES)
def test_zip_vector(name, tmp_path, monkeypatch) -> None:
    case = ZIP_CASES[name]
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")  # zipfile warns about the duplicate name it is asked to write
        body = pv.build_zip(case["zip"])
    entry = _entry_for(case, body)
    version = entry.versions[0]

    manager = PackageManager(tmp_path, indexes=[pv.CONFIGURED], fetcher=lambda _url, _max: body, rules=pv.rules())
    # The index half has its own vectors: here the entry is as if it came from an accepted one.
    monkeypatch.setattr(manager, "_find", lambda *_: (entry, version))
    home = tmp_path / "packages" / pv.INDEX_ID

    if case["expect"]["outcome"] == "refused":
        with pytest.raises(PackageRefused) as refused:
            manager.install(pv.INDEX_ID, entry.id, version.version)
        assert refused.value.code == case["expect"]["reason"], refused.value.message
        assert refused.value.message.startswith(entry.id) and "Nothing was installed." in refused.value.message
        assert not home.exists() or list(home.iterdir()) == []
        assert not (tmp_path.parent / "evil.py").exists()
        return
    manager.install(pv.INDEX_ID, entry.id, version.version)
    folder = home / entry.id
    assert sorted(p.relative_to(folder).as_posix() for p in folder.rglob("*") if p.is_file()) == case["expect"]["files"]
    assert [p.name for p in home.iterdir()] == [entry.id]


def test_the_good_zip_is_the_one_the_good_index_lists() -> None:
    # vectors/README.md: the build above gives the bytes the index's sha256 names, so the two halves are one release.
    import json

    body = pv.build_zip(ZIP_CASES["good"]["zip"])
    listed = json.loads(pv.index_files("good")[0])["packages"][0]["versions"][0]
    assert (len(body), pv.sha256(body)) == (listed["size"], listed["sha256"])


def test_the_vectors_are_all_there() -> None:
    assert len(pv.index_cases()) >= 23 and len(ZIP_CASES) >= 29
    assert check_signature(*pv.index_files("good"), pv.test_keys()) == "main"
