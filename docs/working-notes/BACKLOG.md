# Initiatives backlog

Status: index, started 2026-11-28. One row per **scoped initiative**, meaning a piece of work big enough to have
its own scoping doc. The point is to let Mike pick the next one. Item-level work (bugs, small fixes, P1–P5) stays in
`outstanding-items.md`. Launch gates stay in `road-to-mvp.md` and the "Launch MVP" section of
`outstanding-items.md`. Session handoffs stay in `BRIEFINGS.md`.

**Keep it current:** when a scoping doc is written, or its status changes (decided, started, shipped, parked),
update its row in the same change. Docs marked *(project)* live only in the claude.ai ThingStudio project
(`claude/<name>`), not in this repo.

Size is a rough guess: **S** = a session or two, **M** = several sessions, **L** = a multi-week line of work.

## In progress

| Initiative | Where it stands | Size left | Waiting on | Doc |
|---|---|---|---|---|
| **Home Assistant into core** | Merged to `main` 2026-11-29 (`02d11a41`): seven HA core packages, `ts_ha` a built-in library, spec in `interfaces/home-assistant/`, runtime 16.0.0. Released in v0.16.0 (2026-11-30), Web deployed. Left: the release notes, the hardware pass, Web check, D2 (`o.sw`/`dev.sw`), the docs discoverability pass (in progress 2026-11-30), the announcement. D6 settled: demo example added. | S–M | Mike's hardware time; image rebuild | `decisions/home-assistant.md`, `home-assistant-into-core-briefing.md` |
| **Remote displays** | Provisional design and principles decided (2026-11-06). There's a spike branch (`remote-display-spike`), but no results note on `main`. MVP or post-MVP is to be decided from the spike results. | L | Spike results, then the decision session (9 questions) | `remote-display-scoping.md`, `remote-display-spike-briefing.md`, `decisions/remote-display.md` |
| **Firmware release pipeline** | Step 1 (CI builds) and step 2 (`firmware/bench.py`) built. Step 3 (Release attaches the CI images instead of `publish.sh`) not built per the doc, though `416f886` moved the demo mirror to CI images. Check before starting. | S | Nothing | `firmware-pipeline-scoping.md` |
| **Device performance bench** | Kit and Pico logic analyser written (2026-11-14). Next: run it on the VM with USB passthrough (S3, Pico W, C3), then the flow suite and a results note. | S–M | Hardware time | `device-performance-bench-brief.md` |

## Scoped, ready to pick

