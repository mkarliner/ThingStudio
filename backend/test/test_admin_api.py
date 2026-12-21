# SPDX-License-Identifier: Apache-2.0
# backend/test/test_admin_api.py
#
# The HTTP half of the persisted-data protocol (docs/working-notes/
# outstanding-items/backend-persisted-data-protocol.md, [P1]) -- exercised
# against a real aiohttp app/client, same pattern test_middleware.py and
# test_ws_relay.py already use, with a real PersistedStore backed by
# tmp_path rather than a mock (persisted_store.py's own tests cover the
# store's internals; this file is about the routes' request/response shape
# and error mapping).

import json
from pathlib import Path

import pytest
from aiohttp import web
from aiohttp.test_utils import TestClient, TestServer

from thingstudio_backend import firmware_flash
from thingstudio_backend.admin_api import make_admin_routes
from thingstudio_backend.persisted_store import PersistedStore


def _client(tmp_path) -> TestClient:
    store = PersistedStore(base_dir=tmp_path / ".thingstudio")
    app = web.Application()
    app.router.add_routes(make_admin_routes(store))
    return TestClient(TestServer(app))


# -- flows ------------------------------------------------------------------


@pytest.mark.asyncio
async def test_list_flows_starts_empty(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/flows")
        assert resp.status == 200
        assert await resp.json() == {"flows": []}


@pytest.mark.asyncio
async def test_put_then_get_flow_round_trips(tmp_path) -> None:
    body = json.dumps({"formatVersion": 1, "flowName": "x", "nodes": [], "edges": [], "layout": {}, "configs": []})
    async with _client(tmp_path) as client:
        put_resp = await client.put("/api/flows/my-flow", data=body)
        assert put_resp.status == 200
        assert (await put_resp.json())["ok"] is True

        get_resp = await client.get("/api/flows/my-flow")
        assert get_resp.status == 200
        assert get_resp.content_type == "application/json"
        assert await get_resp.text() == body

        list_resp = await client.get("/api/flows")
        assert (await list_resp.json())["flows"] == ["my-flow"]


@pytest.mark.asyncio
async def test_get_missing_flow_is_404(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/flows/nope")
        assert resp.status == 404
        assert "NODE_ERROR" in (await resp.json())["error"]


@pytest.mark.asyncio
async def test_put_invalid_json_flow_is_400(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.put("/api/flows/bad", data="{not json")
        assert resp.status == 400
        assert "NODE_ERROR" in (await resp.json())["error"]


@pytest.mark.asyncio
async def test_put_flow_with_bad_name_is_400_not_500(tmp_path) -> None:
    async with _client(tmp_path) as client:
        # URL-encoded traversal attempt in the {name} path segment.
        resp = await client.put("/api/flows/..%2Fescape", data="{}")
        assert resp.status == 400


@pytest.mark.asyncio
async def test_delete_flow(tmp_path) -> None:
    async with _client(tmp_path) as client:
        await client.put("/api/flows/f", data="{}")
        del_resp = await client.delete("/api/flows/f")
        assert del_resp.status == 200
        get_resp = await client.get("/api/flows/f")
        assert get_resp.status == 404


@pytest.mark.asyncio
async def test_delete_missing_flow_is_404(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.delete("/api/flows/nope")
        assert resp.status == 404


# -- custom node packages -----------------------------------------------------


@pytest.mark.asyncio
async def test_list_custom_nodes_starts_empty(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/custom-nodes")
        assert resp.status == 200
        assert await resp.json() == {"customNodes": [], "packages": [], "skippedBundles": [], "libraryRefusals": []}


@pytest.mark.asyncio
async def test_put_then_get_custom_node_round_trips(tmp_path) -> None:
    payload = {"descriptor": '{"kind": "sink"}', "implementation": "async def run(msg, properties):\n    pass\n"}
    async with _client(tmp_path) as client:
        put_resp = await client.put("/api/custom-nodes/blink", json=payload)
        assert put_resp.status == 200

        get_resp = await client.get("/api/custom-nodes/blink")
        assert get_resp.status == 200
        assert await get_resp.json() == {**payload, "compile": None}

        list_resp = await client.get("/api/custom-nodes")
        body = await list_resp.json()
        assert body["customNodes"] == ["blink"]
        # Each package's descriptor file, for messages that name it.
        assert body["packages"] == [{"name": "blink", "file": str(tmp_path / ".thingstudio" / "custom-nodes" / "blink.node.json")}]


@pytest.mark.asyncio
async def test_put_then_get_custom_node_with_compile_hook(tmp_path) -> None:
    hook = "def compile(ctx, properties):\n    return {'properties': {}}\n"
    payload = {"descriptor": '{"kind": "sink"}', "implementation": "pass", "compile": hook}
    async with _client(tmp_path) as client:
        put_resp = await client.put("/api/custom-nodes/hooked", json=payload)
        assert put_resp.status == 200
        get_resp = await client.get("/api/custom-nodes/hooked")
        assert get_resp.status == 200
        assert (await get_resp.json())["compile"] == hook
        assert (tmp_path / ".thingstudio" / "custom-nodes" / "hooked.compile.py").is_file()
        await client.delete("/api/custom-nodes/hooked")
        assert not (tmp_path / ".thingstudio" / "custom-nodes" / "hooked.compile.py").exists()


@pytest.mark.asyncio
async def test_put_custom_node_non_string_compile_is_400(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.put("/api/custom-nodes/bad", json={"descriptor": "{}", "implementation": "pass", "compile": 3})
        assert resp.status == 400


@pytest.mark.asyncio
async def test_get_missing_custom_node_is_404(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/custom-nodes/nope")
        assert resp.status == 404


@pytest.mark.asyncio
async def test_put_custom_node_missing_fields_is_400(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.put("/api/custom-nodes/bad", json={"descriptor": "{}"})
        assert resp.status == 400
        assert "NODE_ERROR" in (await resp.json())["error"]


@pytest.mark.asyncio
async def test_put_custom_node_non_json_body_is_400(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.put(
            "/api/custom-nodes/bad", data="not json", headers={"Content-Type": "application/json"}
        )
        assert resp.status == 400


@pytest.mark.asyncio
async def test_put_custom_node_invalid_descriptor_json_is_400(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.put("/api/custom-nodes/bad", json={"descriptor": "not json", "implementation": "pass"})
        assert resp.status == 400


@pytest.mark.asyncio
async def test_delete_custom_node(tmp_path) -> None:
    async with _client(tmp_path) as client:
        await client.put("/api/custom-nodes/gone", json={"descriptor": "{}", "implementation": "pass"})
        del_resp = await client.delete("/api/custom-nodes/gone")
        assert del_resp.status == 200
        get_resp = await client.get("/api/custom-nodes/gone")
        assert get_resp.status == 404


# -- WiFi/MQTT-broker credentials --------------------------------------------


@pytest.mark.asyncio
async def test_list_credentials_starts_empty(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/credentials/wifi")
        assert resp.status == 200
        assert await resp.json() == {"credentials": []}


@pytest.mark.asyncio
async def test_put_then_get_credential_round_trips(tmp_path) -> None:
    body = json.dumps({"ssid": "home-network", "password": "hunter2"})
    async with _client(tmp_path) as client:
        put_resp = await client.put("/api/credentials/wifi/home-wifi", data=body)
        assert put_resp.status == 200
        assert (await put_resp.json())["ok"] is True

        get_resp = await client.get("/api/credentials/wifi/home-wifi")
        assert get_resp.status == 200
        assert get_resp.content_type == "application/json"
        assert await get_resp.text() == body

        list_resp = await client.get("/api/credentials/wifi")
        assert (await list_resp.json())["credentials"] == ["home-wifi"]


@pytest.mark.asyncio
async def test_get_missing_credential_is_404(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/credentials/wifi/nope")
        assert resp.status == 404
        assert "NODE_ERROR" in (await resp.json())["error"]


@pytest.mark.asyncio
async def test_put_invalid_json_credential_is_400(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.put("/api/credentials/wifi/bad", data="{not json")
        assert resp.status == 400
        assert "NODE_ERROR" in (await resp.json())["error"]


@pytest.mark.asyncio
async def test_invalid_credential_type_is_400_not_500(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/credentials/not-a-real-type")
        assert resp.status == 400
        resp2 = await client.put("/api/credentials/not-a-real-type/n", data="{}")
        assert resp2.status == 400


@pytest.mark.asyncio
async def test_credential_types_are_independent_namespaces(tmp_path) -> None:
    async with _client(tmp_path) as client:
        await client.put("/api/credentials/wifi/shared-name", data='{"ssid": "x", "password": "y"}')
        await client.put(
            "/api/credentials/mqtt-broker/shared-name",
            data='{"broker": "b", "port": 1883, "username": "", "password": ""}',
        )
        wifi_list = await client.get("/api/credentials/wifi")
        broker_list = await client.get("/api/credentials/mqtt-broker")
        assert (await wifi_list.json())["credentials"] == ["shared-name"]
        assert (await broker_list.json())["credentials"] == ["shared-name"]


@pytest.mark.asyncio
async def test_delete_credential(tmp_path) -> None:
    async with _client(tmp_path) as client:
        await client.put("/api/credentials/mqtt-broker/b", data='{"broker": "x", "port": 1883}')
        del_resp = await client.delete("/api/credentials/mqtt-broker/b")
        assert del_resp.status == 200
        get_resp = await client.get("/api/credentials/mqtt-broker/b")
        assert get_resp.status == 404


@pytest.mark.asyncio
async def test_delete_missing_credential_is_404(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.delete("/api/credentials/wifi/nope")
        assert resp.status == 404


@pytest.mark.asyncio
async def test_credential_routes_covered_by_host_allowlist_when_wired_into_real_app(tmp_path) -> None:
    from thingstudio_backend.app import create_app

    app = create_app(data_dir=tmp_path / ".thingstudio")
    async with TestClient(TestServer(app)) as client:
        resp = await client.get("/api/credentials/wifi", headers={"Host": "evil.example"})
        assert resp.status == 403
        resp_ok = await client.get("/api/credentials/wifi", headers={"Host": "localhost"})
        assert resp_ok.status == 200


# -- per-node presets ---------------------------------------------------
# docs/working-notes/outstanding-items/presets-design.md. {type} is open
# (any node-kind string), not a fixed tuple -- so there's no "unknown type"
# 400 case to test the way credentials has one; persisted_store.py's own
# name-pattern rejection is exercised in test_persisted_store.py instead.


@pytest.mark.asyncio
async def test_list_presets_starts_empty(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/presets/display_spi")
        assert resp.status == 200
        assert await resp.json() == {"presets": []}


@pytest.mark.asyncio
async def test_put_then_get_preset_round_trips(tmp_path) -> None:
    body = json.dumps({"controller": "st7789", "sck": 12, "mosi": 11, "dc": 13})
    async with _client(tmp_path) as client:
        put_resp = await client.put("/api/presets/display_spi/cyd", data=body)
        assert put_resp.status == 200
        assert (await put_resp.json())["ok"] is True

        get_resp = await client.get("/api/presets/display_spi/cyd")
        assert get_resp.status == 200
        assert get_resp.content_type == "application/json"
        assert await get_resp.text() == body

        list_resp = await client.get("/api/presets/display_spi")
        assert (await list_resp.json())["presets"] == [{"name": "cyd", "valid": True, "error": None, "addOn": None}]


@pytest.mark.asyncio
async def test_get_missing_preset_is_404(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/presets/display_spi/nope")
        assert resp.status == 404
        assert "NODE_ERROR" in (await resp.json())["error"]


@pytest.mark.asyncio
async def test_put_invalid_json_preset_is_400(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.put("/api/presets/display_spi/bad", data="{not json")
        assert resp.status == 400
        assert "NODE_ERROR" in (await resp.json())["error"]


@pytest.mark.asyncio
async def test_preset_types_are_independent_namespaces(tmp_path) -> None:
    async with _client(tmp_path) as client:
        await client.put("/api/presets/display_spi/shared-name", data='{"sck": 12}')
        await client.put("/api/presets/display_i2c/shared-name", data='{"scl": 22}')
        spi_list = await client.get("/api/presets/display_spi")
        i2c_list = await client.get("/api/presets/display_i2c")
        assert (await spi_list.json())["presets"] == [{"name": "shared-name", "valid": True, "error": None, "addOn": None}]
        assert (await i2c_list.json())["presets"] == [{"name": "shared-name", "valid": True, "error": None, "addOn": None}]


@pytest.mark.asyncio
async def test_delete_preset(tmp_path) -> None:
    async with _client(tmp_path) as client:
        await client.put("/api/presets/display_spi/cyd", data='{"sck": 12}')
        del_resp = await client.delete("/api/presets/display_spi/cyd")
        assert del_resp.status == 200
        get_resp = await client.get("/api/presets/display_spi/cyd")
        assert get_resp.status == 404


@pytest.mark.asyncio
async def test_delete_missing_preset_is_404(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.delete("/api/presets/display_spi/nope")
        assert resp.status == 404


@pytest.mark.asyncio
async def test_list_presets_flags_a_hand_edited_broken_file(tmp_path) -> None:
    # Simulates a preset file broken by a hand edit outside the app (Mike's
    # explicit ask: this has to be "a very obvious syntax error flagged"),
    # written directly rather than through PUT, which would itself reject
    # the bad JSON.
    async with _client(tmp_path) as client:
        await client.put("/api/presets/display_spi/good", data='{"sck": 12}')
        d = tmp_path / ".thingstudio" / "presets" / "display_spi"
        (d / "broken.json").write_text("{not valid json", encoding="utf-8")

        list_resp = await client.get("/api/presets/display_spi")
        assert list_resp.status == 200
        presets = {p["name"]: p for p in (await list_resp.json())["presets"]}
        assert presets["good"]["valid"] is True
        assert presets["good"]["error"] is None
        assert presets["broken"]["valid"] is False
        assert presets["broken"]["error"] is not None and "not valid JSON" in presets["broken"]["error"]

        get_resp = await client.get("/api/presets/display_spi/broken")
        assert get_resp.status == 400
        assert "NODE_ERROR" in (await get_resp.json())["error"]


@pytest.mark.asyncio
async def test_preset_routes_covered_by_host_allowlist_when_wired_into_real_app(tmp_path) -> None:
    from thingstudio_backend.app import create_app

    app = create_app(data_dir=tmp_path / ".thingstudio")
    async with TestClient(TestServer(app)) as client:
        resp = await client.get("/api/presets/display_spi", headers={"Host": "evil.example"})
        assert resp.status == 403
        resp_ok = await client.get("/api/presets/display_spi", headers={"Host": "localhost"})
        assert resp_ok.status == 200


# -- posture-1 coverage -------------------------------------------------------
# (Confirms these routes inherit the Host allowlist the same way /ws does --
# not re-testing the middleware itself, test_middleware.py already does
# that; this just confirms admin routes don't bypass it when wired into the
# real app via app.py's create_app, which installs the middleware at the
# Application level around every route including these.)


@pytest.mark.asyncio
async def test_admin_routes_covered_by_host_allowlist_when_wired_into_real_app(tmp_path) -> None:
    from thingstudio_backend.app import create_app

    app = create_app(data_dir=tmp_path / ".thingstudio")
    async with TestClient(TestServer(app)) as client:
        resp = await client.get("/api/flows", headers={"Host": "evil.example"})
        assert resp.status == 403
        resp_ok = await client.get("/api/flows", headers={"Host": "localhost"})
        assert resp_ok.status == 200


@pytest.mark.asyncio
async def test_admin_routes_carry_cors_headers_when_wired_into_real_app(tmp_path) -> None:
    # Same shape as the Host-allowlist coverage test above, for the other
    # cross-cutting middleware admin_api.py's routes inherit for free
    # (cors.py -- not re-testing the middleware itself, test_cors.py already
    # does that): confirms a real editor fetch() from a different origin
    # would actually get a readable response from these routes.
    from thingstudio_backend.app import create_app

    app = create_app(data_dir=tmp_path / ".thingstudio")
    async with TestClient(TestServer(app)) as client:
        resp = await client.get("/api/flows", headers={"Origin": "http://localhost:5173"})
        assert resp.status == 200
        assert resp.headers["Access-Control-Allow-Origin"] == "http://localhost:5173"


# -- processor and board definitions -------------------------------------
# docs/working-notes/decisions/chip-board-definitions.md. Read-only route;
# field validation is the editor's job, so only JSON syntax and file names
# are checked here.


@pytest.mark.asyncio
async def test_list_definitions_starts_empty(tmp_path) -> None:
    async with _client(tmp_path) as client:
        resp = await client.get("/api/definitions")
        assert resp.status == 200
        assert await resp.json() == {"processors": [], "boards": []}


@pytest.mark.asyncio
async def test_list_definitions_returns_parsed_files_and_flags_bad_ones(tmp_path) -> None:
    base = tmp_path / ".thingstudio"
    (base / "boards").mkdir(parents=True)
    (base / "processors").mkdir(parents=True)
    (base / "boards" / "my-board.json").write_text(json.dumps({"name": "Mine", "processor": "esp32", "match": [], "pins": {"LED": 2}}))
    (base / "boards" / "broken.json").write_text('{"name": "Broken",\n  "pins": {}\n  "match": []}')
    (base / "boards" / "bad name.json").write_text("{}")
    (base / "boards" / "notes.txt").write_text("ignored: not .json")
    (base / "processors" / "esp32.json").write_text(json.dumps({"name": "My ESP32"}))
    async with _client(tmp_path) as client:
        body = await (await client.get("/api/definitions")).json()
    assert body["processors"] == [{
        "name": "esp32", "valid": True, "error": None, "data": {"name": "My ESP32"},
        "file": str(base / "processors" / "esp32.json"), "addOn": None,
    }]
    boards = {b["name"]: b for b in body["boards"]}
    assert set(boards) == {"bad name", "broken", "my-board"}
    assert boards["my-board"] == {
        "name": "my-board",
        "valid": True,
        "error": None,
        "data": {"name": "Mine", "processor": "esp32", "match": [], "pins": {"LED": 2}},
        "file": str(base / "boards" / "my-board.json"),
        "addOn": None,
    }
    assert boards["broken"]["valid"] is False
    assert "line 3" in boards["broken"]["error"]
    assert boards["broken"]["data"] is None
    assert boards["bad name"]["valid"] is False
    assert "file name" in boards["bad name"]["error"]


# -- firmware flashing ------------------------------------------------------


def _flashable_processor(base, name: str = "esp32") -> None:
    (base / "processors").mkdir(parents=True, exist_ok=True)
    (base / "processors" / f"{name}.json").write_text(
        json.dumps({"name": "ESP32", "match": ["ESP32"], "gpio": ["0-10"], "flash": {"tool": "esptool", "chip": "esp32", "address": 4096}})
    )


def _catalogue_file(tmp_path) -> Path:
    path = tmp_path / "builds.json"
    path.write_text(
        json.dumps(
            {
                "schema": 1,
                "builds": [
                    {
                        "id": "esp32-generic",
                        "family": "esp32",
                        "supplier": "micropython",
                        "label": "ESP32 / WROOM (generic)",
                        "runtime": "install",
                        "versions": [
                            {
                                "version": "1.29.0",
                                "date": "2026-08-24",
                                "url": "https://example.invalid/x.bin",
                                "sha256": "a" * 64,
                            }
                        ],
                    }
                ],
            }
        )
    )
    return path


@pytest.mark.asyncio
async def test_firmware_catalogue_lists_the_families_and_their_builds(tmp_path, monkeypatch) -> None:
    base = tmp_path / ".thingstudio"
    _flashable_processor(base)
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [_catalogue_file(tmp_path)])
    async with _client(tmp_path) as client:
        body = await (await client.get("/api/firmware/catalogue")).json()
    assert "esp32" in [f["id"] for f in body["families"]]
    assert body["families"][0]["tool"] == "esptool" and body["families"][0]["address"] == 4096
    assert body["builds"][0]["id"] == "esp32-generic"
    assert body["builds"][0]["versions"][0] == {
        "version": "1.29.0", "date": "2026-08-24", "url": "https://example.invalid/x.bin",
        "sha256": "a" * 64, "cached": False,
    }


@pytest.mark.asyncio
async def test_a_broken_catalogue_is_reported_as_unavailable(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [tmp_path / "missing.json"])
    async with _client(tmp_path) as client:
        resp = await client.get("/api/firmware/catalogue")
        body = await resp.json()
    assert resp.status == 503 and body["step"] == "catalogue"


@pytest.mark.asyncio
async def test_firmware_targets_refuses_an_unknown_transport(tmp_path) -> None:
    async with _client(tmp_path) as client:
        ok = await client.get("/api/firmware/targets?transport=volume")
        assert ok.status == 200
        assert (await ok.json())["transport"] == "volume"
        bad = await client.get("/api/firmware/targets?transport=telepathy")
        assert bad.status == 400
        body = await bad.json()
    assert body["step"] == "target"
    assert "telepathy" in body["error"]


@pytest.mark.asyncio
async def test_firmware_flash_requires_a_target_and_names_an_unknown_build(tmp_path, monkeypatch) -> None:
    _flashable_processor(tmp_path / ".thingstudio")
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [_catalogue_file(tmp_path)])
    async with _client(tmp_path) as client:
        no_target = await client.post("/api/firmware/flash", json={"family": "esp32", "build": "esp32-generic", "version": "1.29.0"})
        assert no_target.status == 409
        unknown = await client.post(
            "/api/firmware/flash",
            json={
                "target": {"kind": "serial", "value": "/dev/null"},
                "family": "esp32",
                "build": "nonesuch",
                "version": "1.29.0",
            },
        )
        assert unknown.status == 409
        body = await unknown.json()
        missing_job = await client.get("/api/firmware/jobs/nope")
        assert missing_job.status == 404
    assert "nonesuch" in body["error"] and body["step"] == "catalogue"


@pytest.mark.asyncio
async def test_firmware_image_upload_returns_a_path_the_flash_can_use(tmp_path) -> None:
    async with _client(tmp_path) as client:
        upload = await client.post(
            "/api/firmware/image?name=my%20board.uf2",
            data=b"fake uf2 bytes",
            headers={"Content-Type": "application/octet-stream"},
        )
        assert upload.status == 200
        saved = await upload.json()
        assert saved["name"] == "my_board.uf2"
        assert saved["size"] == len(b"fake uf2 bytes")
        # A .uf2 carries no chip header, so the family stays for the user to pick.
        assert saved["family"] is None
        empty = await client.post("/api/firmware/image?name=x.bin", data=b"")
        assert empty.status == 400
        assert "empty" in (await empty.json())["error"]
    assert Path(saved["path"]).read_bytes() == b"fake uf2 bytes"
