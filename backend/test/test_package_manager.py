# SPDX-License-Identifier: Apache-2.0
# backend/test/test_package_manager.py
#
# package_manager.py beyond the conformance vectors: the saved copy, updating and removing, failures halfway, the
# clean-up on start (interfaces/package-index/SPEC.md §3.4, §4.3, §7.5, §7.7), and the admin API's shape.

import base64
import json
import logging
import shutil
from pathlib import Path

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

import package_vectors as pv
from thingstudio_backend import package_manager
from thingstudio_backend.admin_api import make_admin_routes
from thingstudio_backend.json_schema import SchemaUnsupported, Schemas
from thingstudio_backend.package_index import CONFIGURED_INDEXES, PackageRefused, load_index_keys, load_rules
from thingstudio_backend.package_manager import PackageManager, PackageNotFound
from thingstudio_backend.persisted_store import PersistedStore

KEY = Ed25519PrivateKey.generate()
PUBLIC = KEY.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)


class Site:
    """An index and its zips, served to the manager in place of the network."""

    def __init__(self) -> None:
        self.files: dict[str, bytes] = {}
        self.packages: dict[str, dict] = {}
        self.serial = 0
        self.asked: list[str] = []

    def add(self, version: str, package_id: str = "blinker", requires=None, text="{}\n", extra=()) -> None:
        requires = requires if requires is not None else {"board-descriptor": "1.0"}
        fields = {"version": version, "requires": requires, "contains": ["boards"], "hasCode": False}
        manifest = {"formatVersion": "1.0", "id": package_id, "name": package_id.title(), **fields}
        body = pv.build_zip([
            {"name": f"{package_id}/package.json", "json": manifest},
            {"name": f"{package_id}/boards/b.json", "text": text}, *extra,
        ])
        url = f"https://zips.example/{package_id}-{version}.zip"
        self.files[url] = body
        entry = self.packages.setdefault(package_id, {"id": package_id, "name": package_id.title(), "versions": []})
        entry["versions"].append({**fields, "url": url, "sha256": pv.sha256(body), "size": len(body)})

    def publish(self) -> None:
        self.serial += 1
        body = json.dumps({"formatVersion": "1.0", "id": pv.INDEX_ID, "name": "ThingStudio Extras",
                           "serial": self.serial, "packages": list(self.packages.values())}).encode()
        self.files[pv.URL] = body
        self.files[pv.URL + ".sig"] = json.dumps(
            {"keyId": "main", "signature": base64.b64encode(KEY.sign(body)).decode()}).encode()

    def fetch(self, url: str, max_bytes: int) -> bytes:
        self.asked.append(url)
        if url not in self.files:
            raise TimeoutError("timed out")
        return self.files[url][: max_bytes + 1]


@pytest.fixture
def site() -> Site:
    s = Site()
    s.add("1.0.0", text="one\n")
    s.publish()
    return s


def manager(tmp_path, site, **kw) -> PackageManager:
    kw.setdefault("rules", pv.rules(**{"board-descriptor": "1.0"}))
    return PackageManager(tmp_path, indexes=[pv.CONFIGURED], fetcher=site.fetch, keys=lambda _id: {"main": PUBLIC}, **kw)


def home(tmp_path) -> Path:
    return tmp_path / "packages" / pv.INDEX_ID


def shown(m: PackageManager, package_id="blinker") -> dict:
    return next(p for p in m.list()["indexes"][0]["packages"] if p["id"] == package_id)


def board(tmp_path) -> str:
    return (home(tmp_path) / "blinker" / "boards" / "b.json").read_text()


# -- the index -----------------------------------------------------------------------------------------------------


def test_offline_shows_the_saved_copy_and_says_why(tmp_path, site) -> None:
    assert manager(tmp_path, site).list()["indexes"][0]["source"] == "fetched"
    site.files.clear()
    [index] = manager(tmp_path, site).list()["indexes"]
    assert (index["source"], index["serial"]) == ("saved", 1)
    assert index["refusal"] == {
        "code": "fetch-failed",
        "message": "ThingStudio Extras: couldn't fetch the index (timed out). Showing the copy from serial 1.",
    }
    assert [p["id"] for p in index["packages"]] == ["blinker"]


def test_a_saved_copy_altered_on_disk_is_not_used(tmp_path, site) -> None:
    manager(tmp_path, site).list()
    path = home(tmp_path) / ".index" / "index.json"
    path.write_bytes(path.read_bytes().replace(b"zips.example", b"evil.example"))
    site.files.clear()
    [index] = manager(tmp_path, site).list()["indexes"]
    assert index["source"] is None and index["packages"] == []


