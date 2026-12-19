# UART

The pins and line settings of one of the board's UARTs (serial ports), set once and shared by the nodes that use it.
A GPS, a modem or another board each sit on a UART of their own.

Each UART node has a **UART** field. Pick one, or add one with **+**. A new UART takes the lowest UART number not yet
used in the flow, starting at 1.

## Settings

- **UART** — the chip's UART number. Each number is used once per flow. On the ESP32 family use 1, or 2 where the chip
  has it: UART 0 carries the link to ThingStudio. The board's [pin cheat sheet](https://docs.thingstudio.net/boards/#seeing-a-boards-pins)
  lists the UARTs a flow can use.
- **tx pin** / **rx pin** — the board's transmit and receive pins. Required, and different. Wire the board's TX to the
  device's RX, and the board's RX to the device's TX.
- **baud rate** — default 9600. It must match the device.
- **data bits**, **parity**, **stop bits** — default 8, none, 1 (8N1), which almost every device uses.
- **receive buffer (bytes)** — what the board holds while no node is reading. Default 512. Raise it for a device
  that sends long bursts.
- **rts pin** / **cts pin** — hardware flow control. Set both, or leave both blank if the device's RTS and CTS
  aren't wired.

## Behavior

The UART's pins are claimed like any other pin, so no other node can use them (see
[Hardware is shared](https://docs.thingstudio.net/nodes/#hardware-is-shared)).

Only one node can read a UART. Any number can write to it.

`runtime.shared('uart', 1)` in a [function](https://docs.thingstudio.net/nodes/function/) node returns the flow's UART 1, already set up. It raises
`KeyError` if no node in the flow uses that UART. Reading from it as well as from a node loses data.

## Errors

These stop the deploy:

- No TX or RX pin: `UART 1 has no TX pin set`.
- A UART the board can't use: `UART 0 can't be used on ... A flow can use UART 1 or 2.`
- Two UART settings with the same number, both in use: `Two UART settings both say UART 1: ...`.
- Two nodes reading one UART: `UART 1 reader: only one node can have it, and ... both do.`
- Only one of RTS and CTS set.
