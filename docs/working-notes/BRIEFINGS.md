# Briefings index

Status: index, 2026-10-31. One line per briefing — the file names its own session; read the "live"
files to re-enter current work. The per-session handoff rules that produce these files live in
`AGENTS.md` ("Handoff/briefing note filenames"). Archive location: `briefings-archive/`.

To pick the next piece of work, start from `BACKLOG.md` (one row per scoped initiative), not this index.

## Live — active handoffs and open threads

- `smaller-initial-context-briefing.md` — 2026-12-28 — cut the docs a session loads or reads before it starts: measure,
  merge the open work, shorten the indexes and decision files, move folder-only rules. Follows the brief below.
- `working-notes-management-briefing.md` — 2026-12-28 — an in-depth look at how the backlog, the context a session
  loads and the working notes are kept: one home per kind of fact, a life cycle, checks a script can make, `AGENTS.md`'s
  size, the claude.ai project's copies. A report for Mike to rule on first.
- `lost-decisions-trawl-briefing.md` — 2026-12-25 — trawl past chats and notes for Mike's decisions that were lost,
  buried, reversed or contradicted; a ledger for Mike to rule on. Prompted by two settled points re-asked that day.
- `runtime-weight-brainstorm-briefing.md` — 2026-12-25 — brainstorm brief: what the runtime and flows cost in RAM, flash
  and complexity, what the ESP8266 spike (`pocs/esp8266-spike/`) cut, five questions, ideas to argue with; also records
  the redeploy leaks found on the way (inject and interrupt nodes fixed; button and encoder nodes open).
- `package-index-loaders-briefing.md` — 2026-12-21 — step 4 of `package-index-scoping.md`: installed add-ons' boards,
  custom nodes, libraries, presets and examples load, and built-in boards load from the install. Not started; the
  current priority.
- `package-index-installer-briefing.md` — 2026-12-21 — step 3: the backend fetches and verifies the Extras index and
  installs, updates and removes an add-on. Done 2026-12-21.
- `radio-links-roadmap-briefing.md` — 2026-12-19 — the plan for radio links and networks: a service model (datagram,
  session, store-and-forward) as the foundation, seven decisions to confirm, phases 0-6 (SMS close-out, LoRa home
  lab, cellular, mesh bridges, amateur, beacon, TTN), phase 1 in detail. Background: `radio-links-and-networks-scoping.md`.
- `tcall-uart-modem-sms-briefing.md` — 2026-12-19 — LILYGO T-Call bring-up: UART as a keyed singleton (board-descriptor
  1.1), the T-Call board, the SIMCom modem config with sms in/out (`ts_modem`), hardware results, what worked in the
  VM. SMS send/receive waits for a SIM; GPRS waits for `radio-links-and-networks-scoping.md`.
- `package-index-publisher-docs-briefing.md` — 2026-12-18 — step 1b of `package-index-scoping.md`: a user-guide
  page for add-on publishers, `thingstudio-compile --spec-versions`, `catalogue_sign.py` for any file, so Extras can
  do step 2 from the guide alone. Written 2026-12-18, uncommitted; Extras' step 2 brief written.
- `package-index-spec-briefing.md` — 2026-12-18 — `interfaces/package-index/` (add-on index and archive format,
  schemas, vectors, schema test), step 1 of `package-index-scoping.md`: seven points decided with Mike, spec written
  and approved.
- `ai-readable-docs-briefing.md` — 2026-12-11 — one docs session from the AI test runs (ChatGPT newcomer test,
  ESP32-CAM agent runs): chat branch in the ai-authoring instructions, "rules that bite" on four pages, BLE byte
  budget worked, per-page Markdown and `llms-authoring.txt`, redirects at old node URLs, a "Stuck?" line. One deploy.
- `first-ten-minutes-fixes-landed-briefing.md` — 2026-12-09 — fixes landed and tested on five boards (all
  connection kinds, both transports): line states by kind, App flash dialog with chip detection, UF2 matching,
  failure popups, addressable LEDs; release 0.17.0. What's still open, and the commands that worked.
