# Editor in depth

## Wiring

Every port has a type: `int`, `number`, `bool`, `string`, `bytes` or `any`. The editor refuses a wire between
types that don't fit. What each input type accepts:

| Input | Accepts wires from |
| --- | --- |
| `any` | any output |
| `bool` | any output. The value is tested with Python's `bool()`. |
| `number` | `number`, `int`, `string`, `any` |
| `int` | `int`, `string`, `any` |
| `string` | `string` |
| `bytes` | `bytes`, `any` |

A value that isn't a number fails on the board when it reaches a `number` or `int` input, with a `NODE_ERROR`. That
covers a `string` such as `"abc"`, and anything an `any` output sends, such as a [function](https://docs.thingstudio.net/nodes/function/) node
returning a dict. An `any` output doesn't connect to a `string` input.

An input can take any number of wires. The node runs once for each message that arrives, whichever wire it came
on. An output can feed any number of inputs.

When an output feeds more than one wire, the first wire gets the message itself and each other wire gets a copy,
made before any of them runs. The wires then run one after another, in the order they were drawn. The copy is
shallow: a list or dict inside the message is shared, so a node that changes `msg['payload']` in place, rather than
replacing it, changes it for the other wires too.

## Typed values

Some nodes take a value you type next to a type you pick: [inject](https://docs.thingstudio.net/nodes/inject/) and
[startup](https://docs.thingstudio.net/nodes/startup/) (**payload type** and **value**), and [change](https://docs.thingstudio.net/nodes/change/) (**literal type** and
**value / source property**). The value is read as that type:

- `bool`: `true` is `True`. Anything else is `False`, including `True` and `1`.
- `number`: a whole number becomes an `int`, any other number a `float`. An empty value is `0`. Write whole numbers
  in decimal (`8192`) or hex (`0x2000`); `0b` binary and `0o` octal work too.
- `string`: sent as typed.

With type `number`, a value that isn't a number stops the deploy for `change`. For `inject` and `startup` it fails on
the board when the node fires, with a `[NODE_ERROR]`.

## Giving a node a flow label

Every node has a **flow label** field at the top of its property panel. Type something, say `Fire!`, and the canvas
shows it instead of the node's name. Leave it blank to show the name again. Console messages and errors that name
the node use the flow label too.

A `gui button` also has a **board label**, the text drawn on the button. If the board label is blank, the button
shows the flow label.

## Presets

A preset is a named set of property values, such as the pins and size of one display panel. `display spi`,
`display i2c` and the Touch panel config have a **preset** menu at the top of their property panel:

- Pick a preset to copy its values into the node's properties.
- Click 💾 to save the current values as a preset, under a name you choose.
- Click ↻ to read the preset files again.

Applying a preset copies the values once. Later changes to the node or the preset don't affect each other.

Each preset is a JSON file in `~/.thingstudio/presets/<node type>/`, which you can also write by hand. A file that
isn't valid JSON appears in the menu disabled, with the file named. A preset from an add-on shows the add-on's name;
saving under the same name makes your own copy, which is then used. See
[The ThingStudio folder](https://docs.thingstudio.net/thingstudio-folder/#presets).

## Config nodes

A config node holds settings that several nodes share. A node's property panel has a field to pick one; ✎ edits it
and **+** makes a new one. The config nodes are:

- **WiFi:** a saved credential and a security mode: password, open, or [unmanaged](https://docs.thingstudio.net/wifi-provisioning/).
- **MQTT Broker:** a saved credential holding the host, port and optional username and password. One per flow.
- **I2C bus:** the bus number, SCL and SDA pins, and frequency. See [I2C bus](https://docs.thingstudio.net/nodes/i2c-bus/).
- **UART:** the UART number, TX and RX pins, and line settings. See [UART](https://docs.thingstudio.net/nodes/uart/).
- **Modem:** the modem chip, its UART and its power pins. See [Modem](https://docs.thingstudio.net/nodes/modem/).
- **LoRa channel:** the band, frequency and settings every board talking together shares. See
  [LoRa channel](https://docs.thingstudio.net/nodes/lora-channel/).
- **LoRa radio:** this board's radio: its channel, power, and the board's own radio or pins set by hand. See
  [LoRa radio](https://docs.thingstudio.net/nodes/lora/).
- **Link:** a radio link's saved secret and message budget, the same on every board on it. See [Link](https://docs.thingstudio.net/nodes/link/).
- **BLE:** the board's Bluetooth name. Optional; one per flow. See [BLE](https://docs.thingstudio.net/nodes/ble/).
- **BLE peer:** a Bluetooth LE device the board connects to, by address or name. One per device. See
  [BLE peer](https://docs.thingstudio.net/nodes/ble-peer/).
- **Touch panel:** the touch controller, its I2C bus and address, and its size and orientation. See
  [Touch panels](https://docs.thingstudio.net/nodes/touch-panel/).

The WiFi and MQTT Broker configs hold only the name of a saved credential. The SSID, passwords and broker address
are saved by name in `~/.thingstudio/credentials/`, not in the flow file, so a flow you share or commit holds no
secrets. Two flows that use the same credential share its values: edit it once and both change.

Pick a saved WiFi network or broker from the field's list. ✎ opens the saved values, such as a broker's host, port
and login, with the config's other settings; **Save** stores them and **Cancel** discards the changes. **+** makes a
new one: give it a name, fill it in and save. If a flow names a credential that isn't saved on this computer, ✎ says
so, and saving creates it. See [The ThingStudio folder](https://docs.thingstudio.net/thingstudio-folder/#credentials).

A flow has one WiFi network and one MQTT broker. Every node that uses WiFi has a **WiFi** field, and every MQTT node
an **MQTT Broker** field. They all show the flow's one setting: change it on one node and it changes on all. A flow
doesn't need a `wifi status` node to use the network.

## Node status

Some nodes show a colored dot and a line of text under the node while the editor is connected to the board:

| Dot | Meaning |
| --- | --- |
| Green | connected |
| Amber | connecting |
| Gray | disconnected |
| Red | error |

The dot shows what the board reports, not the editor's guess. It appears once the running flow first reports, and
clears on every deploy until the new flow reports.

These nodes report a status: `wifi status`, `mqtt publish`, `mqtt subscribe`, `ntp`, `i2c device`, `bme280`, `touch`
and a `gui screen` with a touch panel. `adc` and `neopixel` report only a failed read or write, as a red dot. A custom
node reports one if its code does.

## Notes

The **Notes** panel on the right is free text about the flow: what it does, what to wire up, how to use it. It's
saved in the flow file, and opens by itself when you open a flow that has notes. **File → New flow** clears it.
