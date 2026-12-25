# Sound: the synth node and the speaker config

- 2026-12-25: **I2S, not PWM** (Mike: "i2s is the better option"). The first idea was notes over PWM, tested on the
  Freenove ESP32-S3 4.0". Its speaker is on an SC8002B amplifier fed by an ES8311 codec (Freenove's 4.0" schematic), so
  no GPIO reaches it with a PWM signal.
- 2026-12-25: **The payload is a minimal set of MIDI** (Mike's suggestion): note on, note off, all notes off / all
  sound off. Real MIDI bytes, not a dict of our own, so `uart in` can feed it from a keyboard. Also a list, and hex text
  because `inject` can't send bytes. MIDI has no note lengths: timing is the flow's, and a tune player would be a
  separate node that sends these messages.
- 2026-12-25: **A speaker is a config** (`thingstudio/config/speaker`): an I2S port is set up once, like a UART.
  It has one player, because it carries one stream. `ts_midi` is separate from `ts_audio` so a buzzer node can use it.
  A second codec would need: a row in `ts_audio._CHIPS` with its set-up coroutine, and an entry in the config's chip
  list and the synth hook's `CHIPS`. A second kind of player would need: nothing here, unless it is to play at the same
  time as the synth, which needs a mixer.
- 2026-12-25: **One note at a time.** A note is one precomputed buffer of whole cycles, written over and over, so
  playing costs almost nothing. Mixing chords in bytecode needs every sample computed as it plays; not measured. The
  route to chords is a library compiled to native code per processor.
- 2026-12-25: **22050 Hz, 16 bits, codec clocked from the bit clock.** MicroPython 1.28's ESP32 port has no master
  clock output (`mclk = I2S_GPIO_UNUSED`), and Espressif's ES8311 divider table has an entry for the resulting
  705600 Hz.
- 2026-12-25: **No runtime version bump.** `ts_midi` and `ts_audio` are flow dependencies that deploy installs, as
  `ts_modem` was; nothing in the runtime changed.
- 2026-12-25: **Works on the Freenove ESP32-S3 4.0"** (Mike, with `test-flows/synth-freenove-s3-4in.flow.json`): both
  tunes and the single notes play, with the codec clocked from the bit clock. Not tried: a plain I2S amplifier, a
  MIDI keyboard through `uart in`, and playing while a gui screen redraws.
- Open, needs Mike's permission (node-descriptor interface): `optional: true` on an `i2c` resource, as `pin` has. Until
  then the synth's hook claims a codec's I2C pins itself, so the board's list of pins allowed per bus isn't checked, and
  two I2C configs on one bus are found on the board, not at compile.
