# SPDX-License-Identifier: Apache-2.0
# backend/test/test_add_on_loading.py
#
# What an installed add-on carries reaches the App, in interfaces/package-index/SPEC.md §12's order: each row of its
# table, from both sides. Boards and processors are merged by the editor (editor/test/definitions.test.ts); here they
# are listed in order, and merged for the backend's own use.

from __future__ import annotations

import json
from pathlib import Path

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

import package_vectors as pv
from thingstudio_backend.admin_api import make_admin_routes
from thingstudio_backend.builtin_reference import effective_definitions
from thingstudio_backend.library_catalog import library_catalog, library_problems
from thingstudio_backend.package_index import ConfiguredIndex
from thingstudio_backend.package_manager import PackageManager
from thingstudio_backend.persisted_store import PersistedStore, PersistedStoreNotFoundError

EXTRAS = ConfiguredIndex("extras", "ThingStudio Extras", "https://x.example/index.json", label="Extras", over_builtins=True)
OTHER = ConfiguredIndex("other", "Other", "https://o.example/index.json")
SPECS = {s: "1.0" for s in ("board-descriptor", "node-descriptor", "library-format", "runtime-api", "flow-file")}


def _node(type_: str) -> str:
    return json.dumps({"type": type_, "kind": "sink", "label": type_, "properties": [],
                       "ports": {"inputs": [{"name": "msg", "type": "any"}], "outputs": []}})


PY = "async def run(msg, properties):\n    pass\n"


def write(base: Path, tree: dict[str, str]) -> None:
    for rel, text in tree.items():
        path = base / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)


class App:
    def __init__(self, base: Path) -> None:
        self.base = base
        self.packages = PackageManager(base, indexes=[EXTRAS, OTHER], keys=lambda _id: {}, rules=pv.rules(**SPECS))
        self.store = PersistedStore(base)
        self.routes = make_admin_routes(self.store, self.packages)

    def user(self, tree: dict[str, str]) -> None:
        write(self.base, tree)

    def install(self, package: str, tree: dict[str, str], index: str = "extras", **manifest) -> Path:
        folder = self.base / "packages" / index / package
        write(folder, tree)
        fields = {
            "formatVersion": "1.0", "id": package, "name": package.title(), "version": "1.2.0", "requires": {},
            "contains": sorted({rel.split("/")[0] for rel in tree}), "hasCode": any(r.endswith(".py") for r in tree),
        }
        (folder / "package.json").write_text(json.dumps({**fields, **manifest}))
        return folder

    def catalog(self):
        deps, refusals = library_catalog(self.store)
        return {d.name: d for d in deps if d.source == "user"}, refusals

    def nodes(self):
        listings, bundles = self.store.scan_custom_nodes(library_problems(self.catalog()[1]))
        return {p.name: p for p in listings if not p.shadowed_by}, {(b.name, b.add_on): b.problems for b in bundles}

    def client(self) -> TestClient:
        web_app = web.Application()
        web_app.router.add_routes(self.routes)
        return TestClient(TestServer(web_app))


@pytest.fixture
def app(tmp_path) -> App:
    return App(tmp_path / "ts")


def bundle(name: str, node: str | None = None, lib: str | None = None) -> dict[str, str]:
    node = node or name
    tree = {f"custom-nodes/{name}/{node}.node.json": _node(f"{name}/{node}"), f"custom-nodes/{name}/{node}.node.py": PY}
    if lib:
        tree[f"custom-nodes/{name}/lib/{lib}.py"] = "x = 1\n"
    return tree


# -- which add-ons -------------------------------------------------------------------


def test_an_add_on_this_app_cannot_use_is_skipped_with_its_line(app) -> None:
    app.install("ok", {"boards/b.json": "{}"})
    app.install("future", {"boards/c.json": "{}"}, requires={"board-descriptor": "9.0"})
    app.install("broken", {"boards/d.json": "{}"}, version="not a version")
    add_ons, problems = app.packages.usable()
    assert [a.label for a in add_ons] == ["Extras ok 1.2.0"]
    assert [p.split(" is not loaded: ")[0] for p in problems] == ["broken", "future"]
    assert "needs board-descriptor 9.0" in problems[1]
    assert [d.name for d in app.store.list_definitions("boards")] == ["b"]