| Initiative | What it is | Size | Waiting on | Doc |
|---|---|---|---|---|
| **Radio links and networks** (LoRa, Meshtastic/MeshCore, TTN, GPRS) | How cellular and LoRa fit together before the GPRS work goes on: networks (WiFi, PPP: IP) vs links (SMS, LoRa, ESP-NOW, UART: messages), the comms-bus item as the link layer, a LoRa radio config owning its SX1262 as the modem owns its UART. Mike's order: home-lab LoRa to HA/MQTT, then Meshtastic/MeshCore (bridges over UART), then TTN. Kickoff written 2026-12-19; plan written the same day on a service model (datagram, session, store-and-forward), phases 0-6, phase 1 (LoRa home lab) in detail. Next: confirm the seven decisions, then phase 1's spike. | L | The decision session | `radio-links-roadmap-briefing.md`, `radio-links-and-networks-scoping.md`, `tcall-uart-modem-sms-briefing.md` |
| **Package index** (install Extras from the App) | An Arduino-style index: the App lists the ThingStudioExtras sets and installs, updates and removes them (boards, custom nodes, presets, examples) into `~/.thingstudio/packages/`. Extras only for now, designed so makers' indexes can follow (Mike, 2026-12-18). Signed like the firmware catalogue. Decided 2026-12-18: precedence user, Extras, built-in, other indexes; examples in v1; full release workflow; UI name "Add-ons". Spec written and approved 2026-12-18 (`interfaces/package-index/`). Step 1b written 2026-12-18: user-guide page `publishing-add-ons.md`, `thingstudio-compile --spec-versions`, `catalogue_sign.py --file/--keys`. Step 2 (Extras) done 2026-12-21: signed, not published. **The current priority (Mike, 2026-12-21).** Step 3 (the installer in the backend, `/api/packages`) done 2026-12-21; Step 4 (the loaders; built-in boards load from the install) done 2026-12-21. Step 5 (the Add-ons window) done 2026-12-21: **the package index is done.** Extras published its index the same day (GitHub Pages) and Mike installed from it. Left: LoRa moves to Extras (hidden in v0.18.0 until then); third parties' repositories, issue #43. | S–M (what's left) | `node-parity-remaining.md` items 1, 14–16 | `package-index-scoping.md`, `package-index-window-briefing.md` |
| **Node parity close-out** | Finish the Node-RED model: core packages as files loaded through the user loader (bundled as text, so Web and the CLI keep working), a bundle hook library so package hooks share code as core's do (retires HA's hook generator), the core-only descriptor fields widened or recorded. A byte-identical generated-code gate guards the move. **Measured 2026-12-21: 21 gaps left, 0 of 53 built-ins convert with no loss.** Items 1 and 14 to 16 block LoRa's move to Extras. | M–L | Mike's yes on the interface changes | `node-parity-remaining.md` (the list), `node-parity-close-out-scoping.md` |
| **Your own custom nodes in ThingStudio Web** | Pick your ThingStudio folder once (File System Access); custom nodes, bundles and libraries load and deploy as in the App. One TS implementation of the folder rules (bundle scan and library catalog) shared by Web and the CLI, gated by the existing spec vectors; no interface change. | S–M | Q1–Q4 in the doc (Q1: retire the backend's Python copy of the rules) | `web-custom-nodes-scoping.md` |
| **Core repo split + `main.ts` refactor** | Split `main.ts` (4,017 lines) into modules. Move the WASM tools and `pocs/` out, then firmware, then the device runtime, each behind `interfaces/` specs, its own CI, and releases. Mike, 2026-12-28: "to keep the context down, examine making the runtime a separate repo". | M (`main.ts`), L (whole split) | 7 decisions | `core-repo-split-scoping.md` *(project)* |
| **App launcher** (macOS menu bar, Windows tray) | Double-click ThingStudio App: a supervisor plus tray icon, a DMG on macOS, an installer on Windows, Start at login. Rest of the shape decided 2026-11-25. | M–L | Windows install route (recommendation: Inno Setup installer); the macOS toolkit after a spike | `app-launcher-scoping.md` *(project)* |
| **Your own frozen image** (user libraries part B) | `build.sh --libraries <dir>` freezes a user's libraries, indexed so Deploy sends nothing; named `user-…`, never publishable. Part A (sending your own libraries) shipped in 0.14.0. | S–M | Image naming (question 5) | `user-libraries-and-frozen-builds-scoping.md` |
| **Custom display nodes for `gui_screen`** | A screen takes size and format from any display node, not only `display_spi` (today found by type in three places). | S | A node-descriptor key (needs Mike's OK) | `custom-display-node-scoping.md` |
| **GUI grid layout, steps 3–4** | Steps 1–2 (grid model, re-authored flows) done 2026-10-24. Left: the outline editor's lattice view and span controls, then docs. | M | Open questions in the doc | `gui-grid-layout-scoping.md` |
| **Network-family flow context** | Flow-context parity for the network nodes. Marked on hold for the compile-hook spike, which was done 2026-10-18, and hooks are built. Probably unblocked; re-read before starting. | S–M | A re-check | `network-family-flow-context-scoping.md` |
| **One approval rule for dependencies** (process) | Extend the npm flag-and-approve rule to PyPI, GitHub Actions and vendored binaries. More relevant if repos split. | S | Mike's yes/no | `dependency-rule-proposal.md` |
| **DSP signal chains** | DMA/I2S/FIFO sampling nodes processing in blocks (filter, FFT, features, classification: emlearn and friends) before ordinary nodes. | L | Everything: scoping only, interface changes need specs | `dsp-signal-chain-scoping.md` |

## Ideas (musings, nothing decided)

| Idea | Gist | Builds on | Doc |
|---|---|---|---|
| **One web page for the general rules** | Mike, 2026-12-30: he'll make "an external web page referenced by all AGENTS.mds that holds very general rules about all software development, so we don't duplicate like this". Each repo's `AGENTS.md` then keeps only its own rules. First to move: "Build vs external software", word for word the same in ThingStudio and Extras. Settle first: how agents get it, since a link isn't loaded automatically and some sessions can't reach the web. | `AGENTS.md` in both repos | `decisions/developer-guidance.md` |
| **Free the old flow before deploy** (GC) | Commit already cancels tasks, runs cleanups, forgets library modules and calls `gc.collect()`, but `_flow` stays in `sys.modules` until just before `import _flow` (`listener.py` `_deploy_flow`), so that collect can't free the old flow's globals (a GUI framebuffer lives there, 11.2.1) and the "bytes free after stopping the previous flow" figure is understated. Small fix done in runtime 15.2.1 (2026-11-29, drops `_flow` before the collect; tests 26/26, CYD redeploys fine, `1879a424`; MQTT -> GUI on the CYD was really failing on re-sent frozen libraries, fixed in the editor, `e2b44adb`). Both bigger questions were settled by Mike on 2026-12-25: stop the flow before anything is sent, and restart the board on every deploy; a failed deploy stays stopped, with no going back to the saved flow (`decisions/deploy-sequence.md`). GC doesn't touch ESP-IDF memory, so the C3 power-cycle advice likely stays. Measure free heap and largest block before/after first. Raised 2026-11-29. | Deploy path, runtime 12.0.0 | `outstanding-items/reset-before-deploy.md`, `wlan-state-not-torn-down-on-redeploy.md` |
| **Secure the saved credentials on the computer** | WiFi, MQTT and board passwords in `~/.thingstudio/credentials/` are plain text (files `0600`). Mike, 2026-11-13: "I'm don't think credentials in .thingstudio should be kept in plain text, or they should be secured in some way." Lost on a branch until 2026-12-25, when he deferred it here: "defer to backlog, but remember it this time". How is not chosen; one proposal is the OS keychain through Python's `keyring` (a new dependency, needs Mike's OK). | Credential store | `outstanding-items/wifi-deploy-chicken-and-egg.md`, `docs/security-policy.md` §4 |
| **SPI bus as a singleton config** | One config per SPI bus (pins, speed, mode), picked by `display_spi` and the LoRa radio, as I2C and UART are; CS and DC stay on each device. Decided by Mike, 2026-12-25. Settle first: display presets carry the bus pins today, and presets don't save config references; saved flows need moving over; the node descriptor's `spi` resource may change (needs Mike's OK). | `resources`, the I2C bus config | `decisions/hardware-singletons.md` |
| **A spec for the flow file** | `flow-file` 1.0 is in `interfaces/versions.json` and add-ons can require it, but the format is described only in `user-guide/ai-authoring.md` and `flow-file.ts`. Write `interfaces/flow-file/` with vectors. Agreed by Mike, 2026-12-25; no rush, the format hasn't changed since October. | `flow-file.ts` | `decision-trawl-ledger.md`, topic 4 |
| **À la carte images** | Pick components from a curated menu and get a custom MicroPython + ThingStudio image, for RAM and flash. | Frozen image (above), firmware pipeline | `a-la-carte-images-scoping.md` |
| **Pi + Pico appliance** | Node-RED on a Pi for the heavy work, ThingStudio on a Pico for pins and timing: "flow programming all the way down". | HA, à la carte | `pi-plus-pico-appliance-scoping.md` |
| **Visitor camera and annunciator** | Mike's personal project; a possible first use for the Pi + Pico appliance. | Pi + Pico | `visitor-camera-annunciator-scoping.md` |
| **CYD wall panel for Home Assistant** | Kept separate and later (HA decision 2). | HA into core, GUI | HA implementation plan |
| **Native phone app** | DNS-SD discovery, BLE transport, QR pairing. | Remote displays | `remote-display-scoping.md` "Later" |

## Parked investigations

| What | State | Doc |
|---|---|---|
| Curated custom nodes in ThingStudio Web | Scoped 2026-11-28 with HA as the first set; parked 2026-11-29 when HA moved into core. Its bundled-source idea is the route if Web ever needs a curated set without a user folder. | `web-curated-custom-nodes-scoping.md` *(project)* |
| ESP32-S3 USB serial "large messages mangled" | Not reproduced (2026-11-07); output clean unless DTR is held low. Start here if it comes back. | `s3-usb-serial-mangling-investigation.md` *(project)* |

## Shipped recently (move rows here, then drop them after a release or two)

- **User libraries and custom-node bundles** (part A): 0.14.0.
- **ThingStudio Web** (online editor over Web Serial, Set up a board): 0.13.0. `online-editor-webserial-briefing.md`.
- **AI authoring doc**: `docs/user-guide/ai-authoring.md`.
- **Chip temperature node**: Mike's custom-nodes folder (C5 and S3 hardware checks pending).
