# Hardware test rig — scoping

Status: idea, scoped 2026-12-08 in chat with Mike. First power cycle by script works (see "Current setup"). Current
work: `first-ten-minutes-briefing.md`. Copy of the ThingStudio Claude project doc of the same name.

## Why it matters: the first ten minutes

A newcomer's first ten minutes decide whether they stay (Mike, 2026-12-08). Bad board resets are a big part of
what goes wrong in those ten minutes: the board won't enter the bootloader, the flash fails, the runtime install
hangs, the reset button does nothing. The user doesn't blame the board; they blame Thingstudio.

*Superseded 2026-12-08 (`decisions/first-ten-minutes-boards.md`): the product is generic behaviour by USB
connection kind, not per-board knowledge. The paragraph below is kept as written.*

So the rig is not only CI. Its main product is **knowing, per board, how to get it flashed and running reliably**,
and putting that knowledge into the editor so the newcomer never has to fiddle.

## The problem

The hard part of Thingstudio on real boards is not writing flows. It is getting a board flashed, the runtime
installed, and a flow running inside the memory it has. ESP32 boards vary a lot in how they reset and enter the
bootloader. Often neither the DTR/RTS (CTS) auto-reset nor the board's own reset button works, and the behaviour
isn't consistent from one try to the next. That is too fiddly and too inconsistent for Mike to report by hand, and
the flow checker (`thingstudio-compile`) can't see any of it.

Goal: characterise boards and run CI on real hardware without Mike in the loop, and feed the results back into the
product.

## Current setup (2026-12-08)

Mike's Intel Mac mini. The Dell UltraSharp U3419W monitor's built-in hub is a Microchip USB2734 (USB 2.10, 5 ports)
that reports per-port power switching (`ppps`) to uhubctl, at location `20-6`. **Tested: `uhubctl -l 20-6 -p 2 -a off`
removes the kitchen-sink C3's tty, and `-a on` brings it back.**

Port map of hub `20-6`:

| Port | What | Rig may switch? |
|---|---|---|
| 1 | Mouse | **No** |
| 2 | Kitchen-sink C3 (LuatOS ESP32C3-CORE, CH343 bridge version: reports "USB Single Serial") | Yes |
| 3 | Free; physical socket not yet identified | Yes |
| 4 | Free; physical socket not yet identified | Yes |
| 5 | The monitor's internal "Hub Controller" | **No** |

Rest of the Mac's USB tree (from `ioreg`): keyboard moved to port 3 of another USB2.1 hub at `20-5`; a USB2.1 hub at
`20-4` that uhubctl can't switch (the board was first on it, which is why switching 20-6 at first did nothing); the
external HDD on a root port of its own (`20-8`), off every hub — keep it that way; a Sabrent and two "USB3.1 Hub"
USB 3 sides on other buses.

How to find where a board is: `ioreg -p IOUSB -w0 -l | grep -E '"USB Product Name"|"locationID"'`, then read the
locationID in hex: `0x14620000` = bus 0x14 (20), hub on root port 6, device on that hub's port 2 → `20-6`, port 2.
uhubctl only lists hubs it can switch, so a board missing from its output is on a hub it can't control.

Safety: the rig's wrapper must only accept ports 2–4 on `20-6`, and always pass `-p` (uhubctl acts on every port
without it, which would cut the mouse). Keep the Mac and monitor out of sleep/standby during runs (Dell's
USB-in-standby setting), or the hub may power down mid-test.

The rig itself is now the **ts-rig** MCP server in `~/Src/CTest/ts-rig/` (power through uhubctl, serial console,
`trials` for repeated reset measurements), with run procedures, board pages and results in `~/Src/CTest/`.

## Approach: two tiers

**Tier 1 — CI fleet, USB only.** No breadboarding per board. This is also the newcomer's setup: a board on a USB
cable and nothing else, so what passes here is what a newcomer will see.

- Per-board power switching: the monitor hub via `uhubctl` now (3 usable ports), the DIY switch board (see below) for
  more channels and current sensing.
- Each board connected only by its USB cable.
- Boards addressed by `/dev/serial/by-path/...` on Linux (tied to the physical port), never by `ttyACMn`, because a
  power cycle makes the board come back as a new USB device. On macOS, match by USB locationID instead.
- Native-USB boards (S3, C3, C6) can use WiFi as the control link once the runtime is up.

**Tier 2 — deep-dive bench station.** One station, not one per board.

