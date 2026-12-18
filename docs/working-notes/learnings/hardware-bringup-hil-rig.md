# Learnings — Hardware bring-up / HIL rig

Status: detail file, split out of `learnings.md` on 2026-09-06 to keep that index quick to read — content below is unchanged from what previously lived inline there under this same heading (plus, for this file, incident detail moved down from `CLAUDE.md`'s trimmed rule sections — see `learnings.md`'s "Already promoted" section). See `learnings.md` for the index and this log's own maintenance rule.


- **A floating witness GPIO input pin picks up what looks exactly like a
  real signal — steady ~27–29µs-spaced edge bursts, present even with
  nothing driving the DUT side.** Diagnosed from the burst's suspicious
  regularity (inconsistent with a real transition or simple wire
  crosstalk) — fixed by giving every watching pin an internal
  `PULL_DOWN`. Design around this from the start on any new witness-rig
  wiring, don't rediscover it. `fault-isolation-briefing.md`,
  `tier1-sensors-network-briefing.md`.
- **Long breadboard patch wires cause real electrical ringing on fast
  GPIO edges.** Harmless for "did *a* transition happen" checks; would
  corrupt anything relying on precise edge *counts* (PWM duty-cycle,
  timer measurements) until the wiring is cleaned up (shorter leads, a
  series resistor). `tier1-sensors-network-briefing.md`.
- **A witness's first `.irq()` arm in a session can `MemoryError` under
  heap fragmentation.** Pre-existing MicroPython behavior, not a bug in
  this project's firmware — worked around with a `gc.collect()` plus a
  throwaway warm-up call before the real checks. `mvp-validation-plan.md`,
  2026-08-14 GPIO/timer hardware Results entry.
- **Watching a board's first boot through Thonny is unreliable.**
  Thonny's Shell sends a keyboard interrupt on connect/reconnect, which
  `listener.py`'s deliberate few-second boot-delay window (§5's
  physical-access fallback) interprets as a real request to drop to
  REPL — looks exactly like "never reaches HELLO" even when boot is
  correct. Use a passive `mpremote connect <port>` (no interrupt) or any
  serial monitor that doesn't auto-send Ctrl-C on open. Not
  board-specific — will bite on any board watched this way.
  `rp2040-bringup-findings.md`.
- **Declared node `width`/`height` are a real rendering clipping budget
  in Rete's classic preset, not layout hints the way Litegraph's `size`
  is.** A node sized against the default renderer can clip its own socket
  once custom per-type styling changes padding/font — verify, don't
  assume old sizes still fit. `editor-look-and-feel-briefing.md`,
  `rete-migration-implementation-briefing.md`.
- **A single full-frame `framebuf.FrameBuffer` buffer can `MemoryError` on a classic ESP32
  (not S3) even though the total exists in RAM.** A 240x320 RGB565 frame (153600 bytes) failed
  to allocate as one contiguous block on a real CYD unit (`cyd-display-test-pattern.py`,
  2026-09-18) -- TiDAL's smaller 135x240 panel (64800 bytes) never hit this. Worked around by
  building and pushing the frame one horizontal strip at a time (~25KB each) instead of one
  full-screen buffer, with `gc.collect()` between strips. Relevant to item 4's flash/memory-budget
  concerns and to `framebuffer-display-node-scoping.md`'s LVGL/full-frame-contract question -- a
  full-frame-only input contract may not hold as a free assumption on every board this project
  targets, independent of the LVGL partial-rect question. Not yet built into `display_spi`'s own
  codegen -- a real risk for any panel resolution large enough to matter, worth revisiting before
  a bigger panel is targeted.
- **`st7789py_mpy`'s `_set_mem_access_mode()` never exercises the MADCTL `MH` bit (Display Data
  Latch Order).** Its rotation table only combines `MY`/`MX`/`MV`; a real CYD panel
  (2026-09-18 bring-up) stayed mirrored across all four `MY`/`MX` combinations and only came out
  correct with `MH` set (`MADCTL = BGR | MH | MX`, written directly, bypassing the helper). Some
  ST7789 glass/FPC assemblies apparently need `MH` specifically for horizontal orientation, not
  `MX` -- worth trying if a future panel stays mirrored through the whole `MY`/`MX` rotation table.