def test_add_ons_that_cannot_be_read_do_not_take_the_users_files_with_them(tmp_path) -> None:
    def no_rules():
        raise OSError("no schemas")

    app = App(tmp_path)
    app.install("x", {"boards/b.json": "{}"})
    app.user({"boards/mine.json": "{}"})
    app.packages._rules = None
    app.packages._loaded_rules = no_rules
    assert [d.name for d in app.store.list_definitions("boards")] == ["mine"]
    assert "None are loaded" in app.packages.usable()[1][0]


def test_an_install_and_a_removal_show_at_once(app) -> None:
    assert app.nodes()[0] == {}
    folder = app.install("wol", bundle("wol"))
    assert list(app.nodes()[0]) == ["wol"]
    folder.rename(folder.with_name(".tmp-wol-1"))
    assert app.nodes()[0] == {}


# -- boards and processors -------------------------------------------------------------


@pytest.mark.parametrize("kind", ["boards", "processors"])
def test_definitions_in_order_user_extras_built_in_other(app, tmp_path, kind) -> None:
    built_in = tmp_path / "install"
    write(built_in, {f"{kind}/{n}.json": '{"from": "built-in"}' for n in ("user", "extras", "plain", "other")})
    app.user({f"{kind}/user.json": '{"from": "user"}'})
    app.install("a", {f"{kind}/{n}.json": '{"from": "extras"}' for n in ("user", "extras")})
    app.install("b", {f"{kind}/{n}.json": '{"from": "other"}' for n in ("user", "extras", "other", "new")}, index="other")
    used = {d.name: d.data["from"] for d in effective_definitions(app.store, kind, built_in)}
    assert used == {"user": "user", "extras": "extras", "plain": "built-in", "other": "built-in", "new": "other"}


@pytest.mark.asyncio
async def test_the_definitions_route_names_each_files_origin(app) -> None:
    app.user({"boards/cyd.json": "{}"})
    app.install("a", {"boards/cyd.json": "{}"})
    app.install("b", {"boards/cyd.json": "{}"}, index="other")
    async with app.client() as client:
        boards = (await (await client.get("/api/definitions")).json())["boards"]
    assert [(b["name"], b["addOn"]) for b in boards] == [
        ("cyd", None),
        ("cyd", {"label": "Extras a 1.2.0", "overBuiltins": True}),
        ("cyd", {"label": "Other b 1.2.0", "overBuiltins": False}),
    ]
    assert boards[1]["file"].endswith("packages/extras/a/boards/cyd.json")


# -- custom nodes ----------------------------------------------------------------------


def test_the_users_node_wins_and_the_add_ons_bundle_is_skipped_whole(app) -> None:
    app.user({"custom-nodes/wol.node.json": _node("my/wol"), "custom-nodes/wol.node.py": PY})
    app.install("wol", {**bundle("wol"), **bundle("wol", "second")})
    loaded, bundles = app.nodes()
    assert list(loaded) == ["wol"] and loaded["wol"].add_on is None
    [why] = bundles[("wol", "Extras wol 1.2.0")]
    assert "already loaded from" in why


def test_an_earlier_index_wins(app) -> None:
    app.install("wol", bundle("wol"), index="other")
    app.install("wol", bundle("wol"))
    assert app.nodes()[0]["wol"].add_on == "Extras wol 1.2.0"


def test_writing_a_node_an_add_on_has_makes_the_users_own(app) -> None:
    app.install("wol", bundle("wol"))
    app.store.write_custom_node("wol", _node("my/wol"), PY)
    assert app.nodes()[0]["wol"].add_on is None
    app.store.delete_custom_node("wol")
    assert app.nodes()[0]["wol"].add_on == "Extras wol 1.2.0"


# -- libraries --------------------------------------------------------------------------


def test_an_add_ons_libraries_are_in_the_catalog(app) -> None:
    app.install("tof", bundle("tof", lib="tof_driver"))
    app.install("maths", {"libraries/maths.py": "x = 1\n"})
    libraries, refusals = app.catalog()
    assert refusals == []
    assert {n: d.origin for n, d in libraries.items()} == {
        "tof_driver": "bundle:tof from Extras tof 1.2.0", "maths": "libraries from Extras maths 1.2.0",
    }


def test_a_library_clash_refuses_both_and_skips_the_bundle(app) -> None:
    app.user({"libraries/tof_driver.py": "x = 2\n"})
    app.install("tof", bundle("tof", lib="tof_driver"))
    libraries, refusals = app.catalog()
    assert libraries == {} and {r.origin for r in refusals} == {"libraries", "bundle:tof from Extras tof 1.2.0"}
    assert app.nodes()[0] == {}


