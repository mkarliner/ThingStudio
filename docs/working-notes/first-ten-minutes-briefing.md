# First ten minutes on real boards — briefing

Status: written 2026-12-08 (third revision). **Supersedes `install-matrix-briefing.md`**, whose goals and priorities
were wrong. For a Claude Code session on the **Mac mini** in `~/Src/ThingStudio`: the rig and the ts-rig MCP are
there and nowhere else. Mark `install-matrix-briefing.md` superseded and replace its line in `BRIEFINGS.md`.
Background: `online-editor-webserial-briefing.md` (built and hand-tested 2026-11-18), `hardware-test-rig-scoping.md`
(its per-board goal is superseded, see "Not the goal").

## Goal

**A newcomer with any board gets through the first ten minutes:** flash it, install the runtime, run the starter flow
from the getting-started docs. Where that can't work for their board, ThingStudio **fails well**: it stops once and
says what happened, the figure that names it and what to do next.

**The failure is a popup, not only a console line** (Mike, 2026-12-08): the console is too easy to miss among other
output. A few short lines are fine; it must be short enough that eyes don't glaze over. Link to the docs page for
the rest; the console keeps the line for bug reports. Same dialog on both transports.
Rule: `decisions/first-ten-minutes-boards.md`.

Both transports, and **we need to know how they differ** (Mike, 2026-12-08):

- **ThingStudio Web**: WebSerial in Chrome/Edge on a desktop, esptool-js, the TypeScript raw-REPL install; UF2
  boards by drag. Most newcomers start here.
- **ThingStudio App**: the backend's native serial, esptool, `raw_repl.py`.

Where the web can't do something the App can, the web says so and points at the App.

**The output is code and docs that do this, generically.** Test results only show what to fix.

## Scope

- **Every board used so far is at Mike's desk.** Mike plugs them in and swaps them; ask him for the next one.
- **Phones and tablets are out of scope:** the editor needs a desktop-sized screen. (Web Serial is arriving on
  Android; not our concern now.)
- **Browsers.** thingstudio.net, last quarter (GoatCounter, 2026-09-08 to 12-08): Chrome 60%, Safari 28%, Firefox
  12%, Edge ~0%. **Firefox has had Web Serial since 151 (May 2026)**, and the web editor decides at run time from
  `"serial" in navigator`, so Firefox should already get the board controls; untested, and the docs say Chrome or
  Edge. Run the web column in Firefox as well as Chrome, at least for questions 1–3; note any difference (Firefox
  may ask for a site permission first). Safari has no Web Serial: check that a Safari visitor is told, in one line,
  which browsers can reach a board (now including Firefox) and about the App. Fix the docs wording in the same change.
- The rig is one Mac. Windows and Linux behaviour (drivers, permissions) is **not covered**: list what's known from
  documentation in the report, and make sure messages don't assume macOS.

## Priorities, in order

1. **Map how boards get into and out of the bootloader, and what each transport can do about it**, by kind of USB
   connection, not by board (below).
2. **Make both transports act on that generically:** work out the connection kind from what the port reports, do
   what the transport can do, and for the rest fail well with the one generic human step, or (web) a pointer to the
   App.
3. **Fix every place either transport fails badly:** a hang, a silent wait, a misleading message, blame on the wrong
   thing ("no reply" for a port that re-enumerated), a retry chain, or success that wasn't (flow not running).
4. **Docs by symptom** (`debugging.md`, `faq.md`, `in-your-browser.md`), so they hold for boards we've never seen.
5. Only then, if Mike wants it, repeat runs and timings.

## Generic, not per-board (Mike, 2026-12-08)

The boards are a cross-section of hundreds of board/processor/USB combinations. **Making them work is not a pass.**