- `first-ten-minutes-briefing.md` — 2026-12-08 — newcomer path on real boards, both transports (Web and App):
  map bootloader entry/exit by USB connection kind, act on it generically, fail well in a popup; ts-rig on the
  Mac mini. Supersedes `install-matrix-briefing.md`.
- `count-boards-reached-briefing.md` — 2026-11-30 — count firmware and runtime installs from the web server's
  log (import filter; online build fetches the runtime as a file); no telemetry.
- `landing-page-review-and-feedback-ask-briefing.md` — 2026-11-16 — outside review of thingstudio.net; replace the
  "Testers wanted" ask with a one-line report (copy agreed), say what the chip table means, two small fixes;
  four page suggestions parked for Mike to think about.
- `device-performance-bench-brief.md` — 2026-11-14 — device-performance bench kit and Pico LA written;
  next session runs the kit on the VM with USB passthrough (S3, Pico W, C3), then the ThingStudio flow
  suite and the internal results note.
- `online-editor-demo-build-briefing.md` — 2026-11-08 — build the code-only editor demo for demo.thingstudio.net
  (demo build mode, examples, compile and Python preview, file open/save, request check, release zip, home-lab
  deploy script and server config); plan in `online-editor-demo-scoping.md`.
- `remote-display-spike-briefing.md` — 2026-11-06 — spike to prove remote displays (WebSocket, live page,
  login, input, failsafe, routes, budget) on Pico W / C3 / ESP32 with real phones; results decide MVP or not.
- `remote-display-principles-briefing.md` — 2026-11-06 — 2015 ThingStudio reviewed; remote-display design
  principles P1/P2 decided, lineage recorded; next: the remote-display decision session.
- `ble-nodes-and-c5-bringup-briefing.md` — 2026-11-04 — BLE nodes in three phases (scan/advertise, GATT server +
  UART, central) on `ts_ble`, the ESP32-C5 brought up, package libraries (runtime 15.0.0); phase 3 is PR #10;
  next: custom firmware images for the ESP32-C5 and C3.

- `user-guide-editing-landed-briefing.md` — 2026-11-01 — user guide editing plan phases 0-3 and the discussion #5
  additions landed with a style lint; next: phase 2a (Examples page, CI compile check), the MQTT tutorial, phases 4-7.
- `tutorials-and-examples-landed-briefing.md` — 2026-11-01 — tutorials 1-2 written, reviewed live with Mike
  and reworked on his findings; `examples/` shipped at the bundle root; the D1 R32/board story settled;
  modem-sleep parked with its scope; next: tutorial 3 (MQTT).
- `context-diet-and-tooling-continuation-briefing.md` — 2026-10-30 — Phases A-C landed; tooling now
  installed, Phase D briefing sweep and the tutorial ladder remain.
- `priorities-restage-and-context-diet-briefing.md` — 2026-10-30 — the tester-ready re-stage and
  context-diet plan this recent work executes against.
- `launch-mvp-scope-briefing.md` — 2026-10-05 — launch gates and the headliner flow
  spec; the external-controls flow is still the active launch test.
- `mvp-remaining-work-briefing.md` — 2026-09-27 — the MVP finish line: packaging, custom nodes, the
  first-newcomer test.
- `gui-layout-fill-and-footer-briefing.md` — 2026-10-24 — fill/footer rulings built into
  `outstanding-items/`; the 13.0.0 release-numbering debt is open.
- `multi-output-landed-mikes-questions-triage-briefing.md` — 2026-09-12 — inject-click bug and the
  browser/hardware verification items are still unresolved on record.
- `open-items-continuation-briefing.md` — 2026-10-10 — the prioritised open queue as of that date;
  item-by-item status now lives in `outstanding-items.md`.
