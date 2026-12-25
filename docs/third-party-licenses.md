# Third-party software in use

Status: living document, last updated 2026-12-19 (this update: micropython-lib's `lora` driver and `cbor2` vendored into
`device-runtime/`). Prior update, 2026-11-29: `paho-mqtt` 2.2.0 added for
`tools/home-assistant/`'s probe and clean-up tools, tools only. Prior update, 2026-10-25: the release archives now
carry `esptool` and its
dependency tree, so the packaged app can flash a board -- versions read from the bundle built here, with the
GPL-2 source-offer step named). Prior update, 2026-10-25: `esptool` 4.12.0 added to the Backend table for
firmware flashing, with the release-archive question it raises noted in that section. Prior update,
2026-10-24: the `editor/` npm tree moved to clear six
advisories -- `vite` 8.3.5, `vitest` 4.1.12, `vue` 3.5.44, and transitives (`cborg` 6.1.5, `@types/node` 26.6.5,
`@vitejs/plugin-vue` 6.0.10) -- all versions read from the installed metadata, licenses unchanged. Prior update,
2026-10-09: micropython-nano-gui acknowledged, under "Vendored in `device-runtime/`". Prior update, 2026-09-17: `st7789py_mpy`/`ssd1306`
vendored into `device-runtime/src/vendor/` for the new `display_spi`/`display_i2c` node
types, added under the existing "Vendored in `device-runtime/`" section below. Prior
update, 2026-09-07: `backend/`'s
minimal-build dependencies -- `aiohttp`, `pyserial` as real pinned
`pyproject.toml` dependencies, `pytest`/`pytest-asyncio` as test-only ones --
added under the new "Backend" section below. Prior update, 2026-08-17:
`ThreadSafeEvent`
vendored into `device-runtime/src/vendor/threadsafe_event/`, per Tier 1 item
5's interrupt/pin-change node implementation. Earlier, 2026-08-16: six of
the seven `pocs/poc-rete/` Rete.js packages promoted to real `editor/` runtime
dependencies per `docs/working-notes/rete-migration-decision.md`'s Phase 0 —
`rete-dock-plugin` deliberately not promoted, sub-decision 2 dropped it;
`@vitejs/plugin-vue` added as `editor/` dev tooling. Litegraph.js and the
mpy-cross WASM build's `editor/` entries below are unchanged from
2026-08-14). Tracks every third-party
dependency this project actually uses — runtime/platform components,
editor build tooling, and anything vendored — with its license, so the
license-compliance due diligence design doc §12 calls for before any
public release has real ground truth to check against instead of being
reconstructed from scratch. Kept current per the standing rule in
`CLAUDE.md`.

Versions/licenses below for actual npm packages are pulled from the
installed package metadata (`node_modules/*/package.json`), not
recalled from memory — re-verify the same way after any update.

## Runtime / platform components (design doc §12)

Not yet real dependencies of any code in this repo — v1's device runtime
and editor don't exist yet beyond `editor/`'s early scaffolding — but
already committed to architecturally, so tracked from day one rather than
added retroactively once code lands on top of them.

| Component | Role | License | Notes |
|---|---|---|---|
| MicroPython (core VM, `uasyncio`, `mpy-cross`) | on-device runtime | MIT | permissive, no concerns |
| MicroPython, pinned for the custom firmware images | redistributed in each `firmware/targets/<target>/` image | MIT | v1.29.0 for every target today, pinned per target in its `target.json` (`mpy-cross` built from the same checkout, so frozen bytecode matches the interpreter). Images are built locally by `firmware/build.sh`, which refuses a checkout at any other tag, and attached to releases; the MIT notice travels with them. **Local patch since 2026-10-22** (`firmware/patches/0001-esp32-stdin-ringbuf-8192.patch`, applied by `build.sh`, not vendored): the esp32 port's REPL input ring buffer goes from a hardcoded 260 bytes to `MICROPY_HW_STDIN_BUFFER_LEN` 8192, because 260 bytes overflows silently during a display refresh and corrupts long incoming lines. The patch is a source change to an unmodified upstream file, kept as a reviewable diff rather than a copy. |
| ESP-IDF | ESP32 port substrate | Apache-2.0 | framework itself is Apache-2.0; WiFi/Bluetooth/RF-calibration libraries ship as precompiled binary blobs — redistribution terms are Apache-2.0 (no license *obligation* conflict) but not source-available (design doc §12's caveat). The custom images are built with ESP-IDF v5.5.2 (pinned per target in `firmware/targets/<target>/target.json`), so they redistribute those blobs too. |
| FreeRTOS | RTOS underlying the ESP32 port | MIT | permissive since the v10.4+ relicense |
| lwIP | TCP/IP stack (ESP-IDF, RP2040 WiFi) | modified BSD | permissive |
| Raspberry Pi Pico SDK | RP2040/RP2350 port substrate | BSD-3-Clause | permissive |
| WebSerial / Web Bluetooth | browser transport APIs | n/a | browser platform APIs, not distributed code |

## Editor build/dev tooling (`editor/package.json`)

Installed via npm, flagged and approved per `CLAUDE.md`'s standing rule
before each install. All devDependencies — build/test tooling, not
shipped in any built editor artifact.

| Package | Version installed | License |
|---|---|---|
| typescript | 5.9.3 | Apache-2.0 |
| vite | 8.3.5 | MIT |
| vitest | 4.1.12 | MIT |
| @types/node | 26.6.5 | MIT |
| @vitejs/plugin-vue | ^6.0.0 pinned (scratch-verified at 6.0.10) | MIT |

Vue SFC compilation for the Rete canvas layer's `.vue` components — without
it, `.vue` files don't compile at all (`vite.config.ts`'s own comment).
Registered in `vite.config.ts` ahead of `editor/src/app/rete/*.vue` actually
being wired into `index.html`/`main.ts` (that's Phase 3 of the Rete
migration), so the plugin doesn't need adding again when that wiring lands.
Publishes npm provenance attestations (SLSA/OIDC trusted-publisher),
checked per `rete-migration-decision.md`'s supply-chain note.