- Per-board 5 V switching, EN and BOOT lines, a separate USB-UART on TX/RX, an INA219 for current.
- A pogo-pin or clip harness, so a new board isn't breadboarded from scratch every time.
- Boards that USB-only CI shows to be flaky can get a permanent carrier or pigtail, wired once and left built.

CI failures decide which boards earn tier 2 work.

## DIY USB power switch board

Mike has the parts in the spares box (2026-12-08): a hub, MOSFETs, INA219s, USB breakouts. Cheaper per port than a
uhubctl-compatible hub, independent of whatever chip a hub vendor ships this month, and it adds current sensing.
Built once for the rig, not per board.

- **Data straight through, VBUS switched.** Each channel is a USB-A socket and a plug/cable breakout. D+, D− and GND
  pass straight through to an ordinary (cheap, expendable) hub. Only VBUS goes through the switch, fed from a
  separate 5 V supply sized for the whole fleet (WiFi TX spikes, CYD backlights), not from the hub.
- **Switch high-side, never ground.** A P-channel MOSFET (or relay contact) on VBUS. Switching ground leaves the
  data lines as the board's only ground path, which half-powers it and can upset the hub.
- **Discharge VBUS when off.** A bleeder resistor, or a path that shorts VBUS to ground through a resistor while the
  channel is off. Drains the board's capacitors quickly, so "off" means off, and the off-time needed for a true cold
  boot is short and repeatable.
- **INA219 per channel**, on the high side after the switch. Breakouts usually allow 4 I2C addresses by jumpers
  (the chip itself supports 16), so a second I2C bus or an address mux is needed past four channels. Logs inrush,
  boot, WiFi spikes, crash loops, and confirms a channel really went dark.
