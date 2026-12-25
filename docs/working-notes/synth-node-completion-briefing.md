# Briefing: finish the synth node (MIDI notes over I2S) and merge it

Status: brief, 2026-12-25. Branch `midi-i2s-node`, pushed. For an implementation session. Decisions so far:
`decisions/sound.md`. Read the user-guide pages first: `docs/user-guide/nodes/synth.md` and `nodes/speaker.md`.

## Where it stands

- **Built:** the `synth` node (`editor/src/node-library/core-packages/synth.ts`) and the speaker config
  (`thingstudio/config/speaker` in `config-types.ts`); board side `device-runtime/src/vendor/thingstudio_audio/`
  (`ts_midi.py` reads the payload, `ts_audio.py` drives I2S and the codec and plays one note at a time); the Freenove
  4.0" board file labels the speaker pins; docs pages, FAQ entries, catalogue regenerated; test flow
  `test-flows/synth-freenove-s3-4in.flow.json` (Jingle Bells on a loop, an Xmas inject that plays We Wish You a Merry
  Christmas, single-note injects).
- **Works on hardware (Mike, 2026-12-25):** the test flow on the Freenove ESP32-S3 Display 4.0", up to commit
  `ce7e137`. The ES8311 runs from the bit clock with no master clock.
- **Committed with this brief, not yet tested** (the session was stopped mid-test):
  - `optional: true` on an `i2c` resource (Mike gave permission, 2026-12-25): spec in
    `interfaces/node-descriptor/SPEC.md` §2, type in `compiler/node-descriptor.ts`, `resource-check.ts`; the synth
    now declares the codec's bus as an optional `i2c` resource instead of claiming its pins in the hook. Core-only,
    so the node-descriptor version stays 2.1.
  - Waveform tables built before the first note, a piece at a time (`Synth._make_tables`), using quarter-wave symmetry.
    Previously built on first use, holding the event loop up for an estimated 0.05-0.1 s.
  - A **low C off** inject added to the test flow, to clear a layout warning. Mike hasn't seen it; drop it if he says.

## To do, in order

1. **Run every suite** (commands below) and fix what fails. Known at hand-over:
   - `editor/test/cli-layout.test.ts` failed on the test flow before its last relayout; re-run it.
   - `device-runtime/test/test_exchanges.py` failed one case (`board-only-message-from-the-editor-is-illegal` was the
     last line printed). Not yet known whether it fails on `main` too: check `main` first. Not a synth file.
   - `backend/test/test_ws_relay.py::test_install_runtime_relays_progress_before_the_result` fails about one run in six
     on `main` too. Not this branch's; note it, don't fix it here.
2. **Hardware recheck by Mike** on the Freenove after step 1, since the tables code changed. Commands below.
3. **Measure the CPU cost on the board.** The only figures so far are from the unix port, scaled by a guessed 40x:
   about 5 µs per 12 ms write on the PC, so about 2% of an ESP32-S3 while a note plays, 0 after a second of silence; a
   note change about 1 ms; tables about 25 ms in total at start, in pieces. Measure with a function node counting
   loop iterations of `await asyncio.sleep_ms(0)` per second, with and without a note held. Put the result in
   `decisions/sound.md` and the synth page's Behavior section if it's worth a user knowing.
4. **Merge** once Mike agrees. His local `main` had an unpushed commit (`7fc341d4`, ThreadSafeEvent); a `git
   merge-tree` check showed no conflicts with this branch.

## Not tried yet

A plain I2S amplifier (MAX98357A) with chip `none`; a MIDI keyboard through `uart in` at 31250 baud in bytes mode;
playing while a gui screen redraws (the speaker's buffer, 60 ms default, is meant to cover it); RP2040/RP2350, where
word select must be the pin after the bit clock; another codec (a row in `ts_audio._CHIPS` plus the config's options).

## Possible next pieces, not asked for

A PWM buzzer node reusing `ts_midi`; a tune-player node that sends the MIDI (timing is the flow's, MIDI has no note
lengths); chords, which need native code (`decisions/sound.md`).

## Environment (cloud session, 2026-12-25)

- **Clone:** `/home/claude/thingstudio`, built and tested there, never on the shared Mac mount.
- **MicroPython:** v1.28.0 built from source in `/home/claude/mpy-src` (`git clone --depth 1 --branch v1.28.0`, then
  the recipe in `device-runtime/test/README.md`). Run a test as
  `cd device-runtime/test && $MICROPYTHON test_ts_audio.py`.
  `test_listener_integration.py` and `test_exchanges.py` are CPython scripts needing `MICROPYTHON_BIN` and
  `MPY_CROSS_BIN` set.
- **Editor:** `npm ci --ignore-scripts` in `editor/`, then `npx --no vitest run`, `./node_modules/.bin/tsc --noEmit`,
  `npm run build:cli`. Compile a flow to a file with `node dist-cli/thingstudio-compile.mjs --board
  board:freenove-s3-4in --out /tmp/flow.py <flow>`; there is no `--print-python`. `--relayout` then `--layout` checks a
  flow; read its output for `N warnings`, not for the word "warning".
- **Backend:** a venv (`python3 -m venv`, `pip install -e '.[dev]' pytest pytest-asyncio httpx`), then `pytest -q`.
- **Docs:** `python3 tools/docs_lint.py`; regenerate the catalogue with `--describe-all --markdown`.
- **End-to-end check used on this branch:** the compiled test flow imported under the unix port with fakes for
  `machine.I2S`, `I2C` and `Pin` (as in `test_ts_audio.py`), `asyncio.StreamWriter` paced at 22050 samples a second,
  and `Synth._build` wrapped to log each note; the notes and their gaps are then compared with the tune. Not committed:
  rebuild it from `test_ts_audio.py`'s fakes if needed.
- **Mike tests** with:

```
cd ~/Src/Thingstudio
rm -f .git/index.lock
git fetch origin
git switch --detach origin/midi-i2s-node
cd editor
npm run build
```
