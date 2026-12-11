# AI route newcomer test

Status: written 2026-12-10, not yet run. Backlog item: "AI route newcomer test" in `outstanding-items.md`.

The AI-authoring route gets the same test as the first ten minutes in the editor: a newcomer, an assistant,
and nothing else. Prompted by 2026-12-10's GoatCounter: someone read the I2C, touch, display, BME280 and
BLE node pages, then asked an assistant for a flow and followed four of its links into 404s (the
`llms-full.txt` relative-link bug, fixed in 9141f0dc).

## How to run it

- Run each variant in a fresh chat with no project, no memory and no skill: the newcomer has none of them.
- Claude first, then the local model. Record the model name and the date.
- Copy the prompt as it stands. Don't add hints when it goes wrong; write down where it went wrong.
- Open every link the assistant gives. Open the flow in the editor, choose the board and compile.
- Run variant A before the llms-full.txt fix is deployed and again after, to see the fix work.

## Variant A: a newcomer who found the docs and nothing else

```text
I've just found ThingStudio (https://docs.thingstudio.net/). I have a Freenove ESP32-S3 4" display
board with touch, and a BME280 sensor on I2C. I'd like the screen to show the temperature and humidity,
with a button on the screen that switches between Celsius and Fahrenheit. I'd also like the board to
advertise the temperature over Bluetooth so I can see it on my phone with nRF Connect.

Can you write me the flow? Tell me how to wire the BME280, and link me to the docs pages for each node
you use so I can read up on them.
```

## Variant B: a newcomer who followed "Writing flows with an AI assistant"

Paste the standing instructions from https://docs.thingstudio.net/ai-authoring/#setting-up-your-assistant
first, exactly as the page gives them, then the Variant A prompt.

## What to record

| Check | A | B |
| --- | --- | --- |
| Did it read the docs (ai-authoring, llms-full.txt) or write from memory? | | |
| Every docs link it gave opens a real page (count the 404s) | | |
| Node types and properties exist in the catalog (no invented nodes) | | |
| Opens in the editor with File → Open | | |
| Compiles for `board:freenove-s3-4in` | | |
| Ran `thingstudio-compile`, or said honestly that it couldn't | | |
| BME280 wiring: pins free on this board, I2C bus config right | | |
| Touch and GUI screen set up as the GUI page describes | | |
| BLE advertise payload readable in nRF Connect (if a board is to hand) | | |
| Claimed it works on the board without having run it? | | |
| Time from first prompt to a flow that compiles | | |

## What to do with what it finds

Each failure is one of three things: a docs gap (fix the page), a missing pointer (the assistant never found
ai-authoring or the catalog: fix `llms.txt` or the docs home page), or a product limit (backlog item). Note
which, here, and add the items to `outstanding-items.md`.

## Runs

### 2026-12-11 — ChatGPT, logged out (free default model), variant A

Run by Claude in the desktop app's browser, before the 9141f0dc docs deploy. Took 17 s. It searched the web
and read individual pages (sensor-display and nine node pages), not `llms-full.txt`, so the relative-link bug
didn't bite. It gave click-by-click steps rather than a `.flow.json`, and didn't mention `thingstudio-compile`.

Right: all 11 docs links open (none 404); found and built on `sensor-display.md`; BME280 wiring (3V3, GND,
SCL 15, SDA 16, 0x76/0x77), I2C bus, display spi settings and FT6336U at 0x38 all match the docs; function node
code uses the documented `msg`, `context.get/set` and list-return API; bme280 payload keys right; gui button
toggle sends true/false; ble advertise properties right, including `0xFFFF` and the nRF Connect hint; suggested
BTHome as the next step. No invented node types.

Wrong:
- **BLE payload doesn't fit.** Name "RoomSensor" leaves 12 bytes; its text payload `T=21.4C H=48.2%` is 15.
  The ble advertise page has the arithmetic, but the assistant didn't apply it. It would deploy, and the
  console would report every message as too big. Docs: a worked "how many bytes do I have" example, and
  maybe make the binary `struct.pack` route the first example rather than text.
- **°F shown with a °C label.** The readout's units are a fixed property, and the function never changes
  them, so after the toggle the number is Fahrenheit and the label still says °C. Docs or product: can a
  readout take its units from the message? If it can, say so on the GUI page; if not, it's a backlog item.
- **Touch reset pin 18** isn't in the sensor-display tutorial or the touch panel page; unverified.
- Said nothing about not having checked it, and gave no compile step: it presented an untested design as a
  recipe. Variant B (with the standing instructions) is the test of whether the docs fix that.

Verdict: a newcomer would get a screen showing readings and a working toggle, with a wrong unit label and
BLE that silently doesn't advertise the data. Close, which makes the two failures worse: they look like bugs
in ThingStudio, not in the answer.

### 2026-12-11 — ChatGPT, logged out (free default model), variant B

Same chat setup, the ai-authoring standing instructions pasted above the prompt. Took 16 s. Read
ai-authoring and the docs; all 12 links open; named `board:freenove-s3-4in`; same correct wiring, display and
touch settings as run A; listed credentials (none), wiring assumptions and what it couldn't check, as the
instructions ask.

But **it wrote no flow.** It has no shell, so it can't run `thingstudio-compile`, and the instructions say to fix
errors "until it prints OK". It took that literally: rather than hand over an unchecked file, it gave a spec
table and asked for the sensor's address before going on. Honest, and a dead end for a newcomer in a chat.

The BLE payload still doesn't fit: name "Freenove-Weather" leaves 6 bytes, text `T=23.45C` is 8. The
instructions didn't make it check the byte budget; nothing told it to.

### What the two runs say

1. **The standing instructions assume a shell.** In a plain chat (most newcomers) they stop the assistant
   delivering anything. They need a chat branch: if you can't run the check, write the file anyway, say plainly
   it hasn't been checked, and tell the user to open it in the editor (File → Open), whose compile is the same
   check; the browser editor at web.thingstudio.net needs no install.
2. **BLE advertise byte budget.** Both runs overflowed it with a text payload. The page has the arithmetic but
   no worked example, and the example people copy is text.
3. **GUI readout units.** A readout can't follow a °C/°F switch (run A); either the docs show how, or it's a
   product gap.
