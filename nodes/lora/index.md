# LoRa radio

A LoRa radio on the board's SPI bus: the chip, its pins, the band and the radio settings. The [link in](https://docs.thingstudio.net/nodes/link-in/)
and [link out](https://docs.thingstudio.net/nodes/link-out/) nodes share it. The radio owns its chip and its pins; the SPI bus can't be shared with a
display, because the radio reads back from it.

Each LoRa node has a **LoRa radio** field. Pick one, or add one with **+**.

## Settings

- **chip** — SX1262 for now.
- **SPI bus**, **sck**, **mosi**, **miso** and **SPI speed** — the bus the radio is on. 2 MHz is plenty.
- **cs**, **busy**, **dio1** and **reset** pins — the radio's other pins. **dio1** and **reset** can be blank if
  they aren't wired.
- **DIO2 switches the antenna** — on for most SX1262 modules.
- **TCXO voltage** — the voltage the radio gives its clock. If this is wrong, the radio doesn't start.
- **band** — EU868, licence-free in Europe and the UK.
- **frequency**, **spreading factor**, **bandwidth** and **coding rate** — must be the same on every board that
  talks to this one. A higher spreading factor reaches further and takes longer on air.
- **power** — at the radio, in dBm.

On the [Heltec WiFi LoRa 32 V3](https://docs.thingstudio.net/boards/#built-in-boards): SPI bus 1 on sck 9, mosi 10, miso 11; cs 8, busy 13,
dio1 14, reset 12; DIO2 on; TCXO 1.8 V.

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

## Behavior

The status dot on each LoRa node shows the radio: **connecting** while it starts, **connected** with its frequency
and spreading factor once it's listening, and **error** if it didn't start (check the pins and TCXO voltage).
