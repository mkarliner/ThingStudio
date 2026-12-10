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
