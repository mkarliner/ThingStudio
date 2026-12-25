# Board and processor descriptor — v1 specification

Spec version **1.2** in `../versions.json` (1.0 numbered 2026-12-18; 1.1, the same day, adds the processor's
`uart`; 1.2, 2026-12-19, adds the board's `lora`, Mike). An add-on that carries files in this format requires it (`../package-index/SPEC.md` §4.2): bump the minor
for an addition older readers can ignore, the major for anything else, in the same change as the spec.

Status: v1, shipped. This is the format of the JSON files a user writes in `~/.thingstudio/boards/` and
`~/.thingstudio/processors/`, and the built-ins the editor ships in `editor/src/definitions/{boards,processors}/`.
Both come from the same format, so a built-in is just a file that happens to ship with the editor.

The authoritative prose is this file; the machine-readable contract is `board.schema.json` and
`processor.schema.json` (JSON Schema draft 2020-12, usable in an editor or validator). The parser that enforces
this is `editor/src/definitions/definitions.ts`. For a task-oriented walkthrough, see
`../../docs/user-guide/boards.md`.

Design intent: design doc §3. Rationale: `../working-notes/decisions/chip-board-definitions.md`.

## 1. File and identity

- **Location** — `~/.thingstudio/boards/<id>.json` and `~/.thingstudio/processors/<id>.json`; built-ins under
  `editor/src/definitions/`.
- **Id** — the file name without `.json`. Lowercase letters, digits, `-` and `_` (`^[a-z0-9][a-z0-9_-]*$`). It is
  never a field inside the file, so the two can't disagree.
- **Overrides** — a user file with the same id as a built-in replaces it whole; there is no field-level merging.
- **Validation is strict.** An unknown key is an error, not ignored (a typo'd `reserverd` would otherwise mean a pin
  check that silently doesn't happen). Every problem is reported with the file it came from.

The editor loads these files on start, on connect and on deploy. An invalid file is not loaded; the built-in it
would have replaced stays in use, and the problem is listed (Board menu's "Invalid files", plus the console).

A definition file is exactly one object. All keys are optional unless the table says required. A "pin or range"
string is `"5"` or `"6-11"`; pins are 0–255. A processor whose pins aren't numbered (the STM32 pyboard's `X1`,
`A13`) uses **named pins**: any string that isn't a number or a numeric range, starting with a letter and
containing only letters, digits, `_` and `-`. A named pin can appear anywhere a pin can. A pin list may mix
numbers and names.

## 2. Processor

| Key | Type | Required | Meaning |
|---|---|---|---|
| `name` | string | yes | Name shown in the Board menu. |
| `match` | string[] | yes | Substrings matched against the MCU part of `HELLO`'s `chipType` (the part after `" with "`), case-, space- and dash-insensitive. |
| `nativeArch` | string | yes | The `mpy-cross -march` value, e.g. `xtensawin`. |
| `gpio` | pin list | yes | Every pin the processor has (numbers, or named pins); at least one pin. |
| `nativeArchConfirmed` | boolean | no | `false` marks `nativeArch` a guess (shown as unverified). Default `true`. |
| `capabilities` | string[] | no | Hardware the chip has: open, lower-case words such as `wifi`, `ble`, `espnow`, `pio`. A node's `requires.capabilities` is checked against this at compile time. |
| `inputOnly` | pin list | no | Pins that can't drive an output. Must be in `gpio`. |
| `noPull` | pin list | no | Pins with no internal pull resistors. Must be in `gpio`. |
| `adc2` | pin list | no | Pins on the chip's second ADC (ESP32 family), unusable while WiFi is up. Must be in `gpio`. |
| `reserved` | {pin/range: reason} | no | Pins that must not be used. Keys must be in `gpio`. |
| `avoid` | {pin/range: reason} | no | Pins that warn. Keys must be in `gpio`. |
| `spi` | object | no | SPI buses and speed limits (below). |
| `i2c` | object | no | I2C buses (below). |
| `uart` | object | no | UARTs a flow may use (below). Added in 1.1. |
| `notes` | string | no | Shown on the Pins page. |
| `flash` | object | no | How a board on this chip is written from blank (below). Omit when the editor cannot flash it — no `dfu` for STM32 yet. |

`spi`: `maxHz` and `otherPinsMaxHz` (positive integers), and `buses` — an object keyed by bus number (as a
string, e.g. `"1"`). Each bus is `{}` (usable with any pins) or carries:

- `fastPins` — `{sck, mosi, miso}` pins that reach the bus without the GPIO matrix (ESP32 family). Not a
  restriction.
- `pins` — when present, the **only** pins this bus can use, per role, as pin lists (RP2 family; numbers or
  named pins).

`i2c`: `buses`, same shape; each bus is `{}` or `pins` — `{sda, scl}` pin lists that are the only pins the bus can
use.

`uart`: `buses`, same shape, keyed by UART number; each is `{}` or `pins` — `{tx, rx}` pin lists that are the only
pins that UART can use. A UART missing from `buses` can't be used by a flow: leave out one that carries the link to
ThingStudio (UART0 on the ESP32 family). A processor with no `uart` has no UART a flow can use. A UART is a keyed
singleton like a bus (`../../docs/working-notes/decisions/hardware-singletons.md`), and also has one reader.

## 3. Board

A board names a `processor` and may narrow its pin set.

| Key | Type | Required | Meaning |
|---|---|---|---|
| `name` | string | yes | Name shown in the Board menu. |
| `processor` | string | yes | Id of a known processor. |
| `match` | string[] | yes | Board names MicroPython reports, exact (case-insensitive) against the part of `chipType` before `" with "`. `[]` to pick by hand. |
| `pins` | {label: pin} | yes | Human labels for pins (a GPIO number, or a named pin), shown in the properties panel. May be `{}`. |
| `gpio` | pin list | no | The pins this board has, if fewer than its processor. Must be a subset of the processor's. |
| `reserved` | {pin/range: reason} | no | As for a processor; keys must exist on the board. |
| `avoid` | {pin/range: reason} | no | As for a processor; keys must exist on the board. |
| `free` | pin list | no | Pins the processor `reserved`/`avoid` that are fine here (e.g. a board running flash in DIO mode). Must exist on the board and not be in this board's own `reserved`/`avoid`. |
| `notes` | string | no | Shown on the Pins page. |
| `wifi` | boolean | no | `false` if the board has no WiFi radio (hides WiFi connect). Omit if unsure; unstated offers it. Folded into `capabilities` (false denies `wifi`, true adds it). |
| `capabilities` | string[] | no | Hardware this board adds to (or, via `wifi: false`, takes from) its processor's set. A node's `requires.capabilities` is checked against the combined set at compile time. |
| `header` | {physical pin: pin or label} | no | What each physical pin carries, for the Pins page. A value that's a pin on this board (a GPIO number, or a string naming a pin) is that pin; any other string is a label (`"GND"`). A pin must exist on the board and appear at most once. |
| `headerOrder` | `"around"` \| `"down"` | no | Numbering of a 1..N dual-row header. Default `"around"`. Needs `header`. |
| `usb` | `"top"` \| `"bottom"` | no | Which end the USB connector is at (pin 1 top left). Needs `header`. |
| `addressable` | string[] | no | Labels in `pins` that drive addressable LEDs (WS2812/NeoPixel). The editor sends these to the `neopixel` node, not `gpio out`, which can't light them. Each must be a label in `pins`. |
| `variant` | string | no | The catalogue build this board normally takes (`firmware/builds.json`, e.g. `esp32-generic`). A shortcut for the firmware dialog. A board never names an image. |
| `lora` | object | no | The board's built-in LoRa radio (added in 1.2): `chip` (e.g. `"sx1262"`), `spiBus`, and the pins `sck`, `mosi`, `miso`, `cs`, `busy` (required), `dio1` and `reset` (a pin or `null`), plus `dio2RfSwitch` (default `true`) and `tcxoMv` (the TCXO voltage DIO3 gives, in mV; default `0`, a crystal). Every pin must exist on the board. A LoRa radio config set to "the board's own radio" takes these, so its pins are not set by hand; the flow's claims and checks then apply as usual. |

### `flash` (on a processor)

How a board on this chip is written from blank, used by the editor's **Install firmware** action. The chip family
owns this knowledge; a board only names a build, never an image (`decisions/firmware-catalogue.md`).

| Key | Type | Required | Meaning |
|---|---|---|---|
| `tool` | `"esptool"` \| `"uf2"` | yes | `esptool` writes the ESP32 family over a serial port; `uf2` copies to a mounted drive (RP2040/RP2350, nRF52, and other bootloaders that mount as a drive). |
| `chip` | string | no | esptool's chip id: `esp32`, `esp32s2`, `esp32s3`, `esp32c3`, …. Omit to let esptool identify the chip. Not allowed for `uf2`. |
| `address` | integer | no | Where the image goes, in bytes: `4096` (0x1000) for ESP32 and ESP32-S2, `0` for the rest. Default `0`. Not allowed for `uf2` — the address is inside the file. |
| `uf2BoardIds` | string[] | no | `uf2` only. What this chip's bootloader drive calls itself: the `Board-ID` line of its `INFO_UF2.TXT`, matched as a case-insensitive prefix (`RPI-RP2` for the RP2040's ROM, `RP2350`, `nRF52840`). The install dialog offers only this chip's images for a drive that matches, and none for a drive that matches no processor. Added 2026-12-09. |

An image comes from the **catalogue** (`firmware/builds.json`), not from a definition file: a build names a family,
a supplier and its versions, each with a URL and a sha256. A build may also carry its own `address`, for a merged
image (bootloader, partition table and app in one file) that is written at 0 rather than at the family's address. A board's `variant` points at one; the dialog offers
every build of the chosen family, and a local file works with no build at all (the file's family is read from its
own header by `esptool image_info`).

Worked examples — a processor that esptool writes, and one a bootloader volume takes:

```json
"flash": { "tool": "esptool", "chip": "esp32", "address": 4096 }
```

```json
"flash": { "tool": "uf2" }
```

## 4. How a board and processor are resolved

- Processors are resolved before boards, since a board names its processor.
- A board's `gpio`, when present, narrows the processor's set; `reserved`/`avoid`/`free`/`pins`/`header` are all
  checked against that narrowed set.
- At runtime, `HELLO`'s `chipType` (`"<board part> with <mcu part>"`) is matched: the board part against boards'
  `match`, the MCU part against processors' `match`. No match falls back to a processor-only target (pins checked
  against the processor's range).

## 5. Conformance

`editor/test/board-descriptor-schema.test.ts` asserts the key set in each JSON Schema equals the parser's
(`PROCESSOR_KEYS`/`BOARD_KEYS` in `definitions.ts`), so the published schema cannot drift from the code that enforces
it, and that every built-in file passes its schema. The parser itself is covered by `editor/test/definitions.test.ts`.

Change these descriptors (a key, its type, or a validation rule) only with Mike's explicit permission — a format
users have written files against.
