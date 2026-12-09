# First ten minutes — driving each transport without a person (phase 1)

Status: proposal for Mike, 2026-12-08. Phase 1 of `first-ten-minutes-briefing.md`. Nothing here has run on the rig
yet. Nothing in it changes an interface.

## ThingStudio App: scriptable today, no core change

Every step the editor takes goes through the backend's own code, so a test client using the same entry points tests
the App path. It does not need `test-flows/device_cli.py`, which runs `mpremote` and `hil_common` directly and so
skips the backend.

| Step | Entry point | Code |
|---|---|---|
| Flash | `POST /api/firmware/flash` `{target:{kind:"serial",value:port}, family, build, version}`, then poll `GET /api/firmware/jobs/{id}` | `admin_api.py`, `firmware_flash.py` (esptool subprocess, 460800, `--erase-all`) |
| UF2 flash | same, with `target.kind:"volume"` | `firmware_flash.py` `Uf2` (file copy) |
| Install runtime | WS `/ws` text `{type:"install_runtime", port, baudrate}` → `install_runtime_status` / `_progress` / `_result` | `ws_relay.py`, `runtime_installer.py`, `raw_repl.py`, `board_recovery.catch_prompt` |
| Connect + deploy | WS `{type:"connect", port}`, then binary WS messages, one protocol frame each | `ws_relay.py` relays; the frames come from `test/hil/hil_common.py`'s `deploy_message` |
| Console | WS text `{type:"debug", …}` | `ws_relay.py` |

Proposal: one small test script (`test/rig/app_driver.py`, a test-only file) using aiohttp's WebSocket client,
which the backend already depends on, and `hil_common` for the frames. It reports each step's named state and
failure text verbatim. "Flow running" means `resumed persisted flow` or the flow's own output on the console.

Without `compiled`, `install_runtime` installs `.py` source. The editor sends `.mpy`. Pass the editor's compiled
files, or note the difference in each result.

**Found while reading:** `esptool_command()` (`firmware_flash.py:111`) prefers any `esptool.py`/`esptool` on
`PATH` over the pinned `esptool>=5.6` in the backend's own Python. On this Mac, `esptool.py` on a login shell's
`PATH` is **v4.13** (`~/Library/Python/3.9/bin`). The running backend's `PATH` doesn't include that directory, so
it gets 5.x, but a user's machine with an old esptool on `PATH` would flash with it. The two major versions
differ in reset handling and option spelling. This is a priority-3 case (fails badly, differently per machine). The
fix is to prefer `sys.executable -m esptool` and keep the env override. Not done yet.

## ThingStudio Web: needs real Chrome for questions 1–3

The web flasher is `/setup` (`editor/src/install/main.ts`, esptool-js 0.7.1). The runtime install is
`editor/src/raw-repl/` over `web-serial-link.ts`. It already has a little connection-kind logic, on the web only:
`connectFailureLine()` and `isRomUsbBootloader()` in `editor/src/install/catalogue.ts` (Espressif VID, the
USB-Serial/JTAG PID 0x1001, the ROM OTG PIDs 0x0002/0x0009). The App has none. Esptool's own reset is all it
does.

Options, in the order I'd use them:

1. **Real Chrome by hand: Mike clicks, I drive the rig and read the page console.** Answers the picker and grant
   questions (1–3) faithfully. Slow, but these questions need only a few runs per kind.
2. **Real Chrome with computer use** (the `computer-use` skill), to click the native port picker. Same fidelity
   as 1 without Mike, if the picker is reachable that way. Try it once on the kitchen-sink board. Claude in Chrome
   can't do this: the picker is browser UI, not page content.
3. **Pre-granted ports by policy** (`SerialAllowUsbDevicesForUrls`). Removes the picker, and with it question 3's
   real behaviour: a pre-grant by VID/PID would hide whether a replug loses the grant. Only for repeats of 5–7.
   On an unmanaged Mac, check whether Chrome honours it from `defaults write com.google.Chrome` at all.
4. **Node harness over the same TS modules.** Needs a native npm package (`serialport`), which needs Mike's OK
   (AGENTS.md npm rules). It tests esptool-js and our raw REPL, not Chrome. Only worth it if 5–7 need many
   repeats. **Not proposed yet.**

Firefox isn't installed on the mini. The briefing's Firefox column needs it installed (Mike's call).
Chrome is. Safari is there for the "no Web Serial" message check.

## Shared code for connection kinds (looking ahead to priority 2)

The kind table (VID/PID → kind → automatic attempt → human step) exists only in TypeScript, on the web. Both
transports need it. To keep one copy, make the table data, read by both `catalogue.ts` and `firmware_flash.py`,
the same pattern as `firmware/builds.json`. Where it lives and its shape is a decision for later. If it becomes a
cross-subsystem format, it is an interface (Mike's permission).

## Decisions for Mike

1. Write `test/rig/app_driver.py` as above? (Test code, no core change.)
2. Web: start with option 1 (you click), try option 2 (computer use) on one board?
3. Install Firefox on the mini for the Firefox column?
4. Fix `esptool_command()` now (small, generic), or log it and keep to the mapping first?
