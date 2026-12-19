# LoRa radio

This board's LoRa radio: which [channel](https://docs.thingstudio.net/nodes/lora-channel/) it uses, its power, and its hardware. The
[link in](https://docs.thingstudio.net/nodes/link-in/) and [link out](https://docs.thingstudio.net/nodes/link-out/) nodes share it. The radio owns its chip and its pins; its SPI bus
can't be shared with a display, because the radio reads back from it.

Each LoRa node has a **LoRa radio** field. Pick one, or add one with **+**.

## Settings

- **channel** — the shared settings: band, frequency, spreading factor. See [LoRa channel](https://docs.thingstudio.net/nodes/lora-channel/).
- **power** — at the radio, in dBm. Deploy stops if it's over the channel's limit, or the chip's (up to 22 dBm on
  the SX1262).
- **hardware** — **the board's own radio**, for a board with a radio built in, such as the
  [Heltec WiFi LoRa 32 V3](https://docs.thingstudio.net/boards/#built-in-boards): its chip and pins come from the board picked in the Board
  menu, and the pin settings below are ignored. **Wired by hand** is for a radio module wired up separately: set
  the pins below.
- **chip**, **SPI bus**, **sck**, **mosi**, **miso**, **SPI speed**, **cs**, **busy**, **dio1**, **reset**,
  **DIO2 switches the antenna** and **TCXO voltage** — only when wired by hand. **dio1** and **reset** can be blank
  if they aren't wired. A wrong TCXO voltage stops the radio starting.

Never transmit without an antenna fitted: it can damage the radio.

## Behavior

The status dot on each LoRa node shows the radio: **connecting** while it starts, **connected** with its frequency
and spreading factor once it's listening, and **error** if it didn't start (with the board's own radio, check the
board picked in the Board menu; wired by hand, check the pins and TCXO voltage).

## Errors

- **The board's own radio, on a board with none described, or with no board picked.** Deploy stops and says so: pick
  the board, or set the hardware to wired by hand.
