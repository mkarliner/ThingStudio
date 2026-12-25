# Speaker

The settings of a speaker driven over I2S (digital audio), set once in a config node. A [synth](synth.md) node picks it.

A speaker or buzzer wired straight to a pin doesn't use I2S, so it can't be used here.

## Settings

- **chip** — what drives the speaker. Default `I2S amplifier`, for a MAX98357A or another amplifier that needs no
  set-up. `ES8311 codec` is the chip on Freenove's ESP32-S3 displays.
- **I2S** — the chip's I2S number. Default 0. Each number is used once per flow.
- **bit clock pin** — BCLK or SCK. Required.
- **word select pin** — WS, LRC or LRCK. Required.
- **data pin** — the board's data out, DIN on an amplifier. Required.
- **enable pin** — switches the amplifier on. Default blank, for one that's always on.
- **on when enable is** — `high` or `low`. Default `high`.
- **I2C bus** — for a codec, the [I2C bus](i2c-bus.md) it's set up over, which other devices can share. Leave it blank
  for an amplifier.
- **volume (0-100)** — default 50.
- **buffer (ms)** — how much sound is kept ready, 24 to 500. Default 60. Every note sounds this much late. Raise it if the
  sound breaks up; lower it to play live.

## Freenove ESP32-S3 Display 4.0"

Set **chip** to `ES8311 codec`, **I2S** to 0, the bit clock to 5, word select to 7, data to 8, enable to 1, on when
**low**. The I2C bus is the touch panel's: bus 0, SCL 15, SDA 16. The board's
[pin list](../boards.md#seeing-a-boards-pins) labels them.

## Boards

I2S is in standard MicroPython for the ESP32, ESP32-S2, ESP32-S3, ESP32-C3, RP2040 and RP2350. On the RP2040 and RP2350,
word select must be the pin after the bit clock. ThingStudio's [custom image](../custom-firmware.md) for the ESP32-C5
leaves I2S out.

## Errors

- **A required pin, or a codec's I2C bus, isn't set.** Deploy stops and says which.
- **I2S doesn't start on the board.** The synth's status dot says why, naming the I2S number.