- Code decides from what the hardware and the transport report: USB vendor/product ids (`getInfo()` on the web,
  the port's descriptors natively), the chip esptool reads, whether the port is still there, what the REPL prints.
  **Never a board name.** Vendor/product ids name a kind of connection (bridge chip, the chip's own USB, its ROM
  bootloader), not a board: esptool itself tells native USB from bridges this way.
- Every finding is stated for a kind of connection, with the mechanism (USB, ROM, OS or browser rule). "Board X
  failed" is not a finding until it is explained at that level. Check a finding on a second board of the same kind
  before generalising it.
- Unknown boards are the normal case (`AGENTS.md`, "Unsupported boards").
- Recorded: `decisions/first-ten-minutes-boards.md` (2026-12-08).

## What we already know (Mike, 2026-12-08)

Boards vary widely in how they can be flashed, especially ESP32s:

- some can be reset and flashed over serial alone;
- some need to be put into boot mode by hand;
- some need a power cycle;
- reset doesn't work on all of them while the port is open; and more.

So entering and leaving the bootloader is the centre of this work. The answer is **not** a per-board recipe. It is a
generic sequence, decided before anything is sent: one automatic attempt chosen by connection kind; if the
bootloader doesn't answer, one message naming the generic human step (boot mode by hand, or unplug and replug); then
stop. That is one path with a named human step, not a recovery chain (`AGENTS.md`).

## What the documentation says (research, 2026-12-08; verify on the rig, don't assume)

Web Serial / Chrome:

- **A grant survives a disconnect only for USB devices with a serial number.** Chromium matches VID, PID and serial
  number to recognise a reconnected device; without a serial number, no persistent permission. Many cheap bridge
  chips report none. So on the web, **a replug or power cycle can mean picking the port again**, and a device that
  re-enumerates as a different VID/PID (ROM bootloader on native USB) always needs a new pick.
  ([whatwg/usb#269](https://github.com/whatwg/usb/issues/269),
  [Chromium 40603963](https://issues.chromium.org/issues/40603963))
- **A new pick needs a user gesture**, so the page can never follow a re-enumeration by itself; it can only ask at
  once and say why. The 2019 Chromium tracker describes exactly the flash case: bootloader mode looks like a new
  device and needs permission again. ([Chromium 40594064](https://issues.chromium.org/issues/40594064))
- The picker lists ports when it opens (at least historically); a board plugged in afterwards may not show until the
  picker is reopened. Verify.
- `getInfo()` gives only vendor and product ids: two identical boards look the same.
- Disconnects surface as a `disconnect` event and a `NetworkError` on the streams; `SerialPort.connected` (Chrome
  130+) tells "unplugged" from "closed". A stream lock left held makes `close()` fail and the next open say "already
  open".

ESP32 boot and reset (esptool docs):

- **Bridge boards:** DTR/RTS drive GPIO0 (or GPIO9) and EN through an auto-reset circuit. It fails when the lines
  aren't wired, are wired differently, or the EN capacitor is missing (unreliable, worse on Windows). Then: hold BOOT,
  tap EN/RESET. ([boot mode selection](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/boot-mode-selection.html))
- **USB-Serial/JTAG (VID 0x303A, PID 0x1001):** its own reset sequence (`--before usb-reset`). **RTS is a core reset
  that does not re-sample the strapping pins, so a chip put in download mode by hand may stay there** after the flash.
  `--after watchdog-reset` gets it out but may re-enumerate. Closing or opening the port can toggle RTS and reset the
  chip. ([advanced options](https://docs.espressif.com/projects/esptool/en/latest/esp32c3/esptool/advanced-options.html))
- **S2 USB-OTG ROM (VID 0x303A, PID 0x0002):** a different device from the running firmware; the port changes after
  the first flash.
- Firmware that turns off or reconfigures the chip's USB makes the port vanish; only manual boot mode gets back in.
- Linux asserts RTS on open (can hold an ESP32 in reset); needs `dialout`; ModemManager may grab ports.
- A port held by another program is the commonest "bootloader won't respond". Brown-outs during flashing look like
  connection errors.

Field experience (ESPHome Web, WLED): the standard advice is "hold BOOT while selecting the port until it starts";
Windows CH340 driver versions matter. These are the same limits, met by many users.

## The connection kinds (start here; change the split if the evidence says so)

- **A. USB-UART bridge** (CP210x, CH34x, CH343, FTDI…): port survives a chip reset; signals reach EN/GPIO0 only if
  the board wires them; may have no USB serial number.
- **B. The chip's own USB-Serial/JTAG** (C3/S3/C5/C6…): one device for app and ROM; its own reset; re-enumerates.
- **C. The chip's own USB OTG / TinyUSB CDC** (S2, some S3 builds): ROM bootloader is a different device.
- **D. UF2 drive** (RP2040/RP2350, nRF52): no serial flashing; `machine.bootloader()` from a running board.
- **E. Other MicroPython boards:** flashing isn't ours; runtime install and deploy over the raw REPL.

## The questions, for each kind × each transport

1. **Pick / find:** does the port appear; can the user tell which it is?
2. **Into the bootloader:** signals alone / needs boot mode by hand / needs a power cycle? Does it depend on the port
   being open or closed, or on how long it was closed?
3. **Across re-enumeration or replug:** does the transport get the board back (native: find the new port; web:
   grant kept or a new pick)? How long does it take?
4. **Out of the bootloader:** does the new firmware start, or does it need RESET or a replug?
5. **Interrupted** (ts-rig power cut) mid-flash, mid-install, mid-deploy: noticed at once, named, recoverable?
6. **Runtime install over whatever is there:** fresh MicroPython, other firmware, a running runtime, a crashing flow,
   safe mode.
7. **Port busy:** held by another tab, the App, or ts-rig.

Output: one table, kind × question, a column per transport: **works / one generic human step (which) / can't (web:
use the App)**, with the mechanism behind each cell. The differences between the transports are the point.

## Not the goal (where the last briefs went wrong)

- **Not a per-board profile**, reset recipes or board-specific steps in board definitions
  (`hardware-test-rig-scoping.md`, "Why it matters" and "Feeding it back": amend them to say so).
- **Not a board × step matrix with timings and success rates** as the deliverable.
- **Not making the desk's boards pass.** A fix that works because we know the board is not a fix.
- **Not fixing what already fails well**, nor adding retries or recovery chains to make a run pass.
- **Not rig work** beyond what a test needs; no CTest reset statistics unless a bad failure needs explaining.

If the work drifts into any of these, stop and check with Mike.

## Phase 1 — how to drive each transport without a person (write up, Mike decides)

**App:** `POST /api/firmware/flash` + `GET /api/firmware/jobs/{id}` (`admin_api.py`, `firmware_flash.py`); find how
runtime install and deploy are reached (backend WebSocket, `interfaces/protocol/`). If not scriptable, propose the
smallest core change. **Interface changes need Mike's permission.**

**Web:** what matters is Chrome's own behaviour (picker, grants, re-enumeration), so a harness that bypasses Chrome
can't answer questions 1–3. Evaluate:

- **Real Chrome, scripted**, with ports pre-granted if possible (e.g. the `SerialAllowUsbDevicesForUrls` policy).
  Check a pre-grant doesn't hide question 3; if it does, answer 3 by hand.
- **Real Chrome by hand or computer use** for the picker and re-grant questions.
- **A Node harness over the same TS modules** (`WebSerialTransport`, `editor/src/raw-repl/`, the esptool-js runner)
  only for repeats of questions 5–7. The adapter must act like Chrome: a gone device is a dead port, never reopened
  by path. Needs a native npm package: warn Mike first, npm rules in `AGENTS.md`.

## The sample

One board per kind first, then a second of the same kind to test whether a finding belongs to the kind: bridge
(kitchen-sink C3 CH343, classic ESP32/CYD), USB-Serial/JTAG (C3, C5, Freenove S3 native port), OTG (S2 Mini), UF2
(Pico, Pico W, Pico 2, XIAO nRF52840 if found), the Freenove S3 through each socket (same chip, kinds A and B). Note
which bridge boards report a USB serial number: it decides whether the web keeps the grant across a replug.

## Rig facts (safety first)

- **ts-rig** MCP, registered in Claude Code at user scope; code and README in `~/Src/CTest/ts-rig/` (v0.3.0). Use
  `power`, `power_cycle_capture`, `console_read/wait/write`, `release`/`attach`. ts-rig holds the port when attached:
  `release` before Chrome or the backend uses it, `attach` after.
- Power goes through the Dell monitor's hub, uhubctl location `20-6`. **Port 1 is the mouse, port 5 the monitor's
  controller. ts-rig allows ports 2–4 only. Never run uhubctl directly.** Update `~/Src/CTest/ts-rig/rig.json`
  whenever Mike swaps boards. A two-port board is only off when both its ports are off.
- A ts-rig power cycle is a fair stand-in for a newcomer's unplug, including on the web, where it may cost the grant.
- **"Flow running" is `resumed persisted flow` or the flow's own output, never `LISTENER_READY` alone:** safe mode
  prints it too. Three resets within 10 s of each other put a board in safe mode until the next deploy (Mike's call
  to change; note it if a newcomer path hits it).

## Fixing

For each bad failure: the smallest generic change that makes it fail well, keyed on connection kind, in code both
transports share where they share it. A fake-port test (`editor/test/raw-repl.test.ts`,
`backend/test/test_raw_repl.py`), a docs entry by symptom, then rerun that question. Report: the table, the bad
failures and what was done about each, what's left for Mike, what isn't covered.

## Rules

- The repo's `CLAUDE.md`/`AGENTS.md`. Commit only when Mike says; hand him zsh commands, no comments in the block.
- Only boards on the rig. Fake nothing; a rig fault reported as a ThingStudio fault poisons the finding. If something
  can't be run as planned, stop and say why.

## Continuation: open from the planning session (2026-12-08, chat on the MacBook Air)

Written away from the desk; no hardware run yet. Before phase 1:

- **Separate Web Serial faults from board faults by comparison.** Same board, same state, same step, on both
  transports: the same failure on both is the board or its USB path; a failure only on the web is Web Serial or
  esptool-js. The Freenove two-port S3 sharpens it: one chip, bridge port and native port. Mike's experience so
  far: Web Serial itself looks stable; he hasn't been able to separate its problems from board problems.
- **Read the Tasmota installer before writing detection code.** `tasmota-esp-web-tools` (Jason2866's fork of ESP
  Web Tools) picks the firmware build by connection kind (`usbInterface`: native USB-JTAG/OTG vs UART bridge) and by
  flash size, defaults to 115200 baud (2 Mbps optional), and prompts to erase on a new install. Its flasher is
  Jason2866's WebSerial_ESPTool (not esptool-js). Read how it tells the kinds apart and handles a vanished port;
  report before reusing anything (a new dependency needs Mike's OK). Note our 460800 default hasn't been checked
  across connection kinds.
- **Other web tools, for the record:** ESP Web Tools (ESPHome, WLED), Espressif ESP Launchpad, Adafruit WebSerial
  ESPTool, Meshtastic web flasher, ViperIDE (closest to ThingStudio Web), code.circuitpython.org, MicroBlocks.
  Their recent user reports are almost all below the browser (BOOT button, drivers, port held), plus "flashed
  successfully but nothing runs" and silent stops: our "failed badly" list. Thonny doesn't use Web Serial.
- **GoatCounter:** Mike reads it at ts-stats.minus1.com; no GoatCounter tool in the planning chat.
- **Docs in the claude.ai project's `claude/` folder:** briefs belong in `docs/working-notes`, not there (Mike).
  About 30 of the 50 are already in the repo; the rest (e.g. `core-repo-split-scoping`, `app-launcher-scoping`,
  `s3-usb-serial-mangling-investigation`, `web-curated-custom-nodes-scoping`) may exist only in the project.
  Mike will deal with the move at his desk; don't delete anything from the project meanwhile.
- **This file was written into the Air's clone,** which was behind `main` (last commit 2026-11-12 there). If the
  mini's repo lacks it, pull first.

## Progress

- 2026-12-08: housekeeping done (install-matrix marked superseded, `BRIEFINGS.md`, rig-scoping amended, rules in
  `decisions/first-ten-minutes-boards.md` including the failure popup). Phase 1 write-up:
  `first-ten-minutes-drivers.md`, waiting on Mike's four decisions. Rig holds only kitchen-sink (kind A, CH343).
- 2026-12-09: fixes landed and tested on five boards; see `first-ten-minutes-fixes-landed-briefing.md`.