def test_an_older_index_is_refused_once_a_newer_one_was_accepted(tmp_path, site) -> None:
    old = dict(site.files)
    site.publish()
    manager(tmp_path, site).list()
    site.files = old
    [index] = manager(tmp_path, site).list()["indexes"]
    assert index["refusal"]["code"] == "serial-older" and (index["source"], index["serial"]) == ("saved", 2)


def test_a_fetched_index_is_remembered_but_a_failure_is_not(tmp_path, site) -> None:
    files, site.files = site.files, {}
    m = manager(tmp_path, site)
    assert m.list()["indexes"][0]["refusal"]["code"] == "fetch-failed"
    site.files = files
    assert m.list()["indexes"][0]["refusal"] is None
    n = len(site.asked)
    m.list()
    assert len(site.asked) == n


def test_an_index_over_the_limit_is_refused(tmp_path, site) -> None:
    site.files[pv.URL] = b" " * (1024 * 1024 + 1)
    assert manager(tmp_path, site).list()["indexes"][0]["refusal"]["code"] == "index-too-large"


def test_two_indexes_with_one_id_are_refused(tmp_path) -> None:
    with pytest.raises(ValueError, match="thingstudio-extras"):
        PackageManager(tmp_path, indexes=[pv.CONFIGURED, pv.CONFIGURED])


def test_the_shipped_configuration_has_keys_and_rules_for_every_index() -> None:
    assert load_rules().specs["package-index"]
    for configured in CONFIGURED_INDEXES:
        assert configured.url.startswith("https://") and set(load_index_keys(configured.id)) == {"main", "spare"}


# -- install, update, downgrade, repair, remove -----------------------------------------------------------------------


def test_install_update_downgrade_and_remove(tmp_path, site) -> None:
    m = manager(tmp_path, site)
    assert shown(m)["installed"] is None and shown(m)["offered"] == "1.0.0"
    assert m.install(pv.INDEX_ID, "blinker", "1.0.0")["version"] == "1.0.0"
    assert shown(m)["updateAvailable"] is False

    site.add("1.10.0", text="ten\n")
    site.add("1.9.3", text="nine\n")
    site.publish()
    m = manager(tmp_path, site)
    assert shown(m)["offered"] == "1.10.0" and shown(m)["updateAvailable"] is True  # as numbers, in any order
    m.install(pv.INDEX_ID, "blinker", "1.10.0")
    assert board(tmp_path) == "ten\n" and shown(m)["updateAvailable"] is False
    m.install(pv.INDEX_ID, "blinker", "1.9.3")  # on purpose
    assert board(tmp_path) == "nine\n" and shown(m)["updateAvailable"] is True
    assert sorted(p.name for p in home(tmp_path).iterdir()) == [".index", "blinker"]

    m.remove(pv.INDEX_ID, "blinker")
    assert [p.name for p in home(tmp_path).iterdir()] == [".index"] and shown(m)["installed"] is None
    with pytest.raises(PackageNotFound):
        m.remove(pv.INDEX_ID, "blinker")


def test_a_failed_update_leaves_the_installed_version(tmp_path, site) -> None:
    m = manager(tmp_path, site)
    m.install(pv.INDEX_ID, "blinker", "1.0.0")
    site.add("1.1.0", extra=[{"name": "blinker/install.sh", "text": "x"}])
    site.add("1.2.0")
    site.publish()
    del site.files["https://zips.example/blinker-1.2.0.zip"]
    m = manager(tmp_path, site)
    for version, code in (("1.1.0", "layout"), ("1.2.0", "fetch-failed")):
        with pytest.raises(PackageRefused) as refused:
            m.install(pv.INDEX_ID, "blinker", version)
        assert refused.value.code == code
        assert board(tmp_path) == "one\n" and sorted(p.name for p in home(tmp_path).iterdir()) == [".index", "blinker"]


def test_a_rename_that_fails_puts_the_old_version_back(tmp_path, site, monkeypatch) -> None:
    m = manager(tmp_path, site)
    m.install(pv.INDEX_ID, "blinker", "1.0.0")
    site.add("1.1.0", text="new\n")
    site.publish()
    m = manager(tmp_path, site)
    real = Path.rename

    def rename(self, target):
        if self.name.startswith(".tmp-"):
            raise PermissionError("in use")
        return real(self, target)

    monkeypatch.setattr(Path, "rename", rename)
    with pytest.raises(PackageRefused, match="couldn't write it to disk") as refused:
        m.install(pv.INDEX_ID, "blinker", "1.1.0")
    assert refused.value.code == "write-failed" and board(tmp_path) == "one\n"
    assert sorted(p.name for p in home(tmp_path).iterdir()) == [".index", "blinker"]


