# LoRa channel

What every board that talks together over LoRa must share: the band, frequency, spreading factor, bandwidth and
coding rate. Pick the same channel on each board's [LoRa radio](https://docs.thingstudio.net/nodes/lora/). Boards on different channels don't hear
each other.

Each LoRa radio has a **channel** field. Pick one, or add one with **+**.

## Settings

- **band** — EU868, licence-free in Europe and the UK.
- **frequency** — in kHz. 869525 (869.525 MHz) by default.
- **spreading factor** — higher reaches further and takes longer on air. SF9 by default.
- **bandwidth** and **coding rate** — 125 kHz and 4/5 by default.

## The band

Deploy stops if the settings break the band's rules, and says what's allowed. In EU868 the frequency and bandwidth
must fit inside one sub-band, and each sub-band limits power and the share of each hour a radio may transmit:

| Sub-band | Airtime | Power |
| --- | --- | --- |
| 863-865 MHz | 0.1% | 14 dBm |
| 865-868 MHz | 1% | 14 dBm |
| 868-868.6 MHz | 1% | 14 dBm |
| 868.7-869.2 MHz | 0.1% | 14 dBm |
| 869.4-869.65 MHz | 10% | 27 dBm (the SX1262 gives up to 22) |
| 869.7-870 MHz | 1% | 14 dBm |

869.525 MHz, the default, sits in the 10% sub-band. The board keeps count of its airtime over the last hour: a
message that would go over is dropped and reported, never queued. The power limits assume an antenna with no gain.

Never transmit without an antenna fitted: it can damage the radio.
