# Supported hardware

The processors, boards, displays, touch panels, sensors and other hardware below have built-in support. "Tested" means flows have
been deployed and run on that hardware. Pin details for boards and processors are in
[Boards and processors](https://docs.thingstudio.net/boards/).

## Processors

Any board with one of these processors can be used, even without its own board definition, by picking the
processor from the **Board** menu, for example **ESP32-C3 (any board)**. Its board-specific pins, such as an LED, aren't labelled.

| Processor | Tested |
| --- | --- |
| ESP32 | Yes, on the CYD |
| ESP32-S2 | Yes, on the LOLIN S2 Mini |
| ESP32-S3 | Yes, on the Freenove board |
| ESP32-C3 | Yes, on a generic ESP32-C3 board, over USB and WiFi; also on the [custom image](https://docs.thingstudio.net/custom-firmware/) |
| ESP32-C5 | Yes, on the ESP32-C5-340X, over USB; also on the [custom image](https://docs.thingstudio.net/custom-firmware/) |
| ESP8266 | Experimental, not ready to use: see [below](#esp8266) |
| RP2040 | Yes, on the Pico and Pico W |
| RP2350 | Yes, on the Pico 2 |
| nRF52840 | Smoke tested on the Seeed XIAO nRF52840 (Sense) |

The [ble nodes](https://docs.thingstudio.net/nodes/#bluetooth) run on the ESP32, ESP32-S3, ESP32-C3 and ESP32-C5. On other processors
Deploy refuses them.

### ESP8266

The editor knows the ESP8266's pins, but you can't install ThingStudio on one yet. The chip has too little memory for the
runtime on standard MicroPython. It has run only from a test image that isn't published, with small flows. I2C
works there; SPI, UART and **adc** nodes don't.

## Boards

Each board below has a definition: a pin cheat sheet that names the board's own pins, such as its LED, marks the
pins that are reserved and why, and lists the pins each SPI and I2C bus can use. **Pins…** in the editor shows it.
See [Seeing a board's pins](https://docs.thingstudio.net/boards/#seeing-a-boards-pins).

| Board | Processor | Tested |
| --- | --- | --- |
| Raspberry Pi Pico | RP2040 | Yes |
| Raspberry Pi Pico W | RP2040 | Yes, including WiFi |
| Raspberry Pi Pico 2 | RP2350 | Yes |
| LOLIN S2 Mini | ESP32-S2 | Yes |
| LuatOS ESP32C3-CORE | ESP32-C3 | Yes, with the adc and neopixel nodes |
| [Kitchen sink](https://docs.thingstudio.net/kitchen-sink-board/) (LuatOS ESP32C3-CORE) | ESP32-C3 | Yes, with the adc, ebutton, neopixel and [Home Assistant](https://docs.thingstudio.net/home-assistant/) nodes |
| ESP32-C5-340X (ESP32-C5-KITC-A) | ESP32-C5 | Yes, with the ble nodes (scan, advertise, characteristics, UART) |
| LILYGO T-Call (SIM800L, IP5306) | ESP32 | MicroPython and flows run. No node uses the modem. |
| CYD (ESP32-2432S028, ST7789) | ESP32 | Yes, display only. |
| LILYGO TTGO T-Display (v1.1) | ESP32 | Yes, with the display, buttons and battery sense |
| Heltec WiFi LoRa 32 V3 | ESP32-S3 | MicroPython and flows run. No node uses the LoRa radio. |
| Freenove ESP32-S3 Display 4.0" (FNK0104S) | ESP32-S3 | Yes, with the display and touch |
| Pyboard v1.0 | STM32F405 | Yes |
| Seeed XIAO nRF52840 (Sense) | nRF52840 | Smoke tested, including the IMU |
| Wemos D1 R32 | ESP32 | Yes, with an RM68090 parallel TFT shield (rewired, custom node) |
| Wemos D1 mini (LOLIN) | ESP8266 | No. [Experimental](#esp8266) |
| AI Thinker ESP32-CAM | ESP32 | Yes, with third-party camera firmware and the camera snapshot custom node (below) |

No built-in node uses the ESP32-CAM's camera. The **camera snapshot** node in
[ThingStudioExtras](https://github.com/mkarliner/ThingStudioExtras/tree/main/esp32-cam) takes JPEG pictures with it. It's an
[add-on](https://docs.thingstudio.net/add-ons/), so it needs ThingStudio App, and the board needs third-party firmware with a camera driver. The node's
README says which, and how to install it.

MicroPython can be written onto any board in this list from the editor, with **Tools → Install firmware…**: a
serial port for the ESP32 family, a mounted drive for RP2040, RP2350 and nRF52 boards, or an image file you
downloaded. A board in this list preselects its build, but any board on a supported chip can be flashed the same
way. The Pyboard is the exception: it installs over DFU, which the editor doesn't offer; see
[Install MicroPython](https://docs.thingstudio.net/installing-micropython/).

## Displays

The [GUI nodes](https://docs.thingstudio.net/nodes/gui/) that draw on these displays are provisional.

| Chip | Panel sizes | Node | Tested |
| --- | --- | --- | --- |
| ST7789 | 240x240, 135x240, 240x320 | [display spi](https://docs.thingstudio.net/nodes/display-spi/) | Yes, on the CYD |
| ST7796 | 320x480 | [display spi](https://docs.thingstudio.net/nodes/display-spi/) | Yes, on the Freenove ESP32-S3 4.0" |
| SSD1306 (I2C only) | 128x64, or set width and height | [display i2c](https://docs.thingstudio.net/nodes/display-i2c/) | Untested |

## Touch panels

Touch in the [GUI nodes](https://docs.thingstudio.net/nodes/gui/) is provisional.

| Chip | Node | Tested |
| --- | --- | --- |
| FT6336U | [touch](https://docs.thingstudio.net/nodes/touch-i2c/) | Yes, on the Freenove ESP32-S3 4.0" |

## Sensors

| Chip | Node | Tested |
| --- | --- | --- |
| BME280 | [bme280](https://docs.thingstudio.net/nodes/bme280/) | Yes, on a Pico |
| BMP280 | [bme280](https://docs.thingstudio.net/nodes/bme280/) | Untested |

For another sensor, look for a ready-made custom node in
[ThingStudioExtras](https://docs.thingstudio.net/nodes/#something-missing). Other I2C devices can be read with a
[function](https://docs.thingstudio.net/nodes/function/) node and the chip's datasheet.

## Other hardware

| Hardware | Node | Tested |
| --- | --- | --- |
| Analog input (the chip's ADC) | [adc](https://docs.thingstudio.net/nodes/adc/) | Yes, on the LuatOS ESP32C3-CORE |
| WS2812 / NeoPixel LEDs | [neopixel](https://docs.thingstudio.net/nodes/neopixel/) | Yes, on the LuatOS ESP32C3-CORE |

## Other boards

Other boards that run MicroPython may work. ThingStudio needs a processor definition for the chip, and a board
definition if you want the board's own pins labelled.

You can write definition files yourself: [Adding a board](https://docs.thingstudio.net/boards/#adding-a-board) and [Adding a
processor](https://docs.thingstudio.net/boards/#adding-a-processor) describe every field of the JSON. Or an AI assistant can draft one. Point
it at the board maker's web page for the board, and it can usually write the file in seconds. For a processor, give
it the chip's datasheet. A built-in definition makes a good example to include: pick a board, click **Pins…** and open
**Show the file**. Check the result against the datasheet. A missing reserved pin means the compile won't
stop a flow that crashes the board.

## Reporting hardware

Reports on any board, display or sensor, listed or not, are welcome. Open an issue on
[GitHub](https://github.com/mkarliner/ThingStudio/issues) with:

- the board, processor and any display or sensor
- the MicroPython version
- what worked and what didn't

A definition file for a new board can be attached to the issue.
