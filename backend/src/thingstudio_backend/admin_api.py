# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/admin_api.py
#
# The HTTP half of the backend<->browser persisted-data protocol
# (docs/working-notes/outstanding-items/backend-persisted-data-protocol.md,
# [P1] -- shape confirmed with Mike 2026-09-07: a small REST-ish admin API,
# not an extension of the WS control-plane channel, since persisted data
# (saved flows, custom node packages) needs to be reachable with no serial
# connection open at all -- a poor fit for ws_relay.py's ConnectionSession,
# which is scoped to "at most one open serial port per socket").
#
# Covered by the same posture-1 Host-allowlist middleware as every other
# route -- app.py installs it at the Application level, not per-route, so
# nothing here needs its own auth wiring. Presets (added 2026-09-22,
# persisted_store.py's own header has the full design story) get the same
# treatment as credentials below, one further route group down. The auth
# consequence the
# outstanding-item doc flagged ("an HTTP admin API needs the same
# Host-allowlist... treatment as the WS upgrade") is satisfied by that
# existing app-level middleware, not by anything new.
#
# Every route: `PersistedStoreError` (persisted_store.py) is caught here
# and turned into a JSON `{"error": "NODE_ERROR: ..."}` body -- never a
# bare 500 with a traceback, same fault-handling-over-happy-path posture
# as ws_relay.py's status messages. `PersistedStoreNotFoundError` maps to
# 404; every other `PersistedStoreError` (bad name, invalid JSON, disk
# failure) maps to 400. Malformed request bodies (not JSON, missing
# expected fields) are handled the same way, before ever reaching the
# store.

from __future__ import annotations

import asyncio
import json
from pathlib import Path

from aiohttp import web

from .firmware_flash import (
    MAX_UPLOAD_BYTES,
    FirmwareError,
    FirmwareJobs,
    catalogue,
    detect_chip,
    families,
    family_for_image_name,
    inspect_image,
    list_targets,
    save_upload,
)
from .library_catalog import library_catalog, library_problems
from .package_index import PackageRefused
from .package_manager import PackageManager, PackageNotFound
from .persisted_store import (
    CustomNodeBundle,
    CustomNodeListing,
    DefinitionFile,
    PersistedStore,
    PersistedStoreError,
    PersistedStoreNotFoundError,
    PresetInfo,
    display_path,
)


def _error_response(exc: PersistedStoreError) -> web.Response:
    status = 404 if isinstance(exc, PersistedStoreNotFoundError) else 400
    return web.json_response({"error": str(exc)}, status=status)


def _preset_info_json(info: PresetInfo) -> dict:
    # error is always None when valid is True (PresetInfo's own invariant) --
    # included either way so the editor doesn't need a second round trip to
    # find out *why* an entry it can already see is invalid.
    return {"name": info.name, "valid": info.valid, "error": info.error, "addOn": info.add_on}


def _definition_json(info: DefinitionFile) -> dict:
    return {
        "name": info.name, "valid": info.valid, "error": info.error, "data": info.data,
        "file": info.file,
        "addOn": {"label": info.add_on.label, "overBuiltins": info.add_on.over_builtins} if info.add_on else None,
    }


