# Outstanding items — working-notes backlog

Status: index, restructured 2026-08-22 from the 2026-08-19 consolidated map
(`working-notes-consolidation-briefing.md`). **Last audited 2026-10-30, against `git log` at `1e35dc1`**
(the re-stage sweep: all 86 detail files checked against current code; closures moved to `resolved.md`,
drifted files carry a dated banner).

That pass was a readability one: every bullet whose own text said it was closed, done, settled, built or
superseded moved out to [`outstanding-items/resolved.md`](outstanding-items/resolved.md), the append-only
"Added <date>" sections were folded into their topics, and active items that were sitting under a "fully
resolved" heading were put back where they belong. Tags and priorities were left alone except where an item's
status actually changed. Content was compressed, not deleted: the detail files still hold the full reasoning.

Each item is a 1-2 line pointer; the full reasoning for any item with more than that lives in
`outstanding-items/<slug>.md`. Read this file plus `docs/thingstudio-design-doc.md` to get an accurate picture
of what's open across the whole project without opening every file in `docs/working-notes/`. Closed work and
settled decisions live in [`outstanding-items/resolved.md`](outstanding-items/resolved.md), not here.

Tags: **[P1]**-**[P5]** priority (1 highest), **[POST-MVP]**, **[DEFERRED]**, **[TRACKING]** (a rollup pointer),
**[LAUNCH]** / **[LAUNCH-NICE]** (a launch gate / not a gate -- `decisions/launch-scope.md`), **[TR]** (a
tester-ready gate -- `docs/tester-ready.md`), **[BACKLOG]** (unscheduled idea). `[MVP]` marks an item promoted
into the MVP plan by `road-to-mvp.md`.

