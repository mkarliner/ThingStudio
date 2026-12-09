# Install matrix on real boards — briefing

Status: **superseded 2026-12-08 by `first-ten-minutes-briefing.md`** (goals and priorities were wrong).
Written 2026-12-08. For a Claude Code session started in **`~/Src/ThingStudio`** (this repo), because the
work may need core changes. Background on the rig: `hardware-test-rig-scoping.md` (next to this file).

## Goal

Find out, for each board family Thingstudio supports, whether a newcomer can get from a blank board to a running flow,
and what goes wrong when they can't. Per board:

1. erase / flash the image (Thingstudio image where one exists, stock MicroPython otherwise);
2. install the runtime;
3. deploy the starter flow a newcomer is pointed at first (take it from the getting-started docs; don't pick your own);
4. confirm the flow is running.

Record for each attempt: pass/fail per step, time per step, **anything that would need a human** (holding BOOT, a
replug, a retry, choosing a port), the exact error text on failure. This is the newcomer's first ten minutes,
measured.

The detailed reset tests in `~/Src/CTest/runs/` (power-cycle statistics, DTR reset, bootloader entry, minimum off
time) are **diagnostics**: use them only on a board whose install fails or is flaky, to explain why.

## Why headless, from the start (Mike, 2026-12-08)

No manual installs by Mike first. His hands on the board add too many variables, and the session should see the
whole mess itself: every error, every timing, every point where the process would have needed a person. Where the
headless install hits something only a human could do (press BOOT, replug), record it as exactly that — a finding —
and use a ts-rig power cycle where that's a fair stand-in for a replug.

## Plan

**Phase 1 — find the headless route.** Work out how a script can do steps 1–4 against the running backend, with no
browser, going through the same backend code the editor uses (so the results are the newcomer's results):

- Flashing is already an HTTP API: `POST /api/firmware/flash`, then `GET /api/firmware/jobs/{id}`
  (`backend/src/thingstudio_backend/admin_api.py`, `firmware_flash.py`). Images come from `firmware/builds.json`.
- Find how the editor triggers runtime install and deploy (probably the WebSocket wire protocol,
  `interfaces/protocol/`). If they can be driven from a script as-is, write the driver. If not, propose the
  smallest core change (e.g. backend routes) — **interface changes need Mike's permission first** (`AGENTS.md`,
  "Interface specs").
- Write the route up for Mike before building anything big. Keep the driver thin: one deterministic path, every
  failure named with its step and figure (`AGENTS.md` failure rules), no retry chains — a retry hides exactly what
  we're trying to see.
- The backend holds the serial port while it works, so ts-rig must `release` the board before each install step
  and `attach` afterwards; it can't watch the console during the backend's own use of the port. The backend's log
  and the job status are the record for those steps.

**Phase 2 — first boards.** Run the driver on the kitchen-sink C3 (it's in safe mode now; a successful deploy clears
that), then a classic ESP32. Several attempts each, from blank (erase first).

**Phase 3 — the matrix** over the boards Mike has: the install driver plus ts-rig for power cycles and console.
Repeat each install a few times per board; one clean pass proves little when the problem is flakiness.

## Boards and images

`firmware/builds.json` (15 builds): Thingstudio images for **classic ESP32, ESP32-C3, ESP32-C5**; stock MicroPython
1.29.0 for ESP32 variants (generic, SPIRAM, unicore, D2WD), S2, S3 (generic, SPIRAM octal), C3, Pico, Pico W, Pico 2,
XIAO nRF52840. **Ask Mike which boards he has on hand** and which matter most; known so far: kitchen-sink C3
(LuatOS ESP32C3-CORE, CH343 bridge), Freenove S3 (bridge + native USB, PSRAM), no-PSRAM S3s, a CYD (classic), C5,
XIAO nRF52840. Mike plugs boards in and swaps them; everything else is the session's.

## The rig

- **ts-rig** MCP server, registered in Claude Code at user scope, so it's available in this repo too. Code and docs:
  `~/Src/CTest/ts-rig/` (v0.3.0; `README.md` lists the tools). `trials` is for repeated measurements; `power`,
  `power_cycle_capture`, `console_read/wait/write`, `release`/`attach` for everything else.
- Power switching through the Dell monitor's hub at uhubctl location `20-6`. **Port 1 is the mouse, port 5 the
  monitor's controller.** ts-rig allows ports 2–4 only. Never run uhubctl directly. Port 2: kitchen-sink C3.
  Ports 3–4: free; meant for the Freenove board's two USB ports (sockets not yet identified). Three switchable ports
  means boards get swapped between sessions: update `~/Src/CTest/ts-rig/rig.json` (board entry: hub, ports, serial
  location) each time.
- `~/Src/CTest/` also has run procedures (`runs/`), board pages (`boards/`) and raw results (`results/`), and a
  `CLAUDE.md` of house rules for rig work.

**Decide early with Mike:** where the rig, the install driver and the results live from now on. Options: bring them
into this repo (it already has `bench/` for performance runs and `backend/test/hardware/` for manual serial tests),
or keep them in CTest. Until decided, write install results to
`~/Src/CTest/results/<board>/<date>-install-<n>.json` and a row on `~/Src/CTest/boards/<board>.md`.

## What's already known (2026-12-08)

- ts-rig power cycles work on the kitchen sink: port back in ~0.8 s, `LISTENER_READY` in ~4.6 s.
- **Boot-loop guard:** each boot with a saved flow bumps `/_boot_count`; a flow up 10 s clears it; at 3 the listener
  boots without the flow (`LISTENER_SAFE_MODE`, `HELLO.safeMode`) and **still prints `LISTENER_READY`**. Only a
  successful DEPLOY (or removing the flow) clears it — by design
  (`backend/src/thingstudio_backend/_assets/device-runtime/src/listener.py`). So never take `LISTENER_READY` alone as
  "flow running": look for `resumed persisted flow`. Resetting faster than every 10 s trips it.
- **Possible newcomer trap** (Mike's call, not for this session to change): three quick resets or unplugs put a
  board in safe mode until the next deploy. Note it if an install run brushes against it.
- **No ROM boot log** on the kitchen sink after power cycles or DTR resets (0/16). Unexplained; look into it only
  if an install failure needs the reset cause.
- DTR/RTS reset reached the listener 10/10 on the kitchen sink (ts-rig 0.2.0; flow-running not yet checked cleanly).

## Rules

- Follow this repo's `CLAUDE.md` and `AGENTS.md`. Its git/npm sandbox sections are about the Cowork sandbox's shared
  mount; a CLI session running natively on the Mac isn't that sandbox, but **commit only when Mike says**, and hand
  him commands for anything he runs: zsh, no comments in the block.
- Interface specs: read before implementing; change only with Mike's explicit permission.
- Flashing, installing and deploying are the job here, but only on boards on the rig and only as steps of an install
  attempt. Don't touch other boards or other flows.
- Fake nothing. If something can't be run as planned, stop and say why. A rig fault reported as a board fault
  poisons the results.
- Failures are findings. Record the exact error and move on; don't retry until it passes.
