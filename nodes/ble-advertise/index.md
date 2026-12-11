# ble advertise

Advertises over Bluetooth LE: the board's name, and each message's payload as manufacturer or service data.

**Rules that bite.** Name and payload share 31 bytes, and a payload that doesn't fit is dropped on the board, not
caught by the compile.

- **Work out the bytes left before you choose a payload:** 31 − 3 (flags) − (name length + 2) − 4 (manufacturer or
  16-bit service header) = bytes left. For a 10-letter name such as `RoomSensor`: 31 − 3 − 12 − 4 = **12 bytes**.
  The default name, `thingstudio`, leaves 11; `Freenove-Weather` leaves 6.
- **Send numbers packed, not as text:** `struct.pack('<h', round(t * 100))` is 2 bytes for a temperature;
  `'T=21.4C H=48.2%'` is 15 and doesn't fit after `RoomSensor`.
- **If it still doesn't fit, shorten the name first** (in the [BLE config](https://docs.thingstudio.net/nodes/ble/)): every letter you cut is a byte
  for the payload.

## Properties

- **payload goes in** — **manufacturer data**, **service data**, or **nothing (name only)**. Default **manufacturer
  data**.
- **manufacturer id** — for manufacturer data, in decimal or hex. Default `0xFFFF`, which is reserved for testing;
  a product uses its maker's id from the Bluetooth SIG.
- **service UUID** — for service data: 16-bit (`fcd2` is BTHome) or 128-bit. Default `fcd2`.
- **interval (ms)** — how often the advertisement is sent, 20 to 10240. Default 500. Shorter is found faster and
  uses more power.
- **BLE** — the flow's [BLE config](https://docs.thingstudio.net/nodes/ble/), whose name is advertised. Without one, the name is `thingstudio`.

## Wiring

**Input** — `payload` replaces the data: bytes as they are, text as UTF-8. With **nothing (name only)** it's
ignored. Unwired, the node advertises the name only.

Pack numbers in a [function](https://docs.thingstudio.net/nodes/function/) node first. Temperature and humidity in 4 bytes, each a signed or
unsigned 16-bit number in hundredths, little-endian:

```python
import struct
msg['payload'] = struct.pack('<hH', round(msg['payload']['temperature'] * 100),
                             round(msg['payload']['humidity'] * 100))
return msg
```

nRF Connect shows this as hex after the manufacturer id: `5C 08 D4 12` is 21.40 °C and 48.20 %. Text is easier to
read but costs a byte per character: `'21.4'` is 4 bytes for one value, and only fits with a short name.

This node has no output.

## Behavior

The board advertises the name from the moment the flow starts. Each message replaces the data, and the board sends
the new advertisement until the next one. Phones and computers (nRF Connect, for example) and other boards with a
[ble scan](https://docs.thingstudio.net/nodes/ble-scan/) node see it without connecting. When the flow also has characteristic or UART nodes, the
advertisement accepts connections, so other devices can connect to them.

An advertisement holds 31 bytes. The flags take 3, the name its length plus 2, and the data's header 4 (manufacturer
or 16-bit service) or 18 (128-bit service). The node's status says how many are left for the payload.

A flow has one ble advertise node. It runs on the processors [Supported hardware](https://docs.thingstudio.net/supported-hardware/#processors) lists for the ble nodes.

## Errors

A name with no room left for data, a bad id or UUID, a second ble advertise node, or a board without the ble nodes
stops the deploy. A payload that isn't bytes or text, or that doesn't fit, is reported on the console with its
size, and the board keeps sending the last advertisement.

Anyone nearby can read an advertisement. Don't put anything private in it.
