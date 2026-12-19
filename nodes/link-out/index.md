# link out

Sends each message over a LoRa link to the other ThingStudio boards on it.

## Properties

- **LoRa radio** — the board's radio. Required. See [LoRa radio](https://docs.thingstudio.net/nodes/lora/).
- **link** — the link: its secret and its message budget, the same on every board. Required. See [Link](https://docs.thingstudio.net/nodes/link/).
- **send as** — a name for the other boards to show, in `msg.from`. Up to 16 characters, no spaces. Optional:
  every message also carries the board's own chip ID, so several boards can share a name, or all leave it blank,
  and the boards receiving still tell them apart.

## Wiring

**Input** — the whole message is sent: `payload`, `topic` and any other keys, except the runtime's own (those
starting with `_`). A [link in](https://docs.thingstudio.net/nodes/link-in/) on another board sends it on as it arrived.

## Behavior

Each message goes out as one LoRa packet, signed with the link's secret, so only boards that have the secret accept
it. Radio is best effort: a packet can be lost, and isn't sent again. A sensor that reports every minute can
afford that; for a message that must arrive, send it more than once.

A packet holds 255 bytes, and the link adds 20 bytes plus the board's ID (6 on an ESP32) and the send as name, so keep messages short: a few readings, not a
long text. The longer the message and the higher the spreading factor, the longer it takes on air (about 0.5 s for a
sensor reading at SF9).

## Errors

- **No radio or link, settings outside the band, no secret.** Deploy stops and says which.
- **Over the link's messages a minute, or the band's airtime for the last hour.** The message is dropped, and the
  status says why and when there's room again.
- **Too big for a packet, or a value a link can't carry** (NaN, infinity). The message is dropped, and the status
  says which key.