def test_a_version_this_app_cannot_use_is_listed_but_refused(tmp_path, site) -> None:
    site.add("2.0.0", requires={"board-descriptor": "1.1"})
    site.publish()
    m = manager(tmp_path, site)
    item = shown(m)
    assert item["offered"] == "1.0.0"
    assert item["versions"][0]["problem"]["message"] == "blinker 2.0.0 needs board-descriptor 1.1; this App has 1.0."
    with pytest.raises(PackageRefused) as refused:
        m.install(pv.INDEX_ID, "blinker", "2.0.0")
    assert refused.value.code == "spec-too-new"
    with pytest.raises(PackageNotFound):
        m.install(pv.INDEX_ID, "blinker", "9.9.9")


# -- what is installed is what is in the folder ------------------------------------------------------------------------


def test_an_installed_add_on_the_index_dropped_stays_and_says_so(tmp_path, site) -> None:
    manager(tmp_path, site).install(pv.INDEX_ID, "blinker", "1.0.0")
    del site.packages["blinker"]
    site.publish()
    item = shown(manager(tmp_path, site))
    assert (item["standing"], item["name"], item["installed"]["version"]) == ("unlisted", "Blinker", "1.0.0")


def test_with_no_index_at_all_installed_add_ons_are_still_listed(tmp_path, site) -> None:
    manager(tmp_path, site).install(pv.INDEX_ID, "blinker", "1.0.0")
    shutil.rmtree(home(tmp_path) / ".index")
    site.files.clear()
    assert shown(manager(tmp_path, site))["standing"] == "unknown"


def test_a_folder_deleted_or_broken_by_hand(tmp_path, site) -> None:
    m = manager(tmp_path, site)
    m.install(pv.INDEX_ID, "blinker", "1.0.0")
    (home(tmp_path) / "blinker" / "package.json").unlink()
    installed = shown(m)["installed"]
    assert installed["version"] is None and installed["problem"]["code"] == "no-manifest"
    m.install(pv.INDEX_ID, "blinker", "1.0.0")  # installing again repairs it
    assert shown(m)["installed"]["problem"] is None
    shutil.rmtree(home(tmp_path) / "blinker")
    assert shown(m)["installed"] is None


def test_an_installed_add_on_is_rechecked_against_this_app(tmp_path, site) -> None:
    manager(tmp_path, site).install(pv.INDEX_ID, "blinker", "1.0.0")
    newer = manager(tmp_path, site, rules=pv.rules(**{"board-descriptor": "2.0"}))
    assert newer.installed(pv.INDEX_ID)["blinker"].problem.code == "spec-too-new"


# -- the clean-up on start ---------------------------------------------------------------------------------------------


def _folder(path: Path, text: str) -> None:
    path.mkdir(parents=True)
    (path / "x").write_text(text)


def test_clean_up_finishes_what_a_stopped_process_left(tmp_path, site, caplog) -> None:
    h = home(tmp_path)
    _folder(h / ".tmp-a-1234", "half")
    _folder(h / ".old-stopped", "previous")  # stopped between the two renames
    _folder(h / ".old-done", "previous")  # stopped before the last delete
    _folder(h / "done", "new")
    _folder(h / ".index", "kept")
    with caplog.at_level(logging.WARNING):
        manager(tmp_path, site).clean_up()
    assert sorted(p.name for p in h.iterdir()) == [".index", "done", "stopped"]
    assert (h / "stopped" / "x").read_text() == "previous" and (h / "done" / "x").read_text() == "new"
    assert "stopped was interrupted" in caplog.text


def test_clean_up_with_nothing_installed_makes_no_folders(tmp_path, site) -> None:
    manager(tmp_path, site).clean_up()
    assert list(tmp_path.iterdir()) == []


def test_a_removed_add_on_does_not_come_back_from_an_old_copy(tmp_path, site, monkeypatch) -> None:
    m = manager(tmp_path, site)
    m.install(pv.INDEX_ID, "blinker", "1.0.0")
    monkeypatch.setattr(PackageManager, "_discard", staticmethod(lambda path: None))  # every tidying delete fails
    m.install(pv.INDEX_ID, "blinker", "1.0.0")
    assert (home(tmp_path) / ".old-blinker").is_dir()
    m.remove(pv.INDEX_ID, "blinker")
    monkeypatch.undo()
    m.clean_up()
    assert [p.name for p in home(tmp_path).iterdir()] == [".index"]


# -- zip shapes the vectors don't have -----------------------------------------------------------------------------------


