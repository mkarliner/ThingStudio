# ESP8266 spike

ThingStudio's runtime, trimmed, in a custom ESP8266 image. A spike: nothing here ships, and nothing in `device-runtime/`
depends on it. Built from runtime 16.0.0 and MicroPython v1.29.0, 2026-12-24 to 25. Results and what to do with them:
`docs/working-notes/runtime-weight-brainstorm-briefing.md`. The deploy sequence:
`docs/working-notes/outstanding-items/reset-before-deploy.md`.

| File | What it is |
|---|---|
| `build.sh <work_dir>` | Builds the image from GitHub sources. Linux x86-64 only (prebuilt compiler). About two minutes |
| `stage.py` | Lays out what the image freezes: `firmware/stage.py`'s tree, trimmed, with `runtime/` on top |
| `runtime/` | The six changed runtime files. `messages.py` and `cbor.py` lost their comments to a script |
| `libraries.txt` | The 12 libraries kept, of 41 |
| `micropython.patch` | Four port changes (below) |
| `simulate.py <work_dir> <flows>` | Deploys flows to a 32-bit desktop build with a 38 KB heap |
| `spike.py` | On the Mac: flash a board, then test deploys or I2C. Copy the built `.bin` files next to it first |
| `flows/` | Compiled flows for `spike.py`, with their library hashes |

## The MicroPython patch

- `machine.I2C(0, scl=..., sda=...)` works: the port publishes SoftI2C as `machine.I2C`, which takes no bus number, so
  every I2C node failed with `TypeError`. The number is now accepted and ignored.
- The serial input buffer is 1024 bytes, not 256.
- The first start writes `/main.py`, so no `mpremote` step is needed.

`machine.SPI` has the same problem (it takes no `sck`, `mosi` or `miso`) and isn't patched.

## What went wrong first

The first image hung before MicroPython printed anything, and the watchdog reset it every 8 seconds. It was built with
Debian's GCC 13 and the default branch of `esp-open-lwip`. The commit pinned by `esp-open-sdk` and its GCC 4.8.5 fixed
it; which of the two mattered wasn't tested. So `build.sh` pins every source.
