# First ten minutes — results

Status: in progress, 2026-12-08. Results for `first-ten-minutes-briefing.md`; how each transport is driven:
`first-ten-minutes-drivers.md`. Each finding is stated for a kind of connection, with its mechanism.

## Boards run so far

| Board | Kind | USB ids | USB serial number | Reset wiring |
|---|---|---|---|---|
| CYD (ESP32-2432S028) | A, bridge | 1A86:7523 (CH340) | none | usual two-transistor auto-reset |
| ESP32-C5-340X (C5-KITC-A V1.2), UART socket | A, bridge | 1A86:7523 (CH340E) | none | RTS drives EN directly; BOOT not wired (board notes) |
| Same board, native socket | B, USB-Serial/JTAG | 303A:1001 | MAC address | the peripheral's own reset logic |
| Freenove ESP32-S3 4" display (FNK0104S) | C, TinyUSB under MicroPython | 303A:4001 (ROM: 303A:1001, same port name) | yes | esptool's reset via the CDC lines |

## Table (kind × question × transport)

Web = Chrome on macOS, web.thingstudio.net 0.16.1. App = backend from the repo at 69ab5bd3, editor 0.16.1.

| Kind | Question | Web | App |
|---|---|---|---|
| A (CH340, RTS→EN) | 1 Pick | works: listed as "USB Serial (cu.usbserial-14620)" beside two Bluetooth ports; nothing tells the user which | works better: lists all three with descriptions, Bluetooth marked "n/a", picks the board itself ("found a board on … click Connect") |
| A | 2 Into bootloader | works: signals alone, first attempt | works: signals alone. But the flash dialog doesn't detect the chip: defaults to ESP32 / WROOM; Flash with defaults gives "esptool exited 2 at A fatal error occurred: This chip is ESP32-C5, not ESP32. Wrong --chip argument?" (nothing erased) |
| A | 3 Across replug | one human step: Chrome drops the grant (no serial number), so a new pick. Editor says only "NetworkError: The device has been lost." | |
| A | 4 Out of bootloader | works: esptool-js RTS hard reset; any later port open resets the chip anyway | |
| A | 6 Install over ThingStudio image | **can't, badly**: board held in reset (below) | **can't, badly**: same hold (pyserial raises RTS on open); went through 2 s after a second opener dropped the lines |
| A | Editor connect | **can't, badly**: board held in reset, blamed on missing MicroPython (below) | no HELLO, "New board? Install MicroPython" (board had MicroPython, no boot file: the advice names the wrong step) |
| A | Flash write speed | 115200 after esptool-js's own fallback: 2 MB in 124 s (Chrome), 122 s (Firefox) | 460800 held: 32.4 s, hash verified |
| A | Deploy blink | works mechanically; **nothing blinks** (WS2812, below) | |
| C (Freenove S3) | Lines vs output | the runtime answers under all four DTR/RTS states; no state resets it. The native row (DTR high, RTS low) holds | |
| C | Install, connect | | install 23 s (stock MicroPython, whole runtime), connect HELLO 0.5 s. A connect straight after the install's reset meets the port mid-swap ("Device not configured") |
| C | Flash (App, new dialog) | | every other esptool run failed: the reset into download mode swaps the USB device (4001 → 1001) under esptool. Fixed: a kind C port is put into download mode first, then waited for; detect leaves the chip there for Write. Detect 5 s, write ~20 s |
| C | Web install | Install runtime 6 s (17 files, precompiled), once the board answered. Before that, 60 s of "no reply": the runtime had hung when the backend was killed holding the port; a power cycle cleared it | |
| C | Port busy (web) | page used to wait 60 s before "Close anything else using it"; now at once (a plugged-in port that won't open is busy) | |
| A (CYD, CH340, two-transistor circuit) | Lines vs output | only RTS high + DTR low resets it (the usual circuit's reset state); both high (what hosts set on open) is harmless, which is why the CYD never showed the C5's hold; both low (our bridge setting) is idle on both circuits | |
| A (CYD) | Install, connect | web install OK, but "The board is restarting." as the last line read as hung (Mike): now "Done: … The board restarts by itself; nothing more to do here." Connect: chip found by signals alone (ESP32-D0WD-V3) | install OK, connect HELLO 0.7 s, flow resumed |
| A (CYD) | Production run, 0.17.0 | web.thingstudio.net, end to end (Mike, 2026-12-09); only note: the next step after Install runtime should be a popup, now added | |
| D (Pico, UF2) | Flash (App) | | first try wrote the Seeed XIAO nRF52840 image (listed first; the Pico ignored it) and reported success. Fixed: images matched to the drive through processor `flash.uf2BoardIds`; a drive still mounted 15 s after the copy is a failure; non-bootloader drives (a Time Machine disk was first in the list) refused. Second try: written, new port found, Install runtime offered |
| D | Files across a UF2 write | | a UF2 write keeps the board's files: the old runtime and any flow survive. The "erases everything" wording was wrong for UF2 boards; fixed on both pages and in the docs |
| D | Web install, connect | Install runtime 5 s on a running runtime (stopped in 0.1 s, no reset); editor connect, HELLO 0.3 s. First console line garbled (boot line + half a frame), the known first-line-after-restart quirk | |
| D | Lines vs output | the runtime answers under all four DTR/RTS states (MicroPython 1.29 rp2) | connect, HELLO 0.3 s |
| A | Web rerun after the fix | Install runtime 1.3 s, no reset press; connect, HELLO 3.8 s (the open resets the board). A false "[no HELLO] Runtime still starting" at 3 s: the wait was shorter than the boot. Fixed: a board seen booting gets 8 s more | install 1.6 s, connect HELLO 4 s |
| B (C5 native) | Lines vs output | REPL answers under all four DTR/RTS states (pyserial, 2026-12-09); opening with DTR low resets the chip, with DTR high it doesn't | |
| B | 6 Install, connect | | after the fix: install 0.3 s on a running listener; connect, HELLO in 0.2 s |

| A | 5 Power cut mid-flash | works: caught in 3 s, "Write failed at 30% (Serial data stream stopped: Possible serial noise or corruption.) …Connect and write it again… try another USB cable". Cause misnamed (device lost, not noise); `port.connected` would tell. Reconnect by signals alone (ROM untouched) | |
| A | 7 Port busy (ts-rig holding it) | **can't, badly**: macOS lets both open it; bytes split between the two; editor says "No reply… New board? Install MicroPython." | |

**Firefox 162** (macOS), same board: asks for a site permission before the first port list; lists only "USB
Serial" (no Bluetooth ports, unlike Chrome); write took 122 s (115200 fallback, as Chrome); **Install runtime held
in reset as in Chrome**, reset button no help, ends after the timeout with "No reply; probably no MicroPython yet,
install it first" on a board written 30 s earlier. Question 3 skipped: both pages call `requestPort()` on every
click and never reuse a grant, so a replug always means a new pick in either browser.

**Safari** (from code, not run): the editor's banner names Chrome or Edge and the App, one line; the setup page's
`#noSerial` names Chrome or Edge only, no App. Neither names Firefox; `edition.ts`'s comment says Firefox gets the
demo, which is out of date.

## Bad failures found

1. **Opening the port holds a board in reset where RTS drives EN** (kind A boards without the two-transistor
   auto-reset circuit), **on both transports.** Chrome and Firefox raise RTS when they open a port, and so does
   pyserial's default open in the App (`serial_relay.py` and `ws_relay.py`'s raw port leave `dtr`/`rts` alone by
   design, pending a per-board check); nothing in our code lowers it.
   - Install runtime (`raw-repl/web-serial-link.ts` `openSerialLink`): waits, then tells the user to press reset
     or replug. Neither helps while RTS holds EN low.
   - Editor connect (`protocol/transport.ts:118`): prints "opening the port does not reset the board" (false), then
     "[no HELLO] … New board? Install MicroPython." The board had the runtime; the status chip says Connected.
   - Shown: `setSignals({dataTerminalReady:false, requestToSend:false})` on the open port from the page console; the
     waiting install finished within 3 s and the editor received HELLO at once.
   - Fix is kind-dependent: bridges want both lines low (idle for both reset circuits; DTR high with RTS low pulls
     IO0 low, so a later reset would land in the bootloader). Native USB CDC under MicroPython may drop output
     with DTR low, so it should keep DTR high and lower only RTS. **Tested on kind B (C5 native, 2026-12-09)**:
     output under every DTR/RTS state, and DTR high avoids a reset at open. Kind C (TinyUSB) still untested.
   - **Fixed 2026-12-09**, both transports, from one table (`editor/src/definitions/usb-connections.json`, read by
     `definitions/usb-connections.ts` and the backend's `usb_connections.py`): known bridge vendors get both lines
     low; anything else RTS low, DTR high. Web: `openSerialLink` and `WebSerialTransport.connect` take the signals
     from their callers. App: `SerialConnection`, and the raw ports for Install runtime and Remove flow. Kind A
     rerun pending (needs the UART socket on the rig).
   - Also found on kind B: the App's Install runtime sent only Ctrl-C, which a running listener ignores, so with the
     board no longer reset at open it waited 60 s. Now it sends STOP_TO_PROMPT after each Ctrl-C, as the install
     page does (frame from the protocol vectors, tested).
2. **Blink on a WS2812 LED reports success and nothing happens.** The editor's LED hint says "RGB_LED = GPIO 27.
   Use one in gpio out to blink it"; gpio out can't drive a WS2812; deploy says "flow is running". The board
   descriptor has no way to say an LED is addressable. **Fixed 2026-12-09 (Mike approved the interface change):**
   board descriptor `addressable` (labels in `pins`), C5's `RGB_LED` marked; the LED hint sends it to neopixel. A
   compile warning for gpio out on such a pin needs a node-descriptor field (neopixel declares an ordinary output
   pin too): not done, Mike's call. Checked on the board 2026-12-09: `test-flows/neopixel-c5-340x.flow.json` (neopixel, GPIO 27, GRB) steps
   red, green, blue, off in step with the console.

3. **The App ran whatever esptool was first on PATH** (4.13 here), not its pinned 5.6. **Fixed** 2026-12-08:
   `esptool_command()` now always runs this Python's module (override kept); test updated.

## Smaller findings

- **460800 never reached on the web (kind A).** esptool-js changes baud by reopening the port; the reopen resets
  the chip (RTS→EN), the stub is lost, esptool-js falls back to 115200 by itself. Write: 2 MB in 124 s. Nothing on
  the page says so. Compare with the App (pyserial changes baud without reopening).
- **Fixed 2026-12-09:** a refused picker now says the browser refused it, and a cancel is a plain "no port
  chosen" (install page and editor). A write that stops with the port gone says the board disconnected. The App's
  wrong-chip flash says which chip the board is and what to pick. Failures in connect, no reply and Install
  runtime open a popup on both pages. Progress bars show a percentage. Browser wording names Firefox.
  No-reply advice puts reset first. The runtimeBuild hint no longer suggests a reinstall.
- **A refused `requestPort()` reads as "No port chosen"** (`install/main.ts`, both buttons): the error is
  discarded, so a security refusal looks like a cancel. The editor shows a cancel as "[connect failed] Failed to
  execute 'requestPort'…: No port selected by the user."
- **"[runtime build check] … Clicking Install runtime again records it"** shows on every ThingStudio image, where
  `runtimeBuild` is always null (runtime frozen in, install writes only `main.py`): advice that can't work.
- The picker closes when Chrome loses focus (macOS): not ours; matters only for instructions.
- Opening the port from pyserial on macOS also resets this board (POWERON on every ts-rig attach), despite
  `dtr=rts=False` set before open: the driver pulses the lines at open. Relevant to the App's raw REPL.

- **The write's progress bar has no figure** (Mike, 2026-12-08): at 115200 it moves slowly enough to look stalled.
  Show "Writing… 41%" beside it (and the install's bar likewise).

## Changes 2026-12-09 (later)

- The App's Install firmware is now the install page's steps (Mike: "the web flash dialog is very good and clear, the
  App much less so"): kind buttons, port picked, Connect (backend `POST /api/firmware/detect`, esptool chip-id),
  images for that chip only, confirm, Write with a percentage, Install runtime. The old dialog is Advanced….
- Node descriptor: `addressable: true` on a pin field (neopixel sets it); a plain output on a board's addressable
  LED warns at compile time.
- Deploy failures open the failure popup too (out of memory keeps its power-cycle dialog instead).

## Not yet run

Web: questions 5 (interrupt), 6 (other starting states), 7 (port busy); Firefox for 1–3; Safari's message. All of
the App. Kinds B–E.
