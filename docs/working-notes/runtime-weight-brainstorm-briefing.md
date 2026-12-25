# The weight of the runtime: brainstorm briefing

Status: brief, 2026-12-25, for a brainstorm with Mike. Nothing here is decided. It comes from the ESP8266 spike
(`pocs/esp8266-spike/`), which had to look hard at what the runtime costs. The aim isn't the ESP8266: it is what a lighter
runtime would do for every board, and what shape it should have.

## How to run the session

1. Agree what "weight" we care about (next section). The answers differ for each.
2. Go through the five questions, one at a time. The ideas list is there to argue with, not to work through.
3. End with one or two things to try and how we'd know they worked. Implementation is a later session.

## Four kinds of weight

- **RAM at rest:** what the runtime holds before any flow. Decides the largest flow.
- **RAM in passing:** what a deploy or a HELLO needs for a moment, and whether it is in one piece.
- **Flash and deploy time:** what gets sent, stored and frozen.
- **Weight in the head:** `listener.py` is 72 KB of source, 28 KB without comments; one line, the version number with its
  history, is 7 KB. What one person can hold in mind matters as much as bytes.

## What it weighs today

Runtime 16.0.0, measured on a 32-bit desktop MicroPython 1.29. It agreed with a real ESP8266 to within 300 bytes. RAM is
what stays held after import; order matters a little, so trust the totals more than the rows.

| Module | Source | `.mpy` | RAM, frozen | RAM, as files |
|---|---|---|---|---|
| `listener` | 72.4 KB | 15.8 KB | 3.8 KB | 16.5 KB |
| `deps` (with the 41-library index) | 17.2 | 4.9 | 4.1 | 8.5 |
| `messages` | 26.9 | 6.2 | 1.8 | 6.5 |
| `runtime`, `device_settings`, `board_fs` | 28.4 | 4.6 | 1.7 | 6.0 |
| `wifi_provision` | 25.8 | 6.6 | 1.3 | 7.6 |
| `statemachine`, `protocol_states` | 11.4 | 4.4 | 0.9 | 4.3 |
| `net_transport` | 16.7 | 5.0 | 0.9 | 5.2 |
| `board_settings` | 7.6 | 2.7 | 0.7 | 3.0 |
| `cbor`, `framing`, `protocol`, `errors` | 19.5 | 4.5 | 1.5 | 5.3 |
| **Total** | **225.8** | **54.8** | **16.8** | **62.8** |

`asyncio` adds 2.2 KB either way.

Flows, in RAM (KB). "From flash" is the same flow run in place from ROMFS:

| Flow | Nodes | Libraries, frozen | Flow | Flow, from flash |
|---|---|---|---|---|
| Blink | 3 | 0.1 | 3.3 | 2.4 |
| `settings-test` | 12 | 1.0 | 9.6 | 5.5 |
| BMP280 | 5 | 0.8 | 6.8 | 3.7 |
| `basic-mqtt`, not connected | 6 | 6.0 | 10.6 | 6.7 |
| `starter-ha` | 16 | 6.1 | 15.3 | 10.0 |

Three things stand out:

- **Freezing is worth 46 KB.** Everything else is small beside it, on boards that can take a custom image.
- **Once frozen, one flow can cost as much as the runtime.** `starter-ha` with its libraries costs more; 12 simple
  nodes cost over half as much.
- **MQTT costs 6 KB in libraries** before a byte is sent.

## What the spike cut

At a 38 KB heap, free memory when idle went from 15.6 KB to 23.1 KB:

| Cut | Gain | Would other boards want it? |
|---|---|---|
| 41 libraries to 12 | 2.1 KB | No, but the index needn't cost RAM (next row) |
| Library index as one flat tuple in flash; no installs | 1.5 KB | The tuple, yes. Dropping installs, no |
| WiFi deploy, setup portal, hostname and password | 3.2 KB | Only as a choice |
| Checks on messages the board only sends | 0.5 KB | Yes |
| Heartbeat out, console set up on use | 0.3 KB | Yes |

Three changes that weren't cuts, and matter more:

- **Restart on deploy.** Thirty of thirty deploys on the board, the same free memory each time.
  `outstanding-items/reset-before-deploy.md`.
- **Receiving with fewer copies.** From reading the code, a piece was copied about eight times on arrival, so a 5 KB
  piece could need 40 KB in passing.
- **Holding back 4 KB while a flow starts,** so a flow that is too big is refused and the board still answers.

## A leak found on the way, on every board

Each inject node leaves 0.4 to 0.6 KB behind on every redeploy, in the shipped runtime. `ThreadSafeEvent.wait()` starts a
replacement waiter task when a deploy cancels it, and nothing ever wakes that task. Waking every registered trigger in
`runtime.cancel_running()` fixed it for inject nodes (`pocs/esp8266-spike/runtime/runtime.py`). Interrupt nodes use the
same event without registering, so they probably need the fix in the library. **Not fixed in `device-runtime/`.** It
doesn't need the brainstorm.