## Editor runtime dependencies (`editor/package.json`)

| Package | Version installed | License | Notes |
|---|---|---|---|
| cborg | 6.1.5 | Apache-2.0 | CBOR codec for the §13 wire protocol (`editor/src/protocol/`). Chosen over cbor-x/cbor2 for strict-by-default decode (rejects indefinite-length items, non-minimal int encodings, duplicate map keys) — matches the wire protocol's adversarial-input requirement more directly than a permissive-by-default decoder would. Zero runtime dependencies, Apache-2.0 (matches this project's own license), ships its own TS types. Installed with `npm install --ignore-scripts`; no install script present in the package. |
| rete | 2.0.6 | MIT | Headless core (graph, nodes, sockets, connections, pipes) for the new canvas layer, `editor/src/app/rete/` — replacing Litegraph per `docs/working-notes/rete-migration-decision.md`. Promoted from the `pocs/poc-rete/` spike below, same exact pin (least drift from what was validated hands-on). Registry's own `time` field: this version published 2025-06-30, still the `latest` dist-tag — a release hiatus, not a maintenance hiatus, per the decision doc's dependency-risk check (10 open issues against 12k stars, plugin packages around it genuinely current). Not yet wired into `main.ts`/`index.html` — that's Phase 3; the Litegraph canvas stays the live path until then. |
| rete-area-plugin | 2.3.2 | MIT | Canvas rendering surface (pan/zoom/drag). Same promotion as `rete` above. |
| rete-connection-plugin | 2.0.5 | MIT | Wire drag gesture. Same promotion as `rete` above. |
| rete-render-utils | 2.0.3 | MIT | Shared rendering utilities, peer dependency of `rete-vue-plugin`. Same promotion as `rete` above. |
| rete-vue-plugin | 2.1.3 | MIT | Vue 3 node/control renderer — `editor/src/app/rete/ThingstudioNode.vue`/`ThingstudioSocket.vue`'s `customize.node`/`customize.socket` hooks. Sole maintainer `ni55an` (Vitaliy Stoliarov, per registry metadata) — the same single-maintainer bus-factor point the decision doc's dependency-risk section makes about the `rete` core. |
| vue | 3.5.44 | MIT | Peer dependency of `rete-vue-plugin`; the first real framework commitment `editor/` has taken on (not just a library), accepted knowingly per the decision doc. |
| esptool-js | 0.7.1 (exact pin) | Apache-2.0 | Espressif's Web Serial port of esptool, used only by the online build's install page (`editor/src/install/`) to write ESP32 images from the browser (2026-11-18, `online-editor-webserial-briefing.md` section C). Installed with `--ignore-scripts`; its only script hooks (`prepare`, `prepublishOnly`) run in its own repo, not on install. Bundles Espressif's stub flasher images (Apache-2.0 or MIT). No advisories in `npm audit` at install. |
| pako | 2.2.0 | MIT AND Zlib | Dependency of esptool-js (compresses images before they're sent to the chip). No advisories at install. |
| atob-lite | 2.0.0 | MIT | Dependency of esptool-js (base64 decode of the stub flasher). Not the `atob` package that had CVE-2018-3745. No advisories at install. |

`rete-dock-plugin` is deliberately **not** in this table — sub-decision 2
of the decision doc drops it in favor of the hand-rolled HTML5 drag-and-drop
already proven in `pocs/poc-rete/src/PaletteSidebar.vue` (ported to
`editor/src/app/rete/PaletteSidebar.vue`). It stays listed only in the
`pocs/poc-rete/` table below, frozen there.

All six packages above installed with `npm install --ignore-scripts`
(`rete`'s own `postinstall.js` re-inspected 2026-08-16, still the harmless
"Stand with Ukraine" console banner poc-rete's own check found — no
network/filesystem effects). Verified in a scratch directory outside the
live-mounted repo before any source was copied in, per this project's own
`node_modules`-corruption workaround (`CLAUDE.md`) — `editor/package.json`
now lists the real dependency entries, but the actual `npm install`
populating `editor/node_modules` is Mike's, run from a real Terminal, same
reasoning as this file's git-write convention.

## Vendored in `editor/` (static assets, not npm packages)

Copied byte-for-byte from an already-evaluated/hash-verified source
(`sha256sum` checked against the source file at copy time, same
discipline as `mpy-cross-wasm/`'s own provenance doc), not installed via
`npm install` -- so not gated by `CLAUDE.md`'s npm-specific install-flag
rule, but flagged here in the same change per that rule's own spirit
(and the placeholder note this table used to carry). Served as plain
static files from `editor/public/vendor/` (Vite's public-dir convention
-- copied as-is into any build, not bundled/transformed), loaded via a
`<script>` tag (Litegraph) or a runtime dynamic `import()` of the public
URL (mpy-cross, so Vite doesn't try to statically resolve/bundle a
public asset at build time).

| Library | Version | License | Where | Notes |
|---|---|---|---|---|
| Litegraph.js | 0.7.18 | MIT | `editor/public/vendor/litegraph/` | Copied from `pocs/poc-c/litegraph.min.js`/`pocs/poc-d/litegraph.min.js` (design doc §11/§15.3's chosen canvas library) -- now a real, live `editor/` dependency for the first time, not just a POC evaluation copy. Vendored as a static file rather than `npm install`'d: avoids an install-script trust decision entirely (this project's own stated preference, `CLAUDE.md`) for a library that's already a settled, unmodified single minified file with no further updates expected before v1 ships. |
| mpy-cross (WASM build) | matches the MicroPython version `mpy-cross-wasm/README.md` was built against | MIT | `editor/public/vendor/mpy-cross/` | Byte-identical copy of `mpy-cross-wasm/mpy-cross.wasm` + `mpy-cross.mjs` (hashes verified equal at copy time) -- that build was previously validated but not consumed by any live code; the bare-minimum editor's Deploy button is the first real caller, doing the actual graph -> Python -> `.mpy` bytecode cross-compile in-browser before a DEPLOY is sent. See `mpy-cross-wasm/README.md` for the Emscripten build provenance; this is a plain copy, not a rebuild. |
| MicroPython WASI (compile-hook interpreter) | v1.27.0-preview.225 (`g3f6d144cb8`, 2026-06-02), experimental `ports/unix VARIANT=wasi` from MicroPython PR #13676; rebuilt from `3f6d144cb` | MIT (MicroPython); the `micropython-wasm` host usercmodule is Apache-2.0 | `micropython-wasi/` and `editor/public/vendor/micropython-wasi/` | Runs package `<name>.compile.py` hooks at compile time (`interfaces/node-compile-context/`). **Rebuilt here 2026-10-21** with wasi-sdk 25.0 and Binaryen 123 from the pinned commit, using the vendored host usercmodule (`tools/micropython-wasi-usercmodule/`, unmodified from simonw/micropython-wasm). Build script, exact commands and the artifact SHA-256 are in `micropython-wasi/README.md`; `editor/test/micropython-wasi-artifact.test.ts` checks the two copies and the hash. Experimental upstream (PR open), so pinned; no host capabilities beyond stdout/argv. |

## Vendored in `device-runtime/` (Python, not npm)

Manual vendoring, same discipline as `mpy-cross-wasm/`'s (hash-recorded,
provenance documented alongside the code) — not gated by `CLAUDE.md`'s
npm-specific install-flag rule since it isn't a Node/npm package, but
flagged to Mike and approved before adding, same spirit.

| Package | Version installed | License | Notes |
|---|---|---|---|
| mqtt_as | 0.8.5 (upstream `VERSION` const; not pinned to an exact commit SHA — see its own README) | MIT | `device-runtime/src/vendor/mqtt_as/__init__.py`. Asynchronous, `uasyncio`-native MQTT client from [peterhinch/micropython-mqtt](https://github.com/peterhinch/micropython-mqtt), used by the `mqtt_publish`/`mqtt_subscribe` nodes. Chosen over `umqtt.simple` specifically for non-blocking I/O and built-in WiFi/broker reconnection — see `device-runtime/src/vendor/mqtt_as/README.md` for the full rationale, including why this one case departs from `cbor.py`'s hand-rolled-over-dependency precedent. **Local patches since 2026-09-25** (marked `THINGSTUDIO PATCH`): `wifi_connect()` skips `connect()` when the station is already connected, and `active(True)` is only called on an inactive interface. Before that it was vendored unmodified and the WiFi-reconnect race was worked round on Thingstudio's side; see the vendored README. |
| ThreadSafeEvent | commit `0fb2f22d1b130d63be2ec4d66958c4f6eb8106b3` (2024-05-09, last commit to touch the file — a tighter pin than `mqtt_as`'s own version-only one) | MIT | `device-runtime/src/vendor/threadsafe_event/threadsafe_event.py`. From [peterhinch/micropython-async](https://github.com/peterhinch/micropython-async) (`v3/threadsafe/threadsafe_event.py`), used by the `interrupt` node (Tier 1 item 5) to bridge `machine.Pin.irq()`'s hard-IRQ context safely into `uasyncio` — the first hard-IRQ-adjacent code in this project. Only this one file vendored, not the rest of the upstream `threadsafe` package (`message.py`/`threadsafe_queue.py`/`context.py` aren't used); see `device-runtime/src/vendor/threadsafe_event/README.md` for why this one class specifically, and the hard-IRQ-safety trace (confirmed against upstream's own `THREADING.md`, not inferred from the class name). |
| ESwitch/EButton + Delay_ms | `events.py` pinned to commit `0fb2f22d1b130d63be2ec4d66958c4f6eb8106b3` (2024-05-09); `delay_ms.py` pinned to commit `74e4dbcece1baa51e0e1df48cb474bcf304373c5` (2025-11-20) — both the last commit to touch that path, per a real clone's own `git log -- <path>` | MIT | `device-runtime/src/vendor/primitives_events/{events,delay_ms}.py`. From [peterhinch/micropython-async](https://github.com/peterhinch/micropython-async) (`v3/primitives/events.py`, `v3/primitives/delay_ms.py`), used by the new `eswitch`/`ebutton` nodes (`outstanding-items.md`'s "[P4] eswitch/ebutton nodes", resolving design doc §11's open `micropython-async`-adoption question for switches/buttons — ADC/encoders still open). Two import-only local patches (flat-file layout, one genuinely-dead upstream import removed) — see `device-runtime/src/vendor/primitives_events/README.md` for exactly what changed, both files' before/after SHA-256, and a real structural limitation of `EButton`'s class-attribute-based timing config worth knowing before adding a second `ebutton` node to a flow. |
| AADC (`primitives.aadc`) | commit `0fb2f22d1b130d63be2ec4d66958c4f6eb8106b3` (2024-05-09, last commit to touch the file, per the GitHub commits API for the path) | MIT | `device-runtime/src/vendor/primitives_aadc/aadc.py`. From [peterhinch/micropython-async](https://github.com/peterhinch/micropython-async) (`v3/primitives/aadc.py`), used by the new `adc` node (2026-10-11), resolving design doc §11's open `micropython-async` question for the ADC. Vendored unmodified (single file, no patches) — see `device-runtime/src/vendor/primitives_aadc/README.md` for the SHA-256 and the awaitable bounds API. |
| Encoder (`primitives.encoder`) | commit `2258b693281508aeda119757875a9d0c9b9e5f5d` (last commit to touch the file, per the GitHub commits API for the path) | MIT | `device-runtime/src/vendor/primitives_encoder/encoder.py`. From [peterhinch/micropython-async](https://github.com/peterhinch/micropython-async) (`v3/primitives/encoder.py`), used by the new `encoder` node (2026-10-11). Vendored unmodified (single file, no patches) — see `device-runtime/src/vendor/primitives_encoder/README.md`. |
| st7789py_mpy | commit `c7d4b89b0835777bad7f42d27c5a0d8b9215f6ad` (last commit to touch the file, per a real clone's own `git log -- <path>`) | MIT | `device-runtime/src/vendor/st7789py_mpy/st7789py.py`. From [devbis/st7789py_mpy](https://github.com/devbis/st7789py_mpy), a pure-MicroPython SPI driver for the ST7789 TFT controller, used by the new `display_spi` node (`outstanding-items.md`'s "[P4] SSD1306 display node"). Chosen over `russhughes/st7789_mpy` specifically because that one needs a custom-compiled MicroPython firmware build — a hard incompatibility with this project's stock-MicroPython + `mpremote cp` deployment model. Vendored unmodified — see `device-runtime/src/vendor/st7789py_mpy/README.md` for the full provenance/hash story and why no patch was needed. |
| ssd1306 (micropython-lib) | commit `a08087249fda8a7994f7c54ccaad29fb9fcc448a` (last commit to touch the file, per a real clone's own `git log -- <path>` — re-derived after an initial shallow-clone attempt silently returned an unrelated commit, see the README below) | MIT | `device-runtime/src/vendor/ssd1306/ssd1306.py`. From [micropython/micropython-lib](https://github.com/micropython/micropython-lib) (`micropython/drivers/display/ssd1306`), a `framebuf.FrameBuffer`-subclassing driver for the SSD1306 I2C/SPI mono OLED controller, used by the new `display_i2c` node (only the `SSD1306_I2C` variant is wired up — `SSD1306_SPI` is out of scope, matching the SPI/I2C node-family split). Vendored unmodified — see `device-runtime/src/vendor/ssd1306/README.md` for the full provenance/hash story, including the shallow-clone pitfall worth reading before a future vendoring session repeats it. |
| lora (micropython-lib: `lora`, `lora-async`, `lora-sx126x`) | repo commit `0fe96b4d29c5efcc6044a6b0d6aa1fc530b7ce9a`; per-file last commits and SHA-256s in the README (full-history clone) | MIT | `device-runtime/src/vendor/lora/`, the package `lora/` on the board. From [micropython/micropython-lib](https://github.com/micropython/micropython-lib) (`micropython/lora/`, Angus Gratton): the SX1261/SX1262 driver and its asyncio API, used by `ts_lora` for the LoRa config (Heltec V3 first). Vendored unmodified; `sync_modem.py` and the SX127x/STM32WL55 drivers left out. See `device-runtime/src/vendor/lora/README.md`. |
| cbor2 (micropython-lib) | repo commit `0fe96b4d29c5efcc6044a6b0d6aa1fc530b7ce9a`; per-file last commits and SHA-256s in the README (full-history clone) | MIT | `device-runtime/src/vendor/cbor2/`, the package `cbor2/` on the board. From [micropython/micropython-lib](https://github.com/micropython/micropython-lib) (`python-ecosys/cbor2`, Arduino SA and KPN): the CBOR body of a link frame (`interfaces/link-frame/SPEC.md`), used by `ts_link`. Vendored unmodified; its two gaps (no half-float decode, trailing bytes ignored) are handled in `ts_link`. See `device-runtime/src/vendor/cbor2/README.md`. |
| micropython-nano-gui (technique) | none vendored; version not pinned | MIT | Peter Hinch's [micropython-nano-gui](https://github.com/peterhinch/micropython-nano-gui). The `thingstudio_gui` device library (`device-runtime/src/`) and the GUI font pipeline follow its techniques (a palette-indexed framebuffer, a `CWriter`-style palette-aware text writer), after the spike in `docs/working-notes/briefings-archive/nano-gui-spike-briefing.md`. Listed as an acknowledgment, and so that any code that turns out to be derived from it carries the right notice: its MIT notice must travel with any copied part. If code is later vendored, replace this row with a pinned entry like the ones above. |
| bme280_float (robert-hh/BME280) | commit `a9a708015b149c23cf332f591b8371d217e416c1` (last commit to touch the file, full clone) | MIT | `device-runtime/src/vendor/bme280/bme280_float.py`. From [robert-hh/BME280](https://github.com/robert-hh/BME280) (Adafruit-derived), the BME280/BMP280 driver behind the `bme280` node (2026-09-26). Three marked local patches: chip-id check with BMP280 support, an asyncio `read_async()`, and its import -- see `device-runtime/src/vendor/bme280/README.md`. |
| es8311 component (Espressif) | the copy in Freenove/Freenove_ESP32_S3_Display, `main` at 2026-12-25 | Apache-2.0 | No file vendored. The register sequence and one row of the clock table are rewritten in MicroPython in `device-runtime/src/vendor/thingstudio_audio/ts_audio.py`, for the `synth` node (2026-12-25). Copyright 2015-2022 Espressif Systems (Shanghai) CO LTD; credited in that folder's README. |
| Atkinson Hyperlegible (font) | googlefonts/atkinson-hyperlegible repo HEAD `1cb311624b2ddf88e9e37873999d165a8cd28b46` (2021-04-29) | SIL OFL 1.1 (no Reserved Font Name) | Source TTFs in `tools/fonts/` (with `OFL.txt`); converted by `tools/build_fonts.py` into the GUI font set: board modules `device-runtime/src/vendor/fonts/font_*.py` (pushed to a board only when a flow imports them, as flow dependencies) and the editor's metrics/bitmaps `editor/src/gui/fonts/*.json`. Chosen by Mike 2026-10-07 from a look test (`gui-font-pipeline-scoping.md`). See `tools/fonts/README.md`. |
| DSEG7 Classic Bold (font) | DSEG v0.46 (Keshikan, keshikan/DSEG) | SIL OFL 1.1 (Reserved Font Name "DSEG") | Source TTF in `tools/fonts/` (unmodified, sha256 begins `d16181c4eeae29e695ca`), licence text `tools/fonts/DSEG-LICENSE.txt`. Converted to the `seg7` bitmap font set (digits, colon, dot, minus, space) in `device-runtime/src/vendor/fonts/` and `editor/src/gui/fonts/`. The converted modules are derived from the font, so the font is not renamed or sold separately. |
| font_to_py | repo HEAD `c24761448e6ef1c40716b9b2b629e6fa37b2c9d2` (2025-05-28), v0.42 | MIT | Build-time tool only, `tools/vendor/font_to_py/font_to_py.py`, from [peterhinch/micropython-font-to-py](https://github.com/peterhinch/micropython-font-to-py). Not shipped. Needs `freetype-py` (FreeType bindings, BSD-style; installed by hand, `pip install freetype-py`, only by whoever regenerates fonts). |

## `test/hil/` tooling (Python, not npm)

Not gated by `CLAUDE.md`'s npm-specific install-flag rule (this isn't a
Node/npm package), but tracked here anyway per this file's own stated
scope ("runtime/platform components, editor build tooling, and anything
vendored") — a real third-party dependency of test infrastructure this
repo now contains code for, even though it isn't installed in any CI
environment or committed as a pinned requirement file yet.

| Package | Role | License | Notes |
|---|---|---|---|
| pyserial | Serial port I/O for `test/hil/run_fault_isolation_checks.py` (talks to both the witness and DUT boards) | BSD-3-Clause | Not yet pinned to a specific version or added to a `requirements.txt` — this repo has no Python dependency-lockfile convention yet (device-runtime's own MicroPython code has no third-party dependencies at all, by design — see `cbor.py`'s own header on why). Worth a `requirements.txt` (or equivalent) the next time `test/hil/` tooling grows, rather than assumed fine indefinitely as an unpinned `pip install` in a README. |

## `tools/home-assistant/` tooling (Python, not npm)

The probe and clean-up tools for a real Home Assistant install (`interfaces/home-assistant/SPEC.md` §10) run on a
developer's own machine only; nothing here ships or is installed by a test run. Hash-pinned in
`tools/home-assistant/requirements.txt`, installed with `--require-hashes`. Licence read from the PyPI 2.2.0
package metadata (`license_expression`).

| Package | Version | License | Notes |
|---|---|---|---|
| paho-mqtt | 2.2.0 | EPL-2.0 OR BSD-3-Clause (dual, per its own metadata) | MQTT client for `tools/home-assistant/ha-probe.py` and `ha-cleanup.py`: publishes and clears the retained discovery/availability/state messages a board would send, against Mike's HA and broker. Tools only. |

## POC-only npm dependencies (`pocs/poc-rete/`)

Real `npm install`, not a hand-vendored single file like Litegraph/Drawflow
above — Rete.js ships as several small interdependent ESM packages with real
peer dependencies, which doesn't suit vendoring a UMD build the way poc-c's
libraries did. Flagged and approved per `CLAUDE.md` before install (all 8
individually, including a mid-flight correction — react/react-dom/
rete-react-plugin/styled-components were flagged first, then swapped for
Vue's equivalents per direct steer, never actually installed into a
committed lockfile). Installed with `npm install --ignore-scripts`; `rete`'s
own `postinstall.js` was inspected before relying on that flag (a harmless
console banner, no network/filesystem effects). See `pocs/poc-rete/README.md`
for the full spike write-up.

**Six of these seven were promoted to real `editor/` runtime dependencies
2026-08-16** — same status Litegraph/Drawflow had before Litegraph's
2026-08-14 promotion into `editor/public/vendor/`; see the "Editor runtime
dependencies" table above for their live entries.
`rete-dock-plugin` is the one exception and stays POC-only permanently —
sub-decision 2 of `rete-migration-decision.md` deliberately drops it in
favor of the hand-rolled HTML5 drag-and-drop already proven in
`pocs/poc-rete/src/PaletteSidebar.vue`.

| Package | Version installed | License | Notes |
|---|---|---|---|
| rete | 2.0.6 | MIT | **Promoted to `editor/`.** Headless core. Registry's own `time` field: this exact version published 2025-06-30 and is still the `latest` dist-tag — over a year stale by npm-publish-date, a correction against the spike briefing's looser "actively maintained, June 2026" framing. |
| rete-area-plugin | 2.3.2 | MIT | **Promoted to `editor/`.** Canvas rendering surface; published 2026-07-08, genuinely current |
| rete-connection-plugin | 2.0.5 | MIT | **Promoted to `editor/`.** Wire drag gesture; published 2024-08-30 |
| rete-render-utils | 2.0.3 | MIT | **Promoted to `editor/`.** Shared rendering utilities, peer dep of rete-vue-plugin; published 2024-08-30 |
| rete-vue-plugin | 2.1.3 | MIT | **Promoted to `editor/`.** Vue 3 node/control renderer; published 2026-07-10, genuinely current |
| rete-dock-plugin | 2.0.4 | MIT | **Not promoted — deliberately dropped** (sub-decision 2). Palette drag-and-drop plugin; published 2025-04-27. Stays here as the frozen record of what was evaluated, not a candidate going forward. |
| vue | 3.5.44 | MIT | **Promoted to `editor/`.** Peer dep of rete-vue-plugin |

## Vendored in the POCs (frozen historical reference, not live v1 dependencies)

Physically present in `pocs/`, evaluated and validated there, but not
yet real dependencies of anything under `editor/` or `device-runtime/` —
listed for completeness/audit trail since the files exist in this repo,
not because any current build depends on them.

| Library | Version | License | Where |
|---|---|---|---|
| Litegraph.js | 0.7.18 | MIT | `pocs/poc-c/litegraph.min.js`, `pocs/poc-d/litegraph.min.js` — chosen per design doc §11/§15.3 as the real v1 canvas library. **Now also a live dependency**, copied into `editor/public/vendor/litegraph/` — see the "Vendored in `editor/`" table above; this POC copy is kept as the historical/frozen reference the live copy was taken from, not a second independent instance. |
| Drawflow | 0.0.60 | MIT | `pocs/poc-c/drawflow/` — **evaluated and dropped** (§11/§15.3: needed hand-rolled type-checking, execution engine, and can't reach multi-select at all); kept only as the comparison record, not a candidate going forward |

## Backend (pip, `backend/pyproject.toml`)

**New 2026-09-07**, minimal backend build (`docs/working-notes/outstanding-items/backend-auth-overview.md`,
[P1]): platform/framework/serial-library choice was already made and its license checked in
`docs/working-notes/backend-platform-decision.md` §6 before any code existed; this entry records what's
actually installed and verified now that it is. Flagged to Mike before installing per `CLAUDE.md`'s
dependency convention, applied to pip the same as npm. Versions/licenses below are from the installed
packages' own metadata (`pip show <package>`), not recalled from memory -- re-verify the same way after any
update, same practice as the npm tables above.

**Since 2026-10-24 the backend installs from a hash-pinned lock, not from `pyproject.toml`'s ranges.**
`backend/requirements.txt` is generated by `pip-compile --allow-unsafe --generate-hashes --extra test
backend/pyproject.toml backend/requirements-build.in` **in the Python CI uses (3.12)** and consumed with
`pip install --require-hashes`; the package itself is then installed `--no-deps --no-build-isolation -e ./backend`.
The interpreter matters: a 3.13 box omits aiohttp's `typing_extensions` (marker-gated to <3.13) and CI then refuses
the file -- the first attempt at this lock did exactly that. Regenerate it in the same change as any
`pyproject.toml` edit; `aiohttp>=3.9,<4` resolving fresh on every CI run was a real gap, since a malicious release
inside that range would have installed silently. AGENTS.md, "Third-party code: pinned, scriptless, gated".

| Package | Version installed | License | Notes |
|---|---|---|---|
| aiohttp | 3.14.5 | Apache-2.0 AND MIT (dual, per its own metadata) | HTTP/WebSocket server (`backend/src/thingstudio_backend/app.py`). Chosen over FastAPI specifically for not carrying Starlette/Pydantic/Uvicorn's weight for capabilities this backend doesn't need -- see `backend-platform-decision.md` §3. Installs from a prebuilt wheel; no arbitrary install script runs at `pip install` time. |
| pyserial | 3.5 | BSD (3-clause) | Serial I/O (`backend/src/thingstudio_backend/serial_relay.py`), wrapped in `asyncio.to_thread` rather than taking on the (dead-upstream) `pyserial-asyncio` -- see `backend-platform-decision.md` §4. Same package already tracked, unpinned, under "`test/hil/` tooling" below for a different, older use (`test/hil/run_fault_isolation_checks.py`) -- this is the first place it's a real pinned `pyproject.toml` dependency. |
| pytest | 9.1.1 | MIT | Test runner, `backend/test/`. Dev/test-only (`[project.optional-dependencies].test`), not a runtime dependency of the shipped backend. |
| setuptools | 84.2.1 | MIT | Build tool for the editable install, pinned in the same lock so `pip install --no-build-isolation` never fetches an unpinned copy from PyPI. Reads oddly as a dependency; it is there for the same reason the other hashes are. |
| pytest-asyncio | 1.4.0 | Apache-2.0 | `asyncio`-aware test support for `backend/test/test_ws_relay.py`/`test_middleware.py`'s `async def test_*` cases. Dev/test-only, same as pytest above. |
| esptool | 5.6.0 | **GPL-2.0-or-later** | Flashing a blank board (`backend/src/thingstudio_backend/firmware_flash.py`, 2026-10-25): run as a subprocess with a fixed argv, never imported or linked, so the backend stays Apache-2.0 and does not become a derived work. 5.x rather than 4.x because 4.x depends on `ecdsa`, whose HIGH advisory has no fixed version; 5.x drops `ecdsa`, `bitstring`, `tibs` and `argcomplete` and adds `esp-pylib`, `rich`, `rich-click`, `click`, `websockets`, `markdown-it-py`, `mdurl`, `pygments`. Redistribution: accepted, source and license shipped with each release (row below). |

Verified this session in a scratch venv outside the live-mounted repo (`/tmp`, not under `backend/`), same
discipline as the editor's npm-install workaround (`CLAUDE.md`) -- the actual `pip install` populating a real
venv under `backend/` is Mike's own step, run from a real Terminal, for the same shared-mount/cross-platform-
binary reason (`aiohttp` ships platform-specific compiled wheels, same hazard class as npm's native bindings).

## Bundled in the release archives (MVP item 7)

Since 2026-09-26 every release archive (`tools/make_bundle.py`, `.github/workflows/release.yml`) carries its own
Python and the backend's full dependency tree, so all of these are redistributed, not just used at build time.
Versions are pinned in `packaging/constraints.txt` (dependencies) and `tools/make_bundle.py` +
`packaging/python-build-standalone.sha256` (Python). Versions and licenses below are from the installed packages'
own metadata in a bundle built 2026-09-26 (linux-x86_64), not from memory. Change a pin there and here together.

| Component | Version | License | Notes |
|---|---|---|---|
| CPython (python-build-standalone, Astral) | 3.12.14, release `20260901`, `install_only_stripped` | PSF-2.0 (CPython); the build's bundled libraries (OpenSSL, SQLite, libffi, zlib, etc.) under their own licenses | Relocatable CPython per platform; each archive checked against a pinned SHA-256. License texts ship inside `python/` (e.g. `python/lib/python3.12/LICENSE.txt`). |
| aiohttp | 3.14.3 | Apache-2.0 AND MIT | Already listed under Backend; now redistributed. |
| pyserial | 3.5 | BSD-3-Clause | Already listed under Backend; now redistributed. |
| aiohappyeyeballs | 2.7.1 | PSF-2.0 | aiohttp dependency. |
| aiosignal | 1.4.0 | Apache-2.0 | aiohttp dependency. |
| attrs | 26.1.0 | MIT | aiohttp dependency. |
| frozenlist | 1.8.0 | Apache-2.0 | aiohttp dependency (compiled wheel). |
| idna | 3.20 | BSD-3-Clause | yarl dependency. |
| multidict | 6.9.1 | Apache-2.0 | aiohttp dependency (compiled wheel). |
| propcache | 0.5.4 | Apache-2.0 | yarl dependency (compiled wheel). |
| typing_extensions | 4.16.0 | PSF-2.0 | multidict/aiosignal dependency. |
| yarl | 1.25.1 | Apache-2.0 | aiohttp dependency (compiled wheel). |
| pip | 26.2.1 | MIT | Comes with python-build-standalone; not used at run time. |
| esptool | 5.6.0 | **GPL-2.0-or-later** | Flashing a blank board (Backend table above). Bundled so **Tools → Install firmware…** works in a packaged app; `esptool.py` sits in the bundle's `python/bin` and `firmware_flash.py` falls back to `python -m esptool`, since the launcher does not put that directory on PATH. esptool publishes no wheel: `make_bundle.py` builds its pure-Python wheel from the pinned sdist. **Accepted 2026-10-25 (Mike).** Each release attaches `esptool-<version>.tar.gz` (its complete source, hash-checked against `backend/requirements.txt` by `release.yml`), and every bundle carries `licenses/esptool-LICENSE`; `make_bundle.py` fails if that license is not there. |
| cryptography | 50.0.2 (48.0.1 on macOS x86_64) | Apache-2.0 OR BSD-3-Clause | esptool dependency, same version as the backend lock. It publishes manylinux 2_17, 2_28 and 2_34 wheels; `make_bundle.py` downloads the closure for the `manylinux2014` tag, so the 2_17 wheel is installed and the bundle keeps its 2.28 glibc floor (the plain install path picked the 2_34 wheel on a modern build host, see `check_glibc_floor`). **Intel macOS takes 48.0.1**: 49.0.0 was the first release with no macOS x86_64/universal2 wheel (arm64 only), and esptool 5.x no longer carries the `<49 on Darwin x86_64` cap that 4.x had. 48.0.1 still carries GHSA-jwv3-5hgf-82ww (exponential X.509 path building), accepted on 2026-10-25 for that platform only: esptool never builds certificate chains. `make_bundle.py`'s `PLATFORM_CONSTRAINTS` applies the override. |
| cffi | 2.1.1 | MIT | cryptography dependency (compiled wheel). |
| esp-pylib | 1.2.0 | MIT | esptool dependency (CLI, IDE and serial extras). |
| rich | 15.0.0 | MIT | esptool dependency. |
| rich-click | 1.9.9 | MIT | esptool dependency. |
| click | 8.5.0 | BSD-3-Clause | esptool dependency. |
| websockets | 17.3 | BSD-3-Clause | esp-pylib `ide` extra. |
| markdown-it-py | 4.2.0 | MIT | rich dependency. |
| mdurl | 0.1.2 | MIT | markdown-it-py dependency. |
| pygments | 2.21.0 | BSD-2-Clause | rich dependency. |
| reedsolo | 1.7.0 | MIT | esptool dependency. |
| intelhex | 2.3.0 | BSD-3-Clause | esptool dependency. |
| PyYAML | 6.0.3 | MIT | esptool dependency (compiled wheel). |
| pycparser | 3.12 | BSD-3-Clause | cffi dependency. |

## Documentation build tooling (pip)

Builds the user docs (`mkdocs.yml`, `docs/user-guide/`) into `site/`. Since 2026-09-23 the built site also ships
to users: the backend serves it at `/docs/` (`backend/src/thingstudio_backend/docs_site.py`), so
mkdocs-material's own CSS/JS (MIT) is redistributed inside every built copy, not just used at build time.
Versions and licenses confirmed 2026-09-23 from the installed packages' own metadata in a scratch venv
(`License-Expression`: mkdocs `BSD-2-Clause`, mkdocs-material `MIT`).

| Package | Version | License | Notes |
|---|---|---|---|
| mkdocs | 1.6.1 | BSD-2-Clause | Static site generator. Build-time only. |
| mkdocs-material | 9.7.7 | MIT | Theme (`mkdocs.yml`'s `theme.name: material`). Its CSS/JS is in every built site the backend serves. `theme.font: false`, so no Google Fonts are fetched or bundled. |
| playwright (Python) | 1.63.0 | Apache-2.0 | Drives headless Chromium for `tools/screenshots.py`. Build-time only; pinned in `docs/screenshots/requirements.txt`, not `docs/requirements.txt`, so a plain `make` doesn't install it. Pulls in greenlet 3.5.6 (MIT AND PSF-2.0), pyee 13.0.1 (MIT) and typing_extensions 4.16.0 (PSF-2.0). Versions/licenses from the installed packages' metadata, 2026-10-01. |
| Chromium (Playwright's build) | as pinned by playwright 1.63.0 | BSD-3-Clause and others | Downloaded by `playwright install chromium` in CI and `make screenshots`. Build-time only; nothing from it ships. |

**GoatCounter (docs-side visitor counting, added 2026-11-01).** Not a build or packaging dependency, so no
package pin: one of its two purposes is counted at page requests via `docs/user-guide/js/goatcounter.js`
(this is site code, not third-party), which on the public docs domain only loads `count.js` from
`ts-stats.minus1.com` — Mike's self-hosted GoatCounter **v2.7.0** instance (`/home/mike/goatcounter/`, same
url for thingstudio.net's landing page). Nothing redistributes: nothing bundles it, and the
copies the backend serves locally load nothing (the loader gates on `docs.thingstudio.net`). Counted data
is the landing page's: pages, referrer, browser, screen size, country — no cookies. Version checked
2026-11-01 from the running binary's own `version` output.

Both pinned in `.github/workflows/docs.yml`'s `pip install` step -- update the pin there in the same change if
either version changes here. Not gated by `CLAUDE.md`'s npm-specific install-flag rule (these are pip, not npm
packages), but flagged and tracked here per that rule's own spirit, same as `test/hil/`'s `pyserial` entry above.
Installing them is Mike's own step, run from a real Terminal -- same shared-mount reasoning as this project's
npm-install-from-the-sandbox restriction (`CLAUDE.md`).

## How this stays current

Per `CLAUDE.md`: any time a new npm package is installed (already
requires a flag-and-approve step), any time a new library gets vendored
(POC-style hash-verified copy, or otherwise), or any time a platform/
runtime component decision changes (a different ESP-IDF version, a
different MicroPython fork, etc.), this file gets a line added or updated
in the same change — not batched up for later. Before any public release,
design doc §12 still calls for an actual automated SPDX-based scan over
the real dependency tree as it exists at that point; this document is the
running ledger that scan gets checked against, not a replacement for it.