- `builtins-as-packages-phase4-briefing.md` — 2026-10-16 — the node-parity run; shared-resource
  facility and remaining ports are open.
- `node-format-parity-briefing.md` — 2026-10-15 — parity roadmap; Phase 2/3 questions ride on the
  context-model answers.
- `node-parity-remaining-nodes-briefing.md` — 2026-10-17 — remaining built-ins converted; the
  variable-node question is held for the context model.
- `node-status-hardware-pass-briefing.md` — 2026-09-11 — NODE_STATUS hardware follow-ups still
  flagged by later sessions.
- `network-package-gaps-briefing.md` — 2026-10-19 — package hooks + network conversions; CLI
  custom-node loading is still open.
- `network-family-parity-complete-briefing.md` — 2026-10-20 — network packages landed; HTTP response
  size decision and CLI hook path open.
- `packaging-install-routes-briefing.md` — 2026-09-26 — install routes and decisions; CI/notarisation
  and fresh-VM passes still pending.
- `classic-esp32-serial-link-briefing.md` — 2026-10-23 — the serial-buffer fix; the v0.4.0 release leg
  hangs off it.
- `context-model-scoping-briefing.md` — 2026-10-17 — the runtime context model, waiting on Mike's six
  answers.
- `tier1-sensors-network-briefing.md` — 2026-08-14 — I2C/SPI sensor nodes never built; still gated.
- `touch-input-briefing.md` — 2026-09-18 — touch family plan; feeds the [LAUNCH] touch item.
- `architecture-review-continuation-briefing.md` — 2026-10-14 — named follow-up review items not yet
  worked through.

## Grandfathered (deprecated `next-session-picks-*` naming, kept as-is)

- `next-session-picks-briefing-2026-09-06.md` — 2026-09-06 — grandfathered.
- `next-session-picks-briefing-2026-09-07.md` — 2026-09-07 — grandfathered.
- `next-session-picks-briefing-2026-09-07b.md` — 2026-09-07 — grandfathered.
- `next-session-picks-briefing-2026-09-07c.md` — 2026-09-07 — grandfathered.
- `next-session-picks-briefing-2026-09-07d-backend-auth.md` — 2026-09-07 — grandfathered.
- `next-session-picks-briefing-2026-09-07e-backend-minimal-build.md` — 2026-09-07 — grandfathered.
- `next-session-picks-briefing-2026-09-07f-persisted-data-protocol.md` — 2026-09-07 — grandfathered.
- `next-session-picks-briefing-2026-09-07g-editor-backend-wiring.md` — 2026-09-07 — grandfathered.
- `next-session-picks-briefing-2026-09-07h-editor-backend-verified.md` — 2026-09-07 — grandfathered.

## Archived — finished or superseded; history value (`briefings-archive/`)

- `adc-encoder-neopixel-briefing.md` — 2026-10-11 — adc/encoder/neopixel nodes, built end-to-end.
- `architecture-review-briefing.md` — 2026-08-15 — first whole-repo review; superseded by its
  continuation.
- `board-definitions-landed-briefing.md` — 2026-09-24 — board/processor definitions built.
- `board-definitions-verified-briefing.md` — 2026-09-24 — same definitions verified on hardware.
- `briefing-2026-09-08-admin-api-client.md` — 2026-09-08 — admin-API client, storage, CORS; shipped.
- `chip-board-definitions-briefing.md` — 2026-09-23 — processor/board JSON definitions, decided and
  built same day.
- `classic-esp32-firmware-briefing.md` — 2026-10-22 — frozen custom image spike and deploy reset
  guidance.
- `classic-esp32-image-hardware-session-briefing.md` — 2026-10-22 — image's first hardware run.
- `config-node-and-palette-implementation-briefing.md` — ~2026-08-18 — config node + palette network
  nodes; superseded by the credential store.