@pytest.mark.parametrize(("extra", "code"), [
    ([{"name": "blinker/BOARDS/c.json", "text": "x"}], "duplicate-name"),  # folders that are one on a Mac
    ([{"name": "blinker/boards/b.json/c", "text": "x"}], "duplicate-name"),  # a file that is also a folder
    ([{"name": "blinker/boards//c.json", "text": "x"}], "path-invalid"),
    ([{"name": "blinker/./boards/c.json", "text": "x"}], "path-invalid"),
    ([{"name": "__MACOSX/._x", "text": "x"}], "junk-entry"),
    ([{"name": "blinker/boards.txt/c", "text": "x"}], "layout"),
])
def test_more_zips_that_are_refused(tmp_path, site, extra, code) -> None:
    site.add("1.5.0", extra=extra)
    site.publish()
    with pytest.raises(PackageRefused) as refused:
        manager(tmp_path, site).install(pv.INDEX_ID, "blinker", "1.5.0")
    assert refused.value.code == code


def test_a_download_that_is_not_a_zip_is_refused(tmp_path, site) -> None:
    v = site.packages["blinker"]["versions"][0]
    junk = b"not a zip"
    site.files[v["url"]] = junk
    v.update(sha256=pv.sha256(junk), size=len(junk))
    site.publish()
    with pytest.raises(PackageRefused, match="can't be read") as refused:
        manager(tmp_path, site).install(pv.INDEX_ID, "blinker", "1.0.0")
    assert refused.value.code == "layout"


# -- the schema checker ----------------------------------------------------------------------------------------------------


def test_an_id_with_a_newline_at_the_end_is_not_an_id() -> None:
    assert pv.schemas().problem("vl53l0x", "index.schema.json#/$defs/id") is None
    assert pv.schemas().problem("vl53l0x\n", "index.schema.json#/$defs/id") is not None


def test_a_schema_keyword_the_checker_does_not_know_is_an_error() -> None:
    with pytest.raises(SchemaUnsupported, match="format"):
        Schemas({"x": {"type": "string", "format": "uri"}}).problem("a", "x")


# -- the admin API ---------------------------------------------------------------------------------------------------------


def _client(tmp_path, site) -> TestClient:
    app = web.Application()
    app.router.add_routes(make_admin_routes(PersistedStore(base_dir=tmp_path), manager(tmp_path, site)))
    return TestClient(TestServer(app))


@pytest.mark.asyncio
async def test_the_api_lists_installs_and_removes(tmp_path, site) -> None:
    path = f"/api/packages/{pv.INDEX_ID}/blinker"
    async with _client(tmp_path, site) as client:
        [index] = (await (await client.get("/api/packages")).json())["indexes"]
        assert index["packages"][0]["versions"][0]["hasCode"] is False
        resp = await client.put(path, json={"version": "1.0.0"})
        assert resp.status == 200 and (await resp.json())["installed"]["version"] == "1.0.0"
        assert (await client.delete(path)).status == 200
        resp = await client.delete(path)
        assert resp.status == 404 and await resp.json() == {"error": "blinker isn't installed", "code": None}


@pytest.mark.asyncio
async def test_an_api_refusal_carries_its_code_and_message(tmp_path, site) -> None:
    site.files["https://zips.example/blinker-1.0.0.zip"] = b"x"
    async with _client(tmp_path, site) as client:
        resp = await client.put(f"/api/packages/{pv.INDEX_ID}/blinker", json={"version": "1.0.0"})
        assert resp.status == 409 and await resp.json() == {
            "error": "blinker 1.0.0: the download isn't the size the index says. Nothing was installed.",
            "code": "size-mismatch",
        }
        assert (await client.put(f"/api/packages/{pv.INDEX_ID}/blinker", data="{")).status == 400
        assert (await client.put(f"/api/packages/{pv.INDEX_ID}/blinker", json={})).status == 400
        assert (await client.put("/api/packages/other/blinker", json={"version": "1.0.0"})).status == 404
        assert (await client.delete(f"/api/packages/{pv.INDEX_ID}/..%2F.index")).status == 404


@pytest.mark.asyncio
async def test_a_disk_that_refuses_is_a_500_with_its_code(tmp_path, site, monkeypatch) -> None:
    def full(*_args):
        raise OSError(28, "No space left on device")

    monkeypatch.setattr(package_manager.package_zip, "unpack", full)
    async with _client(tmp_path, site) as client:
        resp = await client.put(f"/api/packages/{pv.INDEX_ID}/blinker", json={"version": "1.0.0"})
        body = await resp.json()
    assert resp.status == 500 and body["code"] == "write-failed" and "No space left" in body["error"]


@pytest.mark.asyncio
async def test_an_install_without_its_schemas_says_so(tmp_path, site, monkeypatch) -> None:
    def missing():
        raise FileNotFoundError("versions.json")

    monkeypatch.setattr(package_manager, "load_rules", missing)
    app = web.Application()
    app.router.add_routes(make_admin_routes(PersistedStore(base_dir=tmp_path), manager(tmp_path, site, rules=None)))
    async with TestClient(TestServer(app)) as client:
        resp = await client.get("/api/packages")
        assert resp.status == 500 and "versions.json" in (await resp.json())["error"]
