# Node reference

Every built-in node has its own page, covering what it does, its properties and its output. This page lists them
all, grouped as in the editor's palette: General, Network and Hardware.

## Kinds of node

Each node is one of three kinds. The kind decides where it can sit in a flow.

- **Source**: starts a message. Has no input. Every chain in a flow begins with one.
- **Transform**: takes a message in, and passes it on, changed, delayed or not at all.
- **Sink**: takes a message in and acts on it. Has no output.

See [flows, nodes and messages](https://docs.thingstudio.net/background/flows-and-nodes/) for how they fit together.

### Topic on source nodes

Every source node has a **topic** property. Set it, and each message the node sends carries that `topic`; blank
leaves the node's own (`''` for most). Use it to send several sources into one node and tell them apart there: three
buttons with topics `footy/1`, `footy/2` and `footy/3` can share one [mqtt publish](https://docs.thingstudio.net/nodes/mqtt-publish/) whose own topic
is blank. Its pages don't list it again.

[mqtt subscribe](https://docs.thingstudio.net/nodes/mqtt-subscribe/) is the exception: its **topic** is what it subscribes to, and each message
carries the topic it arrived on.

## Which node do I need?

| To… | Use |
| --- | --- |
| do something at a fixed interval | [timer](https://docs.thingstudio.net/nodes/timer/) |
| do something once, when the flow starts | [startup](https://docs.thingstudio.net/nodes/startup/) |
| send a test message by hand | [inject](https://docs.thingstudio.net/nodes/inject/) |
| respond to a pin changing | [interrupt](https://docs.thingstudio.net/nodes/interrupt/), [eswitch](https://docs.thingstudio.net/nodes/eswitch/) |
| respond to presses, long presses and double clicks | [ebutton](https://docs.thingstudio.net/nodes/ebutton/) |
| read an analog input | [adc](https://docs.thingstudio.net/nodes/adc/) |
| read a rotary knob | [encoder](https://docs.thingstudio.net/nodes/encoder/) |
| drive an LED strip | [neopixel](https://docs.thingstudio.net/nodes/neopixel/) |
| switch an LED or relay | [gpio out](https://docs.thingstudio.net/nodes/gpio-out/) |
| dim an LED or set a motor's speed | [pwm out](https://docs.thingstudio.net/nodes/pwm-out/) |
| read a temperature, humidity or pressure sensor | [bme280](https://docs.thingstudio.net/nodes/bme280/) |
| talk to another I2C device, or find its address | [i2c device](https://docs.thingstudio.net/nodes/i2c/) |
| talk to a serial device (GPS, modem, another board) | [uart in](https://docs.thingstudio.net/nodes/uart-in/), [uart out](https://docs.thingstudio.net/nodes/uart-out/) |
| draw on a display | [display spi](https://docs.thingstudio.net/nodes/display-spi/), [display i2c](https://docs.thingstudio.net/nodes/display-i2c/) |
| show readings as pages on a display | [GUI nodes](https://docs.thingstudio.net/nodes/gui/) |
| change a message, or decide where it goes | [function](https://docs.thingstudio.net/nodes/function/) |
| set or clear a value between messages | [change](https://docs.thingstudio.net/nodes/change/) |
| send only changes, or limit the rate | [filter](https://docs.thingstudio.net/nodes/filter/) |
| keep a number's history and show its histogram | [journal](https://docs.thingstudio.net/nodes/journal/) |
| show the time of day | [ntp](https://docs.thingstudio.net/nodes/ntp/) |
| wait before passing a message on | [delay](https://docs.thingstudio.net/nodes/delay/) |
| see what's in a message | [debug](https://docs.thingstudio.net/nodes/debug/) |
| explain a flow on the canvas | [comment](https://docs.thingstudio.net/nodes/comment/) |
| send or receive MQTT messages | [mqtt publish](https://docs.thingstudio.net/nodes/mqtt-publish/), [mqtt subscribe](https://docs.thingstudio.net/nodes/mqtt-subscribe/) |
| call a web API | [http request](https://docs.thingstudio.net/nodes/http-request/) |
| serve a web page or API from the board | [http in](https://docs.thingstudio.net/nodes/http-in/) and [http response](https://docs.thingstudio.net/nodes/http-response/) |
| send or receive UDP packets | [udp send](https://docs.thingstudio.net/nodes/udp-send/), [udp receive](https://docs.thingstudio.net/nodes/udp-receive/) |
| read BLE beacons and sensors | [ble scan](https://docs.thingstudio.net/nodes/ble-scan/) |
| broadcast a reading over Bluetooth | [ble advertise](https://docs.thingstudio.net/nodes/ble-advertise/) |
| let a phone, computer or another board read or set a value | [ble characteristic out](https://docs.thingstudio.net/nodes/ble-characteristic-out/), [ble characteristic in](https://docs.thingstudio.net/nodes/ble-characteristic-in/) |
| send and receive text with a Bluetooth terminal app | [ble uart in](https://docs.thingstudio.net/nodes/ble-uart-in/), [ble uart out](https://docs.thingstudio.net/nodes/ble-uart-out/) |
| read from, write to, or listen to a BLE sensor or another board | [ble read](https://docs.thingstudio.net/nodes/ble-read/), [ble write](https://docs.thingstudio.net/nodes/ble-write/), [ble notify](https://docs.thingstudio.net/nodes/ble-notify/) |
| know when WiFi connects or drops | [wifi status](https://docs.thingstudio.net/nodes/wifi-status/) |
| stop messages while WiFi is down | [wifi gate](https://docs.thingstudio.net/nodes/wifi-gate/) |

## General

Nodes that don't need a network or hardware:

| Node | Kind | What it does |
| --- | --- | --- |
| [inject](https://docs.thingstudio.net/nodes/inject/) | source | Sends one message with a fixed payload when you click it in the editor. |
| [startup](https://docs.thingstudio.net/nodes/startup/) | source | Sends one message each time the flow starts. |
| [timer](https://docs.thingstudio.net/nodes/timer/) | source | Sends a rising count at a fixed interval. |
| [function](https://docs.thingstudio.net/nodes/function/) | transform | Runs your own MicroPython on each message. |
| [delay](https://docs.thingstudio.net/nodes/delay/) | transform | Passes each message on after a set wait. |
| [filter](https://docs.thingstudio.net/nodes/filter/) | transform | Passes a message on only if it changed enough, or enough time has passed. |
| [change](https://docs.thingstudio.net/nodes/change/) | transform | Sets or deletes one message property or flow variable. |
| [journal](https://docs.thingstudio.net/nodes/journal/) | transform | Keeps the recent history of a number as average, min and max rows, for a histogram. |
| [debug](https://docs.thingstudio.net/nodes/debug/) | sink | Prints a message to the editor's console. |
| [comment](https://docs.thingstudio.net/nodes/comment/) | canvas only | Shows a note on the canvas; does nothing on the board. |

## Network

These nodes share the flow's WiFi network. A flow has one, set on any WiFi node's **WiFi** field.

| Node | Kind | What it does |
| --- | --- | --- |
| [wifi status](https://docs.thingstudio.net/nodes/wifi-status/) | source | Reports when the WiFi connection comes up or goes down. |
| [wifi gate](https://docs.thingstudio.net/nodes/wifi-gate/) | transform | Passes a message on only while WiFi is connected. |
| [ntp](https://docs.thingstudio.net/nodes/ntp/) | in and out | Sets the board's clock from the internet and sends the time. |
| [mqtt subscribe](https://docs.thingstudio.net/nodes/mqtt-subscribe/) | source | Sends a message for each MQTT message on a topic. |
| [mqtt publish](https://docs.thingstudio.net/nodes/mqtt-publish/) | sink | Publishes a message's payload to an MQTT topic. |
| [http request](https://docs.thingstudio.net/nodes/http-request/) | transform | Makes an HTTP request per message and passes on the response. |
| [http in](https://docs.thingstudio.net/nodes/http-in/) | source | Serves HTTP from the board, sending a message for each request. |
| [http response](https://docs.thingstudio.net/nodes/http-response/) | sink | Answers a request that arrived through `http in`. |
| [udp receive](https://docs.thingstudio.net/nodes/udp-receive/) | source | Sends a message for each UDP packet received on a port. |
| [udp send](https://docs.thingstudio.net/nodes/udp-send/) | sink | Sends a message's payload as a UDP packet. |

## Text messages

These nodes need a cellular modem on the board, such as the LILYGO T-Call's SIM800L. They share the modem: see
[Modem](https://docs.thingstudio.net/nodes/modem/).

| Node | Kind | What it does |
| --- | --- | --- |
| [sms in](https://docs.thingstudio.net/nodes/sms-in/) | source | Sends a message for each text the modem receives. |
| [sms out](https://docs.thingstudio.net/nodes/sms-out/) | sink | Sends a message's payload as a text. |

## Radio links

These nodes carry messages between ThingStudio boards over LoRa radio, with no WiFi or network between them. They
need a LoRa radio on the board, such as the Heltec WiFi LoRa 32 V3's. See [LoRa radio](https://docs.thingstudio.net/nodes/lora/),
[LoRa channel](https://docs.thingstudio.net/nodes/lora-channel/) and [Link](https://docs.thingstudio.net/nodes/link/).

| Node | Kind | What it does |
| --- | --- | --- |
| [link in](https://docs.thingstudio.net/nodes/link-in/) | source | Outputs a message for each LoRa packet received over the link. |
| [link out](https://docs.thingstudio.net/nodes/link-out/) | sink | Sends each message over the link to the other boards on it. |

## Bluetooth

These nodes need a board with Bluetooth LE: ESP32, ESP32-S3, ESP32-C3 or ESP32-C5. They share the board's one radio.

| Node | Kind | What it does |
| --- | --- | --- |
| [ble scan](https://docs.thingstudio.net/nodes/ble-scan/) | source | Sends a message for each Bluetooth LE advertisement nearby. |
| [ble advertise](https://docs.thingstudio.net/nodes/ble-advertise/) | sink | Advertises the board's name and a payload over Bluetooth LE. |
| [ble characteristic in](https://docs.thingstudio.net/nodes/ble-characteristic-in/) | source | Sends a message when a connected device writes a characteristic. |
| [ble characteristic out](https://docs.thingstudio.net/nodes/ble-characteristic-out/) | sink | Sets a characteristic a connected device can read, and notifies it. |
| [ble uart in](https://docs.thingstudio.net/nodes/ble-uart-in/) | source | Receives text lines from a Bluetooth terminal app. |
| [ble uart out](https://docs.thingstudio.net/nodes/ble-uart-out/) | sink | Sends text to a Bluetooth terminal app. |
| [ble read](https://docs.thingstudio.net/nodes/ble-read/) | transform | Reads a characteristic of another BLE device. |
| [ble write](https://docs.thingstudio.net/nodes/ble-write/) | sink | Writes to a characteristic of another BLE device. |
| [ble notify](https://docs.thingstudio.net/nodes/ble-notify/) | source | Sends each value another BLE device notifies. |

The board's Bluetooth name is set once, in the [BLE config](https://docs.thingstudio.net/nodes/ble/). The devices the board connects to are
[BLE peers](https://docs.thingstudio.net/nodes/ble-peer/).

## Home Assistant

These nodes make the board a [Home Assistant](https://docs.thingstudio.net/home-assistant/) device over MQTT. Every flow needs one
`ha device`; the entity nodes appear under it.

| Node | Kind | What it does |
| --- | --- | --- |
| [ha device](https://docs.thingstudio.net/nodes/ha-device/) | source | Makes the board a Home Assistant device, and sends Home Assistant's own status. |
| [ha sensor](https://docs.thingstudio.net/nodes/ha-sensor/) | sink | Shows a number or text as a sensor. |
| [ha binary sensor](https://docs.thingstudio.net/nodes/ha-binary-sensor/) | sink | Shows on or off as a sensor. |
| [ha switch](https://docs.thingstudio.net/nodes/ha-switch/) | sink | A switch: commands out, the real state back in. |
| [ha number](https://docs.thingstudio.net/nodes/ha-number/) | sink | A number: the value out, the real value back in. |
| [ha select](https://docs.thingstudio.net/nodes/ha-select/) | sink | A list of options: the chosen one out, the current one back in. |
| [ha button](https://docs.thingstudio.net/nodes/ha-button/) | source | A button: a message for each press. |

## Hardware

Pin numbers are checked against your board before a deploy. See [boards and processors](https://docs.thingstudio.net/boards/).

| Node | Kind | What it does |
| --- | --- | --- |
| [interrupt](https://docs.thingstudio.net/nodes/interrupt/) | source | Fires the moment a pin changes. |
| [eswitch](https://docs.thingstudio.net/nodes/eswitch/) | source | Reports a debounced switch opening or closing. |
| [ebutton](https://docs.thingstudio.net/nodes/ebutton/) | source | Reports presses, releases, long presses and double clicks. |
| [adc](https://docs.thingstudio.net/nodes/adc/) | source | Reads an analog pin, sending when the reading moves past its bounds. |
| [encoder](https://docs.thingstudio.net/nodes/encoder/) | source | Reports a rotary knob's value as it turns. |
| [neopixel](https://docs.thingstudio.net/nodes/neopixel/) | sink | Lights a WS2812 / NeoPixel strip. |
| [gpio out](https://docs.thingstudio.net/nodes/gpio-out/) | sink | Sets a pin high or low. |
| [pwm out](https://docs.thingstudio.net/nodes/pwm-out/) | sink | Drives a pin with a variable duty cycle. |
| [bme280](https://docs.thingstudio.net/nodes/bme280/) | source | Reads a BME280 or BMP280 sensor at a fixed interval. |
| [i2c device](https://docs.thingstudio.net/nodes/i2c/) | transform | Reads, writes or scans an I2C device that has no node of its own. |
| [uart in](https://docs.thingstudio.net/nodes/uart-in/) | source | Sends what a device writes to a UART, one line or chunk at a time. |
| [uart out](https://docs.thingstudio.net/nodes/uart-out/) | sink | Writes each message's payload to a UART. |
| [display spi](https://docs.thingstudio.net/nodes/display-spi/) | sink | Sends a frame to an SPI color display (ST7789). |
| [display i2c](https://docs.thingstudio.net/nodes/display-i2c/) | sink | Sends a frame to an I2C OLED display (SSD1306). |

### Hardware is shared

Each pin, PWM output, I2C bus, SPI bus and UART is set up once, and every node that uses it shares that one setup. Two nodes
can use the same pin only if they set it up the same way. For example, an `interrupt` and an `eswitch` can both read
an input pin with no pull, but a `gpio out` can't drive a pin an `eswitch` reads. When two nodes clash, the compile
stops and names both.

A [function](https://docs.thingstudio.net/nodes/function/) or [custom](https://docs.thingstudio.net/custom-nodes/#pins-and-buses) node gets the same objects with
`runtime.shared()`, for example `runtime.shared('i2c', 0)`.

## Shared settings

Some settings are set once and shared by the nodes that use them:

- **WiFi network** and **MQTT broker**: config nodes, with the real passwords kept outside the flow file. See
  [config nodes](https://docs.thingstudio.net/working-in-the-editor/#config-nodes).
- **I2C bus**: the pins and clock for a bus, shared by every I2C node on it. See [I2C bus](https://docs.thingstudio.net/nodes/i2c-bus/).
- **UART**: the pins and line settings of a UART, shared by the nodes that use it. See [UART](https://docs.thingstudio.net/nodes/uart/).
- **Modem**: a cellular modem's chip, UART and power pins, shared by the sms nodes. See [Modem](https://docs.thingstudio.net/nodes/modem/).
- **LoRa channel**: the band, frequency and settings every board talking together shares. See
  [LoRa channel](https://docs.thingstudio.net/nodes/lora-channel/).
- **LoRa radio**: this board's radio: its channel, power, and the board's own radio or pins set by hand. See
  [LoRa radio](https://docs.thingstudio.net/nodes/lora/).
- **Link**: a link's secret and message budget, the same on every board on it. See [Link](https://docs.thingstudio.net/nodes/link/).
- **BLE**: the board's Bluetooth name, shared by the ble nodes. See [BLE](https://docs.thingstudio.net/nodes/ble/).
- **BLE peer**: a device the board connects to, shared by the nodes that use it. See [BLE peer](https://docs.thingstudio.net/nodes/ble-peer/).
- **Touch panel**: the controller, bus and size of a touch screen, used by a gui screen or a touch node. See
  [touch panels](https://docs.thingstudio.net/nodes/touch-panel/).

## Something missing?

[ThingStudioExtras](https://github.com/mkarliner/ThingStudioExtras) has sets of ready-made nodes that don't ship with
ThingStudio, such as Wake on LAN and a camera node for the ESP32-CAM. Its README lists the sets, the state each is in
and the ThingStudio version each needs. They are custom nodes, so they need ThingStudio App: ThingStudio Web can't use
them. To install a set, copy its [bundle](https://docs.thingstudio.net/custom-nodes/#bundles) folder into `~/.thingstudio/custom-nodes/`.

A [function](https://docs.thingstudio.net/nodes/function/) node covers most gaps: a comparison, a sum, a calculation on a reading. For
something you'll use again, [write a custom node](https://docs.thingstudio.net/custom-nodes/).
