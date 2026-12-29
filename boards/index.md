# Boards and processors

Each board and processor has a definition file that says which pins a flow may use. This page covers picking a board, seeing its pins, what gets checked, and writing your own definition files.

ThingStudio checks every pin in a flow against the board the flow is for. If a pin doesn't exist on that board, or using it would crash the board, the compile stops and says why.

Each board has a definition file, and so does each processor. ThingStudio comes with definitions for the boards and processors below. You can [change them or add your own](#your-definition-files).

## Picking the board

Pick the board a flow is for from the **Board** menu in the toolbar. The default, **Auto**, uses the connected board. Auto recognises a board by the name MicroPython reports for it, and the menu shows what it found, for example **Auto: LOLIN S2 Mini**.

The menu lists processors first, then boards. The processor decides which pins exist and what a flow can do. A board
adds its own pin names on top, such as **LED_RED**, and its pin cheat sheet.

Some boards report only their processor. The CYD, for example, reports itself as a generic ESP32. Pick those boards from the menu by hand. You can also pick a processor without a board, for example **ESP32 (any board)**.

The board menu picks pins, not memory. A classic ESP32 board with no PSRAM can run a GUI flow by flashing the
[custom firmware for classic ESP32](https://docs.thingstudio.net/custom-firmware/), which carries the runtime and the flow libraries in the
firmware.

A board picked by hand stays picked when you reconnect. If you then connect a board with a different processor, the menu goes back to **Auto** and the console says so.

If no board is connected and none is picked, pins are only checked against the range 0–48.

## Seeing a board's pins

Click **Pins…** next to the **Board** menu. It opens the pin cheat sheet, in its own tab, for the board or
processor picked there. The cheat sheet lists, in order:

- the pins the board names, such as its LED
- for boards whose definition has a `header`, such as the Pico family, the physical pins, laid out like the board,
  with power and ground marked
- every pin, with whether it's free, reserved or best avoided, and why
- which pins each SPI and I2C bus, and each UART, can use

The page ends with the definition files themselves: where each came from, and its JSON to copy.

The page is read from the definition files each time you click. After changing a file, click **Pins…** again.

If ThingStudio knows the board's processor but not the board, the page shows the processor's pins and says the
board's own ones, like its LED, are missing. It gives a starter file to add them: see
[Adding a board](#adding-a-board). If it doesn't know the processor either, the page says what the board reports:
see [Adding a processor](#adding-a-processor).

## What gets checked

These stop the compile:

- a pin the board or processor doesn't have
- a reserved pin, such as a pin wired to the flash chip
- an output on an input-only pin
- an SPI or I2C bus the processor doesn't have, or a pin that bus can't use
- an SPI speed the processor can't run on those pins

These give a warning, but the flow still compiles:

- a pin to avoid, such as a strapping pin that changes how the board starts
- a pull-up or pull-down on a pin that has no internal pull resistor

A node that needs hardware the board doesn't have, such as an ESP-NOW node on a Pico, is refused the same way. The palette greys out such a node while the board is known.

Warnings appear in the console when you deploy, and at the end of the compiled source.

In the properties panel, a pin field shows the board's name for that pin, such as `LED`. It also flags reserved pins and pins to avoid. On a board whose pins are named rather than numbered, the field is a dropdown of the board's pins. See [Pins that aren't numbers](#pins-that-arent-numbers).

## Built-in boards

| Board | Processor | Notes |
| --- | --- | --- |
| Raspberry Pi Pico | RP2040 | LED on GPIO 25 |
| Raspberry Pi Pico W | RP2040 | GPIO 23, 24, 25 and 29 go to the WiFi chip. The LED isn't on a GPIO. |
| Raspberry Pi Pico 2 | RP2350 | GPIO 0–29. LED on GPIO 25. |
| LOLIN S2 Mini | ESP32-S2 | LED on GPIO 15, button on GPIO 0 |
| LuatOS ESP32C3-CORE | ESP32-C3 | Pick by hand. LEDs on GPIO 12 and 13, button on GPIO 9. |
| Kitchen sink (LuatOS ESP32C3-CORE) | ESP32-C3 | Pick by hand. The LuatOS board with a potentiometer (`POT`, GPIO 0), a button (`BUTTON`, GPIO 3) and a NeoPixel (`PIXEL`, GPIO 6) wired on. See [Kitchen-sink board](https://docs.thingstudio.net/kitchen-sink-board/). |
| ESP32-C5-340X (ESP32-C5-KITC-A) | ESP32-C5 | Pick by hand. RGB LED (WS2812) on GPIO 27, button on GPIO 28. Left USB-C is a CH340E on GPIO 11/12, right is native USB on 13/14. If flashing doesn't start: hold BOOT, press RESET, release BOOT. If RESET doesn't restart it, unplug and replug. |
| LILYGO T-Call (SIM800L, IP5306) | ESP32 | Pick by hand. SIM800L 2G modem on TX 27 and RX 26 (no RTS or CTS), power on 23, reset on 5, power key on 4. IP5306 battery chip on I2C 21/22. Blue LED on 13; the red LED is the modem's power. GPIO 16 and 17 go to the PSRAM. The modem draws up to 2 A while it transmits, so use a good USB port or the battery. |
| CYD (ESP32-2432S028, ST7789) | ESP32 | Pick by hand. Display, touch, SD, RGB LED and speaker pins are labelled. |
| LILYGO TTGO T-Display (v1.1) | ESP32 | Pick by hand. 135x240 ST7789 on SPI bus 2: set the display's colors inverted, color order RGB, and the SPI clock to 27 MHz or less. Buttons on 35 (`BUTTON_1`) and 0 (`BUTTON_2`, also BOOT), low when pressed. Battery voltage on 34 at half scale, only while `BATTERY_EN` (14) is high. No PSRAM: use the [custom firmware for classic ESP32](https://docs.thingstudio.net/custom-firmware/) for GUI flows. |
| Heltec WiFi LoRa 32 V3 (SX1262, SSD1306) | ESP32-S3 | Pick by hand. No PSRAM: use the plain ESP32-S3 build. LoRa radio (SX1262) on SPI 9/10/11, CS 8, reset 12, BUSY 13, DIO1 14. OLED on I2C 17/18, reset 21. VEXT (36) powers the OLED and the external 3.3 V pin: it is on at reset (active low), and the radio works with it off. Free I2C on 41/42. White LED on 35, PRG button on 0. Never transmit without the antenna fitted. |
| Freenove ESP32-S3 Display 4.0" (FNK0104S, ST7796) | ESP32-S3 | Pick by hand. Display and touch pins are labelled. 320x480, SPI bus 1. Rotation 1 is portrait. For landscape, set the display's `orientation` to 90 (or 270 for the other way up) and keep the screen and display at 320x480. Display and touch (FT6336U) work. |
| uCompute Junior (Pico / Pico W) | RP2040 | Pick by hand. JP Michon's Pico carrier. 240x240 ST7789 on SPI bus 0, no CS; set the display node's SPI mode to 3. Three buttons on one ADC pin (`BUTTONS`, GPIO 26), buzzer on 11, NeoPixel on 6, SD and add-on socket on SPI bus 1. |
| uCompute Junior (Pico 2 / Pico 2 W) | RP2350 | As above, with a Pico 2 or Pico 2 W in the socket. |
| uCompute (RP2040, v1.2/v1.3) | RP2040 | Pick by hand. The original uCompute with the chip on the board. As the Junior, but backlight on 6, NeoPixel on 23, SD card detect on 7, LED on 25. |
| Pyboard v1.0 | STM32F405 | Pins are named `X1`–`X22` and `Y1`–`Y12`. The four onboard LEDs are on `A13`, `A14`, `A15` and `B4` (labelled `LED_RED`–`LED_BLUE`); the user switch `SW` is on `X17`. |
| Seeed XIAO nRF52840 (Sense) | nRF52840 | Pins `D0`–`D10` are labelled. RGB LED on 26, 30 and 6, on when the pin is 0. GPIO 20–25 go to the flash chip. Battery, IMU and microphone pins are labelled; IMU and microphone are on the Sense only. No WiFi. |
| Wemos D1 R32 | ESP32 | Pick by hand. Pins carry their Arduino names, `D0`–`D13` and `A0`–`A5`. A2–A5 are input only. LED on A0 (GPIO 2). |
| Wemos D1 mini (LOLIN) | ESP8266 | Pick by hand. Experimental: see [ESP8266](https://docs.thingstudio.net/supported-hardware/#esp8266). Pins carry the names printed on the board, `D0`–`D8`, which aren't GPIO numbers: `D1` is GPIO 5. LED on `D4` (GPIO 2), on when the pin is 0. `D3`, `D4` and `D8` affect how the board starts. `D0` is on/off only. |
| AI Thinker ESP32-CAM | ESP32 | Pick by hand. No USB on the board: flash through the ESP32-CAM-MB base or a 3.3 V serial adapter, with GPIO 0 to GND. Power from 5 V. Free header pins 2, 4, 12, 13, 14, 15 are shared with the SD slot. Flash LED on GPIO 4, red LED on 33 (on when the pin is 0). GPIO 16 goes to the PSRAM. Camera pins are labelled; there is no camera node yet. |

## Built-in processors

| Processor | GPIO | Reserved |
| --- | --- | --- |
| ESP32 | 0–19, 21–23, 25–27, 32–39 (34–39 input only) | 1, 3 (USB serial), 6–11 (flash) |
| ESP32-S2 | 0–21, 26–46 (46 input only) | 27–32 (flash) |
| ESP32-S3 | 0–21, 26–48 | 27–32 (flash) |
| ESP32-C3 | 0–21 | 12–17 (flash) |
| ESP32-C5 | 0–28 | 16–22 (flash and PSRAM) |
| ESP8266 | 0–16 | 1, 3 (USB serial), 6–11 (flash) |
| RP2040 | 0–29 | none |
| RP2350 | 0–47 (0–29 on the RP2350A) | none |
| STM32F405 | X1–X22, Y1–Y12 (named pins, not numbers) | none |
| nRF52840 | 0–47 (P1.x is 32 + x) | none |

The ESP32 runs SPI at up to 27 MHz on most pins. Faster speeds need the bus's own fast pins (SCK 14 and MOSI 13 on bus 1, SCK 18 and MOSI 23 on bus 2).

On the RP2040 and RP2350, each SPI and I2C bus can only use certain pins. The compile error lists the pins that work.

On the ESP32 family, a flow can use UART 1, and UART 2 where the chip has one, on any pins. UART 0 carries the link to
ThingStudio, so a flow can't use it. On the RP2040 and RP2350, UART 0 and UART 1 each have fixed pins. The STM32F405
and nRF52840 have no UART a flow can use yet.

The ESP8266 has one I2C bus, 0, on any pins. It has no SPI bus or UART a flow can use yet, and the **adc** node doesn't
work on it.

On the nRF52840, any pin works for SPI and I2C. SPI uses buses 2 and 3, up to 8 MHz; I2C uses buses 0 and 1.

The definition files list every pin to avoid, with the reason.

## Your definition files

Your definition files live in `~/.thingstudio/boards/` and `~/.thingstudio/processors/`. ThingStudio never changes them.

The built-in definitions load from ThingStudio itself, so they aren't in those folders. To see or copy one, pick the
board, click **Pins…**, and open **Show the file** at the end of the page.

There are two ways to change a built-in board:

- **Add a board beside it.** Save your copy under a different file name, such as `my-cyd.json`, and give it its own
  `name`. Both are in the Board menu.
- **Replace it.** Save your copy under the same file name, such as `cyd.json`. Your file is used instead, whole, and the
  console says so. It stays in use after an upgrade, so delete it when you want ThingStudio's version back.

An [add-on](https://docs.thingstudio.net/add-ons/) can also carry boards and processors. When the same file name is in more than one
place, the first of these is used:

1. your own file
2. an add-on from ThingStudioExtras
3. the built-in
4. an add-on from any other index, which can add boards but can't replace one

The Board menu shows where a board came from: **(yours)**, or the add-on's name and version. A built-in has neither.

ThingStudio reads these files when the editor starts, when its window gets the focus, when you connect, and when you
deploy. If a file has a mistake, it isn't loaded and the next one in the list is used instead. The console says what's
wrong, and the Board menu lists the file under **Invalid files**.

## Adding a board

Save a JSON file in `~/.thingstudio/boards/`. The file name, without `.json`, is the board's id. Use lowercase letters, digits, `-` and `_`.

A board file can't build on another one. To describe a built-in board with parts you have wired to it, copy the
built-in's file from its [Pins… page](#your-definition-files), give it a new file name and `name`, and add a name in `pins` for each part, such as `"POT": 0`.
[Kitchen-sink board](https://docs.thingstudio.net/kitchen-sink-board/) is a built-in made this way.

```json
{
  "name": "My weather station",
  "processor": "esp32-c3",
  "match": [],
  "pins": { "LED": 8, "SENSOR_SDA": 4, "SENSOR_SCL": 5 },
  "avoid": { "9": "Wired to the BOOT button." },
  "notes": "Hand-built, rev 2."
}
```

The fields are:

| Field | Meaning |
| --- | --- |
| `name` | Name shown in the Board menu. Required. |
| `processor` | Id of the processor, such as `esp32` or `rp2040`. Required. |
| `match` | Board names MicroPython reports, for Auto. Use `[]` to pick the board by hand. Required. |
| `pins` | Names for pins, shown in the properties panel. Required, can be `{}`. |
| `addressable` | Names from `pins` that are addressable LEDs (WS2812, NeoPixel), such as `["RGB_LED"]`. After Connect, the console points these at the **neopixel** node: **gpio out** can't light them. |
| `capabilities` | Hardware this board adds to its processor, such as `["wifi"]`. A board with no radio usually sets `wifi` to `false` instead. |
| `gpio` | The pins this board has, if fewer than its processor. For example `["0-29"]`. |
| `reserved` | Pins that must not be used, each with a reason. |
| `avoid` | Pins that give a warning, each with a reason. |
| `free` | Pins the processor reserves or warns about that are fine on this board. For example `["12-13"]` on an ESP32-C3 board whose flash doesn't use them. |
| `notes` | Anything else worth knowing. |
| `lora` | The board's built-in LoRa radio, for a [LoRa radio](https://docs.thingstudio.net/nodes/lora/) set to **the board's own radio**. Needs `chip` (such as `"sx1262"`), `spiBus`, and the pins `sck`, `mosi`, `miso`, `cs` and `busy`. Can also have `dio1` and `reset` (a pin, or `null` if not wired), `dio2RfSwitch` (default `true`) and `tcxoMv` (default `0`, a crystal). The Heltec WiFi LoRa 32 V3's file is an example. |
| `variant` | The MicroPython build that **Tools → Install firmware…** picks for this board, such as `esp32-c3-generic`. Copy it from a built-in board with the same chip, or leave it out. |
| `wifi` | `false` if the board has no WiFi. Hides [connecting over WiFi](https://docs.thingstudio.net/wifi-connection/) for it. Leave it out if unsure. |
| `headerOrder` | `"down"` if the right-hand row is numbered top to bottom, like the left. Leave it out for a header numbered down the left and back up the right, like the Pico's. |
| `usb` | Where the USB connector is, with pin 1 at the top left: `"top"` or `"bottom"`. Shown on the **Pins…** page. Needs `header`. |
| `header` | What each physical pin carries: a pin (a GPIO number, or a named pin), or a label such as `"GND"` or `"3V3"`. Shown on the **Pins…** page. For example `{ "1": 0, "3": "GND", "40": "VBUS" }`. A string that's one of the board's pins is that pin; any other string is a label. |

Naming a pin in `pins` turns off the processor's warning for it, on the grounds that the board uses it on purpose. If the warning still matters, such as a strapping pin on a shield header, repeat it in the board's `avoid`.

Numbers in `header` are physical pin numbers, as printed on the board or its datasheet. A header numbered 1 to N
is drawn in two columns, like the Pico's. For a board with several connectors, name the pins `"P3-1"` and so on.

Pin lists take numbers and ranges: `[0, 2, "4-7"]`. In `reserved` and `avoid`, the key is a pin or a range: `{ "6-11": "Wired to the flash chip." }`. A processor whose pins are named uses the names in the same places: see [Pins that aren't numbers](#pins-that-arent-numbers).

To find the name MicroPython reports, connect the board and look for `chipType` in the console's `[HELLO]` line. The board name is the part before " with ".

## Adding a processor

Save a JSON file in `~/.thingstudio/processors/`, named the same way as a board file. The built-in processors are good examples: pick one in the Board menu, click **Pins…**, and open **Show the file**.

The fields are:

| Field | Meaning |
| --- | --- |
| `name` | Name shown in the Board menu. Required. |
| `match` | Text in the processor name MicroPython reports, such as `ESP32S3`. Case, spaces and `-` are ignored. Required. |
| `nativeArch` | The mpy-cross `-march` value, such as `xtensawin`, or `rv32imc` for a RISC-V ESP32 (C2, C3, C5, C6, H2, P4). Required. |
| `gpio` | Every pin the processor has. Numbers, or names on a processor whose pins aren't numbered. Required. |
| `inputOnly` | Pins that can't drive an output. |
| `noPull` | Pins without internal pull resistors. |
| `capabilities` | Hardware the chip has, such as `["wifi", "ble", "espnow"]` or `["pio"]`. A node that needs one the board lacks is refused. |
| `adc2` | Pins on a second ADC that can't be used while WiFi is up (ESP32 family). |
| `reserved`, `avoid` | As for boards. |
| `spi`, `i2c` | Bus numbers, pins each bus can use, and SPI speed limits. |
| `uart` | UART numbers a flow may use, and on some chips the pins each can use. Leave out the UART the board talks to ThingStudio over. A processor with no `uart` can't use a UART in a flow. |

## Pins that aren't numbers

Some processors, such as the STM32 on a pyboard, name their pins (`X1`, `A13`) instead of numbering them. In a definition file, a pin is either a number, a range `"4-7"`, or a name: a string that starts with a letter and contains only letters, digits, `_` and `-`. Names go wherever numbers do — `gpio`, `pins`, `reserved`, `avoid`, a bus's pins — and a list can mix both. Ranges work for numbers only; list named pins one by one.

```json
{
  "name": "Pyboard",
  "match": ["STM32F405"],
  "nativeArch": "armv7emsp",
  "gpio": ["X1", "X2", "X3", "X4", "Y1", "Y2", "Y3", "Y4"]
}
```

In the editor, a pin field on a named-pin board is a dropdown of the board's pins rather than a number input.