- **Controller: dumb and solid.** A short script with a line protocol. Keep it out of the hub the boards are on.
- **Power-on default: decide deliberately.** All-off is safer for the boards; all-on means the fleet still works
  as plain USB if the controller dies. Make the state during controller reset defined (pull resistors on gate
  drivers; a relay's normally-open contact is off by default).
- **Two-port boards** (Freenove) use two channels, always switched together.
- **Keep any disk off this hub.** Board resets and crash-looping devices can make a cheap hub reset everything on
  it (the reason Mike's attached disk kept dropping out).

### First build (Mike, 2026-12-08): one channel

Wemos D1 mini + relay shield + proto shield carrying an INA219, and a pass-through USB cable (cut open: VBUS through
the relay and INA219, D+/D−/GND straight through). Mike plans 1 µF across the relay. Points to get right:

- **Use the relay's changeover contact for discharge.** COM → board-side VBUS, NO → 5 V supply, NC → GND through a
  resistor (tens of ohms). Off then actively drains the board; the relay's break-before-make means the supply is
  never shorted.
- **Pin clash: the relay shield defaults to D1 (GPIO5), which is also the D1 mini's I2C SCL.** The INA219 needs
  I2C. Move the relay to another pin if the shield has solder jumpers for it, or run I2C on other pins.
- **Serial-open resets the D1 mini.** Its CH340 auto-reset means opening the serial port toggles DTR/RTS and reboots
  the ESP8266, so the relay drops and the board under test gets an unplanned power cycle. Either control it over
  WiFi (HTTP or MQTT), stop the host toggling the lines (`stty -hupcl`, open with DTR/RTS held), or cut the
  auto-reset. Also make the controller's boot state for the relay deliberate.
- **Relay contact bounce** on switch-on gives a few ms of chatter on VBUS. A 1 µF across the contacts won't bridge
  it (a 100 mA board drains 1 µF in about 50 µs) but is harmless. Check the shield has a flyback diode across the
  coil. A MOSFET channel later avoids bounce altogether.
- **Check the cable's wire colours with a meter** before trusting red = VBUS.
- INA219 default shunt (0.1 Ω) gives about ±3.2 A range: plenty for one board.

### Controller command set

Mike's base set: on, off, off for n seconds, report current. Additions:

- `status`: relay state, the controller's uptime and reset reason (a controller reboot mid-test makes that test
  suspect).
- Times in milliseconds, so minimum cold-boot off-times can be measured (100 ms, 300 ms, 1 s…).
- `volts`: INA219 bus voltage — sag during WiFi spikes (brown-out evidence), and proof the board went dark.
- `off-until-dark`: switch off and report how long VBUS took to fall below ~0.5 V; feeds the reset ladder's off-time.
- `trace <ms>`: switch on and sample current and voltage for that long, return samples or min/max/mean. Inrush is
  over in milliseconds; one-shot "report current" misses it. INA219 is ~0.5 ms per reading at full resolution.
- Optional lease: on for at most N seconds unless renewed, so a crashed host doesn't leave boards powered.
- `version` / `help`, so the CLI can check the firmware it's talking to.
- Replies: one line of JSON per command, echoing an id the host sends. Works the same over serial, HTTP or MQTT.

## Boards with two USB ports (e.g. the Freenove headliner board)

The Freenove board exposes both a USB-UART bridge port (to UART0, with DTR/RTS wired for auto-reset) and the
chip's native USB (Mike, 2026-12-08). That gives tier 2 visibility with tier 1 effort: no breadboarding.

- **Cable both ports to the rig.** The bridge port gives the boot log, panics and brown-out output, and a console
  that survives resets. The native port is the path a newcomer may well plug into.
- **Power-cycle both ports together.** Either cable alone powers the board, so cutting one is not a power cycle.
  The rig must treat the pair as one board, and check the board really goes dark. (On the monitor hub: ports 3+4.)
- **Test both paths on the same chip.** Run the reset ladder through each port separately. That separates "this
  chip/firmware is flaky" from "this USB path is flaky" — something no single-port board can show.
- **Which port to use is itself a first-ten-minutes question.** A newcomer sees two sockets. The rig's results
  decide which one the docs, the board definition and the editor recommend, and the editor should say so if the
  user is on the other one.
- **A good reference board for the rig.** Characterise it early: it's the launch board, and its bridge console
  makes the rig's own failures easier to debug.

## Reset ladder

A power cut is the only reset the rig relies on. Everything else is tested, not trusted.

1. Soft reset (over the runtime's control link).
2. DTR/RTS (esptool-style) reset, or USB-Serial/JTAG reset on native-USB chips.
3. Power cycle, off long enough for the board's capacitors to drain (seconds without a discharge path; make it
   configurable and measure it per board).

Log every attempt: which step was tried, through which port, whether it worked, how long it took. Over many runs
that turns the inconsistency into numbers for the board profile, e.g. "DTR into bootloader 62%, power cycle 100%".

If nothing works, mark the board **needs a human** and carry on with the others.

## What a run does

Per board: power cycle → flash firmware image → install runtime → memory probe → deploy test flow(s) → read
console → record pass / fail / needs a human.

Also time each stage. "Flash to first flow running" is the newcomer's ten minutes, measured.

**Memory probe** uses the method from the protocol-state-machine work: `gc.mem_free()` before and after
`import listener`; then deploy test flows of increasing size until one fails, and record how it fails. Also report
PSRAM present/size and flash size.

## Board profile (the output)

One record per board, regenerated by the rig:

- Reset ladder success rates (soft, DTR/RTS or USB-JTAG, power cycle), per USB port where a board has two, and the
  off-time a power cycle needs
- The reset recipe that works best, and the recommended port (see below)
- Free heap with the runtime loaded; the largest test flow that fits; failure mode when it doesn't
- Time from flash to first flow running
- Current: inrush peak, idle, WiFi TX peak (from the switch board's INA219s)
- PSRAM, flash size, firmware and runtime versions tested
- Date of last run

## Feeding it back into the product

*Superseded 2026-12-08 (`decisions/first-ten-minutes-boards.md`): no reset recipes, board-specific manual steps
or quiet retries. The editor decides by connection kind, makes one attempt, then names one generic human step.
The list below is kept as written.*

This is where the first ten minutes get better.

- **A reset recipe in each board definition.** Which methods to try, in what order, with what timings (e.g. DTR/RTS
  pulse lengths, whether USB-JTAG reset works), and which port to use on two-port boards. The editor tries them
  automatically, in the order the rig found most reliable, before ever asking the user to touch the board.
- **Board-specific manual steps when automatic reset fails.** Not a generic "hold BOOT, press RESET" but the
  sequence the rig found works for that board, with the button names printed on it, and a picture if useful.
  Shown in the editor at the moment it's needed.
- **Honest expectations.** A board whose auto-reset works 60% of the time gets a note saying so, and the editor
  retries quietly instead of failing on the first try.
- **Supported hardware page.** The "Tested" column comes from the rig's latest run, with the date, not from a
  one-off manual check.
- **Memory limits up front.** The editor can warn when a flow is near the largest size that fitted on that board,
  before the deploy fails.
- **Power advice.** A board whose WiFi peaks brown out a laptop port gets a note recommending a powered hub.

## Interfaces

- **A CLI first** (`power`, `reset --mode bootloader|run`, `flash`, `install-runtime`, `console-read --since
  --timeout`, `exec`, `deploy`, `probe`, `profile`). Scriptable, usable from CI, and drivable from a Claude session.
  `power` talks to uhubctl or the switch board behind one interface. (The Cowork device-bridge shell runs in a VM,
  not on the Mac itself, so it can't see the Mac's USB; the CLI has to run on the Mac.)
- **An MCP server on top**, wrapping the same commands, for the local LLM setup and the desktop app. Actions that
  flash or deploy should need the user's OK when a person is present.
- Host: the Mac mini now; a Pi later if the rig should run unattended.
- The rig's board inventory maps each board to one or more channels (two for two-port boards), with a role per
  port (bridge console, native USB), and the allowed-ports list per hub.

## uhubctl notes (checked 2026-12-08 against github.com/mvp/uhubctl)

- Switches power per port on hubs that support per-port power switching. Linux, macOS, BSD; not Windows.
- `uhubctl` alone lists controllable hubs; `uhubctl -l <loc> -p <ports> -a off|on|cycle -d <secs>`. `-p` takes a
  list. Without `-p` it acts on all ports.
- Most hubs can't do it. Check `sudo lsusb -v` for "Per-port power switching". Larger listed hubs: AmazonBasics
  HU9002V1SBL (10 ports), Plugable USBC-HUB7BC (6 of 7 ports), Rosonway RSH-ST07C. Cheaper 4-port ones listed
  without an EOL mark: D-Link DUB-H4 (revisions D and E only), Lenovo USB-C to 4 Port USB-A Hub, Aukey CB-C59,
  Inateck HB2025A, Rosonway RSH-A104. Targus ACH155 is listed but port 3 controls all ports. Vendors change chips
  without renaming, so buy returnable and test.
- Some hubs cut data but not VBUS. Test each port with a load.
- USB 3 hubs appear as two hubs; uhubctl switches both automatically.
- Raspberry Pi ports are ganged (Pi 5: all four share power).
- Linux needs root or the project's udev rule. macOS 26+ needs libusb 1.0.30 or later.

## Pitfalls

- **Back-powering.** In tier 2, a USB-UART adapter's TX line can keep a chip half-alive while VBUS is off, so the
  power cycle doesn't really happen. Isolate or drive the UART lines low while power is off. On two-port boards,
  the second cable is the same trap: cycle both.
- **Lost early boot log on native-USB boards in tier 1.** The ROM log goes to UART0 pins, and WiFi isn't up
  during boot, flashing, a panic or a brown-out. Accept that in tier 1 for single-port boards; two-port boards and
  tier 2 have the UART.
- **Keep the rig's console path dumb and solid.** It's tempting to run the rig's own controls as a Thingstudio
  flow over MQTT (good dogfooding for relays and EN lines), but the rig must be more trustworthy than the boards
  it tests.
- **The rig's port is not the newcomer's port.** A hub, its power supply and cable lengths can make a board behave
  better or worse than on a laptop's own USB port. Spot-check a board's results on a plain laptop port.
- **Shared hubs.** The monitor hub also carries the mouse; one wrong port number cuts it. Allowed-ports list,
  always `-p`.

## Open questions

- Do Thingstudio's MicroPython builds for S3/C3 use the chip's USB-Serial/JTAG or TinyUSB CDC? With TinyUSB,
  reset into the bootloader over USB usually stops working, so those boards need a human (or tier 2) more often,
  and so does a newcomer. This may be the single biggest lever on the first ten minutes. On the Freenove board it
  also decides which of its two ports to recommend.
- Switch board: how many channels after the first D1 mini channel, relays or MOSFETs for the rest, and power-on
  default.
- First boards: the kitchen-sink C3 (on the monitor hub now), the Freenove board as the reference, the no-PSRAM S3s
  and a CYD (Mike, 2026-12-08), then the rest of the ~10.
- Where the rig code lives: core, Extras, or its own repo (fits the repo-split direction).
- How board profiles are stored and published (JSON in the repo, regenerated docs table), and what format the reset
  recipe takes in a board definition.