def make_admin_routes(store: PersistedStore, packages: PackageManager | None = None) -> list[web.RouteDef]:
    if packages is None:
        packages = PackageManager(store.base_dir)
    # The same manager installs and is asked what to load, so a change shows at the next load.
    store.add_ons = lambda: packages.usable()[0]

    # -- flows ----------------------------------------------------------

    async def list_flows(request: web.Request) -> web.Response:
        return web.json_response({"flows": store.list_flows()})

    async def get_flow(request: web.Request) -> web.Response:
        name = request.match_info["name"]
        try:
            text = store.read_flow(name)
        except PersistedStoreError as exc:
            return _error_response(exc)
        # The stored text is already flow-file.ts-shaped JSON -- served
        # verbatim, this module never re-serializes it.
        return web.Response(text=text, content_type="application/json")

    async def put_flow(request: web.Request) -> web.Response:
        name = request.match_info["name"]
        text = await request.text()
        try:
            store.write_flow(name, text)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    async def delete_flow(request: web.Request) -> web.Response:
        name = request.match_info["name"]
        try:
            store.delete_flow(name)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    # -- custom node packages --------------------------------------------

    def scan_nodes() -> tuple[list[CustomNodeListing], list[CustomNodeBundle], list[str]]:
        """What loads, and one line per refused library."""
        problems: dict[str, list[str]] | None = None
        try:
            _catalog, refusals = library_catalog(store)
            refused = [r.message for r in refusals]
            problems = library_problems(refusals)
        except Exception as exc:  # noqa: BLE001 -- a broken built-in list mustn't hide the custom nodes
            refused = [f"couldn't check libraries: {exc}"]
        return *store.scan_custom_nodes(problems), refused

    async def list_custom_nodes(request: web.Request) -> web.Response:
        # `customNodes`: the names to load, in order. `packages`: every
        # package file found, for messages that name the file -- including
        # ones shadowed by a same-named package in an earlier folder, and
        # each one's bundle. `skippedBundles`: bundles skipped whole, with
        # why (node-descriptor SPEC §3.1). `libraryRefusals`: one console
        # line per refused user library (library-format SPEC §4), here
        # because the editor shows them when it loads custom nodes.
        # `addOn` names the add-on a package or bundle came from.
        listings, bundles, library_refusals = scan_nodes()
        found = [
            {
                "name": p.name,
                "file": display_path(p.path),
                **({"shadowedBy": display_path(p.shadowed_by)} if p.shadowed_by else {}),
                **({"bundle": p.bundle} if p.bundle else {}),
                **({"addOn": p.add_on} if p.add_on else {}),
            }
            for p in listings
        ]
        return web.json_response({
            "customNodes": [p.name for p in listings if p.shadowed_by is None],
            "packages": found,
            "skippedBundles": [
                {
                    "bundle": b.name, "folder": display_path(b.path), "problems": list(b.problems),
                    **({"addOn": b.add_on} if b.add_on else {}),
                }
                for b in bundles
                if b.problems
            ],
            "libraryRefusals": library_refusals,
        })

    async def get_custom_node(request: web.Request) -> web.Response:
        name = request.match_info["name"]
        try:
            folder = None
            if len(store.custom_node_folders(name)) > 1:
                # The one the listing loads: the first may be in a bundle that was skipped.
                folder = next((p.path.parent for p in scan_nodes()[0] if p.name == name and not p.shadowed_by), None)
            package = store.read_custom_node(name, folder)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"descriptor": package.descriptor, "implementation": package.implementation, "compile": package.compile})

    async def put_custom_node(request: web.Request) -> web.Response:
        name = request.match_info["name"]
        try:
            body = await request.json()
        except json.JSONDecodeError:
            return web.json_response(
                {"error": "NODE_ERROR: request body was not valid JSON (expected {\"descriptor\": ..., \"implementation\": ...})"},
                status=400,
            )
        if not isinstance(body, dict) or not isinstance(body.get("descriptor"), str) or not isinstance(body.get("implementation"), str):
            return web.json_response(
                {"error": "NODE_ERROR: request body must be a JSON object with string \"descriptor\" and \"implementation\" fields"},
                status=400,
            )
        compile_source = body.get("compile")
        if compile_source is not None and not isinstance(compile_source, str):
            return web.json_response(
                {"error": "NODE_ERROR: \"compile\" must be a string when present (the <name>.compile.py source)"},
                status=400,
            )
        try:
            store.write_custom_node(name, body["descriptor"], body["implementation"], compile_source)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    async def delete_custom_node(request: web.Request) -> web.Response:
        name = request.match_info["name"]
        try:
            store.delete_custom_node(name)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    # -- WiFi/MQTT-broker credentials ------------------------------------
    # docs/working-notes/outstanding-items/credential-storage-design.md.
    # {type} is "wifi" or "mqtt-broker" -- persisted_store.py rejects
    # anything else with a PersistedStoreError, mapped to 400 below same
    # as any other bad-name case, not a routing-level 404.

    async def list_credentials(request: web.Request) -> web.Response:
        credential_type = request.match_info["type"]
        try:
            names = store.list_credentials(credential_type)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"credentials": names})

    async def get_credential(request: web.Request) -> web.Response:
        credential_type = request.match_info["type"]
        name = request.match_info["name"]
        try:
            text = store.read_credential(credential_type, name)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.Response(text=text, content_type="application/json")

    async def put_credential(request: web.Request) -> web.Response:
        credential_type = request.match_info["type"]
        name = request.match_info["name"]
        text = await request.text()
        try:
            store.write_credential(credential_type, name, text)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    async def delete_credential(request: web.Request) -> web.Response:
        credential_type = request.match_info["type"]
        name = request.match_info["name"]
        try:
            store.delete_credential(credential_type, name)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    # -- per-node presets --------------------------------------------------
    # docs/working-notes/outstanding-items/presets-design.md. {type} is an
    # open namespace (any node kind string), unlike {type} on the
    # credentials routes above which persisted_store.py restricts to
    # wifi/mqtt-broker -- an invalid preset type still maps to 400 via
    # _error_response below, same as any other bad-name case, not a
    # routing-level 404.

    async def list_presets(request: web.Request) -> web.Response:
        preset_type = request.match_info["type"]
        try:
            infos = store.list_presets(preset_type)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"presets": [_preset_info_json(info) for info in infos]})

    async def get_preset(request: web.Request) -> web.Response:
        preset_type = request.match_info["type"]
        name = request.match_info["name"]
        try:
            text = store.read_preset(preset_type, name)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.Response(text=text, content_type="application/json")

    async def put_preset(request: web.Request) -> web.Response:
        preset_type = request.match_info["type"]
        name = request.match_info["name"]
        text = await request.text()
        try:
            store.write_preset(preset_type, name, text)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    async def delete_preset(request: web.Request) -> web.Response:
        preset_type = request.match_info["type"]
        name = request.match_info["name"]
        try:
            store.delete_preset(preset_type, name)
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response({"ok": True})

    # -- processor and board definitions -------------------------------------
    # docs/working-notes/decisions/chip-board-definitions.md. One read-only
    # route returning both kinds, since the editor always needs both (a
    # board names its processor): the user's files, then each add-on's.
    # Built-ins aren't served from here -- they
    # ship inside the editor so direct-WebSerial mode has them too.

    async def list_definitions(request: web.Request) -> web.Response:
        try:
            processors = store.list_definitions("processors")
            boards = store.list_definitions("boards")
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.json_response(
            {
                "processors": [_definition_json(i) for i in processors],
                "boards": [_definition_json(i) for i in boards],
            }
        )

    # -- firmware flashing (a blank board; decisions/firmware-catalogue.md) --
    jobs = FirmwareJobs(store)

    async def firmware_catalogue(request: web.Request) -> web.Response:
        """The families this install can flash and the builds of each, with whether a version is cached."""
        try:
            return web.json_response(catalogue(store))
        except FirmwareError as exc:
            return web.json_response({"error": exc.message, "step": exc.step}, status=503)

    async def firmware_targets(request: web.Request) -> web.Response:
        transport = request.query.get("transport", "")
        try:
            return web.json_response({"transport": transport, "targets": list_targets(transport)})
        except FirmwareError as exc:
            return web.json_response({"error": exc.message, "step": exc.step}, status=400)

    async def upload_firmware_image(request: web.Request) -> web.Response:
        name = request.query.get("name") or "image.bin"
        chunks: list[bytes] = []
        size = 0
        while True:
            chunk = await request.content.readany()
            if not chunk:
                break
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                return web.json_response(
                    {"error": f"NODE_ERROR: image is over the {MAX_UPLOAD_BYTES // (1024 * 1024)} MB limit"},
                    status=413,
                )
            chunks.append(chunk)
        try:
            saved = save_upload(store, name, b"".join(chunks))
        except FirmwareError as exc:
            return web.json_response({"error": exc.message, "step": exc.step}, status=400)
        # The image's own header says which chip it is for; the dialog uses that as the family rather than asking.
        saved["family"] = family_for_image_name(inspect_image(Path(saved["path"])), families(store))
        return web.json_response(saved)

    async def flash_firmware(request: web.Request) -> web.Response:
        try:
            body = await request.json()
        except json.JSONDecodeError:
            return web.json_response({"error": "NODE_ERROR: request body was not valid JSON"}, status=400)
        if not isinstance(body, dict):
            return web.json_response({"error": "NODE_ERROR: request body must be an object"}, status=400)
        try:
            job = jobs.start(body)
        except FirmwareError as exc:
            return web.json_response({"error": exc.message, "step": exc.step}, status=409)
        return web.json_response({"id": job.id})

    async def detect_firmware_chip(request: web.Request) -> web.Response:
        try:
            body = await request.json()
        except json.JSONDecodeError:
            return web.json_response({"error": "NODE_ERROR: request body was not valid JSON"}, status=400)
        port = body.get("port") if isinstance(body, dict) else None
        if not isinstance(port, str) or not port:
            return web.json_response({"error": "NODE_ERROR: choose the board's serial port first"}, status=400)
        try:
            found = await asyncio.to_thread(detect_chip, port, families(store))
        except FirmwareError as exc:
            return web.json_response({"error": exc.message, "step": exc.step}, status=409)
        return web.json_response(found)

    async def firmware_job(request: web.Request) -> web.Response:
        try:
            return web.json_response(jobs.status(request.match_info["id"]).public())
        except FirmwareError as exc:
            return web.json_response({"error": exc.message}, status=404)

    # -- add-ons (interfaces/package-index/SPEC.md) --------------------------
    # A refusal is {"error": <the line to show>, "code": <SPEC §8's code>}: 409, or 500 when the disk
    # refused. 404 is for what doesn't exist. Every handler works in a thread: they wait on the network and disk.

    async def packages_call(call) -> web.Response:  # noqa: ANN001 -- a no-argument function returning JSON
        try:
            return web.json_response(await asyncio.to_thread(call))
        except PackageNotFound as exc:
            return web.json_response({"error": f"{exc}", "code": None}, status=404)
        except PackageRefused as exc:
            return web.json_response({"error": exc.message, "code": exc.code}, status=500 if exc.code == "write-failed" else 409)
        except (OSError, ValueError, KeyError) as exc:
            # The rules shipped with the install (package_index.load_rules) or the packages folder can't be read.
            return web.json_response({"error": f"NODE_ERROR: add-ons aren't usable: {exc!r}", "code": None}, status=500)

    async def list_packages(request: web.Request) -> web.Response:
        return await packages_call(packages.list)

    async def loaded_packages(request: web.Request) -> web.Response:
        """The installed add-ons the App is using, without asking any index: their example flows, and one line per
        add-on or preset that isn't used as installed. Boards, nodes and presets come from those kinds' own routes."""

        def call() -> dict:
            add_ons, problems = packages.usable()
            return {
                "addOns": [
                    {"index": a.index_id, "id": a.id, "name": a.name, "label": a.label, "examples": list(a.examples())}
                    for a in add_ons
                ],
                "messages": [*problems, *store.preset_replacements()],
            }

        return await packages_call(call)

    async def get_example(request: web.Request) -> web.Response:
        m = request.match_info
        try:
            text = await asyncio.to_thread(store.read_example, m["index"], m["package"], m["name"])
        except PersistedStoreError as exc:
            return _error_response(exc)
        return web.Response(text=text, content_type="application/json")

    async def install_package(request: web.Request) -> web.Response:
        try:
            body = await request.json()
        except ValueError:
            body = None
        version = body.get("version") if isinstance(body, dict) else None
        if not isinstance(version, str):
            # Asked for by name, never "the newest": what is installed is what the user was shown.
            return web.json_response(
                {"error": 'NODE_ERROR: request body must be {"version": "X.Y.Z"}', "code": None}, status=400
            )
        index_id, package_id = request.match_info["index"], request.match_info["package"]
        return await packages_call(lambda: {"installed": packages.install(index_id, package_id, version)})

    async def remove_package(request: web.Request) -> web.Response:
        def call() -> dict:
            packages.remove(request.match_info["index"], request.match_info["package"])
            return {"ok": True}

        return await packages_call(call)

    return [
        web.get("/api/packages", list_packages),
        web.get("/api/packages/loaded", loaded_packages),
        web.get("/api/packages/{index}/{package}/examples/{name}", get_example),
        web.put("/api/packages/{index}/{package}", install_package),
        web.delete("/api/packages/{index}/{package}", remove_package),
        web.get("/api/firmware/catalogue", firmware_catalogue),
        web.post("/api/firmware/image", upload_firmware_image),
        web.get("/api/firmware/targets", firmware_targets),
        web.post("/api/firmware/flash", flash_firmware),
        web.post("/api/firmware/detect", detect_firmware_chip),
        web.get("/api/firmware/jobs/{id}", firmware_job),
        web.get("/api/flows", list_flows),
        web.get("/api/flows/{name}", get_flow),
        web.put("/api/flows/{name}", put_flow),
        web.delete("/api/flows/{name}", delete_flow),
        web.get("/api/custom-nodes", list_custom_nodes),
        web.get("/api/custom-nodes/{name}", get_custom_node),
        web.put("/api/custom-nodes/{name}", put_custom_node),
        web.delete("/api/custom-nodes/{name}", delete_custom_node),
        web.get("/api/credentials/{type}", list_credentials),
        web.get("/api/credentials/{type}/{name}", get_credential),
        web.put("/api/credentials/{type}/{name}", put_credential),
        web.delete("/api/credentials/{type}/{name}", delete_credential),
        web.get("/api/presets/{type}", list_presets),
        web.get("/api/presets/{type}/{name}", get_preset),
        web.put("/api/presets/{type}/{name}", put_preset),
        web.delete("/api/presets/{type}/{name}", delete_preset),
        web.get("/api/definitions", list_definitions),
    ]
