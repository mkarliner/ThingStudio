# uart out

Writes each message's payload to one of the board's UARTs.

## Properties

- **UART** — the UART the device is wired to. Required. See [UART](https://docs.thingstudio.net/nodes/uart/).
- **end with** — what goes after text: nothing, `\n`, `\r\n` or `\r` (`none`, `lf`, `crlf`, `cr` in the flow file).
  Default `\n`. Modems and other AT-command devices need `\r\n`.

## Wiring

**Input** — `payload` is what to send. Bytes are sent as they are. Anything else is sent as text in UTF-8, followed
by the ending.

## Behavior

Several uart out nodes can write to the same UART, and one [uart in](https://docs.thingstudio.net/nodes/uart-in/) can read it.

## Errors

- **No UART picked.** Deploy stops and says so.
