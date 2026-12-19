# Briefing: UART resource, LILYGO T-Call board, SIMCom modem and SMS

2026-12-18 to 2026-12-19. Handoff from the session that brought up the LILYGO T-Call (ESP32 WROVER-B + SIM800L) and
added the UART and modem layers. Everything below is committed except whatever `git status` shows. Next design step
is `radio-links-and-networks-scoping.md`, which the GPRS work now waits for.

## What's built

- **UART as a keyed singleton** (Mike: "a resource that can only be configured once"). `thingstudio/config/uart`
  (number, TX/RX, line settings, rxbuf, optional RTS/CTS), `uart in` and `uart out` core packages,
  `editor/src/node-library/uart-shared.ts`. A UART has one reader (an exclusive claim, `claimExclusive` in the
  compile context), and may have an **owner** (a config that reads and writes it: the modem).
  `decisions/hardware-singletons.md`, History, 2026-12-18 and 2026-12-19.
- **Interfaces changed, with Mike's permission in the session**: board-descriptor 1.1 (processor `uart`: the UARTs a
  flow may use; UART0 left out on the ESP32 family; RP2 fixed pin sets; STM32 and nRF none yet); runtime-api
  documents the `'uart'` kind; node-descriptor `resources` gains `uart` (`reader`, `owner`, `nestedField`) and `pin`
  gains `config`. All core-only; custom-node schema unchanged.
- **Board** `lilygo-t-call`: modem pins, I2C to the IP5306, blue LED on 13 (`LED`), 16-17 reserved (PSRAM). The red LED
  is the modem's power (on while GPIO 23 is high), checked on Mike's board. Pick by hand: reports
  "Generic ESP32 module with SPIRAM".
- **Modem**: `thingstudio/config/modem` (chip, UART, power/reset/power-key pins), `sms in` (allow list) and `sms out`
  (at most one text a minute by default), `editor/src/node-library/modem-shared.ts` (shared compile hook resolving
  the modem's UART config for the board). Board side: `ts_modem`, a flow dependency, so no runtime bump. SIMCom
  family: the chip is a row in `_CHIPS`.
- **Backend**: `termios.error` on serial open is caught (`serial_relay.PORT_ERRORS`); it used to escape as a traceback
  and the editor got no status.
- **Test flows**: `tcall-ppp-probe` (MicroPython version, `network.PPP`, UART flow control, RAM), `tcall-sim800l-at`
  (generic nodes: power the modem with gpio out, AT every 3 s), `tcall-sms`.

## Hardware results (Mike's T-Call, MicroPython v1.29.0, runtime 16.0.0)

- Probe: `network.PPP` present, UART flow control present, ~3.8 MB free (PSRAM).
- AT test: `OK` every 3 s at 115200 on UART 1, no echo (the modem has echo saved off).
- `tcall-sms` with a deactivated SIM: starting, searching, then "the network refused the SIM" (`+CREG: 0,3`), retried
  10 s, 20 s, 40 s. Found and fixed on the way: power-up noise raised `UnicodeError` and killed the modem task;
  `AT+CMGF=1` before the SIM and SMS side were ready gave "operation not allowed".
- **Not yet tested**: sending and receiving a text. A giffgaff SIM (O2, 2G until summer 2029) is on order.

## Next

1. With the giffgaff SIM: `tcall-sms`, set `to`, press the inject, text the board back. PIN must be off.
2. The radio-links session (`radio-links-and-networks-scoping.md`), then GPRS over PPP as a network, per its outcome.
3. Logged in `outstanding-items.md`: the Board menu forgets a hand-picked board on page reload; the runtime-build
   warning fires for a flow-library-only change (the hash covers `device-runtime/src/vendor/`).

## Environment (what worked)

- Agent sandbox is a Linux VM sharing Mike's repo. Never run npm, vite, vitest or make on the shared mount (CLAUDE.md).
  Tests ran in a private copy: `tar` the repo minus `node_modules`, `.git`, `.venv`, `site`, `dist` into the VM's own
  `$HOME/work/ts`, `npm ci` in `editor/`, then `npx vitest run`, `npx tsc --noEmit -p .`, `npm run build:cli` and
  `node dist-cli/thingstudio-compile.mjs --board board:lilygo-t-call <flow>`. Re-copy changed files before each run.
- Background jobs in the VM die when the call that started them ends: run long steps in the foreground in pieces.
- MicroPython unix port v1.29.0, built in the VM's `$HOME/work/mpy-src` (`git clone --depth 1 --branch v1.29.0`,
  `make -C mpy-cross`, `ports/unix`: `make submodules`, `make`), each step under the 180 s limit. Device-runtime
  tests: `cd device-runtime/test && <micropython> test_ts_modem.py` (13/13), also `test_runtime`, `test_ts_ha`,
  `test_deps` as a baseline.
- Backend tests on the VM's Python 3.10 with `PYTHONPATH=src` and a venv with pyserial, aiohttp, pytest,
  pytest-asyncio (the package wants 3.11; `test_serial_relay.py` runs).
- Git: read-only git from the sandbox can leave `.git/index.lock` and silently block Mike's commit (it did, once,
  this session). Hand Mike `rm -f .git/index.lock` before every add/commit, and don't run git from the sandbox between
  handing him commands and his commit.
- After `make` and a backend restart, **reload the editor tab**: an open tab keeps the old build, and a flow with new
  node types loads with those nodes skipped (`[load: skipped node ...]` in the console).
- GitHub pages through WebFetch were rate-limited; `curl https://api.github.com/...` from the VM worked.