- **CYD chip-ID SPI reads (`RDDID`, `RDID1-3`, ILI9341's `RDID4`) all came back `0x00` on a real
  unit, while `RDDST` (Read Display Status) returned real structured data on the same wiring** --
  proof the SPI/MISO/pin wiring was correct, not that the chip lacks a readable identity. These
  four ID-specific registers are apparently just not implemented usefully on this board, matching
  an independent CYD diagnostic tool project's choice not to attempt automatic ID detection at all.
  Don't treat an all-zero ID read as damning on its own -- check whether ANY register roundtrips
  real data first (a working non-ID read like `RDDST` is what actually proves the bus itself is
  fine). `test-flows/cyd-controller-id-probe.py`.
- **Community board-naming heuristics for the CYD (2-USB vs 1-USB "R" suffix -> controller chip)
  actively conflict between sources** -- one GitHub issue claims 2-USB is ST7789 and "R" is
  ILI9341; Bruce firmware's own default device profile for the same board string is ILI9341
  regardless. Real-hardware confirmation (this file's own entry above) matched the 2-USB->ST7789
  claim for one specific unit, but the two sources disagreeing at all is itself the useful data
  point -- board string/USB-port-count is a hint worth checking, never a substitute for testing the
  actual unit.

- **A `SyntaxError: invalid syntax` / `File "<stdin>", line 1` on connect or "Check status" usually
  means the board has no runtime at all, not a boot-timing race -- check the boot log before chasing
  DTR/RTS.** Discovered 2026-09-18, second CYD unit for the `gs4` real-hardware pass: connecting (and
  retrying) both produced this exact error, with the connecting side's own framed message (e.g.
  `F64:AAIKoA==`) visible right after a `>>> ` prompt -- proof real protocol bytes were reaching the
  board fine, just landing on its raw REPL instead of `listener.py`'s framed protocol loop. First
  hypothesis (plausible, not wrong in general): `listener.py`'s own 3-second boot-delay window
  (`_BOOT_DELAY_S`, real Ctrl-C still live) racing against the backend's `HELLO_REQUEST`, sent ~0.5s
  after connect, if opening the serial port also auto-resets the board (`serial_relay.py`'s
  deliberately-unresolved DTR/RTS default, `backend-platform-decision.md` §5,
  `backend/test/hardware/dtr_rts_disconnect_pass.py` exists to pin this down). **Actual cause here,
  confirmed once a full power-on boot log was seen:** this specific board had simply never had
  `deploy_runtime.py` run against it -- boot showed the plain MicroPython banner
  (`MicroPython v1.28.0 on 2026-04-06...`) with no `LISTENER_BOOTING` line at all, meaning there was no
  `main.py` to race against in the first place; every message sent, at any time, would hit the REPL.
  **The tell:** a real boot-delay race would still show `LISTENER_BOOTING -- Ctrl-C within 3s...`
  before the REPL takes over; a never-bootstrapped (or wiped) board's boot log shows the stock
  MicroPython banner and nothing else. Check for that line before assuming the DTR/RTS race and
  reaching for the diagnostic script -- `deploy_runtime.py --port <port>` (`test-flows/README.md`'s
  "Bootstrapping a new board" section) is the fix when it's absent, no `--wipe` needed. The DTR/RTS
  question itself is still genuinely open for a board that DOES show `LISTENER_BOOTING` and still hits
  this.

- **CYD's `display_spi` pins need `baudrate` capped around 27MHz -- 40MHz silently creates an invalid
  SPI device handle, then crashes hard on the first real transaction.** Discovered 2026-09-18,
  `display_spi`'s first-ever real CYD deploy (`test-flows/display-spi-gs4-cyd-test.flow.json`, the gs4
  real-hardware pass): `machine.SPI(2, baudrate=40000000, ...)` (`display_spi`'s own node default)
  printed no Python-level error, but the console showed `E spi_hal: The clock_speed_hz should less
  than 26666666` / `E spi_master: spi_bus_add_device(500): assigned clock speed not supported` --
  ESP-IDF silently failed to create a real device handle underneath a Python object that still looked
  valid. The first actual SPI transaction (`ST7789.init()`) then hit repeated
  `check_trans_valid: invalid dev handle` errors and crashed hard: `Guru Meditation Error: Core 1
  panic'ed (LoadProhibited)`, `EXCVADDR: 0x00000074` (a near-null pointer dereference) -- a real
  boot-loop (`SW_CPU_RESET`), not a catchable Python exception (confirmed `_resume_flow()`'s own
  `try/except Exception` around `import _flow` doesn't catch it -- this is a C-level fault). Initially
  looked exactly like a gs4/`@micropython.viper` bug (first-ever real deploy of that code too, same
  session) -- ruled out by realizing the crash happens on every boot with no inject click, meaning it's
  in the flow's unconditional SETUP code (SPI/ST7789 init), never the click-gated sink/expand code
  viper only touches. Root-caused by isolating the exact init sequence into a standalone script
  (`test-flows/cyd-display-spi-init-probe.py`) run step-by-step via `mpremote run`, which pinpointed the
  crash to the SPI bus construction itself. This CYD's specific pin assignment (`sck=14, mosi=13,
  cs=15, dc=2` on SPI bus 2) apparently can't reach 40MHz -- likely GPIO-matrix routing rather than the
  native IO_MUX fast path, capping the real achievable clock well below the node's 40MHz default. Every
  prior CYD display script (`cyd-display-test-pattern.py`, `cyd-display-mh-test.py`,
  `cyd-display-orientation-test.py`) already used `baudrate=27_000_000` -- nobody had hit this because
  none of them went through `display_spi`'s own codegen default before; this gs4 flow was the first
  real CYD `display_spi` deploy through the actual pipeline, node default and all. TiDAL's flow uses
  `baudrate: 40000000` and works fine, so this is pin-assignment-specific, not a general 40MHz problem.
  **Fix: pin `baudrate` explicitly per board, same convention `xstart`/`ystart`/`colorOrder`-family
  properties already established** -- a real flow targeting real hardware sets its own real values, the
  node's default is a starting point, not a promise any given board matches it. No codegen change
  needed; `baudrate` was already a real property. `decisions/node-authoring.md`'s 2026-09-18 entries,
  `outstanding-items/display-spi-framebuffer-memory.md`.

- **A repeated large `bytearray`/`bytes` allocate-and-discard cycle at a fast timer cadence
  fragments a classic-ESP32 heap badly enough to `MemoryError` within about a second, even right
  after a power cycle.** Found 2026-09-18 building `test-flows/display-spi-gs4-cyd-animation.flow.
  json` (a `thingstudio/timer`-driven, `intervalMs: 1` version of the already-confirmed gs4 CYD test
  flow). Its `function` node reused the single-inject test flow's own code unmodified -- `buf =
  bytearray(stride * h)` then `msg['payload'] = bytes(buf)`, two full 38,400-byte allocations every
  tick -- which is fine run once per manual click, but run continuously it hit
  `MemoryError: memory allocation failed, allocating 38401 bytes` almost immediately on deploy, and
  the same on a fresh power cycle -- a real allocation-*pattern* problem, not the earlier session's
  one-off fragmentation-from-repeated-deploy-churn (that one needed a power cycle to clear; this one
  doesn't, because the fragmentation is happening live, every tick, inside a single boot). **Fix**:
  allocate the `bytearray` (and its `framebuf.FrameBuffer` wrapper) once, stash it in the function
  node's own `context` store (`context.get`/`context.set`, per-node-instance persistent state --
  `function-node.ts`'s header), and mutate it in place on every later tick instead of reallocating.
  Also dropped the `bytes(buf)` copy entirely: `display_spi`'s sink only ever reads the payload via
  `len()` and a viper `ptr8` pointer, both of which work identically against a `bytearray`, so the
  copy was never required in the first place, just carried over unexamined from the single-shot flow.
  Worth remembering generally: MicroPython's heap allocator has no compaction, so any flow that
  repeatedly allocates-and-drops a large buffer on a tight loop is a fragmentation risk regardless of
  total free RAM looking sufficient at any single snapshot -- a persistent, in-place-mutated buffer
  (this project's `context`/`flow` store mechanism) is the fix, not a bigger heap or a GC-timing
  workaround. `test-flows/README.md`'s own entry for the animation flow has the full before/after.

- **A blank ESP32-S2 (no MicroPython) enumerates on macOS as a USB serial port
  (`/dev/cu.usbmodem02`) and accepts an open, but sends nothing back at all — not even to Ctrl-C.**
  2026-09-23. So "port appears and opens" says nothing about whether MicroPython is there; total
  silence after Ctrl-C/Ctrl-A is the signal. Contrast a board with MicroPython but no runtime, which
  echoes a framed request back as a `SyntaxError`. `board-diagnosis.ts` / `raw_repl.classify_reply()`
  rely on that difference.

- **The CYD's 27 MHz SPI ceiling comes from using SPI id 2 with SPI id 1's pins.** Found 2026-09-23
  while writing the ESP32 processor definition. MicroPython's `machine.SPI(1)` on a classic ESP32 is
  HSPI, whose IO_MUX ("fast") pins are SCK 14 / MOSI 13 / MISO 12; `machine.SPI(2)` is VSPI, fast pins
  18 / 23 / 19 (`ports/esp32/machine_hw_spi.c`'s id table, ESP-IDF `spi_pins.h`). The CYD flows use
  `spiBus: 2` with 14/13, so the signals go through the GPIO matrix, where ESP-IDF caps full-duplex SPI
  at 80/3 MHz and refuses 40 MHz outright (the 2026-09-18 crash above). `spiBus: 1` on the same pins
  should reach 40 MHz or more. Not tested on hardware yet
  (`outstanding-items/processor-board-definitions-followups.md`). S2/S3 differ: their id 2 (SPI3) has no
  IO_MUX pins at all, and ESP-IDF's matrix frequency check is ESP32-only; TiDAL (S3) runs 40 MHz on id 2.


- **The single-shot CYD `display_spi` test flows' `bytes(buf)` copy stopped fitting under runtime 2.0.0.**
  Found 2026-09-24, CYD hardware check for the board definitions work. After a power cycle, the gs4 test flow
  deployed fine but its first inject hit `MemoryError ... allocating 38401 bytes` at 98 KB free: the
  `bytearray(38400)` fit, the `bytes()` copy needed a second contiguous 38 KB block that wasn't there. The same
  code worked on 2026-09-18 (runtime 1.x, smaller). Fix is the one the animation-flow entry above already found:
  send the `bytearray` itself. Applied to the gs4/gs2/mono CYD and TiDAL test flows and `display-spi.md`.
  Before the power cycle the same deploy timed out (no `DEPLOY_ACK`) and the board rebooted about 3 s after
  Deploy, then reported the flow as running; the power cycle cleared it. Not reproduced since, cause not pinned
  down -- if it recurs, capture the board's boot output.

- **Confirmed: the CYD's display runs at 40 MHz on SPI id 1.** 2026-09-24, same CYD unit as above: the gs4 test
  flow with `spiBus: 1`, `baudrate: 40000000` and the stock pins (SCK 14, MOSI 13) deploys and renders. This
  backs up the 2026-09-23 IO_MUX finding above (14/13 are id 1's own pins), and `pin-check.ts`'s rule now
  matches real hardware in both directions: id 2 at 40 MHz is refused at compile time, id 1 is allowed.
  The test flows still use id 2 at 27 MHz; switching them is optional.

- **Install runtime couldn't stop a Pico already running the listener.** 2026-09-24: `entering raw REPL: timed
  out ... last seen: b''`. The listener turns Ctrl-C off (`kbd_intr(-1)`), and the installer's Ctrl-C only ever
  worked because opening the port resets an ESP32 through its USB-serial chip's DTR/RTS, landing the Ctrl-C in
  the 3 s boot window. A native-USB board (RP2040, and ESP32-S2/S3 on native USB) doesn't reset on open, so
  only a power cycle got through. Install now does what Remove flow already did: STOP_TO_PROMPT from the editor
  when the board is answering, then `board_recovery.catch_prompt` (repeated Ctrl-C, reopen on re-enumeration,
  "press reset or unplug and replug" status) before raw REPL.

- **`test-flows/deploy_runtime.py` was broken for ten days and nothing caught it.** 2026-10-17, the settings-store
  hardware pass: every run died with `NameError: name 'mpremote' is not defined` at the first copy. Commit d1332e3
  (flow dependencies, 2026-10-07) deleted the `mpremote()` and `_runtime_build_sha()` helpers while refactoring the
  vendor-library push, but left both call sites in place, so no board could be bootstrapped with the documented
  command. It is host tooling with no test and no CI run, so only a real hardware session found it. Restored both
  helpers. Worth a smoke run (`--help` does not execute them; a real port does) after refactoring a deploy script,
  and worth remembering that `py_compile` would not have caught this either -- the module parses.
  `deploy_runtime.py`.

- **A host deploy that omits `flowName` writes settings under `""`, not the flow's name.** 2026-10-17, same pass.
  `hil_common.deploy_message()` builds `{bytecode, staticData, dependencies}` and never sets `flowName`, even though
  the listener uses it as the `device_settings` namespace and the editor always sends it. Deploying `settings-test`
  through `deploy_flow.py` therefore stored values under `""` while an editor deploy of the same file used
  `"settings-test"` -- the two saw different values and the isolation test silently proved nothing. `deploy_flow.py`
  now takes `--flow-name` and warns loudly without it. Any host tool that sends DEPLOY must send the flow's name.
  `test-flows/deploy_flow.py`, `interfaces/protocol/SPEC.md`.

- **Wemos D1 R32: an Uno TFT shield's control lines land on input-only pins.** 2026-10-16, writing the RM68090
  custom node. A2/A3/A4 (the MCUFRIEND shield's LCD_RS, LCD_CS, LCD_RST) are GPIO 35/34/36 on the D1 R32,
  input only, so the shield can't start unmodified. The usual mod wires GPIO 15/33/32 to them (TFT_eSPI's
  ESP32 8-bit parallel setup, Setup14, uses those pins). Data D0-D7 are GPIO 12, 13, 26, 25, 17, 16, 27, 14;
  D0 on GPIO 12 is a strapping pin. User-facing: `docs/user-guide/faq.md`.
- **Labelling a pin in a board file silences the processor's `avoid` warning for it.** 2026-10-16:
  `target.ts` drops a processor avoid for any pin the board names in `pins`, unless the board's own `avoid`
  repeats it. The D1 R32 board labels every Uno header pin, which silently removed the GPIO 2/5/12 strapping
  warnings; the board file restates them. Now in `docs/user-guide/boards.md` (Adding a board).
- **RM68090 node: wrong GPIO enable-register addresses, hidden by a simulator that shared them.** 2026-10-17,
  first deploy on Mike's D1 R32: `no reply from the panel (ID 0x0000)` with good wiring. The ID read used
  0x3FF44024 to release D0-D7 (that's GPIO_ENABLE_W1TS, so the ESP32 kept driving the bus and read back its own
  0x00) and 0x3FF44020 to restore (GPIO_ENABLE_REG itself, which switched off every other output). Correct:
  W1TS 0x3FF44024, W1TC 0x3FF44028 (ESP-IDF `soc/esp32/register/soc/gpio_reg.h`). The host simulator passed
  because it took its addresses from the same assumption as the code. It now takes them from gpio_reg.h,
  models output-enable (a driven pin reads back its own level), and fails on any write to an unknown
  register; it reproduces the field error on the old code. Rule of thumb: a test double's hardware facts come
  from an independent source, never from the code under test.

## A USB-UART bridge on a VM drops the port on close; an old filesystem survives a flash, 2026-10-22

First flash of the custom classic-ESP32 image onto the CYD, on a VMware guest with the board's CH340.

- **The filesystem partition outlives a plain `write_flash 0x0 image.bin`.** The image's app ends at
  0x310000, so whatever filesystem the previous firmware left at 0x310000 is still there afterwards. In a
  different format, MicroPython sees a non-blank boot sector and loops on "The filesystem appears to be
  corrupted"; with an image missing `_boot.py` (see
  `learnings/micropython-device-runtime.md`), `os.mkdir` simply answers ENODEV. Erase the region as part of
  the install (`esptool erase-region 0x310000 0xF0000`), sized from the partition table rather than guessed.
- **A close/reopen of the port can be fatal here**: the next `open()` returns EIO even though `lsusb` still
  lists the CH340, and only an unplug/replug clears it. So: never write an "is it alive?" probe that opens and
  closes the port (that is how this was first mistaken for a permissions problem), and do the whole job in one
  open instead of one process per command -- `mpremote` per command is exactly that pattern. `--after no-reset`
  on esptool avoids triggering it with the bridge's re-enumeration, but the board then sits in the ROM
  bootloader, where no REPL will answer: pulse RTS/DTR before talking to it.
  **Confirmed 2026-10-25, and worse than "can be":** one successful open followed by a clean `close()` wedges
  it every time — a two-line "open, is it there?, close" probe costs a replug. It is not permanent, though: the
  wedge clears on its own after a minute or two *sometimes*, which is worse than a reliable failure, so never
  plan on it. The budget is one open per replug, and every step of a hardware session belongs inside it.
- **A board that has just come back up answers the first line sent to it as garbled.** After a replug the ROM
  boot log is still draining into the UART receive FIFO, so the listener's first `readline()` decodes junk
  (`LISTENER_ERR readline UnicodeError()`) and answers `FLOW_ACK` `code=Garbled` — a `HELLO_REQUEST` sent
  one line after opening gets that instead of a `HELLO`, which reads exactly like a dead listener. Send a
  blank line or two first (the listener skips an empty line silently) and retry `HELLO_REQUEST`; the second
  attempt answers normally. Cost two replugs to work out on 2026-10-25.

Firmware side: `firmware/classic-esp32/install.sh`. The one-session provisioner used here is throwaway, not
committed -- if this VM stays in the loop, `install.sh` should grow the same single-open behaviour.
- **Thonny can't flash MicroPython onto an ESP32-C5 (2026-11-03).** Its esptool dialog
  (`thonny/plugins/micropython/esptool_dialog.py`, `_compute_start_address`, master at 99de9cf) writes at 0x1000
  for esp32/esp32s2 and 0x0 for everything else, and only offers those two addresses. The C5's ROM wants the
  image at 0x2000 (MicroPython's own `ESP32_GENERIC_C5/board.json`, `flash_offset`), so a Thonny install boot-loops
  with `invalid header`. Mike hit it on the ESP32-C5-340X. User docs: `installing-micropython.md` (Thonny section),
  `debugging.md` (no-boot row). Reported to Thonny by Mike, 2026-11-04: https://github.com/thonny/thonny/issues/3963.
  Reflashed with esptool at 0x2000 the same day: boots to `MicroPython v1.29.0 on 2026-08-24; ESP32C5 module with
  ESP32-C5`, after harmless `quad_psram ... continuing without it` lines (the C5-FH4 module has no PSRAM; the
  generic build enables quad PSRAM). FAQ entry added.
  BLE checked at the REPL on it the same day: `bluetooth.BLE().active(True)`, `config('mac')` -> `(0, <6 bytes>)`
  (public address), a 5 s `gap_scan` at 30 ms interval/window saw 12 devices (-31 to -50 dBm). The raw
  `bluetooth` module works on the C5's generic 1.29.0 build.
- **ESP32-C5-340X: RESET isn't always enough, a power cycle is (2026-11-12).** On the firmware bench, after
  flashing, Mike: "this board needs a power cycle to reset properly." `bench.json` now carries a `reset` step for
  it (`tools/firmware_targets.py`, BENCH_FIELDS), the bench prompts with it, and `install.sh`/`boards.md` mention
  unplug-and-replug. Even after a replug, though, the board answered a HELLO from one `device_cli` process and
  nothing to the next (no HELLO, no DEP_ACK): the CH340 one-open-per-replug budget above, on macOS too. The bench
  had opened the port once per HELLO attempt and once per deploy. Now `flow deploy --hello-wait 30 --repeat 3`
  does HELLO and all three deploys in one open, and the bench makes that one call per board.
- **The host tools deployed a whole `DEPLOY` long after the editor stopped (found 2026-11-12).** On the classic
  ESP32 bench, the second `gui-hero-cyd-theme` deploy over the running flow failed: `MemoryError` allocating
  16,098 bytes with 61 KB free -- the split heap the protocol's "Chunked deploy" section describes, the reason the
  editor has sent 5 KB `FLOW_PUT` pieces since 12.0.0. `device_cli.py`, `deploy_flow.py` and both HIL drivers
  still sent the one-message `DEPLOY`, so they were testing a path no user takes. Now `hil_common.send_flow` sends
  pieces + `FLOW_COMMIT` per SPEC 7.4 (resend a piece on no answer or `Garbled`, at most twice), and every host
  deploy goes through it. Lesson: a host tool that talks the protocol follows the editor's sequence, not a
  simpler one the spec keeps only for compatibility.
- **BLE phase 1 on the ESP32-C5-340X (2026-11-03): `ble scan` works on hardware.** Active scan, defaults, into
  debug: phones (random addresses), Apple (mfr 76), Google Fast Pair (`fe9f`), `fcf1` service data, -37 to -82 dBm.
  Every connectable advertisement was followed ~17 ms later by an empty scan response (adv_type 4) from the same
  address, which phase 1 sent on as a message with `payload b''` and `connectable False`. Fixed the same day:
  `ts_ble` drops empty scan responses, and a non-empty one carries `scanResponse True`, `connectable None`.
  Confirmed on the C5 after the fix (deploy at 14:25): `scanResponse` present, empty responses gone. The same
  redeploy showed `scan stopped by the radio` for a moment: the radio answers `gap_scan(None)` with a scan-done
  event, and `stop()` cleared its own flag only after asking. Fixed (flag cleared first); both test stand-ins now
  send scan-done on stop, so the tests catch it. Also seen on that deploy, not chased: the first flow piece arrived
  garbled (`incorrect padding`) and the resend worked, while the old flow was printing a debug line per
  advertisement over the same serial link. Watch for it with chatty flows on the CH340E.
  Both fixes confirmed on the C5 at 14:28: no red flash on redeploy, and a non-empty scan response (Google,
  mfr 224, after a `fe9f` advertisement) arrives as its own message with `scanResponse True`, `connectable None`.
  `ble advertise` checked the same day with `test-flows/ble-advertise-count-c5.flow.json`: nRF Connect showed
  `ts-c5` with raw data `0x020106060974732D633505FFFFFF6D00` (flags, name, manufacturer 0xFFFF, counter 0x006D
  little-endian), byte for byte what `ts_ble.build_adv` produces. BLE phase 1 works on hardware.
- **BLE phase 2 on the ESP32-C5-340X (2026-11-03): the GATT characteristic works.** With
  `test-flows/ble-characteristic-counter-c5.flow.json` and nRF Connect: `ts-c5` connects, the custom service and
  characteristic show with read/write/notify, a read gives the count (uint16 LE), notify updates every 2 s, and a
  phone's write reaches debug as the decoded value. The UART echo (`ble-uart-echo-c5.flow.json`) works the same day:
  a line written to the Nordic UART RX comes back on TX as `echo: <line>`. Phase 2 passes on hardware.
- **BLE central: `gattc_discover_descriptors(conn, start, end)` searches strictly after `start` (2026-11-04).**
  MicroPython hands `start` to NimBLE's `ble_gattc_disc_all_dscs`, whose start is the characteristic's *value
  handle*. Passing value_handle + 1 (the obvious reading of "descriptors after the value") skips a 0x2902 that sits
  right after the value: on the ESP32-C5 the central found the service and characteristic, then reported "has no
  notify switch (0x2902)" against a peer that has one. Pass value_handle. Both test stand-ins (pymock's bluetooth,
  test_ts_ble.py's) now search strictly after `start`, as NimBLE does, and fail the old call.
- **BLE central on the C5: `gap_scan` can refuse with `OSError(-519)` (2026-11-04).** -519 is NimBLE passing up
  an HCI error (0x200 + 0x07, Memory Capacity Exceeded), seen while finding a peer again after a link dropped. It
  escaped `_find`, ended the peer task, and left every read on "finding" forever. Now any step's failure, this
  included, is reported once and retried after RETRY_MS (pymock's `fail_scan` covers it). Separately: Mike reports
  the C5 needs a power cycle to redeploy with BLE flows; cause not yet known (see the BLE outstanding item).
- **ESP32-C5: switching BLE off and on between flows breaks the next scan (2026-11-04).** With `ble-scan-debug-c5`
  redeployed, the BLE_TRACE showed `ts_ble`'s cleanup in order -- `gap_scan(None)`, the scan-done event 3 ms later,
  `gap_advertise(None)`, `active(False)` -- then the new flow's `active(True)` and, 25 ms after it, `gap_scan`
  refused with `OSError(-519)` (HCI 0x07). Only a power cycle cleared it: the "C5 doesn't reset cleanly" Mike saw.
  REPL sequences (stop/off/on/scan, active or passive, 1 or 5 s, with or without an IRQ handler) did *not*
  reproduce it; stop-and-restart without off/on (test A) always worked. Fix: the cleanup leaves the radio on and
  stops scan, advertising and links, detaching the handler. Cost: the stack keeps its ESP-IDF memory until a reset
  (FAQ entry). Also seen the same day: a running BLE flow on the C3 left 6 KB of ESP-IDF heap and ~30 KB of
  MicroPython heap, too little to receive a changed 14 KB `ts_ble` (MemoryError on a 6.8 KB piece); Remove flow +
  power cycle first. Splitting `ts_ble` into parts is the follow-up.

## Serial line states by connection kind (2026-12-09, first-ten-minutes work)

- **Bridge, RTS→EN directly (ESP32-C5-340X, CH340E):** every host raises RTS on open (Chrome, Firefox, pyserial),
  which holds the chip in reset until something lowers it. Opening also resets the board once on macOS whatever
  DTR/RTS are set to beforehand (the driver pulses them). Fixed in both transports: `usb-connections.json`.
- **USB-Serial/JTAG (C5 native socket, 303A:1001):** output under all four DTR/RTS states; opening with DTR low
  resets the chip, with DTR high it doesn't.
- **TinyUSB under MicroPython (Freenove S3, 303A:4001):** output under all four states, no reset. esptool's reset
  into download mode swaps the USB device to the ROM's 303A:1001 under the same port name, so that esptool run
  loses the port; the next one works. Backend `enter_download_mode()` does the first run on purpose.
- **A TinyUSB board can hang when its host dies with the port open:** killing the backend while it held the
  Freenove's port left the runtime answering nothing, to any opener, until a power cycle. Users get the same
  advice the page already gives (reset, or unplug and replug).
- **macOS lets two processes open one serial port** and splits the bytes between them: the second opener sees
  garbage or nothing, never "busy". `lsof /dev/cu.…` names the holder.
- **A UF2 write keeps the board's files (RP2040):** MicroPython 1.29 written over BOOTSEL left the previous
  runtime in place and running; only the firmware region is replaced. An ESP32 write with `--erase-all` clears
  everything. Wording that says "erases everything" is true only for the ESP32 path.
- **No line state silenced a native-USB board's output** on any of three (C5 USB-Serial/JTAG, S3 TinyUSB, RP2040
  TinyUSB, MicroPython 1.29). DTR high stays the native row's setting: it avoids the JTAG reset at open.

## ESP32 hardware SPI fills in the bus's default MISO, which can be your MOSI (2026-12-18, TTGO T-Display v1.1)

- **Symptom:** backlight on, panel black, no error anywhere. `display_spi` on SPI bus 2 with SCK 18, MOSI 19.
  Mode 0 or 3, 26 or 10 MHz, flow or bare REPL: all black. The same driver on `SoftSPI` with the same pins lit
  the panel at once.
- **Cause:** the ESP32 port's `machine.SPI` takes the bus's default for any pin not passed
  (`machine_hw_spi_argcheck`: `MP_OBJ_NULL` gets the default, `None` gets -1). Bus 2's default MISO is GPIO 19, so
  `SPI(2, sck=Pin(18), mosi=Pin(19))` also claims 19 as MISO, an input, and MOSI never reaches the panel. SPI is
  write-only from our side, so nothing fails. The CYD and TiDAL never showed it: their MOSI isn't a default MISO.
- **Fix:** `display_spi` and `sharedSpi` (hardware-shared.ts) pass `miso=None` when `sys.platform == 'esp32'`,
  decided on the board. rp2 also accepts `None`, but nrf's `machine.SPI` would call `mp_hal_get_pin_obj(None)` once
  all three pins are given, so the kwarg is ESP32-only. Inlined in the generated code, not a `runtime` helper, so
  no runtime update is needed.
- **Trap on the way:** a mode-3 probe and a SoftSPI probe were sent together and the red screen was credited to
  mode 3, which went into the board notes as a requirement. Send one probe per message when the result decides a
  fix.
