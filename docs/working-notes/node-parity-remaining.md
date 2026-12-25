# Node parity: what remains

Status: list, 2026-12-21, measured on `main` at `6f159a37`. Mike asked for the definitive list of what stops "custom
nodes have parity with built-in nodes" being true. **Until this list is empty, don't say there is parity**: say which
items are left. `editor/test/node-parity.test.ts` holds the code to this list: it fails on a new gap, and on a closed one still
listed. The plan is `node-parity-close-out-scoping.md`; its G3 table missed items 2, 4, 6 (part), 10 to 16,
20 and 21, so this list replaces it.

## How it was measured

The project's own test, "could a built-in be rewritten as a package with no loss", run literally:

1. Each of the 53 core packages (of 64 node types) was written out as a custom package (`copy/<name>`) and put through
   `validateCustomNodeDescriptor`. Every refusal and every field silently lost was recorded.
2. In the 75 flows in the repo that compile, each package was swapped, one at a time, for its custom copy, and the
   generated code and warnings compared with the original's. Refused fields were put back first, so that this step
   shows what else is lost.
3. The checks a swap can't show (clashes, missing pins, WiFi) were tried on small flows, built-in and custom side by side.
4. The code was read for places that name a `thingstudio/` type, or that only core can add to.

**Result: 0 of 53 convert with no loss.** One reason is trivial (`width`); nine are refused outright. The good news
is that the engine is shared: with refused fields put back, the generated code is identical for 49 of the 53. The other
four (`display_spi`, `ha_device`, the two `ble_characteristic_*`) depend on their own type name. (The first run missed
`change`, `link_in`, `link_out` and `touch_i2c`; the test covers them.)

Not measured: anything on a board, and the panel and canvas in a browser (items 5, 8, 9 and the panel half of 14
come from reading the code).

## A. The descriptor format can't say it

| # | Gap | Who uses it in core | What a custom node gets |
|---|---|---|---|
| 1 | **Hardware checks for buses, and for pins in a config** (`resources`) | 19 packages | **Nothing, silently.** Two I2C configs on one bus, an SCL pin that doesn't exist, a `gpio_out` on the bus's SCL, a second reader on a UART: all compile with no error, and all are refused for a built-in. A hook's `claims` can do part, but must match core's claim text (`I2C bus 0 SCL`) or it clashes with a built-in on the same bus. Extras hit this: `2026-12-13-i2c-bus-for-custom-nodes.md` |
| 2 | A `select` whose values are numbers, or blank | bme280, display_spi, eswitch, mqtt_publish, mqtt_subscribe, touch_i2c | Refused |
| 3 | Valid with nothing wired to it (`allowUnwired`) | ble_advertise, ntp, ha_number, ha_select, ha_switch | "disconnected from any source", a compile error |
| 4 | A poll interval worked out by the hook, not a field named `intervalMs` | udp_receive, wifi_status | Refused |
| 5 | The output's type follows a property at once (`retype`) | inject, startup, uart_in, ble_characteristic_in, ble_notify, ble_read | The type follows only when the flow is next opened |
| 6 | Smaller field settings: `hidden`, `lessThan`, `placeholderWhen`, an optional pin with a blank default | display_i2c, touch_i2c, ebutton, the GUI nodes | Dropped, except the blank pin, which is refused |
| 7 | Field kinds `credential`, `palette`, `colour` | display_spi, the GUI nodes, configs | Refused |
| 8 | A number of outputs set per node (`dynamicOutputs`) | function | Dropped |
| 9 | `width` and `canvasText` on the canvas | all 53; comment | Dropped |
| 10 | **An unknown or misspelt key is ignored without a word** | n/a | Items 1, 3, 5, 6, 8 and 9 look as if they worked |

## B. Core looks for a built-in by name

| # | Gap | What happens with a custom node |
|---|---|---|
| 11 | **WiFi use** is two lists of type names (`resource-check.ts`, `wifi-status.ts`) | An ADC2 pin beside a custom WiFi node compiles on a classic ESP32, where it can't work; beside `udp_send` it's refused. A flow whose only WiFi nodes are custom doesn't get WiFi self-provisioning. MQTT was fixed the right way on 2026-11-25, by looking at the config used: do the same |
| 12 | **Displays and touch**: `gui_screen` finds `display_spi` by type, touch panels likewise | A screen on a custom display falls back to 320x240 and loses its orientation. Proposal ready: `custom-display-node-scoping.md` |
| 13 | **BLE and HA families** find their members by type | A custom node can't add a characteristic to the board's BLE service, or an entity to `ha device` |

## C. Only core can add it

| # | Gap | Today |
|---|---|---|
| 14 | **Config nodes** | 13 types, all in `config-types.ts`. A package can use one of these but can't bring its own: the panel throws on an unknown type |
| 15 | **Credential types** | Listed by hand in the backend and in several places in the editor |
| 16 | **Settings that come from the board**, or that join two configs | A hook sees the board's name and capabilities, not its pins. LoRa's radio settings needed a new `lora` key in the board format and a compile step of its own in `main.ts` and the CLI. Extras: `2026-12-06-board-hardware-for-hooks.md` |
| 17 | **Code shared between hooks** | Core pastes shared Python into its hooks. A bundle's hook can't import the bundle's own files (`ImportError`) |

## D. Where nodes live, and tools

| # | Gap | Today |
|---|---|---|
| 18 | **Built-ins aren't files** | Core packages are TypeScript, loaded by another route, so a user can't open, copy or edit one |
| 19 | **ThingStudio Web** | No custom nodes: `web-custom-nodes-scoping.md` |
| 20 | `thingstudio-compile --describe` | Built-ins only: issue #26 |
| 21 | Your own libraries in a custom firmware image | Core's only: `user-libraries-and-frozen-builds-scoping.md`, part B |

## Different on purpose

Already decided, and not counted as gaps: the editor never runs a package's code; `function`, `comment` and the nine
`gui_*` nodes stay built-in; `thingstudio/` type names are core's; a user library can't replace a built-in one.
Everything above is a gap unless Mike moves it here.

## What LoRa needs before it can move to Extras

Items **1, 14, 15 and 16**. Item 17 is wanted, but the shared hook code could be copied into both hooks. Its
drivers, `ts_lora` and `ts_link` can already be a bundle's `lib/`.

## Suggested order

1. **A parity test in CI. Done 2026-12-21** (Mike: before the installer). It covers items 1 to 7, 9 to 14 and 17. Not 8, 15,
   16 or 18 to 21. It stops the claim drifting from the truth again: `resources` grew on 2026-12-18 and 2026-12-19,
   "core-only" each time.
2. **Items 1, 10 and 11**: today they let a wrong flow through without a word.
3. **Items 2 to 6 and 9**: small, one descriptor version.
4. **Items 14 to 16**: one design, "a package brings its own config nodes". LoRa is the test case.
5. Items 12, 17 and 18, then 7, 8, 13 and 19 to 21.

Items 1 to 9 and 12 to 17 change an interface spec, so each needs Mike's yes.