- `connection-status-indicator-briefing.md` — ~2026-09-09 — per-node status dots, shipped.
- `credential-store-implementation-briefing.md` — ~09-25 — credential store committed.
- `cyd-touch-gui-flash-budget-briefing.md` — 2026-09-18 — CYD display/touch/flash planning, legs
  superseded same day.
- `display-spi-color-depth-framebuffer-briefing.md` — 2026-09-18 — GS4-vs-RGB565 scoping, mooted by
  the banded-rendering arc.
- `failure-handling-briefing-2026-09-08.md` — 2026-09-08 — serial write-timeout fix + triage; both
  closed.
- `framebuffer-st7789-display-briefing.md` — ~2026-09-17 — display node scoping and st7789py_mpy.
- `frozen-firmware-spike-briefing.md` — 2026-10-08 — frozen-image spike, closed in-file.
- `gui-button-rework-briefing.md` — 2026-10-09 — button rework, built and tested.
- `gui-cards-cyd-panel-briefing.md` — 2026-10-23 — CYD cards fix, resolved same day.
- `gui-touch-spike-review-and-mvp-briefing.md` — 2026-10-09 — GUI/touch bring-up review; carried
  into successor briefs.
- `http-request-canvas-and-network-followups-briefing.md` — ~2026-09-06 — http_request wiring;
  successors closed the thread.
- `inject-node-briefing.md` — ~2026-09-01 — inject click-to-fire semantics, defined and built.
- `mqtt-hardware-validation-and-network-followups-briefing.md` — 2026-08-21 — superseded at its own
  top the same week.
- `nano-gui-spike-briefing.md` — 2026-10-07 — nano-gui vendor decision made.
- `newcomer-docs-review-briefing.md` — 2026-10-01 — post-newcomer-test docs fixes; superseded by the
  tester-ready milestone.
- `node-board-capability-mapping-briefing.md` — 2026-10-14 — capability mapping phase 1 built.
- `node-descriptor-migration-briefing.md` — 2026-10-14 — descriptor families migrated in the
  unification run.
- `node-descriptor-unification-briefing.md` — 2026-10-14 — canonical descriptor scoping, superseded
  by the format-parity brief.
- `palette-ordering-and-multi-panes-landed-briefing.md` — ~2026-09-13 — palette ordering and
  multi-panes, shipped.
- `protocol-state-machine-merged-briefing.md` — 2026-10-24 — protocol state machine shipped; record
  only.
- `redeploy-cleanup-and-network-fault-detection-briefing.md` — 2026-08-19 — loud errors, sockets,
  WiFi declaration; all resolved.
- `rp2-bringup-interrupt-briefing.md` — 2026-08-17 — RP2 interrupt bring-up succeeded.
- `rp2350-bringup-briefing.md` — 2026-08-18 — Pico 2 bring-up; RAM-floor comparison recorded.
- `tutorial-ladder-authoring-briefing.md` — 2026-10-31 — the ladder's original plan; superseded 2026-11-01
  by the reshaped, reviewed tutorials (see `tutorials-and-examples-landed-briefing.md`).
- `udp-tcp-nodes-implementation-briefing.md` — 2026-08-18 — UDP shipped; TCP deferred past MVP.
- `user-docs-rewrite-briefing.md` — 2026-10-11 — docs rewritten to the style guide.
- `user-docs-style-review-briefing.md` — 2026-10-10 — style review; guide written and adopted.
- `wifi-gate-and-protocol-fix-briefing.md` — 2026-09-14 — wifi_gate + CBOR null fix, built.
- `wifi-mqtt-hardware-pass-briefing.md` — 2026-09-25 — WiFi/MQTT checklist green on runtime 5.0.0.
- `wifi-race-fix-verification-and-network-followups-briefing.md` — 2026-09-05 — superseded next day.
- `wifi-transport-built-briefing.md` — 2026-09-24 — WiFi transport built, hardware-verified.
- `working-notes-consolidation-briefing.md` — 2026-08-19 — the notes consolidation itself.
