# link out

Sends each message over a LoRa link to the other ThingStudio boards on it.

## Properties

- **LoRa radio** — the board's radio. Required. See [LoRa radio](lora.md).
- **link** — the link: this board's name on it, its secret and its message budget. Required. See [Link](link.md).

## Wiring

**Input** — the whole message is sent: `payload`, `topic` and any other keys, except the runtime's own (those
starting with `_`). A [link in](link-in.md) on another board sends it on as it arrived.

## Behavior

Each message goes out as one LoRa packet, signed with the link's secret, so only boards that have the secret accept
it. Radio is best effort: a packet can be lost, and isn't sent again. A sensor that reports every minute can
afford that; for a message that must arrive, send it more than once.

A packet holds 255 bytes, and the link adds 19 plus the board's name, so keep messages short: a few readings, not a
long text. The longer the message and the higher the spreading factor, the longer it takes on air (about 0.5 s for a
sensor reading at SF9).

## Errors

- **No radio or link, settings outside the band, no secret.** Deploy stops and says which.
- **Over the link's messages a minute, or the band's airtime for the last hour.** The message is dropped, and the
  status says why and when there's room again.
- **Too big for a packet, or a value a link can't carry** (NaN, infinity). The message is dropped, and the status
  says which key.
