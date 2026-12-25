# Hardware resources are keyed singletons

Status: decision. Mike, 2026-09-08 (first asked), restated 2026-10-12 after finding `interrupt` and four other pin
nodes still building their own `machine.Pin`.

## The rule

Anything on the board that can only be set up once -- a GPIO pin, an ADC channel, an I2C or SPI bus, a UART, a PWM
output, and whatever comes next -- is a **keyed singleton**, after Peter Hinch's `functor_singleton` pattern:
<https://github.com/peterhinch/micropython-samples/blob/master/functor_singleton/README.md>.
The first user of a resource builds the one object for it; every later user gets that same object. Nodes never
construct `machine.Pin`, `machine.ADC`, `machine.I2C`, `machine.SPI`, `machine.UART` or `machine.PWM` directly.

Two halves, both required for any node that touches hardware:

1. **Compile time: claim it.** A core package lists its pins and buses in `resources`; a custom node uses `pinUse` on a
   `pin` field, or `claims` from its compile hook. Both end in `claimResource(ctx, resource, use, who)`
   (`editor/src/node-library/hardware-shared.ts`). `use` says how the node sets it up ("input, pull-up", "output", "I2C
   bus 0 SCL"). The same use from two nodes is fine: they share. A different use is a `CompileError` naming both
   nodes. This is what stops two nodes quietly fighting over a pin.
2. **On the board: share it.** Get the object through `runtime.shared(kind, key, signature, factory)`
   (`device-runtime/src/runtime.py`), e.g. `runtime.shared('pin', 5, ('in', 'up'), lambda: machine.Pin(5, ...))`.
   Kinds in use: `pin`, `adc`, `pwm`, `i2c`, `spi`, `uart`. A function or custom node fetches the same object with
   `runtime.shared('pin', 5)`.

## How ours differs from Hinch's, on purpose

- **Keyed.** Hinch's decorator gives one instance per class; ours gives one per `(kind, key)`, e.g. one per pin.
- **Arguments are checked, not dropped.** Hinch's singleton silently ignores a later caller's arguments (his README's
  `MySingleton()` example). Ours compares the later caller's `signature` with the first and raises `ValueError`
  naming both if they differ, and the compile-time claim catches the same thing before deploy. A pin set up two
  ways is a wiring bug, and it must fail legibly (AGENTS.md: fault handling over happy path).
- **Cleared on redeploy** (`cancel_running()`), so a new flow with new pins builds afresh.
- **Not a functor.** Later calls don't reconfigure the object (Hinch's functor `__call__`). Reconfiguring shared
  hardware from one node behind another's back is the bug this rule exists to prevent.

## Drivers on a pin

A driver built on a shared pin (ESwitch, EButton, an `irq()` handler, a display) is claimed too, as its own resource
(`"GPIO 5 eswitch"`, use = its settings). Two nodes with the same settings share the driver; different settings are a
compile error, replacing the old silent "first node's settings win".

## Custom nodes

The compiler can't see inside a custom node's Python. Custom node authors should get pins with `runtime.shared()`;
the example `dht22` package does. The runtime check then catches a clash with another node's plain pin, but not with a
PWM output, an ADC or a bus (left alone on purpose: History, 2026-12-25).

## History

- 2026-09-08: Mike's note ("GPIO, ADC and other hardware config nodes ... should be singleton nodes with no palette
  presence. This will also handle the issue of nodes conflicting in their use of pins") was triaged into
  `outstanding-items.md` as a [P3] "investigate" item, not recorded here as a rule. So `eswitch`/`ebutton` (2026-09-17)
  were built without it, like `interrupt` before them.
- 2026-09-25/26: built for WiFi (singleton config) and the I2C bus (keyed config + `runtime.shared()`,
  `config-nodes-tier1-scope.md`). GPIO left as "the obvious next user" and never scheduled.
- 2026-10-12: rule recorded here and in AGENTS.md; every built-in pin, PWM and SPI user moved onto it. No per-pin
  config objects in the flow file: the compile-time claim gives the same conflict check from the pin number each
  node already stores, without a second copy of it to keep in step. (The session's choice; Mike agreed 2026-12-25.)
- 2026-10-12 (later): the `adc`, `encoder` and `neopixel` nodes -- built 2026-10-11 on a side branch, before this
  infrastructure landed -- moved onto it too when that branch merged. `sharedAdc()` added (`runtime.shared('adc',
  <pin>, ...)`) for the ADC channel; both encoder pins and the neopixel data pin via `sharedPin()`; each driver
  claimed as its own resource (`GPIO <pin> aadc`, `GPIO <x>,<y> encoder`, `GPIO <pin> neopixel`).
  The `aadc` claim went when `adc` became a package (2026-10-21): two `adc` nodes on one pin share the channel, each
  with its own bounds.
- 2026-12-18: UART added (Mike: "It's a resouce that can only be configured once, so it's a singleton , isn't it?"),
  for the SIM800L on the LILYGO T-Call. Keyed by UART number, from a `thingstudio/config/uart` config, its TX/RX pins
  claimed as GPIO. A UART also has one reader: two nodes reading one UART would each lose bytes to the other, so a
  reading node claims `UART <n> reader` with its own id as the use, and a second reader is a compile error naming
  both. The processor file's `uart` (board-descriptor 1.1) lists the UARTs a flow may use; UART0 on the ESP32 family
  carries the link to ThingStudio and is left out.
- 2026-12-19: a UART can have an **owner** (Mike approved `owner` on the `uart` resource and `config` on the `pin`
  resource). A modem reads and writes its UART mid-conversation, so the modem config owns it outright: the nodes
  sharing that config (sms in, sms out) share the UART, and any uart in or uart out on it is refused. The modem's power,
  reset and power-key pins come from its config and are claimed as outputs. On the board, one `ts_modem.Modem` per UART
  (`runtime.shared('modem', <n>)`), a flow dependency, so no runtime bump.
- 2026-12-25: **two nodes on one pin with the same settings share one driver** (Mike: "share. KISS"). `interrupt` and
  `neopixel` stopped doing so when they became packages (2026-10-16); open in `outstanding-items.md`.
- 2026-12-25: **clashes the compiler or the board misses stay as they are until they cause real trouble** (Mike: "let's
  leave it until we see real issues in the field. comes under the category of 'premature optimisations'"). Known ones:
  two displays on one SPI bus with different SPI modes compile; a custom node that takes a pin in its own Python is
  checked only against another plain pin, not a PWM output, an ADC or a bus.
- 2026-12-25: **the SPI bus becomes a singleton config, like I2C and UART; plain pins stay as they are** (Mike: "yes",
  after "singletons are intrinsically more reliable and need less code to keep coherence"). The bus has settings of its
  own (pins, speed, mode), today kept on each display node and LoRa radio. A pin's settings follow from what its node
  does, so a pin config would add a step and still need the clash check. Not started: `BACKLOG.md`.