History: the 2026-08-19/21 audit compiled this from every file in `docs/working-notes/` against its own
success criteria, `git log` and the design doc. The 2026-09-06 pass re-checked every active item's own status
and moved six already-implemented items to "Resolved". The 2026-09-06 priority pass tagged every active item
[P1]-[P5] (or folded, resolved or deleted it on Mike's call). Where a status could not be confirmed, it was
left open rather than guessed closed.

## Launch MVP (added 2026-10-05)

Product work the launch plan made launch-critical. Order, spec and reasoning: `launch-mvp-scope-briefing.md`;
decisions: `decisions/launch-scope.md`. Marketing-only work (copy, channels, video) lives in the
ThingStudioMarketing repo, not here.

- **[LAUNCH]** **GUI templating system, built properly.** Container/constraint layout (flexbox / X
  Intrinsics), GUI view, `screens` section, unknown/stale value states; widgets limited to label, value,
  button, status. Design: `decisions/gui-layout.md`, `gui-layout-widget-system-scoping.md`.
  **Custom GUI (authoring/styling widgets) is GUI-line work, not node-format work** (2026-10-15): a widget
  manifests in the flow only partially (value in / event out); styling and the eventual drag-and-drop editor
  belong to the GUI subsystem's own editing model. See `node-context-parity-scoping.md` §4(g).
- **[LAUNCH]** **Button rework -- built and hardware-checked 2026-10-09; these are the leftovers.** Open: the
  touch panel's landscape axes, a GUI view for button properties, and GT911/CST820 panel controllers
  (FT6336U/FT6236 is the supported family; `config-types.ts` says so). The rotation control landed as the
  `orientation` config node (display, screen size and touch axes turn together). See `decisions/gui-layout.md`
  and `gui-button-rework-briefing.md`.
- **[LAUNCH]** **`touch_spi` node (classic CYD).** The I2C side (`touch_i2c`, FT6336U first) was built
  2026-10-09; SPI touch for the CYD is still open. `touch-input-briefing.md`.
- **[LAUNCH-NICE]** **Palette: one colour per group.** Recolour every kind in `palette.ts` by group,
  `ebutton`/`eswitch` as "gpio button"/"gpio switch" (`decisions/gui-layout.md`, 2026-10-09). The GUI labels
  have no `gui` prefix and the group is "GUI"; the colours are not done. Retake the annotated editor
  screenshots afterwards.
- **[LAUNCH]** **Trend (moving histogram) widget and `journal` node -- built and hardware-checked
  2026-10-10; these are the leftovers.** Open: memory on the Pico/CYD, a real `series` port type (the
  journal's two outputs are `any`), autoscale. Original rationale: `decisions/gui-layout.md` (2026-10-07),
  `gui-layout-widget-system-scoping.md`.
- **[LAUNCH]** **Memory-gate example flows on the common boards (moved to the end of the queue, 2026-10-10).**
  Besides the headliner (S3, PSRAM), examples that run on RP2040/RP2350 (Pico W, Pico 2 W) and classic ESP32
  (the CYD, no PSRAM), measuring free heap before deploy, after deploy and at steady state. What breaks feeds
  the board memory budget the compiler should check (`decisions/gui-layout.md`, 2026-10-06). Not scoped.
- **[LAUNCH]** **Homebrew tap.** A launch gate (`decisions/launch-scope.md`, 2026-10-05: "Homebrew and Windows on
  real hardware"), and "Homebrew stays in MVP" (`decisions/packaging.md`, 2026-09-30). Needs a
  `mkarliner/homebrew-thingstudio` repo from Mike. Added 2026-12-28 (decision trawl 5.11): it was only in
  `mvp-remaining-work-briefing.md`.
- **[LAUNCH]** **ThingStudio App on Windows, run by a person on real hardware.** The same launch gate. CI installs
  the zip and runs `install.ps1`; no note found of a person doing it: install, start, connect a board, deploy.
  Added 2026-12-28 (decision trawl 5.11).
- **[LAUNCH]** **Newcomer test with a target-group tester** (a maker who knows MicroPython). Re-runs the
  `road-to-mvp.md` acceptance test after the docs restructure.
- **[LAUNCH]** **Headless compile/validate -- built 2026-10-10; the backend move is open.** `editor/src/cli/`,
  `npm run build:cli`, `docs/user-guide/check-a-flow.md`: `checkFlowText` plus `thingstudio-compile`
  (exit 0/1/2, `--json`, `--board`, `--out`, `--strict`). Not covered: credentials (stand-ins), custom node
  packages. Open: the backend move. MCP server decided [POST-MVP] 2026-10-23 (`decisions/mcp-server.md`).
- **[LAUNCH]** **User-facing AI-authoring doc -- built 2026-10-10; these are owed.** `--describe` /
  `--board-info`, a generated node catalog (drift-tested), `ai-authoring.md`, `llms.txt`/`llms-full.txt` via
  an mkdocs hook (untested on mkdocs 1.6; the sandbox has 1.1). Owed: Mike's board runs of
  `test-flows/ai-authoring/`, a round 3 with tasks that have no example, then the copy-into-your-assistant
  block and a skill; the first-run workspace `AGENTS.md` waits for a workspace folder. Scoping:
  `ai-authoring-doc-scoping.md`; rounds: `ai-authoring-test-rounds.md`.
- **[LAUNCH]** **ThingStudio Web: boards over Web Serial, and Set up a board -- live 2026-11-18 (0.13.0).**
  web.thingstudio.net, with Set up a board at /setup; demo.thingstudio.net redirects there. The landing page links
  to it (ThingStudioWeb `browser-first`, merged 2026-11-18). Left: the Pages standby rebuilt from the 0.13.0 zip,
  a new hero video (it shows the old demo banner), and the nRF52
  when it turns up. (Whether the App's Install firmware should open Set up a board: closed 2026-12-28,
  `decisions/editor-firmware-flashing.md`.) Plan and status: `online-editor-webserial-briefing.md`; item:
  `outstanding-items/online-and-offline-editor.md`.
- **[LAUNCH-NICE]** **ThingStudio, capital S, in the editor (found 2026-11-19).** The online build's tab title
  is "Thingstudio editor demo" (`editor/vite.config.ts` ~71: make it "ThingStudio Web"); the page heading
  (`index.html` ~239, "Thingstudio") and about 25 UI strings and tooltips in `editor/src` spell it with a small s.
  The compiler's output header ("generated by the Thingstudio compiler") is matched by
  `tools/demo_request_check.py` and tests: change them together, or leave the header as it is. The old tab title
  shows in the Pi Pico Blink tutorial video (2026-12-01): no re-cut needed, but fix it before the next recording.
- **[LAUNCH-NICE]** **Tutorial videos at web.thingstudio.net/videos/ (from ThingStudioMarketing, 2026-12-01).**
  Live on tsdemo: files in `/srv/thingstudio-demo/videos`, beside `current` so deploys don't touch them, and
  `root /videos/* /srv/thingstudio-demo` added by hand to `/etc/caddy/Caddyfile`. Copy that line into
  `packaging/demo-server/Caddyfile` and note the folder in its README: owned by the deploy user, 755 and 644
  (root's umask gave 600 and a 403). The Pages standby has no `/videos/`. GoatCounter import: one play is several
  range requests, so filter `/videos/` out or count the poster only. First file: `pi-pico-blink-web.mp4` (4:31).
- **[LAUNCH-NICE]** **A "Watch how" link to the Blink tutorial (from ThingStudioMarketing, 2026-12-01).** The
  Pi Pico Blink walkthrough is at `web.thingstudio.net/videos/pi-pico-blink-web.mp4` (poster
  `pi-pico-blink-poster.jpg`). Candidates: by the Blink example in ThingStudio Web, the Help menu, and the docs'
  first Blink page (a `<video preload="none">`, so nothing loads until play). Same origin, so the CSP allows
  it in the editor. Where it goes is Mike's call; not designed here.
- **[LAUNCH-NICE]** **GoatCounter import from the web server's log.** The log has no IP addresses (live
  2026-11-18). Check what `goatcounter import -format caddy` does with no IP: it may lose unique-visitor counts.
  The marketing copy doesn't depend on it (it says "no user tracking", not "no IP addresses").
- **[LAUNCH-NICE]** **Count boards reached, from the server log (from ThingStudioMarketing, 2026-11-30).** Today
  the web counts stop at "editor started" (`mpy-cross.wasm` loads on start) and "past the Blink examples"
  (`micropython-wasi.wasm`, the compile-hook interpreter; there is no simulator). Nothing shows a flow reaching a
  board. The code half was built 2026-11-30: Install runtime fetches `/runtime/runtime-sources.json`
  (`vite.config.ts`, `editor/src/install/runtime.ts`). Left, on the server, and not recorded as done: add
  `/firmware/*` and `/runtime/runtime-sources.json` to the GoatCounter import filter, and check it counts 304s, or
  repeat installs vanish. Mike, 2026-11-30: a fetch the page needs is not telemetry; one made only to be counted
  would be.
  Marketing context: ThingStudioMarketing `marketing-plan.md` section 11.
- **[LAUNCH-NICE]** **Docs site: no third-party requests (Mike, 2026-11-08: "squeaky clean").** Fonts are
  already off (`font: false`). Left: Material calls `api.github.com` on page load to show the repo's stars and
  latest release, because `repo_url` is set. Fix by overriding the `source` partial (keep the plain link, drop
  the facts), or by moving the GitHub link out of `repo_url`. Then check a built page in a browser: only
  own-origin requests and GoatCounter. The landing page was cleaned the same day (self-hosted fonts, signup form
  on click).
- **[LAUNCH-NICE]** **Hardware report issue form and credits (proposed 2026-11-08, marketing).** An issue form,
  `.github/ISSUE_TEMPLATE/hardware-report.yml`, labelled `hardware-report`; `supported-hardware.md` links to it
  and credits reporters under each table ("Reports from: @name"). Draft form and reasons: ThingStudioMarketing
  `drafts/community/hardware-reports.md`.
- **[LAUNCH-NICE]** **Custom node quick start: wrap an existing MicroPython driver (proposed 2026-11-08,
  marketing).** `custom-nodes.md` is a full reference (514 lines); there's no short path. A page that takes one
  real driver from micropython-lib or a vendor, and makes it a node in a few steps, answers "does it support my
  sensor?" with "you can add it". Linked from the top of `custom-nodes.md` and from `supported-hardware.md`. No
  time claim until someone new has been timed doing it.
- **[LAUNCH-NICE]** **Landing page and README rewrite: technical side.** Content comes from the
  ThingStudioMarketing repo; hosting, GoatCounter on the page, and a docs/README note saying GoatCounter is
  used and what it counts.
- **[LAUNCH-NICE]** **Contributor files and a way in (from ThingStudioMarketing, 2026-12-01) -- done 2026-12-01.**
  `CONTRIBUTING.md` (review pace: first reply within a couple of days, a week at most), `CODE_OF_CONDUCT.md`
  (Contributor Covenant 2.1, contact info@thingstudio.net) and `SECURITY.md` (GitHub private vulnerability
  reporting, now enabled, plus email), linked from the README's first screen. `good first issue` on #29-#33.
  Discussions: "First Impressions" (General) and "What are you building?" (#34, Show and tell) pinned. The
  landing page's "Get involved" section can link here now. Open: once the hardware report form lands, point
  CONTRIBUTING's hardware-evidence step at it.
- **[LAUNCH-NICE]** **Pull requests from maintainers only, for now (Mike, 2026-12-01, from ThingStudioMarketing)
  -- done 2026-12-01.** Reason: a flood of AI-generated pull requests no human has reviewed. `CONTRIBUTING.md` now
  says raise an issue and a maintainer makes the change; the `good first issue` line is gone from it, and the
  landing page asks for issues and Discussions posts. Open: whether the `good first issue` labels on #29-#33 stay,
  and optionally a workflow that closes outside pull requests with a pointer to issues.
- **[LAUNCH-NICE]** **Speaker/tone node.** The other two in this group shipped: `neopixel` (WS2812) and the
  `adc` node were built and hardware-tested 2026-10-12.
- **[BACKLOG]** **A state machine node, or an equivalent (Mike, 2026-11-17).** Raised by Massimo Banzi (Arduino
  co-founder) on the Show HN (news.ycombinator.com/item?id=50452230): state machine design is central to how he
  teaches, and visual tools rarely support it. Mike's view: in Arduino, a state machine is the main way out of a
  growing `loop()`, which flows already avoid by responding to events; but named states with transitions (modes,
  sequences, debounced protocols) are still awkward to wire from `change`/`function` nodes today. Node-RED has
  contributed state-machine nodes to compare against. Open: one node holding states and transitions as
  properties, or a pattern plus docs; how state shows in the editor and on the console. From marketing, not designed
  here.

## Boards / definitions

- **[TR]** **[P3]** **ESP32-S3 build labels didn't say which PSRAM they fit -- new item, 2026-11-09, labels fixed.**
  A tester (Discussions #19) with a 2 MB-PSRAM EdgeS3 saw "with 8 MB octal PSRAM" and "generic, no PSRAM" and
  couldn't tell which applied; the right one was generic, which finds quad PSRAM at startup. Labels in
  `firmware/builds.json` now name the PSRAM kind, and the FAQ entry is rewritten to say quad vs octal (it used to
  say the generic build leaves PSRAM off, which is only true of octal boards). Left: confirm on a quad-PSRAM S3
  that the console shows the PSRAM after flashing generic, and check whether the ESP32-S2 generic label
  ("no PSRAM") has the same problem.


- **[BACKLOG]** **Manufacturer-supplied catalogue repositories (apt-style) -- Mike's idea, 2026-10-25.** A
  URL that adds board definitions, builds and versions beside the built-in catalogue, so a vendor does not need a
  Thingstudio release. The loader already takes a list of sources. The design cost is trust: a source's builds are
  bytes written to the user's flash, so they need a hash inside the source and an explicit acceptance.
  ([detail](outstanding-items/firmware-catalogue-repositories.md))
- **[TR]** **[P2]** **ESP32-C6 (and H2, P4...) detected as a classic ESP32 -- bug, 2026-09-30; fix ruled 2026-12-25.**
  `target.ts` matches the processor by substring and `processors/esp32.json` matches "ESP32", so a board reporting
  "... with ESP32C6" silently gets the classic ESP32's pin checks and native arch (`xtensawin`; the C6 is RISC-V).
  Mike agreed: a variant with no processor file resolves to no processor. Change the `match` rule in the
  board-descriptor spec (allowed) with the code, and check "ESP32-S2FN4R2" and "ESP32-D0WD" still resolve.
  `native-arch.ts` and `device_cli.py` give `rv32imc` for the C2, H2 and P4 since 2026-12-28, but the editor's Auto
  asks the matched processor first, so it still says `xtensawin` for them until this `match` fix.
  Then delete the C2/C6/H2/P4 line under "Deploy fails with an architecture" in `debugging.md`. The message can't be
  "pick your board", since the menu has no C6: name the chip, say its pins aren't checked, and link to **Adding a
  processor** in `boards.md`. A board that reports its chip already has MicroPython, so "install MicroPython yourself"
  belongs in Install firmware, which says it. Rule: `decisions/chip-board-definitions.md`. With it (Mike, 2026-12-28):
  the App's Install firmware, finding a chip with no image, says what Set up a board says (get the image from
  micropython.org/download, write it with Espressif's own tools), not "write it with Advanced…", whose family list
  has no such chip. Rule: `decisions/editor-firmware-flashing.md`.
- **First-ten-minutes messages: unplug first, and a popup for every failure -- ruled 2026-12-28 (Mike).** Rules:
  `decisions/first-ten-minutes-boards.md`. Tested 2026-12-28 by calling the functions and in headless Chrome, not on
  a board.
  - Unplug and plug back in first, then reset or BOOT, in: `install/catalogue.ts` `connectFailureLine` (its last
    line); `firmware_flash.py` `detect_chip`'s last advice; `board-diagnosis.ts`, the `silent`, `micropython`,
    `esp_rom` and `runtime` install advice and the `silent` and `esp_rom` no-reply advice; `firmware-dialog.ts`
    `choiceProblem`'s no-port line; `main.ts` `refreshFirmwareTargets`' "None found"; `install/runtime.ts`'s
    bootloader-port line. Docs: `in-your-browser.md` ("An ESP32 doesn't answer on Connect", "Install runtime says
    Waiting"), `debugging.md` (the "Board won't connect" table, and the first row of the Install firmware table).
  - A popup, not only a status line, on Set up a board (`install/main.ts`): a chip with no image, a failed or
    mismatched image download (`fetchImage`, both for Write it and for the UF2 download). In the App
    (`main.ts` `flConnect`): a chip with no image.
- **Warn when a deploy puts a library over a ThingStudio image's own copy -- before the next release (Mike, 2026-11-13
  and 2026-12-25).** `threadsafe_event` changed on 2026-12-25 (`7fc341d4`) and no longer matches the published 16.0.0
  images, so the next editor will send it into `/lib` on every image board whose flow has an `inject` or `interrupt`.
  The release gate checks the runtime version, not the libraries, so it won't notice. To do: bring
  `frozenDependencies` (spec, vectors, board, editor, CLI) from `origin/remote-display-spike` (`454ef216` and its
  follow-up; its `hello-frozen-dependencies-briefing.md` lists every file), without the rest of that branch; pick the
  runtime number from `main`, not the branch's 16.1.0; rebuild, bench and record the three images. Rule:
  `decisions/custom-firmware.md`.
- **[P3]** **Board header data for the LOLIN S2 Mini and the CYD -- new item, 2026-09-30.** The Pins… page
  shows physical pins from a board's `header` (Pico family done). The S2 Mini's maker prints labels but no pin
  numbers, so it needs a position scheme agreed first; the CYD's P1/P3/CN1 connectors vary between units. Only
  add either from a source checked against a real board: a wrong header is worse than none.
- **[P5]** **RP2350 (Pico 2 / Pico 2 W) bring-up -- in progress, wiring deferred.** Follow-up to the RP2040
  bring-up. Plain Pico 2 (non-W) confirmed 2026-09-06: MicroPython flash, runtime deploy, boot-to-HELLO. The
  functional interrupt-flow pass and the memcheck RAM comparison against RP2040's ~209 KB free are deferred
  until Mike has the button wired. ([detail](outstanding-items/rp2350-bringup.md))
- **Processor/board definitions: follow-ups.** The flow file doesn't record its board; the Board
  menu choice isn't remembered across reloads; CYD touch/SD/LED pins unverified; CYD on SPI bus 1 at >27 MHz
  untested. `outstanding-items/processor-board-definitions-followups.md`.
- **[DEFERRED]** **Plain Pico still shows WiFi entries in the port menu** (Mike, 2026-09-25, "not that fussed").
  A board with no WiFi hardware shouldn't be offered WiFi options. Not investigated.

## Network / config nodes

- **[P3]** **BLE nodes -- phase 1 done 2026-11-03, phase 2 built.** Phase 1 (`ble scan`, `ble advertise`, on
  `ts_ble`) checked on the ESP32-C5-340X: scan into debug, advertise read by nRF Connect; PR #6. Phase 2 (GATT
  peripheral: `ble characteristic in/out`, `ble uart in/out`, the `ble` config) built on branch `ble-phase-2` and
  tested off-board (pymock, MicroPython 1.29.0 unix port), then on the C5 (counter characteristic and UART echo
  with nRF Connect); merged via #9. Phase 3 (central: `ble peer`, `ble read/write/notify`) built 2026-11-04 on
  `ble-phase-3`, tested off-board; next: the two-board test (`test-flows/ble-peer-counter.flow.json` on a second
  board, `ble-central-c5.flow.json` on the C5), then its PR. `ble-nodes-scoping.md`, `decisions/ble-nodes.md`.

- **Board forgets its WiFi-transport password on a power cycle -- new bug, 2026-09-27 (Mike, Pico W).**
  Password set over USB, WiFi worked; after replugging the board reported no password set. **Not reproduced
  2026-09-30** and code review found no path that loses `/_board.json`. If it comes back: read `/_board.json`
  (and `os.listdir('/')`) before and after a power cycle, and keep the first console lines after reconnecting.
- **[P4]** **Suspected `mqtt_publish`/`mqtt_subscribe` publish-after-subscribe-confirmed ordering race at flow
  boot -- likely (co-)cause of a silent-failure hardware test, 2026-09-02, unconfirmed.** Targeted fix + retest
  still owed. ([detail](outstanding-items/mqtt-pubsub-boot-race.md))
- **[P4]** **MQTTS (MQTT over TLS) -- not built, deferred on Mike's explicit call (2026-08-21).** Vendored
  `mqtt_as`'s `config` already has unused `ssl`/`ssl_params` keys; a config's `properties` is a plain JSON
  blob, so deferring is not a one-way door. Nothing reserved. ([detail](outstanding-items/mqtts-tls-deferred.md))
- **[POST-MVP]** **TCP send / TCP listen-receive -- never built; deferred past MVP (Mike, 2026-09-26).** Only
  UDP send/receive landed. TCP send needs a lazy-expiry connection cache; TCP listen-receive needs a
  callback-to-coroutine bridge. `mvp-feature-priorities.md` Tier 1 item 5 point 3.
  ([detail](outstanding-items/tcp-send-listen-receive.md))
- **[P3]** **I2C/SPI sensor nodes -- BME280/BMP280 built 2026-09-26** (on Pico hardware; TCS34725/MPU-9250 go
  through the generic `i2c` node until a tutorial needs a dedicated one). Open: the stuck-I2C-device
  fault-handling question Mike flagged 2026-08-16, and the I2C/SPI slave-mode witness-rig gate.
  ([detail](outstanding-items/i2c-spi-sensor-nodes.md))
- **`http_request` response size -- decision needed, found 2026-10-19.** The whole body is read into one
  allocation, so a 56 KB page on an ESP32-C3 failed with `MemoryError allocating 56722 bytes` while a 48-byte
  page worked. Smallest fix is a clear "response body doesn't fit" error; whether to add a size limit (or
  stream) is the open decision. ([detail](outstanding-items/http-response-size-limit.md))
- **[POST-MVP]** **File an upstream issue for the `mqtt_as` WiFi-reconnect race -- undecided, Mike's call.** A
  real bug against current `master`, but the same class of fix has been raised before (#59, #61, #57) without
  landing -- which is why Thingstudio fixed it locally. ([detail](outstanding-items/mqtt-upstream-issue-decision.md))
- **[P3]** **Filter / event-compression node -- built 2026-09-26, off-device tests only.** Owed: a real-hardware
  pass. `filter-node-spec.md`; reuses `timer.ts`'s per-instance state pattern.
  ([detail](outstanding-items/filter-event-compression-node.md))
- **[P4]** **`interrupt` node has no way to enable an internal pull resistor -- new item, 2026-09-17.**
  `eswitch`/`ebutton` have a `pull` (none/up/down) property; `interrupt` has the identical "no internal pull,
  wire an external one" limitation. Same shape of fix: a `pull` property threaded into
  `machine.Pin(pin, machine.Pin.IN, ...)`. ([detail](decisions/node-authoring.md))
- **[POST-MVP]** **Preset dropdown for known-working `display_spi` panel configs -- new item, 2026-09-18.**
  Unblocked: the `colorOrder`/`invertColors`/`dataLatchOrder`/`rotation` properties exist. The picklist (named
  presets plus manual entry for an unlisted panel) is still not built.
- **[POST-MVP]** **Threading / multicore support, possibly an Exec node -- new item, 2026-09-08.** Not scoped.
- **[DEFERRED]** **Continuous WiFi board discovery** (Mike, 2026-09-25). Backend re-probes every ~5 s while an
  editor is open and not connected over WiFi; keeps a last-seen table keyed by hostname, drops a board after
  ~3 missed rounds, pushes changes; follows IP changes, enables "last seen" help. No board-side change, no
  runtime bump. Today discovery runs only on ⟳ ports / page load (`tcp_relay.discover()`).
- **[DEFERRED]** **ESP32-C3 slow, lossy pings over WiFi** (2-324 ms, ~33% loss; Pico W 2-25 ms, none). Probably
  the C3's default modem sleep; not confirmed (`w.config(pm=w.PM_NONE)` then ping). Mike, 2026-09-25: defer
  unless it causes other problems. A fix would switch power saving off during a WiFi session only. **More
  evidence, 2026-11-01 (Mike + a curl run from this session): a classic ESP32 (Wemos D1 R32) answering `http in`
  toggles took 0.16-1.2 s per request over WiFi+VPN, collapsing to a steady 0.15-0.20 s once the radio was warm
  -- the wake, on the D0WD too, and it is now what a user sees.** Documented rather than fixed: the FAQ entry
  "Why do http in requests take a second to answer?"; the fix, if ever taken, stays the same PM_NONE shape.
  The setting itself is decided and parked with its scope:
  `working-notes/decisions/modem-sleep-setting.md`.

## Hardware / rig

- **[P2]** **`neopixel` red and green may be swapped on a GRB strip.** The node's Python reorders each colour
  for the `order` setting (`(g, r, b)` for GRB), but MicroPython's `NeoPixel` already writes GRB itself
  (`ORDER = (1, 0, 2, 3)`), so the default `GRB` would put red on green and `RGB` would look right. Hardware check:
  send `0xff0000` to a WS2812 strip with `order` GRB and note the colour. If it shows green, pass `(r, g, b[, w])`
  for every order and let `bpp`/the driver's `ORDER` do the rest, or set `ORDER` per order. Found 2026-11-04
  (user-guide Phase 5, batch 4a); Mike to check later.
- **[P3]** **Hardware-check `adc` absolute mode's once-per-crossing change** (2026-11-04). It used to send on
  every poll while the reading stayed on the sense side; it now waits for the reading to cross back before arming
  again. Covered off-device by `node-adc.test.ts` against a CPython AADC stand-in; check a potentiometer on a
  board, with and without **poll (ms)**.

- **[P3]** **Does the headless CLI open its serial port more than once per run?** This rig's CH340 takes one
  open per replug (`learnings/hardware-bringup-hil-rig.md`), and the commands that kept wedging were the ones
  that open more than once: `runtime install` opens a `DutLink` to send `STOP_TO_PROMPT`, closes it, lets
  `deploy_runtime.py` open the port, then runs `mpremote connect ... reset` for a third open. `flow deploy`
  itself opens once (counted 2026-10-26), so it is not the culprit -- check `runtime install` and any scripted
  install-then-deploy pass first. Fold the opens into one where possible; a hardware session that gets a
  reliable CLI out of it is worth more than another replug. Found 2026-10-26 while fixing the inventory skip
  (`788fde7`).
- **[P3]** **LSM6DS3TR-C interrupt-example node -- needs a real-hardware pass, 2026-10-15.** The example
  package `st/lsm6ds3_int` (`backend/.../example_nodes/`) proves a custom node can be a hardware-interrupt
  source (`eventSource` + `ThreadSafeEvent` + `Pin.irq`). Its data-ready path is well-trodden; its wake /
  single-tap / double-tap / free-fall register settings want confirming on a XIAO nRF52840 Sense (INT1 =
  pin 11). Iterate the register map here if a mode misfires.
- **`ntp` node (replaces `clock`) -- built 2026-10-14, owes a hardware check.** Sync, summer time,
  the headliner's clock page, and a flow with only `ntp` joining WiFi. `clock` is removed; seven-segment
  stays a gui label font. ([detail](outstanding-items/ntp-node-replaces-clock.md))
- **[P2]** **Lazy loading, for RAM on small boards -- both parts done 2026-09-25 (runtime 5.1.0), not yet seen
  on hardware.** Context: an ESP32-C3 couldn't join WiFi from an MQTT flow, most likely memory
  (`learnings/micropython-device-runtime.md`, 2026-09-25); installs are now precompiled. Part 1: runtime
  modules imported only when needed (`wifi_provision`, `board_settings`, `net_transport` at every boot).
  Part 2: node libraries pushed with the flow, not at install. Also: report free ESP-IDF heap in HELLO next
  to `freeRamBytes`, and a C3 memory check (MQTT + display) on the hardware checklist. **Mike's call
  2026-09-25:** watch memory as the remaining MVP nodes go in, build lazy loading further only if needed;
  otherwise post-MVP.
- **[P5]** **CBOR-over-JSON (§13) -- the original revisit trigger has technically passed.** No explicit revisit
  of the size trade-off has happened since. Mike, 2026-09-06: review last, once everything else MVP-scoped is
  complete. ([detail](outstanding-items/cbor-over-json-revisit.md))

## Redeploy / runtime

- **[P3]** **The runtime-build warning fires for a flow-library-only change -- new item, 2026-12-19.** The build
  id hashes all of `device-runtime/src`, including `vendor/`, so adding or changing a flow dependency (`ts_modem`)
  makes a connected board's build "differ" and the console says to reinstall the runtime, though libraries go to
  the board on deploy. Leave `vendor/` out of the hash (`test-flows/deploy_runtime.py`, the editor's baked SHA).
- **[TR]** **[P1]** **The runtime toggles GPIO 10 on every user's board -- new item, 2026-11-09.** `listener.py`'s
  `_heartbeat()` drives `_HEARTBEAT_PIN = 10` every 200 ms from boot, unconditionally, for the HIL witness rig's
  `HEARTBEAT_WATCH` (`test/hil/pin-map.md`; added in `e80f937f`, 2026-08-13). On a user's board it fights any flow
  that uses GPIO 10, pulses whatever is wired there, and on a classic ESP32 GPIO 10 is one of the pins the processor
  definition marks reserved for flash ("Using them crashes the board"); on an nRF52840 it is an NFC pin. Found by the
  first Discussions tester (#19, EdgeS3 on Linux Mint), who couldn't stop "a blinky on IO10" by changing the flow.
  **Fixed in runtime 15.1.0 (2026-11-09):** the heartbeat runs only when `/hil_heartbeat` exists on the board, and toggles the pin number written in it (no built-in pin, 2026-11-10);
  `test/hil/README.md` setup step 4 writes it; editor target 15.1.0; FAQ entry says to reinstall the runtime. Left:
  (1) re-run `run_fault_isolation_checks.py` on the rig with the marker to confirm `HEARTBEAT_WATCH` still passes;
  (2) the Thingstudio custom images (classic ESP32, C3, C5) freeze the listener, so their users keep the toggle
  until the images are rebuilt and republished; (3) check the editor offers the reinstall to a 15.0.0 board.

- **[P1]** **Rebuild, test, sign and publish every custom image with runtime 16.0.0, before that release ships --
  new item, 2026-11-29.** 16.0.0's major bump makes `decideDeploy` refuse every board still on 15.x, and a custom
  image cannot get out of it: on one, the runtime installer writes only `main.py`, so the frozen 15.x listener stays
  and the refusal repeats. The boards that hit this are the C3, C5 and classic ESP32 users the Home Assistant page
  and the custom-firmware page tell to flash that image. The advice the refusal gives -- `Click "Tools → Install
  runtime…" to update the board's runtime, then Connect again.` -- is simply wrong for them (that wording predates
  this branch; what is new is that a release would land every one of those boards on it). Finish the bump when CI has
  built the images: `firmware/bench.py`, then `firmware/bench.py --catalogue vX.Y.Z`, tag, `firmware/publish.sh`
  (`firmware/README.md`, "At every runtime bump").
  **2026-11-30:** the 16.0.0 images are benched and recorded in `tested.json` for all three targets (classic ESP32
  and C3 from CI at `02d11a4`; the C5 took several tries, see the next item), and the catalogue step is done. Still
  to do: push, tag (`v0.16.0` assumed), `firmware/publish.sh v0.16.0`, then `--publish`. The catalogue URLs answer
  404 until the release is published, so do not leave a gap between the push and `--publish`.

- **[P3]** **`firmware/bench.py` on the ESP32-C5-340X: a good flash looks like a failed one -- new item,
  2026-11-30.** The CH340E cannot reset the board, so after a good flash it stays in the ROM bootloader and
  `install.sh` dies with "image written, but the board is still in its bootloader". `bench.py` then prints the
  target's `flashing` hint (hold BOOT, press RESET), which is the wrong advice for this case and put the board back in
  the bootloader; and its `m` ("main.py only") option copies `main.py` before asking for the unplug/replug that
  `bench.json` says this board needs. What works by hand: unplug and replug without BOOT, wait ten seconds, then
  choose `m`. A patch is drafted (`install.sh` exits 3 for "image written, no restart"; `bench.py` keys off that,
  shows no flashing hint and asks for the replug before and after the copy); it has been syntax-checked only, never
  run on a board, and was handed to Mike on 2026-11-30 -- confirm whether it was applied. Related trap: running
  `firmware/bench.py --images-from firmware/out` flashes whatever is newest in `firmware/out/<target>/`, which here
  was the 15.2.0 C5 image, so the bench stopped at "HELLO says runtime 15.2.0, expected 16.0.0". Without
  `--images-from` it fetches CI's image for the current HEAD (clean tree needed).

- **[P1]** **WiFi deploy chicken-and-egg: the board should own the network, not the flow (Mike, 2026-11-13 and
  2026-12-25).** Today a flow that fails, or has no WiFi, can leave a board off the network with USB the only way
  back. Direction decided, not built; needs a design session, and comes before restart on deploy.
  ([detail](outstanding-items/wifi-deploy-chicken-and-egg.md))
- **Don't start a failed flow again at boot (ruled by Mike, 2026-12-25; priority not set).** The board should only start
  a flow at boot if it has started successfully once. Today `listener.py` saves the new flow before starting it and
  leaves it there if the start fails, so every boot tries it again. `user-guide/flow-lifecycle.md` ("nothing runs until
  you deploy again") is wrong until this is built. Rule: `decisions/board-recovery-and-commands.md`.
- **[NOTE]** **Three quick resets put a healthy board in safe mode until the next deploy.** Mike, 2026-12-25: "wait
  until the actual requirement reveals itself, keeps as a note". Don't build until a real case turns up.
- **[NOTE]** **A reset node, so a flow can restart its board** (Mike's proposal, 2026-09-05; never built). Same ruling,
  2026-12-25: wait for a real need. Background: `outstanding-items/reset-before-deploy.md`.
- **Two `interrupt` or two `neopixel` nodes on one pin must share one driver (ruled by Mike, 2026-12-25; priority not
  set).** Both compile, but with two `interrupt` nodes the first never sends (the second replaces its pin handler), and
  two `neopixel` nodes each keep their own copy of the strip, so each wipes what the other drew. Build the driver
  through `runtime.shared()`, as `eswitch` does, and test that both nodes work, not only that the flow compiles. Seen
  on mock hardware, not a board. Rule: `decisions/hardware-singletons.md`.
- **[NOTE]** **Hardware clashes that aren't caught** (SPI mode; a custom node's own pin against PWM, ADC or a bus).
  Mike, 2026-12-25: leave it until there are real issues in the field. List: `decisions/hardware-singletons.md`.
- **Deploy sequence: stop the flow before sending, and restart the board on every deploy (ruled by Mike, 2026-12-25;
  priority not set).** The restart comes after board-owned WiFi, above. Needs protocol changes (his permission), and
  the protocol SPEC §7.3 and `user-guide/flow-lifecycle.md` rewritten in the same change. Rules and open points:
  `decisions/deploy-sequence.md`. ([detail](outstanding-items/reset-before-deploy.md))
- **[POST-MVP]** **WLAN interface state isn't torn down on redeploy -- stray native WiFi driver noise can
  outlive the flow that started it.** Confirmed 2026-09-04; a power cycle fixes it. Unconditional teardown
  would defeat `wifiSetupStatement()`'s "stay connected across a quick redeploy"; needs Mike's sign-off on the
  conditional version. **2026-09-06, Mike's call: deferred past MVP** -- likely accepted and documented as a
  troubleshooting note instead. ([detail](outstanding-items/wlan-state-not-torn-down-on-redeploy.md))
- **[P4]** **Flow dependencies (per-flow library push) -- built 2026-10-07 on the `flow-dependencies` branch
  (runtime 7.0.0), tested off-device, then confirmed on hardware the same day** (Pico W: MQTT then library
  removal; CYD/ESP32 upgraded from 6.0.0, old root copies gone, MQTT flow). Open: a display flow.
  `decisions/flow-dependencies.md`. This is the answer to the old `deploy_runtime.py` `VENDOR_FILES` scaling
  concern (a display driver is only pushed to a board whose flow uses one).
- **[POST-MVP]** **OTA-capable partition table on the ESP32 build -- still not done.** Build-config only, a
  one-way door (every early field device would need a manual reflash later). **Mike, 2026-09-06: deferred past
  MVP anyway** -- no field devices exist yet and only a handful are expected, so the reflash cost is cheap.
  A deliberate, informed override of `AGENTS.md`'s premature-optimization corollary, not an oversight.
  ([detail](outstanding-items/ota-partition-table.md))
- **[POST-MVP]** **Flash-backed runtime-state persistence (a calibration constant surviving redeploy) -- not
  built.** Node/runtime state, node-ID keyed; distinct from the pre-MVP application settings store (now built)
  and from the flow's own bytecode surviving power loss (built 2026-09-05). Deferred past MVP: real design
  thinking needed. ([detail](outstanding-items/tier2-live-streaming-persistence.md))
- **[POST-MVP]** **Stateful nodes / cross-message synchronization (Node-RED-style `join`) -- not started, not
  scoped.** Mike's condition for deferring: only OK while context get/set is interrupt-safe. Checked: the
  hard-IRQ handler only signals a `ThreadSafeEvent`; every real decision runs in the coroutine, so the
  architecture satisfies it by construction. Confirm on hardware once picked up.
  ([detail](outstanding-items/stateful-nodes-join.md))
- **[POST-MVP]** **Dedicated router/switch node -- deferred 2026-09-14 (Mike's call).** The general
  multi-output mechanism landed 2026-09-12 and the pass-or-drop WiFi status gate is built; a `function` node's
  multiple outputs plus an in-code switch already cover the routing need.
  ([detail](outstanding-items/connection-state-gate-router-nodes.md))
- **[P5]** **Tier 1 "kitchen sink" gate -- not run.** One combined flow wiring every v1 node type together,
  soak-run for an extended period. Needs the rest of Tier 1 to mean anything.
  ([detail](outstanding-items/tier1-kitchen-sink-gate.md))
- **[POST-MVP]** **Store the flow definition on the device itself, not just the host file system -- raised
  2026-10-22, not scoped.** A flow's `.flow.json` optionally kept next to the compiled flow, so connecting
  loads the current flow. `HELLO` already reports `currentFlowName`/`currentFlowDeployId`; reading the JSON
  back needs a request/response pair, a device-side store and an editor path for missing custom nodes. Safe to
  store: `flow.configs` holds `credentialName`, never a secret.
- **Protocol: replies carry no request id -- new item, 2026-10-24** (audit finding 5). SPEC §7 now states that one editor at a time is
  assumed. Fixing it (request ids, or the board refusing a second transfer source mid-deploy) changes the
  interface: Mike's call.
- **Protocol: the backend leg isn't specified -- new item, 2026-10-24** (audit finding 8): the WebSocket JSON control messages and the
  `TSAUTH1` handshake live only in code comments; `interfaces/protocol/SEQUENCES.md` §1-2 draw them as they are.
- **Device-runtime exchange vectors aren't in CI -- new item, 2026-10-24.** Same gap as the rest of the device suite
  (`outstanding-items/enforce-interface-conformance-in-ci.md`). `device-runtime/test/test_exchanges.py` needs
  the MicroPython unix port and `mpy-cross`.
- **[P3]** **Version history lives in two long code comments -- new item, 2026-10-25** (raised by the protocol
  merge session). `_RUNTIME_VERSION` in `listener.py` is a 4,888-character line and `EDITOR_TARGET_VERSION` in
  `main.ts` 2,537, hand-mirrored. Move the history to a `CHANGELOG` and leave the numbers plus a pointer, then
  decide whether a drift test is still worth having.
  ([detail](outstanding-items/protocol-state-machine-followups.md))
- **[P3]** **`deps._RESERVED` and `runtime_manifest.CORE_FILES` are hand-kept and never compared -- new item,
  2026-10-25.** A new core file added to one and not the other shows up as a library push deleting a file the
  board needs. A test that the two agree, or derive one from the other.
  ([detail](outstanding-items/protocol-state-machine-followups.md))
- **[P4]** **`main.ts` (3,333 lines) and `listener.py` (1,295) -- the next `editor.*` machines, new item,
  2026-10-25.** Board settings, restart, exec and connect still use ad-hoc `waitForMessage` waits; the transfer
  path's treatment is the model. Not scoped.
  ([detail](outstanding-items/protocol-state-machine-followups.md))
- **[P4]** **A library `Stream` survives an abandoned transfer until the board restarts -- new item, 2026-10-25.**
  Bounded, so it is a leak rather than growth. Any fix is a named state or documented behaviour, not a silent
  sweep. ([detail](outstanding-items/protocol-state-machine-followups.md))

## UI / editor

- **[P2]** **No way to delete a config node or a saved credential from the editor -- new item, 2026-12-19 (Mike).**
  Asked after a test flow came with a made-up link name: "how do I delete links? especially if I (or you) have made
  a mistake". Today a config stays in the flow file once made, used or not (`buildFlowFile` keeps every config;
  `ConfigRefField.vue` notes "no delete UI exists yet"), and a saved credential can only be deleted as a file under
  `~/.thingstudio/credentials/` (the admin API's DELETE route and `deleteCredential()` exist, unused). Wanted: delete
  in the ✎ panel for both, refusing a config still in use (naming the nodes) and saying which flows name a credential
  before deleting it; and dropping unused configs on save, or offering to. `thingstudio-folder.md` says how to do it
  by hand meanwhile.

- **[P2]** **The firmware dialog offers the octal-PSRAM image first to an ESP32-S3 with no PSRAM -- new item,
  2026-12-19 (Mike).** Seen on a Heltec V3 (ESP32-S3FN8: 8 MB embedded flash, no PSRAM). Cause: the default is
  the first build in catalogue order (`imageChoices` in `editor/src/app/firmware-dialog.ts`, `buildsForFamily` in
  `install/catalogue.ts`), and `esp32-s3-spiram-oct` comes before `esp32-s3-generic` in `firmware/builds.json`;
  nothing looks at the chip. Fix: `detect_chip` (`backend/.../firmware_flash.py`) already runs esptool `chip-id`,
  whose output has a `Features:` line naming any embedded PSRAM ("Embedded PSRAM 8MB" on an S3R8, absent on an
  S3FN8); return it and default to the PSRAM build only when it is there, the plain build otherwise. Same for the
  install page's Connect. A classic ESP32 on a WROVER module reports no embedded PSRAM, so it keeps today's choice.
  **Built 2026-12-19**: `detect_chip` returns esptool's `features`; `editor/src/install/psram.ts` reads the PSRAM
  size and orders builds (fits first, made-for-more last, unknown leaves the order); catalogue field `psramMB` (8 on
  `esp32-s3-spiram-oct`; catalogue re-signed, serial 7); user guide's install page says so. Seen on Mike's Heltec V3
  2026-12-19: the generic build is offered first.
- **[P3]** **Firmware write: the progress bar goes back and forth, then jumps to 100% -- new item, 2026-12-19
  (Mike).** Seen flashing the plain ESP32-S3 build onto a Heltec V3 from Tools → Install firmware; Mike calls it a
  regression. Not yet looked at. First suspect: `reportProgress` in `editor/src/install/main.ts` with
  `compress: true` and esptool-js 0.7.1, if `written` is not monotonic or is counted against a different total
  (compressed vs. image size); the 100% then comes from the `setProgress(..., 100)` after the write.
- **[P3]** **The Board menu forgets a hand-picked board on page reload -- new item, 2026-12-19.** Seen on the
  T-Call: after a reload the menu was back on Auto, so the editor targeted a generic ESP32 and warned about the
  strapping pin the board names `MODEM_RST`. `boards.md` only promises the pick survives a reconnect. Options: keep
  it per tab or per board id, or have the flow file record the board it was written for (an idea in
  `chip-board-definitions-briefing.md`). (`tcall-uart-modem-sms-briefing.md`)
- **[P1]** **Welcome dialog in ThingStudio Web, first visit -- new item, 2026-12-11 (Mike).** **Built 2026-12-11** (`editor/src/app/welcome.ts`,
  `#welcomeDialog`; checked by `tools/demo_request_check.py`), with Mike's wording (got a board first; no board yet;
  stuck), not the draft below. Still open: the quickstart video link (no video URL in the repo to link to). The landing page's
  big "Run in your browser" button lands a newcomer in the editor with no next step; the demo banner's one line
  is easy to miss. On first load, a dialog that offers the two routes, each with a button:
  - Title: **Welcome to ThingStudio Web**
  - "No board yet? Open an example, change it, and press Compile to see the Python it makes." → **Open an
    example** (opens the Examples menu)
  - "Got a board? Set it up once: the Set up a board page puts MicroPython and the ThingStudio runtime on it.
    Then plug it in and click Connect." → **Set up my board** (`/setup`, new tab). Only where the browser can
    reach a board; otherwise one line saying it needs Chrome, Edge or Firefox on a desktop, or ThingStudio App.
  - "New to it? [Getting started](https://docs.thingstudio.net/getting-started/) goes from a new board to a
    blinking LED." (and the quickstart video link)
  - **[ ] Don't show this again**, unticked; Esc or ✕ closes it for this visit only. Kept in localStorage
    (`thingstudio.welcomeDismissed`), nothing sent. Help → **Welcome…** shows it again.
  Wording is a draft: final copy from the marketing repo. Not in the installed App, which has its own first run.
- **[TR]** **[P2]** **The compile-hook wasm needs Wasm exnref; older browsers will fail every hooked compile -- new
  item, 2026-11-09.** `micropython-wasi.wasm` is post-processed with Binaryen's `--translate-to-exnref`
  (`micropython-wasi/README.md`), so loading it needs exception handling with exnref: Chrome/Edge 137+ (May 2025),
  Firefox 131+, Safari 18.4+ (MDN browser-compat-data). Node 24.13 on Mike's Mac failed every compile-hook test with
  `invalid value type 'exn'` (Node 22.23 passes; `learnings/editor-build-tooling.md`), and a tester on an older
  Safari or a pinned corporate Chrome would hit the same in the editor, on any flow with a hooked node (wifi_status,
  display_spi, ...). **Done 2026-11-10:** `wasi.ts` turns a missing-feature CompileError into one message naming the
  browser versions (or the Node.js version), tested in `compile-hook-load-error.test.ts`; Getting started states the
  browser minimum and Installation details the Node.js one. Left: see the message in a real old browser, and
  consider building without `--translate-to-exnref` (legacy exception handling, Chrome 95+/Firefox 100+) if the WASI
  build can run that way. Found while chasing Mike's `make test` failures after Discussions #19.

- **Colour values in the flow file are raw decimal RGB565 -- save at least hex, and a picker where one is
  missing -- new item, 2026-10-24 (Mike, reading a theme config: `"bg": 2116, "fg": 65535`).** The GUI theme
  roles and `display_spi`'s palette are edited with a picker plus a hex field, but the saved `.flow.json` keeps
  the raw 0-65535 number, so a hand-read or hand-edited file says nothing about the colour. At minimum
  serialise as hex (`"0xffff"` or `"#ffffff"`), accepting the old decimal form on load so existing flows and
  test flows keep working; the string form is a flow-file format decision, so settle it before it ships. A
  picker anywhere a colour is still a bare number follows only if it is cheap -- the two colour editors already
  have one.
- **[P3]** **Custom node format parity with built-ins -- what's left (rewritten 2026-11-29).** Done: every built-in
  except the residue (`function`, `gui_*`, `comment`) is a core package on the generic compile path; the
  network/GPIO/I2C/display flips, compile hooks, shared device libraries, bundles and CLI loading all landed (the old
  text here listed several of those as open). Left: built-ins as files through the user loader (location parity),
  a bundle hook library so package hooks can share code as core's do, the core-only descriptor fields, and custom
  nodes in Web. Plan: `node-parity-close-out-scoping.md`; Web: `web-custom-nodes-scoping.md`; history:
  `decisions/node-authoring.md` (2026-10-15 onwards), `builtins-as-packages-scoping.md`.
- **[P2]** **Node connection-status indicators (`NODE_STATUS`) -- built and real-hardware confirmed
  2026-09-10/11; these are owed.** The `NODE_STATUS` message type, the state enum, clear-on-redeploy and the
  `wifi_status`/`mqtt_publish`/`mqtt_subscribe` rendering all landed; the WiFi-flapping fix is confirmed on
  hardware. Owed: the real MicroPython test suite for the `device-runtime/src` changes, and a hardware check
  of `mqtt_publish`'s connected/disconnected reporting + clear-on-redeploy on the `ts_mqtt.py` package compute
  path (the old "vitest re-run against mqtt-shared.ts" wording is superseded -- that file is gone,
  2026-10-19).
  ([detail](outstanding-items/node-status-indicators.md))
- **[POST-MVP]** **Drag-to-splice -- not built, needs Mike's own real-browser call.** A working ~90-line
  poc-rete implementation exists to port; the trigger mechanism (`nodedragged` vs. `nodetranslated`) is an
  unresolved hands-on judgment only Mike can make. `editor/src/app/rete/insert-node.ts` was never ported.
  ([detail](outstanding-items/drag-to-splice.md))
- **[POST-MVP]** **Named/labeled pin mapping -- Mike's ask, not scoped.** Define human-readable names for pins
  once, reuse them in every pin-selection dropdown. Board files' `pins` labels (2026-09-23) are a first
  per-board version: shown in the property panel, not yet a dropdown.
  ([detail](outstanding-items/named-labeled-pin-mapping.md))
- **[P3]** **Machine/board-specific node collections -- Mike's ask, not scoped.** Board/processor-specific node
  sets so the palette doesn't show irrelevant nodes. **Mike, 2026-09-06:** reuse the existing `group` field
  rather than a new parallel concept, plus a way to select the target board on the canvas that filters the
  palette. Connects to editor board-awareness below.
  ([detail](outstanding-items/board-specific-node-collections.md))
- **[P5]** **General UI wishlist -- remaining: a notes/README sheet for documenting a flow.** Collapsible
  panes, delete node/wire and the resizable console all landed; the palette and property panel still collapse
  rather than drag-resize. ([detail](outstanding-items/ui-wishlist-untriaged.md))
- **[POST-MVP]** **Editor board-awareness -- the deeper "warn on bad pins" half is built; palette filtering is
  not.** The Board menu and per-board pin checks landed 2026-09-23
  (`decisions/chip-board-definitions.md`); filtering the palette by target board stays medium-term.
  ([detail](outstanding-items/editor-board-awareness.md))
- **In-editor node reference -- raised 2026-09-07, not scoped.** A per-node summary inside the editor, fed
  from one authored source shared with the external guide rather than two hand-maintained copies. See
  `documentation-scoping.md`'s addendum and `documentation-tech-selection.md`.
  ([detail](outstanding-items/in-editor-node-reference.md))
- **`convert` node -- explicit port-type conversion -- new item, 2026-10-11.** Builds the conversions
  `sockets.ts` refuses (`bytes` ↔ `string`, `any` → a concrete type, ...). Pairs with loosening `any`
  compatibility; decide both together. ([detail](outstanding-items/convert-node.md))
- **A custom display node can't drive a gui screen's size, format, orientation or touch -- new item,
  2026-10-17.** The screen only follows a wired `display_spi` (found by type in three places); wired to the
  RM68090 custom node it falls back to a hidden 320x240 gs4, so a portrait panel fails at start. Build: an
  optional `display` descriptor key (a descriptor change, so confirm with Mike first).
  ([implementation note](custom-display-node-scoping.md))
- **STM32 / pyboard support -- new item, 2026-10-13.** Deploy fails with ENODEV: the runtime writes under `/`,
  but the stm32 port mounts its filesystem at `/flash`. Beyond that, STM32 pins are named (`X1`), so the pin
  model needs a decision first. `-march` for STM32F4 is fixed.
  ([detail](outstanding-items/stm32-pyboard-support.md))
- **User-authored GUI widgets -- a must, new item, 2026-10-23 (Mike).** Users must be able to write their own
  GUI widgets (and style or replace built-in ones). GUI-subsystem work, not node-format work
  (`decisions/gui-layout.md`, 2026-10-15 and 2026-10-23). Not scoped. Open: launch gate or first post-launch item
  (Mike's call).

## Backend / auth

- **[P3]** **Posture-2 auth (app-secured) -- not built, split from the backend/auth item, 2026-09-07.**
  bcrypt-hashed password, signed session cookie, TLS mechanics, packaging -- decision-complete in
  `backend-editor-auth-and-protocol.md` §1, zero code. Deferred until the backend is bound to a LAN/public
  interface. ([detail](outstanding-items/posture-2-auth.md))
- **[P3]** **No editor UI to author or upload a custom node package to the backend -- found 2026-09-08.** The
  editor only reads `GET /api/custom-nodes`; a user has to place `<name>.node.json`/`<name>.node.py` in
  `~/.thingstudio/custom-nodes/` themselves. Client-side plumbing (`writeCustomNode`/`deleteCustomNode`)
  exists and is tested, unused. Mike, 2026-09-08: deferred, priority 3.
  ([detail](outstanding-items/backend-persisted-data-protocol.md))
- **[MVP]** **Network transport (WiFi) editor/backend↔board, supplementing USB serial -- built 2026-09-24,
  off-device verified, partly hardware-confirmed.** 2026-09-25 on an ESP32-C3 (Mike): password auth, deploy,
  `NODE_STATUS` and plain `print()` output all work over the network session, so the `os.dupterm` mirror works
  on real hardware. Still to check: wrong password, power pull mid-session, Pico W, `.local` entry, discovery
  from a Mac with the permission sorted; the network scan (nice to have); setting the captive portal's AP
  password from Board settings (`wifi_provision.set_ap_password` has no caller). macOS Local Network privacy
  blocks a framework-build Python -- start the backend from Apple's Terminal (docs and the error message say
  so); packaging item 7 must ship a signed app with `NSLocalNetworkUsageDescription`.
  `wifi-transport-scoping.md`, `learnings/backend-security-research.md`.

## Home Assistant

- **[P2] The v0.16.0 release notes don't mention HA.** They are GitHub's generated list of pull requests, and HA
  came in by a local merge. Mike adds a Highlights section above the list in the GitHub UI, keeping the
  `## Custom firmware images` heading that `firmware/publish.sh` writes (`home-assistant-launch-briefing.md`, item 1).
- **[P2] The HA hardware pass, from a build of `home-assistant-core`.** The Extras bundle's plan step 1.9 was partly
  done on the kitchen-sink C3 (every entity both ways, unplugging shows unavailable, heap figures recorded). Still to
  do: start/restore values after a redeploy and a reboot, the Freenove S3 flow, `starter-ha` on a fresh board, HA and
  broker restarts, renaming the board, deleting a node, and the Phase 2 newcomer checks. Detail:
  `docs/working-notes/home-assistant/implementation-plan.md` and `continuation-briefing.md` in the same folder.
  **2026-11-29:** Mike built a 16.0.0 C3 image from `main` and deployed `kitchen-sink-ha` to the kitchen-sink C3
  with the built-in nodes: "it all seems to work". The checks above are still to do one by one.
- **[P3] Discovery's `o.sw` and `dev.sw` (decision D2, a SPEC §4 change).** The message still advertises the
  bundle's version (`o.sw` = `ts_ha`'s `BUNDLE_VERSION`, "0.1.0") and leaves `dev.sw` out. Proposal: `o.sw` = the
  ThingStudio release, `dev.sw` = the device runtime version, read the way core owns. Needs Mike's wording before
  the spec changes; it also answers Extras core request #25.
- **[P4] Check a Home Assistant flow in ThingStudio Web.** The packages are in Web's palette and their hooks run in
  its WASI sandbox, but no WiFi + MQTT flow has been compiled and deployed from Web (the brief's §6). Until it has,
  `docs/user-guide/home-assistant.md` says nothing about Web either way. **2026-11-30:** Mike deployed v0.16.0 to
  web.thingstudio.net, so the HA nodes are in Web's palette; the compile-and-deploy check is still to do. The demo's
  Examples menu now has a "Home Assistant starter" (D6), pending a `demo_request_check.py` run on a demo build.
- **[P5] Extras' core requests about HA.** #26 (`--describe` ignores custom nodes) is moot now that the nodes are
  core. Extras' `docs/core-requests/` rows still need marking superseded; Extras is frozen, so that is Mike's call
  rather than a change from here.

## Docs / process

- **[P1]** **Redirect root-level node URLs to `/nodes/<name>/` -- new item, 2026-12-10 (Mike, from the marketing
  repo).** **Done 2026-12-11** (`build_llms_txt.py` writes the stubs; live). Assistants that read `llms-full.txt` before 9141f0dc keep handing out `docs.thingstudio.net/ble-advertise`
  and the like, and people guess node URLs too. The docs are on GitHub Pages, so no server redirect: extend
  `tools/mkdocs_llms_hook.py` (or add `mkdocs-redirects`) to write `<name>/index.html` for each page in
  `docs/user-guide/nodes/`, with a `<meta http-equiv="refresh">` and a `rel="canonical"` to `/nodes/<name>/` and a
  plain link for no-JS readers. Skip any name that is a real top-level page (none clash today). Keep the stubs
  out of `llms.txt`, the sitemap and search. GoatCounter counts a stub visit under the old path, so the marketing
  repo's weekly 404 check still sees how often it happens.
- **[P1]** **AI route newcomer test -- new item, 2026-12-10 (Mike).** Run
  [`ai-route-newcomer-test.md`](ai-route-newcomer-test.md): a fresh assistant, a newcomer's request (Freenove
  4" board, BME280, touch, BLE advertise), with and without the ai-authoring standing instructions. Record links,
  invented nodes, compile result and honesty about what it checked; file what it finds here.
- **[P1]** **ai-authoring standing instructions need a chat branch -- new item, 2026-12-11 (AI route newcomer
  test, run B).** **Done 2026-12-11**; the variant B re-run wrote a flow and said it was unchecked. In a plain ChatGPT chat they made the assistant refuse to write the flow, because it can't run
  `thingstudio-compile` and the text says fix errors "until it prints OK". Add: if you can't run the check, write
  the file anyway, say it hasn't been checked, and tell the user to open it in the editor (File → Open, or
  web.thingstudio.net with no install), whose compile is the same check. Then re-run variant B.
- **[P1]** **ble advertise: a worked byte-budget example -- new item, 2026-12-11 (newcomer test, runs A and B).**
  **Docs part done 2026-12-11** (the re-run's payload fit); the compile-hook warning is still open.
  Both ChatGPT runs chose a name and a text payload that don't fit in 31 bytes ("RoomSensor" + 15-byte text;
  "Freenove-Weather" + 8-byte text). Put a worked example near the top of `nodes/ble-advertise.md` (name length
  → bytes left), lead with the compact binary `struct.pack` payload, and say a short name is the first fix. Check
  the deploy-time message names the byte count too. And make the compile say it: a `ble_advertise` compile-hook
  warning, "N bytes left for the payload", from the name and the data header, so an assistant running the check
  sees it before the board does.
- **[P2]** **gui readout units that follow a °C/°F switch -- new item, 2026-12-11 (newcomer test, run A).** The
  assistant converted the number but left the readout's fixed units at °C. Find out whether a message can set
  the units (a `units` key, or two readouts on two pages); document it on the GUI page if so, otherwise decide
  whether it's worth adding.
- **[P1]** **AI files for readers with limited context -- new item, 2026-12-11 (ESP32-CAM agent runs #3, and
  the ChatGPT newcomer runs).** **Done 2026-12-11** (live: `llms-authoring.txt`, each page's `index.md`). `llms.txt` links to HTML pages with ~4,200 lines of navigation before the
  content (a local Qwen4 agent wrote HTML-to-text converters to cope); `llms-full.txt` is 428 KB, ~110k tokens,
  too big for a local model or a chat's web fetch. Build step: copy each page's Markdown into the site beside
  its HTML (`<page>/index.md`, links made absolute as in 9141f0dc) and point `llms.txt` at those; add
  `llms-authoring.txt` (ai-authoring + node catalog, ~17k tokens) and list it first in `llms.txt`.
- **[P1]** **"Rules that bite" at the top of the pages assistants read -- new item, 2026-12-11 (agent runs #1,
  #2, #4, #8; ChatGPT runs).** **Done 2026-12-11** (live). Every run missed a rule that was only in prose, or not written down: the
  `boardId` a compile hook gets (`ai-thinker-esp32-cam`, not `board:...`), node type naming (`namespace/name`,
  lowercase, digits, underscores; folders may use hyphens), coroutine platform calls must be awaited and faked
  with `async def`, the BLE 31-byte budget. Put a short list with one correct example at the top of
  `custom-nodes.md`, the compile-hooks section, `ai-authoring.md` and `nodes/ble-advertise.md`, and state the
  descriptor rules in one place, so an agent has no reason to go reading the compiler (agent run H read the
  minified compiler four times).
- **[P2]** **`thingstudio-compile --version` -- new item, 2026-12-11 (agent runs #5).** All three agent runs tried
  it, then grepped the bundled CLI for the build. Print the version and build commit; mention it in ai-authoring.
- **[P2]** **`http_response` content type -- new item, 2026-12-11 (agent runs #6).** It sends no Content-Type, so
  a camera snapshot isn't shown as an image. Take it from `msg['contentType']` or a property; default unchanged.
- **[P1]** **"Stuck, or building something?" line on the docs and in the editor -- new item, 2026-12-10 (Mike, from
  the marketing repo).** **Docs part done 2026-12-11** (`overrides/partials/stuck.html`, live); the editor's Help
  menu line is still open. On 2026-12-09/10 one visitor read the docs end to end, then hit four 404s from an
  assistant, with no obvious way to say so. One short line, same wording everywhere, linking to the forum thread
  (GitHub Discussions if that's where people should go): on every node page (an MkDocs template override, so
  it's in one place), on `ai-authoring.md`, on the docs 404 page, and in the editor's Help menu. Not a pop-up, no
  form, nothing collected. Wording from the marketing repo before it ships.
- **[P1]** **A GUI widget placed with `"card": true` is dropped -- new item, 2026-12-11 (newcomer test, variant B
  re-run).** **Done 2026-12-11 (Mike: option A):** the compile refuses `card` with `kind`, `node` or `text`,
  naming both and saying to add a separate panel; ai-authoring and the gui page say a panel is its own element; the
  screen outline loses its per-row panel tick box, which turned a widget into an empty panel. ChatGPT placed two `gui_label`s with `"card": true` in their screen elements; the compile treated each as
  a bare panel and warned "widget isn't placed on any screen", so the readings never show. ai-authoring's placement
  table says `card` is allowed on "any element". Decide which is right: draw the widget on a card (the docs' reading),
  or refuse `card` on a widget with an error that says to add a separate panel element. A chat assistant never sees
  a warning.
- **[P1]** **Board pins where a chat assistant can read them -- new item, 2026-12-11 (newcomer test, variant B
  re-run).** The guide says take pins from `--board-info`, which a chat can't run; `llms-authoring.txt` has no board
  pins. ChatGPT put the Freenove's shared I2C bus on GPIO 8/9 (touch is on 15/16), and the check passed. Generate a
  per-board pin table (roles, the I2C bus, what to avoid) into the docs, include it in `llms-authoring.txt`, and point
  the "Pins" section at it for readers without a shell.
- **[P3]** **Redirect `/nodes/touch-panels/` -- new item, 2026-12-11 (newcomer test, variant B re-run).** The one 404
  in the re-run: an assistant guessed the plural of `touch-panel`. A redirect stub, or wait for more guesses in
  GoatCounter.
- **[BACKLOG]** **Dev releases on GitHub, "use at your own peril" -- new item, 2026-12-06** (from the marketing
  repo; Mike's call). A GitHub pre-release line so a new feature (e.g. ESP32 camera support) can be shipped and
  blogged before the qualification for stable. No landing page or site of its own. What to check:
  - `release.yml` wants the tag to equal `backend/pyproject.toml`'s version: pick a scheme both accept (PEP 440
    `0.17.0.dev1` with tag `v0.17.0.dev1`, or similar) and check `tools/make_bundle.py` and the bundle names cope.
  - The "every firmware target has a tested image" step is stable qualification. Decide whether dev tags skip it
    or keep it (a dev build offering an untested image is the failure that step exists to stop).
  - Drafts are published by hand: tick "Set as a pre-release", never "latest". `install.sh` and `install.ps1`
    follow `releases/latest`, which skips pre-releases, so they stay on stable. An opt-in way to install a dev
    build (a flag, or download-and-run from the release page) is optional.
  - The firmware catalogue and `tools/deploy_demo.sh` read from a release: neither should pick up a dev release.
    web.thingstudio.net stays on stable. A second web app site for dev trials is a possible later step, not now.
  - Release notes for a dev build say in one line that flows saved in it may not open in stable.

- **[P2]** **Run the bundle smoke test before a release -- new item, 2026-12-21.** `tools/smoke_test_bundle.py` runs only
  in the Release workflow, so a check it made of the old behaviour (built-in boards copied into the user's folder)
  failed on all five platforms after the v0.18.0 tag was pushed, though CI was green. Either build and smoke-test the
  Linux bundle in CI, or make "Run workflow" on Release a step before every tag.
- **[P2]** **Credit Parin Anand (@Parin-08) in the next release notes -- new item, 2026-12-02.** His
  ThingStudio capitalisation fix (issue #29, branch `fix/thingstudio-brand-capitalization` on his fork) came in
  by a local merge, not a PR, so GitHub's generated notes won't list him. Add a line such as "Thanks to
  @Parin-08 for the ThingStudio capitalisation fix (#29)" by hand when drafting the release. #29 stays open:
  the online build's tab title (`editor/vite.config.ts`) still needs to read "ThingStudio Web".
- **[P2]** **Button and encoder nodes keep running after a redeploy -- new bug, 2026-12-25.** The vendored `EButton` and
  `Encoder` start their own tasks, and nothing stops them when a deploy cancels the node, so the old ones go on polling
  their pins. Measured on the 32-bit unix port over seven redeploys: about 1.6 KB per `ebutton` node and 0.5 KB per
  `encoder` node lost each time (`test-flows/ebutton-tidal-test`, `encoder-test`). `eswitch` has the same shape and was
  not measured. Likely fix: `deinit()` through `runtime.register_cleanup()`; `EButton.deinit()` doesn't stop its two
  `Delay_ms` timers, `ESwitch.deinit()` calls `.cancel()` on a method, and `Encoder` has no `deinit()`.
- **[P3]** **`node-ebutton.test.ts` is flaky under a full `make test` -- new item, 2026-12-01.** "reports a real
  short press-then-release" got `[]` instead of `['press', 'release']` in a full run (131 files in parallel) and
  passed alone. The test drives the vendored EButton driver against the real clock (press at 0.3 s, release at
  0.35 s, 1.2 s budget; `test/fixtures/pymock/runtime.py`'s `PYMOCK_MAX_RUN_S` note), so CPU contention can make
  the driver miss the press. `node-eswitch.test.ts` uses the same pattern and is at the same risk. Fix: drive the
  driver from pymock's virtual clock (`time_mock.py`'s `CLOCK`), or failing that a larger budget and wider
  timings, or run these files serially.
- **Not settled: how an installed copy surfaces these flows.** Browsing to the install folder and File → Open…
  works, and the docs' links download them; an editor affordance ("Open example…") over the shipped folder is a
  product idea needing Mike's call, not a decision.
  ([the decision](decisions/examples-folder.md); filed 2026-11-01)

- **[TR]** **[P1] Tester-ready tutorials per the agreed ladder (scope: `docs/tester-ready.md`, agreed 2026-10-30).**
  Five tutorials (reshaped on review: 1 = gpio read/set + `context`, 2 = networking/`http in`, MQTT next), each
  building from the previous flow. Every tutorial page serves the learner profiles: importable flow at top, linear
  steps, "went off the path?" troubleshooting link. Onboarding reports gain
  "what did you try next, and what happened?". Success-point pointers ("next, pick:") and the MQTT-missing-config
  FAQ entry ride the same work.
  Progress: tutorial 1 ("Two more blinks", `docs/user-guide/tutorials/two-more-blinks.md`, gpio read/set +
  `context`, flow `examples/two-more-blinks.flow.json`) drafted 2026-10-31, reshaped on Mike's review: the
  speed/invert variations are out as too trivial and the name covers both halves — "Two more blinks", the blink
  again two more ways, each showing a different aspect of Thingstudio. Tutorial 2 ("Blink from your
  network", `docs/user-guide/tutorials/blink-from-your-network.md`, flow `examples/http-blink.flow.json`) drafted
  in the same session, first pass, reworked on Mike's D1 R32 run: the timer chain is out of the flow -- a
  constantly-blinking LED drowns the request's toggle and the two functions' separate `context`s don't agree; the
  request is now the only event the flow gets. D1 R32 hardware check of
  tutorial 1's gpio read/blink, 2026-11-01 (onboard LED, GPIO 2), recorded in
  `firmware/classic-esp32/tested.json` under the 14.1.0 image.

- **"For the impatient" section in the user docs** (Mike, 2026-11-01). Shipped that day in `index.md`
  (`fdece55`): a tip box right under the opening figure, five bullets, install to deployed blink, plus a
  File → Open… example shortcut and a debugging/FAQ pointer. Choice (tip box vs its own page) settled: the
  tip box, on Mike's merge; the Getting started ladder stays the full-length path.

- **[BACKLOG]** **"Future" page in the user docs** (Mike, 2026-10-11). One clearly labelled page for planned
  features, inviting feedback, so the rest of the docs describe only the current state. Not scheduled.
- **[BACKLOG]** **`llms.txt` on docs.thingstudio.net -- new item, 2026-12-02 (Mike, from the marketing repo).**
  A short index for AI assistants: the AI authoring guide, the node catalog and the flow format, so someone
  pointing Claude or a local model at the docs to write flows lands on the right pages. Fits the AI-authoring
  pitch; the docs site already has a sitemap (MkDocs, ~96 URLs).
- **[BACKLOG]** **`llms-full.txt` links point at pages that don't exist -- new item, 2026-12-10 (Mike, from the
  marketing repo).** `tools/build_llms_txt.py` copies each page's Markdown as written, so relative links such as
  `(ble-advertise.md)` from `nodes/index.md` lose their folder in the one flat file. An AI assistant reading it
  resolves them against the site root and hands the user `docs.thingstudio.net/ble-advertise`, a 404. GoatCounter
  on 2026-12-10 shows exactly that: `/ble-advertise`, `/gpio-out`, `/wifi-status`, `/display-spi`, one visitor
  each. **Fixed in the working tree, 2026-12-10:** `absolute_links()` in `build_llms_txt.py` rewrites relative links
  (pages, anchors, images) to absolute URLs; `tools/test_build_llms_txt.py` (in CI) checks the real build has none
  left. Goes live with the next docs deploy.
- **[BACKLOG]** **`robots.txt` on thingstudio.net with a `Sitemap:` line -- new item, 2026-12-02 (Mike).** The
  landing site has no `sitemap.xml` (a single page); point crawlers at `https://docs.thingstudio.net/sitemap.xml`
  instead. Two lines.
- **[BACKLOG]** **Umami beside GoatCounter on the docs site -- new item, 2026-12-02 (Mike, from the marketing
  repo).** A two-week trial on the landing page and docs (marketing repo `briefings/umami-trial-briefing.md`). In
  `docs/user-guide/js/goatcounter.js`, inside the existing `docs.thingstudio.net` hostname check (the built docs
  ship in every install and must send nothing), also add Umami's script: `src` on Mike's Umami host,
  `data-website-id` from the Umami dashboard. No `docs` path prefix: Umami records the hostname. Update the
  `copyright` line in `mkdocs.yml` to name both tools for the trial; wording in the briefing.
- **[TR]** **User docs rewrite to the style guide -- new item, 2026-10-11 (Mike, docs style review).** Prioritised page
  list: P1 Getting started, `working-in-the-editor.md`, `sensor-display.md`, `debugging.md`; P2 node pages to a
  fixed layout, `boards.md`, `custom-nodes.md`, `faq.md`, `flow-lifecycle.md`; P3 background pages. Rules:
  `docs-style-guide.md`. ([detail](outstanding-items/user-docs-rewrite.md))
- **MkDocs future -- stay on 1.x, Zensical likely later (2026-09-24).** MkDocs 1.x is unmaintained, 2.0 is an
  incompatible rewrite Material can't use, Material reportedly enters maintenance mode 2026-11-05. No action
  until a build breaks or packaging fixes the toolchain. ([detail](outstanding-items/mkdocs-future.md))
- **Developer section of the user manual: running from source on macOS -- new item, 2026-09-27.** Say: run
  `make run` / `thingstudio-backend` from Apple's **Terminal** on macOS. From iTerm (or VS Code's terminal) the
  dev backend's unsigned venv Python can't reach boards over WiFi ("No route to host") and macOS never
  prompts; Terminal is exempt (TN3179). Confirmed 2026-09-27. Released builds carry their own signed
  executable and are unaffected. ([background](learnings/backend-security-research.md))
- **[TR]** **User docs are missing an execution-model explanation.** `canvas-basics.md`'s Wiring section covers
  connection mechanics but not the underlying model: each source node drives its own independent async loop,
  there's no shared tick, and multi-output fan-out iterates outputs in order. Worth a short new subsection; not
  big enough for its own detail file.
- **[POST-MVP]** **Board-to-board messaging ("comms bus") -- new item, 2026-09-26.** Transport-independent
  `link out`/`link in` nodes carrying a whole `msg` as a CBOR frame; UART first, I2C target next, ESP-NOW
  later. Open for Mike: is I2C a requirement, distances and board count, which LoRa board. The generic `i2c`
  node (controller side) is separate and built.
  2026-12-19: the Heltec V3 is the LoRa board; this item is the link layer in `radio-links-and-networks-scoping.md`.
- **[P5]** **CI vendor-neutrality -- should CI be independent of GitHub specifically?** Mike's raised question
  (`mikes-questions-and-points.md`, "# CI"); currently GitHub Actions. Not revisited.
  ([detail](outstanding-items/ci-vendor-neutrality.md))
- **Architecture and status review -- new item, 2026-10-23** (`reviews/2026-10-23-architecture-and-status.md`).
  Open work it names: delete the dead TypeScript WiFi helpers in `editor/src/node-library/wifi-status.ts` (no
  callers left) and fix its header; a single source (or a drift test) for `_RUNTIME_VERSION` and
  `EDITOR_TARGET_VERSION`; the stale "repo-root `AGENTS.md` is empty" entry and the duplicated 2026-10-17
  custom-display-node entry here.

- **[DEFERRED]** **Refuse Deploy from a tab running an old editor build** -- Mike, 2026-12-16: leave it until it
  proves a problem; it mostly affects people who build from source. Built 2026-11-04 as one commit on
  `claude/kind-gates-wmjfjq`, never merged. Against `main` at `7c8b89d9` it conflicts in six files, so re-apply it on
  a fresh branch rather than merge. The symptom to watch for: after an update with a tab left open, a deploy fails
  with an `AttributeError` on a library call that looks right. Reloading the tab fixes it.

## Already tracked — v2/v3 candidates and open design-doc questions

Design doc §10's own v2 candidate list (roughly priority order): full BLE/WiFi transport with pairing/auth,
per-device config override on top of v1's shared config nodes, a catch/error node, Home Assistant
auto-discovery on the v1 MQTT node, incremental (non-full) redeploy, mDNS discovery, TCP client proactive
connection expiry on top of v1's lazy-expiry version. §10's v3+ list: a self-hosted mini dashboard (needs an
on-device HTTP server -- also the "HTTP in" item Mike raised, deliberately not folded into v1's UDP/TCP
promotion), multi-device flows, a companion server for team libraries/fleet deployment.
`mvp-feature-priorities.md`'s "Explicitly still out of v1" section covers the same ground in more detail.

## Resolved — moved out of this file

Done and verified (or settled as a decision) items are kept in
[`outstanding-items/resolved.md`](outstanding-items/resolved.md) as one-line pointers, not here: they answer
"did we already do or settle this?" without a `git log` search, and some still carry a live caveat.

## Flagged as ambiguous — needs a human decision, not guessed here

- **`cross-platform-requirement.md`'s "confirm per-OS behaviour once the backend is built" (2026-08-16).**
  macOS is documented and packaging builds per-platform with smoke tests, but real editor+board runs on
  Windows/Linux are hardware-side knowledge; only Mike can close it.
  ([detail](outstanding-items/cross-platform-requirement.md))
- **`mikes-questions-and-points.md` itself is a live, actively-appended file** -- treated as a permanent
  open-items scratchpad, not something to mark resolved or archive. Its still-open items are pulled into the
  sections above; re-check it directly for anything newer than this index.
- **The live priority documents are `docs/road-to-mvp.md`, `docs/tester-ready.md` (the deliverable before the
  MVP, 2026-10-30) and `launch-mvp-scope-briefing.md`** (with decisions in `decisions/launch-scope.md`).
  `mvp-feature-priorities.md` was demoted to a historical record the same day; this file is the live item
  tracker and doesn't take priority definitions from them.

---

## Files marked fully resolved by the original 2026-08-19 audit (archived 2026-08-22)

19 working-notes briefings whose own success criteria were entirely met were moved into
`docs/working-notes/archive/` 2026-08-22, unchanged otherwise -- see that directory for the list. Everything
else in the original inventory was read and classified but left in place -- either partially resolved (open
items pulled forward above), still fully active, or one of the living tracking documents noted under "Flagged
as ambiguous."
