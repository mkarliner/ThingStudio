# link in

Outputs a message for each LoRa packet received over the link from another ThingStudio board.

## Properties

- **LoRa radio** — the board's radio. Required. See [LoRa radio](https://docs.thingstudio.net/nodes/lora/).
- **link** — the link. Required. See [Link](https://docs.thingstudio.net/nodes/link/).
- **only from** — the boards to accept, by send as or ID, separated by commas. Blank accepts every board on the
  link.

## Wiring

**Output** — the message as the other board's [link out](https://docs.thingstudio.net/nodes/link-out/) sent it, with these keys added: `from`, the
sending board's **send as**, or its chip ID in hex if it has none; `fromId`, its chip ID, always, which tells
boards apart even when they share a send as; `rssi`, the signal strength in dBm; and `snr`, the signal-to-noise ratio in dB.

## Behavior

A message is sent on only if it's signed with the link's secret and is newer than the last one from that board
(by its chip ID).
Packets from boards without the secret, damaged packets and replays of old ones are dropped. Several link in nodes
on one link each get every message.

RSSI and SNR show how good the link is. Around -120 dBm, or an SNR below about -10 dB at SF9, the link is near its
limit.

## Errors

- **No radio or link, settings outside the band, no secret.** Deploy stops and says which.
- **Messages arriving faster than the flow takes them.** After 16 waiting, the oldest is dropped, and the status
  says so.
