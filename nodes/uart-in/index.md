# uart in

Sends what a device writes to one of the board's UARTs: one message per line of text, or chunks of bytes as they
arrive.

## Properties

- **UART** — the UART the device is wired to. Required. See [UART](https://docs.thingstudio.net/nodes/uart/).
- **send** — `one message per line` or `bytes as they arrive` (`lines`, `bytes` in the flow file). Default `lines`.
- **skip blank lines** — for `lines`. Default on: many devices end each reply with an empty line.

## Wiring

**Output** — for `lines`, `payload` is the line as text, without the `\n` or `\r` that ended it. For `bytes`,
`payload` is the bytes that arrived, up to 256 at a time. `topic` is `''`.

## Behavior

Only one node can read a UART. To send to the same device, use [uart out](https://docs.thingstudio.net/nodes/uart-out/) on the same UART.

A line longer than 512 bytes is sent in pieces of 512.

## Errors

- **Bytes that aren't UTF-8 text**, in `lines` mode. They're dropped with a `[NODE_ERROR]` naming the UART, and
  reading goes on. The usual cause is the wrong baud rate.
- **No UART picked, or a second node reading the same UART.** Deploy stops and says which.