def test_a_bundle_copied_by_hand_keeps_its_library_when_the_add_on_is_installed_too(app) -> None:
    # How Extras were installed before add-ons. The two bundles have one name; only the add-on's is skipped.
    tof = bundle("tof", lib="tof_driver")
    app.user(tof)
    app.install("tof", tof)
    loaded, bundles = app.nodes()
    assert loaded["tof"].add_on is None and bundles[("tof", None)] == ()
    libraries, refusals = app.catalog()
    assert libraries["tof_driver"].origin == "bundle:tof" and refusals == []


@pytest.mark.asyncio
async def test_a_broken_hand_copy_gives_way_to_the_add_on_whole(app) -> None:
    tof = bundle("tof", lib="tof_driver")
    app.user(tof)
    (app.base / "custom-nodes" / "tof" / "tof.node.py").rename(app.base / "custom-nodes" / "tof" / "gone.txt")
    app.install("tof", tof)
    assert app.nodes()[0]["tof"].add_on == "Extras tof 1.2.0"
    assert app.catalog()[0]["tof_driver"].origin == "bundle:tof from Extras tof 1.2.0"
    async with app.client() as client:  # reads the add-on's files, not the broken copy's
        body = await (await client.get("/api/custom-nodes/tof")).json()
    assert body.get("implementation") == PY


def test_a_hand_copy_skipped_for_its_library_does_not_leave_the_add_on_without_one(app) -> None:
    # Skipping the copy frees its node's name. The add-on's bundle must not then load without its library.
    tof = bundle("tof", lib="tof_driver")
    app.user({**tof, "libraries/tof_driver.py": "x = 2\n"})
    app.install("tof", tof)
    assert app.nodes()[0] == {} and app.catalog()[0] == {}


# -- presets ------------------------------------------------------------------------------


def test_presets_user_first_and_only_the_users_are_written(app) -> None:
    app.user({"presets/display_spi/mine.json": "{}", "presets/display_spi/cyd.json": '{"from": "user"}'})
    app.install("a", {"presets/display_spi/cyd.json": '{"from": "a"}', "presets/display_spi/s3.json": '{"from": "a"}'})
    app.install("b", {"presets/display_spi/s3.json": '{"from": "b"}'}, index="other")
    store = app.store
    listed = {p.name: p.add_on for p in store.list_presets("display_spi")}
    assert listed == {"cyd": None, "mine": None, "s3": "Extras a 1.2.0"}
    assert json.loads(store.read_preset("display_spi", "cyd")) == {"from": "user"}
    assert json.loads(store.read_preset("display_spi", "s3")) == {"from": "a"}
    assert store.preset_replacements() == [
        "your presets/display_spi/cyd.json replaces cyd from Extras a 1.2.0",
        "display_spi preset s3 from Other b 1.2.0 is not loaded: s3 from Extras a 1.2.0 has the same name",
    ]
    store.delete_preset("display_spi", "cyd")
    assert json.loads(store.read_preset("display_spi", "cyd")) == {"from": "a"}
    with pytest.raises(PersistedStoreNotFoundError):
        store.delete_preset("display_spi", "cyd")
    store.write_preset("display_spi", "s3", '{"from": "user"}')
    assert json.loads((app.base / "packages/extras/a/presets/display_spi/s3.json").read_text()) == {"from": "a"}


# -- examples -------------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_examples_are_grouped_by_add_on_and_never_clash(app) -> None:
    app.install("a", {"examples/demo.flow.json": '{"a": 1}'}, name="First")
    app.install("b", {"examples/demo.flow.json": '{"b": 1}', "examples/two.flow.json": "{}"})
    app.install("c", {"boards/x.json": "{}"})
    async with app.client() as client:
        body = await (await client.get("/api/packages/loaded")).json()
        assert [(a["id"], a["name"], a["examples"]) for a in body["addOns"]] == [
            ("a", "First", ["demo"]), ("b", "B", ["demo", "two"]), ("c", "C", []),
        ]
        assert await (await client.get("/api/packages/extras/a/examples/demo")).json() == {"a": 1}
        assert await (await client.get("/api/packages/extras/b/examples/demo")).json() == {"b": 1}
        for missing in ("a/examples/nope", "zz/examples/demo", "a/examples/..%2F..%2Fpackage"):
            assert (await client.get(f"/api/packages/extras/{missing}")).status == 404
