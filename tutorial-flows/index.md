# Tutorial flows

If you'd rather not build the tutorial flows from scratch, or you get stuck, their finished flow files are in the
tutorials folder, [below](#where-the-folder-is). Open one with **File → Open…**. Each entry below says what the flow shows
and what to change first.

You'll need to change the flow to match your WiFi setup, and the actual pins that devices, like LEDs, are connected to on
your board. If your board is one of those that already have a definition file made for it, you can set it in the **Board**
drop-down ([Boards and processors](https://docs.thingstudio.net/boards/#picking-the-board)).

## Where the folder is

Every install has a `tutorials` folder. Where it is depends on how you installed:

| Install | Examples folder |
| --- | --- |
| Installer script, macOS and Linux | `~/.local/share/thingstudio/current/tutorials` |
| Installer script, Windows | `%LOCALAPPDATA%\Thingstudio\versions\thingstudio-VERSION-windows-x86_64\tutorials` |
| Package | `tutorials`, inside the folder you unpacked |
| From source | `tutorials`, in the repository folder |

The Windows path contains the version, so it changes when you upgrade.

## Before you deploy

- **Pins are examples.** Set your board's pin in the property panel. **Pins…** next to the **Board** menu lists the
  pins your board has.
- **A flow with a WiFi or MQTT node holds no passwords.** The network name, password and broker address are kept in a
  saved credential on your computer, never in the flow file. Open the node's **WiFi** or **MQTT Broker** field and
  click ✎: fill in your own details and save, or pick one you have already saved from the drop-down. See
  [The ThingStudio folder](https://docs.thingstudio.net/thingstudio-folder/#credentials).

## The flows

In the order that builds up. Each entry lists what to try changing first, and where to read about the node.

### `blink.flow.json`

A `timer` ticks, a `function` flips an on/off value it keeps in `context`, and `gpio out` drives the LED. Walked by
[Blink an LED](https://docs.thingstudio.net/first-flow/).

- **pin** on [gpio out](https://docs.thingstudio.net/nodes/gpio-out/): your LED's GPIO number. The file has 15.
- **interval (ms)** on [timer](https://docs.thingstudio.net/nodes/timer/): each tick toggles the LED, so the blink rate follows.
- The [function](https://docs.thingstudio.net/nodes/function/) node's **code**, which stores the LED's state with `context.set`.

### `two-more-blinks.flow.json`

The same blink with nothing stored in the flow. This file reads the LED's pin back with `machine.Pin` to decide the
next level. Walked by [Two more blinks](https://docs.thingstudio.net/tutorials/two-more-blinks/), which also counts the timer's ticks with `% 2`.

- The pin number, in two places: the [gpio out](https://docs.thingstudio.net/nodes/gpio-out/) node's **pin** and the function's
  `machine.Pin(15)`. They have to agree.
- The [function](https://docs.thingstudio.net/nodes/function/) node's **code**: replace it with the `% 2` version from the tutorial.

### `http-blink.flow.json`

The same LED, toggled from a browser. An `http in` node serves `/toggle` on port 9999, a `function` flips the LED
and builds the reply, and `http response` answers the browser. `wifi status` and `debug` show the connection. It
needs a WiFi network of yours. Walked by [Web Blink](https://docs.thingstudio.net/tutorials/blink-from-your-network/).

- **path** and **port** on [http in](https://docs.thingstudio.net/nodes/http-in/).
- The reply text in the function's **code** (`'LED on'` and `'LED off'`).
- **poll interval (ms)** on [wifi status](https://docs.thingstudio.net/nodes/wifi-status/).

### `blink-from-anywhere.flow.json`

The same LED through an MQTT broker. Clicking `inject` publishes `pressed` to a `button` topic, and `mqtt subscribe`
on an `led` topic feeds a `function` that turns `on`, `1` or `true` into true for `gpio out`; `debug` prints what
arrives. It needs a WiFi network and a broker of yours. Its topics start
`thingstudio/change-this-number/`: replace that number in both before you deploy, because the broker is public. Walked
by [Blink from anywhere](https://docs.thingstudio.net/tutorials/blink-from-anywhere/).

- The number in both **topic** fields, on [mqtt publish](https://docs.thingstudio.net/nodes/mqtt-publish/) and
  [mqtt subscribe](https://docs.thingstudio.net/nodes/mqtt-subscribe/).
- **host** and **port** in the broker form, to use a broker on your own network.
- The [function](https://docs.thingstudio.net/nodes/function/) node's **code**, which decides which messages count as on.

### `blink-pico-w.flow.json`

The blink for a Pico W or Pico 2 W. Their LED is on the WiFi chip, not a GPIO pin, so `gpio out` can't reach it: a
second `function` node drives it with `machine.Pin('LED')`. Walked by [Blink an LED](https://docs.thingstudio.net/first-flow/), with that one
change.

- **interval (ms)** on [timer](https://docs.thingstudio.net/nodes/timer/).

### `starter-ha.flow.json`

A board in Home Assistant, with nothing wired to it. **ha device** puts the board in Home Assistant over MQTT. A
`timer` feeds four `function` nodes that report the uptime, free memory, chip temperature and WiFi signal to four
**ha sensor** nodes. An **ha switch** called **LED** drives the board's LED through `gpio out`, and an **ha button**
prints to `debug`. It needs a WiFi network, an MQTT broker and Home Assistant's MQTT integration. Walked by
[Home Assistant](https://docs.thingstudio.net/home-assistant/#the-starter-flow).

- **pin** on [gpio out](https://docs.thingstudio.net/nodes/gpio-out/), set to the board's LED. The file has 15.
- The **WiFi** and **MQTT Broker** fields on [ha device](https://docs.thingstudio.net/nodes/ha-device/), empty in the file: pick or make your
  own.
- **device name** on [ha device](https://docs.thingstudio.net/nodes/ha-device/), the name Home Assistant shows.
- **interval (ms)** on [timer](https://docs.thingstudio.net/nodes/timer/): how often the sensors report. The file has 30000.

### `starter-ha-pico-w.flow.json`

The same flow for a Pico W or Pico 2 W, with a `function` node in place of `gpio out` to drive the LED on the WiFi
chip. Walked by [Home Assistant](https://docs.thingstudio.net/home-assistant/#the-starter-flow). Change the same things as in
`starter-ha.flow.json`, apart from the pin.

The repository's `test-flows/` folder holds more flows, written for trying one node at a time on a board. They aren't
installed.

## Flows written by an AI assistant

An assistant can write a flow file for you to open the same way. See [Writing flows with an AI assistant](https://docs.thingstudio.net/ai-authoring/).
