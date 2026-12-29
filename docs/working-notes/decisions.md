# Decisions log

Status: index, started 2026-08-19. An append-only, one-entry-per-decision
ledger — not a re-derivation of the reasoning behind each one. Each entry
is dated, states the decision in one line, and points back to the working
note (or design doc section) with the full argument. Read this to
orient fast across ~15 real decisions otherwise scattered across 33+
working-notes files; read the pointed-to source when the *why* actually
matters for what you're about to do.

**Scope boundary, so this doesn't duplicate two things that already
exist:** `docs/thingstudio-design-doc.md` §11 is still the record for
architecture-level, user-facing decisions, using its own strikethrough-
plus-dated-resolution style in place — this log doesn't replace that, it
indexes it alongside everything else (tooling, library, process, and
implementation-technology choices the design doc's own convention says
don't belong in it). A design-doc decision gets one line here too, so this
stays the single place to scan.

**Maintenance rule:** whenever a session writes or updates a
`Status: decision`/`Status: resolved` note, or resolves a design-doc open
question, add one line here in the same change — not batched for later.
Same convention already established for `docs/third-party-licenses.md`.

---

**2026-09-06 pass:** split each section below out into its own file under `docs/working-notes/decisions/`, to keep this file a fast index rather than something a session has to read end to end regardless of task. Nothing was reworded or deleted — each section here is now a short summary plus a link to the unchanged full entries. Read only the section(s) matching your task's topic; read the whole index (not the whole set of detail files) when you need the lay of the land.

## Where developers and agents start

`decisions/developer-guidance.md`

## Architecture

Top-level platform calls: MicroPython over CircuitPython; Rete.js over Litegraph.js (with the reversal history); human-readable generated Python, not a compact form; no function-node sandboxing, no node distribution/versioning, no simulation mode for v1; USB-only v1 updates with OTA-capable partitions reserved; precompiled `.mpy` bytecode over raw-source `exec()`. 9 entries: `docs/working-notes/decisions/architecture.md`.

**2026-10-14:** design doc revised to v0.2 — brings §3 (board/processor definitions, tested boards), §4 (backend-first connection), §5 (shipped fault isolation, no state store), §6 (full node library, four config types), §7 (flow dependencies, custom nodes, headless compile), §9 (shipped WiFi auth — the never-built monotonic-counter scheme is replaced), §10 (shipped vs v2 roadmap), and §13 (20-message protocol) in line with v0.2.0. Recorded in `docs/thingstudio-design-doc.md` itself, per its §11 convention.

## Architecture (continued)

**2026-10-25:** while there is no user base, the bias is always the pure/clean architecture and never backward
compatibility; compatibility only starts to matter after user testing. Added to `AGENTS.md` under "No premature
optimization"; first application recorded in `decisions/architecture.md`.

## Subsystem interfaces

The wire protocol made a shared, language-neutral artifact — new top-level `interfaces/` holding cross-subsystem specs, starting with `interfaces/protocol/` (spec + message table + conformance vectors), run by all three implementations; the first concrete interface boundary from the architecture review. Followed by `interfaces/runtime-api/` (the `runtime` module surface generated code calls + the dependency manifest), with conformance keeping the real runtime, the editor's pymock fixture and codegen honest. Wire conformance immediately found, and it's now fixed, a real CBOR-float bug: the device and the editor could not exchange a float in either direction (non-canonical doubles in the hand-rolled `cbor.py`); `VALUE_STREAM` stays reserved, not built (Mike: no live value streaming — real-time flows, no Node-RED equivalent). The node descriptor (built-in + custom) and the board/processor descriptor round out the four v1 interfaces. Boundaries enforced mechanically: a module-boundary test, per-subsystem `AGENTS.md`, `CODEOWNERS`, and interface conformance in CI (backend + editor; device-runtime still owed). `AGENTS.md` gains "architecture first at subsystem interfaces: MVP-ready is not tester-ready" and "interface specs: read before you implement, change only with permission" (echoed in `CLAUDE.md`). Multi-repo decomposition under investigation, not decided (the 2026-08-12 single-monorepo call stands until reversed). Then (2026-10-24) the conversation layer: SPEC §7 "Exchanges", with the state machines as data (`interfaces/protocol/states.json`, the ground truth, run by both sides; illegal moves raise alerts) and shared exchange vectors. Compile context approved as v1 (2026-12-25). `docs/working-notes/decisions/subsystem-interfaces.md`.

## Node ↔ board mapping

A node declares what hardware it needs (`requires.capabilities`), processor/board definitions declare a
`capabilities` set, and a central compile-time check compares them (not per-node codegen, so custom nodes
participate); the palette greys out unmet nodes rather than hiding them; `board.wifi` folds into the vocabulary.
Built-in/custom unification goes metadata-first with self-documenting, relaxed custom packages, not the plugin
model. Resolves the review's two open concerns. 5 entries: `docs/working-notes/decisions/node-board-mapping.md`.

## Repo / tooling

Monorepo structure; TypeScript editor / Python device-runtime split; Vite + Vitest; `ruff` config; Apache-2.0 license; the "harness" → `runtime`/`listener` rename; today's CLAUDE.md/decisions.md/learnings.md context-size restructuring; the top-level Makefile (2026-09-24); major features on a branch, `main` releasable (2026-11-18). 9 entries: `docs/working-notes/decisions/repo-tooling.md`.

## Backend (minimal build + persisted-data protocol + editor-backend wiring landed 2026-09-07; admin-API fetch client + CORS landed 2026-09-08; first real-hardware DTR/RTS pass landed 2026-09-08; flow storage reverted same day to the File System Access picker, not backend-managed at all; complete for the moment as of 2026-09-08, no further per-board passes planned — see `outstanding-items.md`)

Thin local Python + `aiohttp` backend feeding a browser-based web editor (not Electron/Tauri, not browser-only WebSerial); plain `pyserial` over the dead `pyserial-asyncio`; the one-endpoint multiplexed WebSocket wire shape; both auth postures (Host-header allowlist default, hand-rolled bcrypt + session cookie for opt-in remote access); `~/.thingstudio` local-state persistence, now MVP-needed; the backend↔browser persisted-data protocol is an HTTP admin API, not a WS control-plane extension; "via backend" is now the default editor connection mode, "direct" WebSerial kept as a working fallback (then hidden in the UI once storage went backend-exclusive); a real serial-wire-format bug (raw binary assumed, base64/F64-lines actually needed) found and fixed while wiring the two together; editor storage is now backend-exclusive, not connection-mode-gated; admin-API CORS reflects the request's Origin rather than an explicit allowlist; remote/firewalled backend access goes through a loopback tunnel for now, not a non-loopback bind; a real-hardware DTR/RTS pass on one ESP32-C3/CH9102 board confirms today's default doesn't reset it; a same-day --flows-dir experiment was reversed within hours -- flows now save via the browser's native file dialog (File System Access API), not backend-managed at all, matching "just like any other editing program"; custom nodes remain the one thing backend-owned in ~/.thingstudio; no further per-board hardware passes planned (Mike's call) -- backend/auth treated as complete for the moment, effort redirects to general, board-independent failure handling; Save / Save As / Open Recent keep the browser's file handles (recent files in IndexedDB), still no backend involvement. 19 entries: `docs/working-notes/decisions/backend.md`.

## Board-transport auth (perimeter 2)

HMAC-SHA256 + a persisted counter over a nonce challenge-response (no trustworthy on-chip RNG); the one real v1 commitment (`HELLO`'s `authRequired`/`authScheme` fields, still unbuilt); no keypair auth for v1. 3 entries: `docs/working-notes/decisions/board-transport-auth.md`.

## Editor / canvas

The Rete migration's shape (adapter over `compiler/graph.ts`, hand-rolled palette drag-and-drop, wire-type system kept as its own separate task); the wire-type coercion matrix; uniform `async`/`await` codegen; debounce via the cooldown algorithm; vendoring `mqtt_as`; the stable-node-ID migration (UUID identity end-to-end, replacing recomputed integer ids — the console-attribution work builds on this); the UI cleanup pass (collapsible panels, palette groups); hiding `variable_get`/`variable_set` from the canvas pending a Node-RED-style context model; the connection-status-indicator design (new `NODE_STATUS` message type, small fixed state enum, clear-on-redeploy, scoped to `wifi_status`/mqtt only); multi-output-port support for the `function` node (loose tolerance on a malformed return shape, live-value streaming deferred, grow-the-pill sizing). 12 entries: `docs/working-notes/decisions/editor-canvas.md`.

## Config nodes / Tier 1 scope

The Tier 1 node-type triage (interrupt/pin-change, filter/event-compression, four UDP/TCP nodes in; ADC/file-ops/boolean-arithmetic-comparator rejected as node types); config nodes built as Node-RED's per-flow referenced-by-ID pattern, not per-device override; `wifiConfigId`'s optional-then-mandatory history; `mqtt_publish`/`mqtt_subscribe`'s migration to config nodes plus first real canvas presence; the separate `mqtt-broker` config type for broker-level auth; WiFi/MQTT-broker config nodes moving to a name-keyed backend credential store instead of holding secrets themselves; the WiFi config becoming a singleton (every WiFi node's field edits the one instance, wifi_status optional); the `filter` node built (2026-09-26); I2C bus as a keyed singleton config, and `runtime.shared()` on the device (2026-09-26); one MQTT broker per flow, and the broker/WiFi edit panel as one form (2026-10-29). 12 entries: `docs/working-notes/decisions/config-nodes-tier1-scope.md`.

## Redeploy / network fault handling

The redeploy-cleanup and WiFi/MQTT hardening work: the socket-leak cleanup registry, mandatory `wifiConfigId`, the WiFi `security` field's three states, the `wifi_status`-vs-`mqtt_as` connect-race fix (kept local rather than patching upstream), `wifi_status` becoming the flow's sole WiFi-credential owner, the runtime/editor version-check gap (semver rule plus a git-SHA backstop), `HELLO_REQUEST`, boot-time flow auto-resume, the CBOR `None`-encoding fix, `flowName`/`deployId` flow identity, the call to accept the ESP32 ordering-race's current failure mode as a documented limitation rather than keep chasing a universal fix, and `wifi_status` deferring connection ownership (not just credentials) to `mqtt_as` entirely when the flow has any mqtt node, fixing WiFi visibly cycling up/down that the new status dots made observable. The single largest, most active section in this log. 13 entries: `docs/working-notes/decisions/redeploy-network.md`.

## Hardware singletons

Anything that can only be set up once (GPIO pin, ADC channel, I2C/SPI bus, UART, PWM) is a keyed singleton after Peter
Hinch's `functor_singleton` pattern: claimed at compile time, shared on the board through `runtime.shared()`. The SPI
bus is to become a config, like I2C (2026-12-25):
`docs/working-notes/decisions/hardware-singletons.md`.

## Node authoring / extensibility

Custom nodes as a two-file package inlined via a generic `NodeDefinition` builder, no new wire protocol; same trust boundary as the `function` node, no sandboxing; output ports capped at 1 by codegen validation, not the package format; package persistence deferred to the backend; `eswitch`/`ebutton` nodes vendoring Peter Hinch's
`micropython-async` primitives, partially resolving design doc §11; CYD confirmed ST7789(V)-compatible
with a working MADCTL/inversion config, now exposed as real `display_spi` node properties
(colorOrder/invertColors/dataLatchOrder), CYD-defaulted; `display_spi` framebuffer-memory fix
decided (real `frameFormat`/`palette` properties, four depths, palette-driven throughout) with an
off-device `@micropython.viper` spike backing it, then `frameFormat: "gs4"` actually built (a real
odd-width stride bug found and fixed before landing) and verified by a real `tsc`/`vitest` pass, which
also caught a `device_commit_files` push that had silently not landed; then, on the first real
hardware-deploy attempt, a previously-invisible gap in the editor's own `mpy-cross` WASM Deploy
pipeline (never passed `-march`, breaking on the first-ever real `@micropython.viper` compile) found
and fixed; then a real hard crash (`Guru Meditation Error`, boot loop) root-caused to CYD's specific
SPI pins not supporting the node's 40MHz default baudrate, unrelated to gs4/viper at all; both fixes
then confirmed on a real redeploy -- correct render with viper disabled, then correct render again with
real `@micropython.viper` re-enabled, this project's first-ever real-hardware viper execution on
Xtensa, closing gs4 out end to end; then `gs2`/`mono` (the two remaining decided-but-not-built depths)
built the same day, including a real MicroPython-source-confirmed finding that gs4's bit order doesn't
generalize to gs2/mono (they're the opposite of gs4, and of each other's similarly-named `MONO_HLSB`
sibling) -- and, later the same day, both confirmed working on real CYD hardware too, closing out all
three indexed depths end to end. `startup` node start reason (2026-09-25); `bme280` and generic `i2c` nodes (2026-09-26); custom nodes auto-load from
`~/.thingstudio/custom-nodes/` (2026-09-27, built 2026-09-30); built-ins stay out of `~/.thingstudio` (2026-09-30);
eswitch/ebutton off `topic` — ebutton `payload` = event, eswitch `payload` = bool (2026-10-11); a user must be
able to view any built-in's generated Python and copy it as the basis for their own node (2026-10-15); the
end state is built-in/custom parity (the Node-RED model), with a data-equivalent and one-vocabulary rule
binding new node work (2026-10-15); and the general extensibility principle -- "everything is a plugin", a lens
for new work and review, with named exceptions (2026-10-17).
24 entries: `docs/working-notes/decisions/node-authoring.md`.

## GUI layout / widget system

Hinch's `micropython-micro-gui`/`micropython-touch` rejected as the runtime GUI layer (too monolithic for a
code generator to emit against, though individual widget draw routines and `Writer`/`font_to_py` remain
candidates to vendor); GUI layout required to be container-based rather than absolute coordinates, which puts
the layout engine in the editor at compile time and ships nothing to the device. Supersedes
`cyd-touch-gui-flash-budget-briefing.md`'s item 3. Then (2026-09-22): the GUI gets its own editor view
parallel to the flow view, GUI nodes are two-faced (one record, both views), MVC guides the design,
superseding the named-slot design; unknown is a first-class value state in the GUI's visual language.
Then (2026-10-06): MVP scope is a minimal widget set for a CYD hero app, touch architected but barely built;
multiple displays architected from the start; page navigation first-class, modals full-screen; Pico constraint
(no penalty for GUI-less flows, small OLED GUI must work); no custom firmware -- Python on stock `framebuf` plus
viper, nano-gui spike next. Then (2026-10-07): no round dials; a trend widget fed by cascaded journal nodes,
one per time scale (RRDtool model). Then (2026-10-09): buttons get their own output, modes and a controlled state, via two-faced nodes in the compiler; the touch panel is a config node; then the button rework hardware pass: toggle revert settled, text confirms a toggle, flow label and board label, rows share their width, a widget on several pages, the navigator hidden, touch-panel presets. Then (2026-10-15): custom GUI (styling/writing widgets, the layout editor) is GUI-subsystem
work, not flow/node-format work. Then (2026-10-17): the wired display owns the gui screen's size and frame format,
not just its orientation (one place to set them). 33 entries: `docs/working-notes/decisions/gui-layout.md`.

## Session sequencing

Custom node authoring + docs sequenced ahead of the normal backlog, then a documentation-only validation session, before resuming normal backlog order. 1 entry: `docs/working-notes/decisions/session-sequencing.md`.

## Docs / process

Documentation split into three activities (scoping, design, tech selection); all three now done or scaffolded as of 2026-09-07 -- the real content gap is an end-user flow-builder guide (developer guide already done by `custom-nodes.md`), tooling is MkDocs + Material on GitHub Pages for now, and structure/nav is a 4-page guide plus a one-file-per-node reference, with the actual MkDocs project (config, workflow, placeholder pages) scaffolded. Only the real content-writing (and Mike's own install/build verification) remains. A new, related in-editor node-reference idea (Mike's, same week) is tracked separately, not yet designed. 2026-10-01: onboarding restructured into one straight line of numbered steps (Getting started → Install MicroPython → Connect → Install runtime → Blink an LED), after the first newcomer test; user-guide screenshots taken automatically from the built editor (2026-10-01). 2026-11-01: user-guide review follow-ups -- docs style lint with a shrinking CI baseline, `gui modal` commented out for future inclusion, one refusal clause kept per refusal on debugging/FAQ pages. 7 entries: `docs/working-notes/decisions/documentation-process.md`.

## Editor connect-error UX

**2026-09-22 -- backend-relay connect failures get a plain-language workaround, not raw exception text.** MVP item 2
(`mvp-kickoff-brief.md`), first slice: `serial_relay.py`'s already-structured `SerialRelayError` text (permission
denied, port busy, device vanished) is now pattern-matched into a workaround suggestion in the editor
(`connect-error-help.ts`), and the HELLO-timeout message now names the real, documented "no runtime installed" cause
(`learnings/hardware-bringup-hil-rig.md`'s 2026-09-18 entry) alongside the boot-race one it already mentioned. Scoped
to the backend-relay path only, matching the existing WebSerial-direct-is-frozen/hidden decision above -- no new
investment there (replaced for ThingStudio Web, 2026-11-18: `decisions/runtime-install-from-editor.md`). A real
"Install runtime" button is item 1, not this. 1 entry: `docs/working-notes/decisions/editor-connect-errors.md`.

## Runtime install from the editor

**2026-09-22 -- MVP item 1 built end-to-end (backend raw-REPL client through an editor button),
backend-relay only, NOT yet verified against real hardware.** A bare board with no listener has
nothing to answer a framed §13 message, so only a raw-REPL bootstrap (the same host-side primitive
`mpremote` uses) can do an *initial* install -- corrects this item's own earlier scoping doc, which
had framed that as one of two interchangeable mechanism choices. New `raw_repl.py` +
`runtime_installer.py` in the backend, a shared `device-runtime/runtime_manifest.py` so
`test-flows/deploy_runtime.py` and the new path can't drift apart, a new `install_runtime`/
`install_runtime_result` control-plane message pair in `ws_relay.py`, and
`BackendTransport.installRuntime()` plus an "Install runtime…" button in the editor (backend mode
only -- no WebSerial-direct equivalent). No auto-reconnect after the install's hard reset, by
design (`CLAUDE.md`'s "make the failure legible instead" corollary -- USB re-enumeration timing
isn't something to chase per board). Fully unit-tested against fakes (a real protocol bug was
caught this way, not by inspection); zero hardware confirmation this session (no board available).
1 entry: `docs/working-notes/decisions/runtime-install-from-editor.md`.

## Board-aware compile (-march)

**2026-09-22 -- MVP item 3 built, NOT yet verified against real hardware.** Replaces the single
`MPY_CROSS_MARCH = "xtensawin"` constant with `editor/src/app/native-arch.ts`'s `inferNativeArch()`
(auto-detects from HELLO's `chipType`) plus a manual-override dropdown (`nativeArchSelect`) for when
Auto guesses wrong or no board is connected yet -- both parts of the same brief item, built together
rather than staged. Found and fixed a second, previously-unnoticed bug in the same area while doing
this: the old constant's own justification ("ESP32/ESP32-C3/ESP32-S3 are all Xtensa") was wrong --
ESP32-C3/C6 (and C2, H2, P4, added 2026-12-28) are RISC-V cores (`rv32imc`), confirmed against
MicroPython's own docs and source, not Xtensa. RP2040
maps to `armv6m` (confirmed, Cortex-M0+); RP2350 maps to `armv7emsp`, sourced from a MicroPython
maintainer discussion thread, not this project's own hardware -- flagged unconfirmed, the main reason
the manual override exists at all for v1. 1 entry: `docs/working-notes/decisions/board-aware-compile.md`.

## Presets (named, saveable, human-editable per-node property bundles)

**2026-09-22 -- MVP item 4 built (per-node scope only, NOT board/chip-family auto-seeding), NOT yet
verified against real hardware.** New `~/.thingstudio/presets/<type>/<name>.json` store
(`PersistedStore.list_presets`/`read_preset`/`write_preset`/`delete_preset` + mirrored
`/api/presets/{type}[/{name}]` routes), an open `type` namespace rather than credentials' fixed
wifi/mqtt-broker tuple. Copy-on-apply, confirmed with Mike over a live-reference design (presets hold
no secret, so credentials' "keep the real value out of the flow file" reasoning doesn't apply) --
selecting a preset copies its values onto `node.properties` once, no persisted reference stays behind.
Per Mike's explicit follow-up when confirming this ("if a user adds a preset file manually that is
invalid there should a very obvious syntax error flagged"), `list_presets()` eagerly validates every
file's JSON and reports `valid`/`error` per entry — the one real behavioral departure from the
credentials pattern it otherwise mirrors, which only validates at write time. New `PresetRefField.vue`
widget (dropdown + save-as-name, invalid entries shown disabled with a location-naming warning), wired
into `PropertyPanel.vue`'s `display_spi`/`display_i2c` blocks — the two kinds Mike named explicitly as
"complex to set up." Picked up in the same change: `display_spi`'s `colorOrder`/`invertColors`/
`dataLatchOrder` (MVP item 5's own named gap) had no property-panel fields at all before this, which
would have undercut a "save this display's SPI setup as a preset" feature; `nodes.ts`'s `DisplaySpiNode`
defaults now match `display-spi.ts`'s own codegen fallback values, closing that gap for those three
properties (`palette` remains the one display_spi property with no form field — out of scope, a separate
color-picker UI). `board-processor-reference-data.md` (board-family auto-seeded defaults across several
nodes at once) stays unbuilt, its own separately-scoped item — this only supplies the storage/UI
mechanism a future board-preset type could sit on top of. 1 entry:
`docs/working-notes/decisions/presets.md`.

## Processor and board definitions (MVP item 4)

**2026-09-23 -- built, NOT yet verified on real hardware.** Hand-writable JSON definitions: built-ins in
`editor/src/definitions/{processors,boards}/`, user files in `~/.thingstudio/processors/` and `boards/` (read-only
`GET /api/definitions`), id = file name, user file replaces a built-in whole, invalid files logged loudly. New toolbar
Board menu (Auto from HELLO `chipType`, or a manual pick). All 7 pin-taking nodes check pins, SPI/I2C buses and SPI
speed against the target; errors vs warnings split as the brief suggested. 2026-10-14: a pin may be a name as well as
a number (`X1`), so a processor whose pins aren't numbered (STM32/pyboard) is describable, and a pin field becomes a
dropdown on such a board. 2026-12-21: built-ins load from the install and are no longer copied into the user's folder;
an add-on's boards rank between the two. 2026-12-25: an ESP32 variant with no file is unknown, not a classic ESP32
(not built). `docs/working-notes/decisions/chip-board-definitions.md`.

## Launch scope (product work for the public launch)

One launch, after the headliner works; headliner is a touch panel on a Freenove ESP32-S3 board (FNK0104S
4.0" since 2026-10-09, was FNK0104B); the GUI
templating system moves from POST-MVP to the launch path, built properly (container layout, small widget set);
headless compile/validate and a user-facing AI-authoring doc raised in priority (2026-10-05). 6 entries:
`docs/working-notes/decisions/launch-scope.md`.

## What this list doesn't include

Small per-file implementation judgment calls (exact property names, which
bucket a specific type pair lands in, pin numbers) — those live in the
node's or file's own header comment, per this project's existing
convention, and aren't worth indexing here.

## Deploy sequence

Stop the flow before sending, restart the board on every deploy, and a failed or interrupted deploy leaves
no flow on the board (2026-12-25, not built): `docs/working-notes/decisions/deploy-sequence.md`.

## Board recovery, command box, stop to prompt

Console command box (EXEC), stop to the MicroPython prompt and restart (STOP_TO_PROMPT), boot-loop safe mode,
and "Remove flow…" that retries through resets; runtime 2.0.0; at boot, only start a flow that has started once
(2026-12-25, not built). Entries:
`docs/working-notes/decisions/board-recovery-and-commands.md`.

## WiFi transport (MVP item 6)

Board owns WiFi and a flow can override it (ruled 2026-11-13 and 2026-12-25, not built; today the flow owns it).
Backend-relayed TCP link, password auth set over USB (serial exempt, WiFi off until set),
board-level hostname, UDP probe for the board list; built 2026-09-24, runtime 3.0.0; ESP-IDF heap in HELLO
(2026-09-25); probe sent to each interface's broadcast address (2026-09-27). Entries:
`docs/working-notes/decisions/wifi-transport.md`.

## Packaging and install routes (MVP item 7)

Public repo + GitHub Releases, relocatable python-build-standalone folder per platform, macOS signed, CLI
`thingstudio`, launchd/systemd recipes; mDNS/remote backend deferred to posture-2 (2026-09-26); packaged
assets built, dev checkout wins over `_assets/`; bundles on native runners, draft releases;
`install.sh` as a release asset; macOS signed + notarized with an Info.plist-carrying
executable; Windows `irm | iex` one-liner, per-user, no admin; winget/scoop post-MVP (2026-09-30); the bundles
ship esptool so the packaged app can flash a board, with each release attaching esptool's source and every
bundle carrying its license (2026-10-25, Mike: "accept"). 15 entries:
`docs/working-notes/decisions/packaging.md`.

## Flow dependencies

A board gets only the libraries its flow uses, installed by Deploy through the listener; unused ones removed
after a successful deploy (2026-10-07). Replaces "selective vendor push". Built the same day, runtime 7.0.0,
hardware-checked on Pico W and an upgraded ESP32; libraries now sent in 1 KB pieces (runtime 8.0.0). 5 entries:
`docs/working-notes/decisions/flow-dependencies.md`.

## Flow authoring / layout

A flow this project authors reads left to right: sources at the left edge, every wire to a node further right,
branches stacked in their column -- a flow that wraps back to the left edge looks like a rats nest (2026-10-22) --
and kept tight, spacing taken from Mike's hand-laid flows: columns ~220 px, stacked nodes ~36 px apart, chains ~66 px
(2026-10-23); `thingstudio-compile --layout` checks it and `--relayout` fixes it.
`test-flows/relayout.py` does it, `editor/test/flow-layout.test.ts` enforces it for shipped flows, and a user's own
flow is never repositioned. 2 entries: `docs/working-notes/decisions/flow-authoring.md`.

## Context model

The runtime context/flow store: `change` is the no-code path (set/delete a msg property or flow variable, one rule
per node), chosen over reviving the narrow `variable_get`/`variable_set` pair or function-code-only
(2026-10-21); node context remains function-code only in v1. 1 entry: `docs/working-notes/decisions/context-model.md`.

## Custom firmware image (classic ESP32)

One optional, generic classic-ESP32 image (4 MB, no PSRAM) with the runtime and every flow library frozen, CYD
first verified; stock MicroPython stays the default; `/lib` goes ahead of `.frozen` so a pushed library still
wins; the image ships `/lib/_deps.json` hashed the editor's way, so Deploy skips what is frozen with no `HELLO`
change; single 3 MB app slot, no OTA; docs + `esptool` install, checksums plus a rebuildable image, no signing
yet; build inputs in this repo, artifacts as release assets (2026-10-22); a deploy that cannot fit fails once with
the board's figures and no automatic recovery — piece size is 5 KB, and the editor warns about low memory instead of
refusing; the image stays **optional, not the recommended route** for the moment, and the five-cycle gate is retired
(2026-10-22, second and third passes). 1 entry:
`docs/working-notes/decisions/classic-esp32-firmware.md`.

## Custom firmware images (all targets)

Scope is not shape: one image per target chip, each a folder under `firmware/targets/`, never a constant in the
shared tooling (rule in `AGENTS.md`); every image is rebuilt, flashed and recorded at each runtime bump, enforced at
release, not at merge; per-target MicroPython/ESP-IDF pins, all at v1.29.0/v5.5.2 to start; merged images at the
target's address (C5 0x2000); the C5 image without PSRAM; `firmware.yml` removed (2026-11-04). A deploy that puts a
library over the image's own copy warns (2026-11-13, not built).
`docs/working-notes/decisions/custom-firmware.md`.

## MCP server

Build an MCP server that talks to the running backend (check, describe, board info, console, node status, and
deploy behind a confirmation in the editor), post-MVP; no checker-only wrapper for launch, since the shell command
already works for the assistants that have a shell. Needs a security design (stdio transport, how it authenticates
to the backend, prompt injection) before it is built (2026-10-23). 1 entry: `docs/working-notes/decisions/mcp-server.md`.

## Editor firmware flashing

Flashing a blank board (no MicroPython, or no runtime) from the editor is the next priority (Mike, 2026-10-24);
the backend runs esptool, images are pinned per board definition with a local-file override, and first slice is
the CYD and Freenove S3. 2026-12-28: a chip with no image gets the same words as on Set up a board (not built).
`docs/working-notes/decisions/editor-firmware-flashing.md`.

## Firmware catalogue

Flashing follows Thonny's shape: the chip family owns the knowledge (tool, esptool chip, start address — in the
processor descriptor), a build is a variant inside a family with versions, a board only points at one
(`variant`), and the catalogue is a hash-pinned file in the repo rather than a server fetch (superseded
2026-11-06: fetched from the docs site, Ed25519-signed by Mike's key, no rollback, bundled copy as fallback; built 2026-11-06); erase-all by default,
and a local file's family read from the image with `esptool image_info` rather than asked. Kept open for a future
manufacturer-supplied repository (apt-style), which is why the loader takes a list of sources (2026-10-25).
Every catalogue link is checked by machine: CI daily and on change, `publish.sh` before upload and after
publishing (2026-11-17).
2 entries: `docs/working-notes/decisions/firmware-catalogue.md`.

## Third-party pinning

Anything fetched from outside the repo is untrusted until it is pinned to an immutable identifier, installed
without its own code running, and covered by a check that fails when it changes; per-source pin inventory,
exceptions and the mechanical-not-vigilant reasoning move here from `AGENTS.md` (2026-10-30, the AGENTS.md
diet). A high advisory with no fix is accepted by name in `editor/audit-accepted.json`, with a reason and a
review-by date; the gate fails again when the date passes or the advisory goes (2026-11-18, picomatch).
2 entries: `docs/working-notes/decisions/third-party-pinning.md`.

## Handoff notes

Handoff/briefing notes lead with the topic, never "next-session-picks"; a brief's environment facts cover every
toolchain the session used. Naming procedure in `AGENTS.md`; the naming-violation and briefing-gap incidents
moved here (2026-10-30, the AGENTS.md diet). 1 entry: `docs/working-notes/decisions/handoff-notes.md`.

## Examples folder

Test flows and example flows are separate things: users copy from `examples/` (shipped at the bundle root), checks
run against `test-flows/`; the layout gate walks both. Re-phase of the shipped-flow split, decided while the
tutorial ladder was being written (2026-11-01). 1 entry:
`docs/working-notes/decisions/examples-folder.md`.

## Modem-sleep setting

A WiFi "Power save" control (on by default, off for an immediate-answer mains board) is a yes and is scoped --
hook in `ts_wifi.ensure_station`, one select on the flow's WiFi config, a major runtime bump -- but parked until a
runtime change touches `ts_wifi` anyway (Mike, 2026-11-01, having hit the idle-board wake on `http in`). 1 entry:
`docs/working-notes/decisions/modem-sleep-setting.md`.

## BLE nodes

BLE flow nodes ship in phases: broadcast first (scan, advertise), then the board as a GATT peripheral (unpaired,
with a documented warning), then central. ESP32 family (C5 included) only for now; Pico W later. Own `ts_ble` on
the raw `bluetooth` module, not `aioble` (2026-11-03). 1 entry: `docs/working-notes/decisions/ble-nodes.md`.

## Remote displays

A remote display (phone/browser as a board's display) follows two principles: everything is a plugin without
opening a supply-chain hole (widget faces are data by default, confined JS the exception), and the board-served
page is the first client, not the only one (transport-neutral spec; BLE and native app stay possible). Remote UIs
are a format AIs write and humans audit, the lesson taken from the 2015 ThingStudio. Screen-size agnostic; editor
QR discovery; own WebSocket code; explicit web-server config node; spike before the MVP call (2026-11-06). 5 entries:
`docs/working-notes/decisions/remote-display.md`.

## Home Assistant

HA entities become nodes (2026-11-12); first built as Extras custom nodes (2026-11-25); then part of core as
TypeScript core packages with `ts_ha` as a built-in library, option B over a built-in bundle folder (2026-11-29);
the Extras bundle kept, frozen (2026-11-29); built as `thingstudio/ha_*` with the spec in `interfaces/home-assistant/`
(D1 confirmed, Mike), runtime 16.0.0, D2 (discovery versions) and D6 (online demo) left open (2026-11-29). 6 entries:
`docs/working-notes/decisions/home-assistant.md`.

## First ten minutes on real boards

Flashing, bootloader entry/exit, install and deploy decide by connection kind from what the hardware reports, never
by board name; one automatic attempt, then one generic human step, then stop (2026-12-08). A failure there is a
dismissable popup, a few short lines, not only a console line (2026-12-08). Recovery advice starts with unplugging,
in every message, and the popup covers every failure on the way to a first flow (2026-12-28, not built). 4 entries:
`docs/working-notes/decisions/first-ten-minutes-boards.md`.

## Radio links and networks

One datagram transport interface with declared properties; session stays the flow's IP network; transports whose
peers aren't ThingStudio boards keep their own nodes; kept until it stops working (2026-12-19). Frames: version,
flags, sender, (boot, sequence) counter, truncated HMAC; authentication always, no encryption on amateur bands or
in phase 1; one sending budget per link, drop and count when over (2026-12-19). The frame is
`interfaces/link-frame/` with vectors; the radio is chosen on the node, not the link config; no power pin on the
LoRa config; the link holds only the shared secret and budget, frames carry the chip ID plus an optional label; the
LoRa config splits into a shared channel and a per-board radio, whose pins can come from the board file (2026-12-19).
14 entries:
`docs/working-notes/decisions/radio-links.md`.

## Backlog and working-note management

A weekly backlog review with no cap; one file for open work, flagged to Mike past a few hundred lines (2026-12-28).
`docs/working-notes/decisions/notes-management.md`. The same day: the MVP is complete (`decisions/launch-scope.md`).