A smaller one with no fix: MicroPython never frees names it has seen, so deploying *different* flows costs 1 to 2 KB each
time until a restart.

## Five questions

1. **One runtime with parts, or two runtimes?** `listener.py` already runs without five of its modules, so parts could be
   chosen per chip in `target.json`. A second, tiny runtime is easier to reason about, and is a second thing to maintain.
2. **What does a board need when no editor is attached?** Most of the runtime is there for deploying and talking to the
   editor. Could that load only when an editor connects?
3. **Where should a node's code live?** Today each flow carries the source of every node it uses. If core nodes were
   frozen in the image, a flow would be wiring and settings.
4. **How much should the board check?** It validates every message by hand-written code. The editor is ours, but
   "expect anything" is a rule we like.
5. **Is there a floor?** A heap size below which we say no. The ESP8266 answers "38 KB is enough for small flows"; is
   that worth having, or a distraction from the C3 and C5?

## Ideas to argue with

Rough guesses at size: S is a session or two, M several, L a line of work.

| Idea | Helps | Cost and catch |
|---|---|---|
| Library index as a flat tuple | Custom images, about 3 KB | S. `HELLO` still builds the full list in passing |
| Fewer copies on receive and send | Every board, in passing | S. Wire format unchanged |
| Restart on deploy in the main runtime | C3, C5, CYD, where deploys fragment memory | M. Native USB boards drop off the bus |
| Editor picks the piece size from the board's free block | Small boards | S. Needs a `HELLO` field already sent |
| Flows run from ROMFS | 29 to 45% of flow RAM, custom images only | M. Costs flash, and 320 KB on the ESP8266's stock layout |
| Core nodes frozen in the image (question 3) | Most of the flow's cost, perhaps | L. Ties images to node versions; add-ons still need today's way |
| Setup portal as its own program, run instead of the flow | 1.3 KB, and a simpler `listener` | M. It already runs before anything else starts |
| Framing, CBOR and checks as a C module | About 2.5 KB, and speed | M. Custom images only; two versions to keep in step |
| Smaller MQTT client | Up to 6 KB for MQTT flows | M. `mqtt_as` earns its size in reconnects |
| Split `listener.py` by job | The head, not the heap | M. No bytes saved |
| A weight budget in CI | Stops it growing back | S. `simulate.py` already gives repeatable figures |

My leaning, to be argued with: do the leak, the copies and the budget whatever else is decided. Then spend the session
on question 3, because on a custom image the flow is where most of what we control now goes.

## Already settled: don't reopen

- A failed deploy stays stopped and says why. No going back to the old flow.
- One path, not a recovery chain; warn on a prediction, refuse on a fact (`AGENTS.md`).
- No change to an interface in `interfaces/` without Mike saying so in the session.
- Nothing specific to one board. Per chip, in its `target.json`, is fine.
- If WiFi deploy stays, the board password stays with it.

## Not known yet

- Whether the ESP8266 holds a live MQTT connection. 7.5 KB is free before connecting, and 8.4 KB in the chip's own heap.
- I2C on the ESP8266 with a real sensor. On the board the bme280 node made the bus and correctly reported that nothing
  answered (2026-12-25, 15.8 KB free with that 5-node flow).
- The same tables measured on a C3, C5 or CYD. The user guide's figures (`custom-firmware.md`) predate this.
- How much freezing core nodes would save. Worth a half-day measurement before arguing about it.

## Read first

`docs/user-guide/custom-firmware.md`, `decisions/custom-firmware.md`, `a-la-carte-images-scoping.md`,
`user-libraries-and-frozen-builds-scoping.md`, and `learnings/micropython-device-runtime.md` ("measuring the runtime's
RAM").

## Environment

- **Linux x86-64 for `build.sh` and `simulate.py`.** They ran in a cloud session, not on the Mac. `simulate.py` also needs
  `gcc-multilib`, and `npm ci` then `npm run build:cli` in `editor/`.
- `pocs/esp8266-spike/build.sh /tmp/esp8266`, then
  `python3 pocs/esp8266-spike/simulate.py /tmp/esp8266 test-flows/settings-test.flow.json --heap 38k`. Try `--heap 100k`
  for something nearer a C3.
- **Measure at 32 bits.** A 64-bit build roughly doubles every figure.
- **The simulation can't show C stack depth.** The ESP8266 has 8 KB and a flow started from inside the listener overran
  it; only the board showed that.
- `micropython.org` is blocked from the cloud sandbox and the desktop VM; GitHub isn't.
- The board tools are on the Mac: `~/esp8266-spike-venv`, and `spike.py` in `firmware/out/esp8266-spike/` (not in git).
