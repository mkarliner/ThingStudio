# sms in

Sends a message for each text the modem receives.

## Properties

- **modem** — the modem. Required. See [Modem](https://docs.thingstudio.net/nodes/modem/).
- **only from** — numbers to accept, with `+` and the country code, separated by commas, such as
  `+447700900123, +447700900456`. Blank accepts every text.

Anyone who knows the SIM's number can text it. If the flow acts on texts, set **only from**.

## Wiring

**Output** — `payload` is the text. `from` is the sender's number, and `topic` is the same. `time` is when the
network delivered it, as the modem reports it (`24/12/19,11:05:00+00`).

## Behavior

Texts that arrived while the board was off are sent first, when the modem connects. Each text is deleted from the
SIM once it has been read, so the SIM never fills up.

A text from a number that isn't in **only from** is dropped, and the console says so.

## Errors

- **No modem, or a number in only from without `+` and a country code.** Deploy stops and says which.
- **Texts arriving faster than the flow takes them.** After 20 waiting, the oldest is dropped, and the status says so.
