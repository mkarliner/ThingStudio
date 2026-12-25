# interfaces/

The single home for Thingstudio's cross-subsystem interface specifications. Each interface — a contract between
components that have to agree (editor, device runtime, backend, flow files, boards) — has exactly one spec here,
and every implementation is written *against that spec*, not against another implementation's behaviour.

This is the concrete form of the rule in `../AGENTS.md`, **"Interface specs: read before you implement, change only
with permission."**

## The interfaces

| Interface | Status | Spec |
|---|---|---|
| Wire protocol (editor ↔ backend ↔ device) | shipped | [`protocol/`](protocol/README.md) |
| Device runtime API + dependency manifest (generated code ↔ device) | shipped | [`runtime-api/SPEC.md`](runtime-api/SPEC.md) |
| Node descriptor (built-in + custom node format) | shipped, known divergence | [`node-descriptor/SPEC.md`](node-descriptor/SPEC.md) |
| Node compile context (package compile-time hook) | shipped, approved 2026-12-25 | [`node-compile-context/SPEC.md`](node-compile-context/SPEC.md) |
| Library format (your own libraries; a bundle's `lib/`) | shipped | [`library-format/SPEC.md`](library-format/SPEC.md) |
| Board / processor descriptor (`~/.thingstudio/{boards,processors}/*.json`) | shipped | [`board-descriptor/SPEC.md`](board-descriptor/SPEC.md) |
| Home Assistant over MQTT (board ↔ HA discovery) | shipped, frozen v1.2 | [`home-assistant/SPEC.md`](home-assistant/SPEC.md) |
| Package index (add-on index, signature and zip; ThingStudio App installs from it) | **approved 2026-12-18, amended 2026-12-21**; shipped | [`package-index/SPEC.md`](package-index/SPEC.md) |
| Link frame (board ↔ board over a datagram transport: LoRa first) | **v1, approved 2026-12-19** | [`link-frame/SPEC.md`](link-frame/SPEC.md) |

[`versions.json`](versions.json) gives each spec's version as major.minor, for those an add-on can depend on (so not
the wire protocol or Home Assistant); an add-on's `requires` is checked against it (`package-index/SPEC.md` §4.2).
Change a spec, bump its line in the same change.

## How to work with one

1. **Read the spec before implementing or changing anything that emits, parses, stores or transmits what it
   defines.**
2. **Run its conformance test** in the same change. Wire protocol:
   `editor/test/protocol-conformance.test.ts`, `device-runtime/test/test_conformance.py`,
   `backend/test/test_conformance.py`. Runtime API: `editor/test/runtime-api-conformance.test.ts`,
   `device-runtime/test/test_runtime_api.py`. Node descriptor: `editor/test/node-descriptor-schema.test.ts`. Board
   descriptor: `editor/test/board-descriptor-schema.test.ts`. Node compile context:
   `editor/test/{compile-context,compile-hook,compile-hooks,compile-hooked-package}.test.ts`. Library format
   and bundles: `backend/test/test_user_libraries.py`, `editor/test/custom-node-loader.test.ts`. Home Assistant:
   `device-runtime/test/test_ts_ha.py`, and the nodes' compile hooks in `editor/test/node-ha.test.ts`. Package
   index: `editor/test/package-index-schema.test.ts` (schemas) and
   `backend/test/test_package_conformance.py` (the installer). Link frame:
   `device-runtime/test/test_ts_link.py` against `link-frame/vectors.json`.
3. **Do not change the interface** (an id, field, framing rule, descriptor shape, or API signature — adding or
   removing one) **without Mike's explicit permission in the session.** Adding conformance vectors and fixing an
   implementation that has drifted is allowed; moving the contract under boards and saved flows already in the
   field is not. Propose the change and its blast radius, then wait.

## House style for a spec in here

Written for people: plain language, short sections, tables for field lists, and a worked example showing real bytes.
A spec only its author can follow is a spec that will drift. See `protocol/SPEC.md` as the model.
