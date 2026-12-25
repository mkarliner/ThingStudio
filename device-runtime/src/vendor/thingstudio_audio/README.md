# thingstudio_audio

ThingStudio's own libraries for the `synth` node, written 2026-12-25. Licence: Apache-2.0, as the rest of ThingStudio.

- `ts_midi.py`: reads the MIDI a node takes as its payload, and keeps the notes held down.
- `ts_audio.py`: the speaker (I2S, codec, amplifier) and the synth that plays notes on it.

The ES8311 set-up sequence and its clock dividers in `ts_audio.py` follow Espressif's `es8311` component
(Copyright 2015-2022 Espressif Systems (Shanghai) CO LTD, Apache-2.0), read from the copy in Freenove's
[ESP32-S3 Display examples](https://github.com/Freenove/Freenove_ESP32_S3_Display). It's rewritten in MicroPython
with the one clock setting this library uses; no file is copied.

A second codec needs a row in `_CHIPS` with its set-up coroutine, and an option in the speaker config's **chip** list.
