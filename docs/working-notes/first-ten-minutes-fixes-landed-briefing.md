# First ten minutes — fixes landed on five boards (briefing)

Status: written 2026-12-09, end of session. Follows `first-ten-minutes-briefing.md` (the goal, rules and priorities
still hold; read it first). Results, board by board: `first-ten-minutes-results.md`. Rules recorded:
`decisions/first-ten-minutes-boards.md`. Release 0.17.0 cut from this work.

## What changed (both transports unless marked)

- **DTR/RTS set right after every port open, by connection kind.** One table, `editor/src/definitions/
  usb-connections.json`, read by `definitions/usb-connections.ts` and the backend's `usb_connections.py`; shipped
  to the App with the definitions. Known bridge vendors (CH340, CP210x, FTDI, Prolific): both low. Anything else:
  RTS low, DTR high. Fixed the C5-340X being held in reset by every host's RTS-high open. Internal data, not an
  interface (Mike).
- **App's Install runtime sends STOP_TO_PROMPT after each Ctrl-C**, as the install page does (frame from the
  protocol vectors, tested).
- **App Install firmware is the install page's steps** (Mike: "very slick"): board kind (ESP32 / Pico or nRF52 /
  Something else), Connect reads the chip (`POST /api/firmware/detect`, esptool `chip-id --after no-reset`), images
  for that chip only, confirm, Write with a percentage, Install runtime. The old dialog is **Advanced…**.
  - Kind C (MicroPython's own USB): `enter_download_mode()` does one esptool run first, expected to lose the port
    as the USB device swaps; `wait_for_port()` waits for a native-USB port to settle around esptool runs.
  - UF2: images matched to the drive through processor `flash.uf2BoardIds` (interface change, Mike approved);
    non-bootloader drives refused (no `INFO_UF2.TXT`); a drive still mounted 15 s after the copy is a failure (the
    board ignored the image); the new serial port is found and Install runtime offered; an unrecognised board is
    named from its `INFO_UF2.TXT` and the user's own .uf2 is accepted in the same dialog.
- **Failure popup** (decision 2026-12-08) for connect, no reply, Install runtime and deploy failures, setup page
  and editor. Out of memory keeps its power-cycle dialog instead.
- **Board descriptor `addressable`** (labels in `pins`) and **node descriptor pin `addressable: true`** (neopixel
  sets it): the LED hint and a compile warning send WS2812 LEDs to neopixel. Both interface changes, Mike approved.
- Messages: refused picker vs cancel; write stopped with the port gone says "disconnected"; App wrong-chip flash
  names the chip; no-reply advice puts reset first; runtimeBuild hint no longer suggests a reinstall; a busy port
  fails at once; runtime download bounded at 30 s; a booting board gets 8 s more before "no HELLO"; Install runtime
  ends "Done: … restarts by itself" (it read as hung); UF2 writes say they keep files; Firefox named.
- Progress percentages beside the write and install bars. "Something else" board kind on both pages.

## Tested (results table: `first-ten-minutes-results.md`)

| Kind | Board | Web | App |
|---|---|---|---|
| A, bridge, RTS→EN | ESP32-C5-340X UART (CH340E) | install, connect after the fix | install, connect, flash 460800 |
| A, bridge, two-transistor | CYD (CH340) | install, connect, chip detect | install, connect |
| B, USB-Serial/JTAG | C5-340X native socket | not run | install, connect |
| C, TinyUSB (ESP32-S3) | Freenove FNK0104S | install; Connect says hold BOOT (can't follow the device swap) | detect, write, install, connect |
| D, UF2 | Raspberry Pi Pico | install, connect | write, install, connect |

No line state silenced any native-USB board's output; only the C5's direct RTS→EN wiring was held by an open.

## Still open

- Web write of a ThingStudio image on the CYD/C5 from the live site (the local dev server has no images).
- Web Connect on a kind C board can't follow the board into download mode (new USB device, no grant): the
  message says hold BOOT. A second requestPort on a user click could follow it; not tried.
- First console line after a restart can be garbled (boot line plus half a frame): known, cosmetic.
- A Feather RP2040 matches `RPI-RP2` and gets the Pico image; no per-board catalogue entries (Mike: say reasonable
  things for every MicroPython board, don't chase each one).
- A TinyUSB board can hang when its host dies with the port open (Freenove, backend killed): power cycle clears it.
- `outstanding-items.md` has Mike's own uncommitted change; leave it out of commits.

## Environment (Mac mini, this session)

- Backend from the repo: `.venv/bin/thingstudio-backend --no-browser --log-level INFO` (run with `nohup … &`, log
  to the scratchpad). Restart it after backend changes. It holds a board's port while an editor page is connected
  through it, so a second page can't open that port (macOS also lets two openers share a port and split bytes:
  `lsof /dev/cu.…` names the holder).
- Backend tests: `cd backend && ../.venv/bin/python -m pytest -q` (456). ruff isn't installed; lint not run.
- Editor (on the Mac directly, not a sandbox): `./node_modules/.bin/tsc --noEmit`, `./node_modules/.bin/vitest run`
  (1566), `npm run build` for the App's `editor/dist`, `npm run build:cli` for `dist-cli`.
- The setup page exists only in the online build: `npm run dev:online -- --port 5199 --strictPort`, then
  `http://localhost:5199/setup.html`. It has no firmware images, so ThingStudio images show "not on this site".
- Docs: `python3 tools/docs_lint.py`. Firmware gate: `python3 tools/firmware_targets.py current`.
- Hardware: ts-rig MCP, config `~/Src/CTest/ts-rig/rig.json` (read at start only; a `c5-uart` entry on port 3 was
  added but needs a ts-rig restart). Never run uhubctl directly (it was run once this session, status only). Test
  scripts used: pyserial line-state checks and WebSocket clients for install/connect, in the session scratchpad.
- Web Serial picks need Mike's click; Claude in Chrome reads the console and page.
