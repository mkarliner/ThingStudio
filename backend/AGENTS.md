# Thingstudio backend

Shared rules are in the repo root `AGENTS.md`; this is the backend-specific orientation.

`backend/` is the local Python service: the serial ↔ WebSocket relay, the admin API, runtime install, and the
packaged assets.

It implements the wire framing defined in `../interfaces/protocol/` (and never decodes CBOR), and reads the runtime
module list from `../device-runtime/runtime_manifest.py`. After a change, run `pytest` (or `make test-backend`); the
protocol conformance vectors are in `test/test_conformance.py`, and run on `make test`.

It also implements the add-on installer defined in `../interfaces/package-index/` (`package_index.py`,
`package_zip.py`, `package_manager.py`); its vectors run in `test/test_package_conformance.py`.
What an installed add-on carries loads through `persisted_store.py`, after the user's own files (`addon.py`, SPEC §12;
`test/test_add_on_loading.py`).
