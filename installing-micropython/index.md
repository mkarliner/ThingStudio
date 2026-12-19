# Step 3: Install MicroPython

ThingStudio runs on top of [MicroPython](https://docs.thingstudio.net/background/micropython/), so the board needs it first. You install it once
per board.

A new board usually doesn't have MicroPython. If yours already has it, or you're not sure, go to
[step 4](https://docs.thingstudio.net/connecting/). If MicroPython is missing, the console says so when you connect, and links back here.

ThingStudio can install it for you, on the chips it can write.

## Install from ThingStudio

ThingStudio writes the firmware itself: over a serial port for the ESP32 family, and onto a mounted drive for
RP2040, RP2350 and nRF52 boards.

!!! tip "ESP32 without PSRAM? Use a custom image"
    ESP32 boards without PSRAM can be very tight on memory, as the ESP32's WiFi stack and FreeRTOS take quite a
    bit of RAM. We strongly suggest that you flash these boards with one of our
    [custom MicroPython images](https://docs.thingstudio.net/custom-firmware/). They include the runtime and the common libraries, and so
    release significant memory for your flow.

On a classic ESP32 with 4 MB of flash and no PSRAM, an ESP32-C3 or an ESP32-C5, pick
**ThingStudio custom image** as the **Firmware** when the dialog lists one for the chip. Its **Version** list holds
the published releases.
After flashing it, **Install runtime** writes only the boot script.

The list of builds comes from docs.thingstudio.net, so a new image appears without updating ThingStudio. ThingStudio
uses that list only when it carries ThingStudio's signature; offline, it uses the last list it saved, or the one it
was installed with. The line under **Version** says which.

**ESP32 family:**

1. Plug the board into USB and choose **Tools → Install firmware…**. The board's port is picked for you.
2. Click **Connect**. The dialog names the chip it found, such as "ESP32-S3 (QFN56) (revision v0.2)".
3. Pick an image. ThingStudio's own image comes first when there is one for the chip. Tick the box and click
   **Write it**. The bar shows how far it has got.
4. Click **Install runtime**.

If Connect fails, unplug the board and plug it back in. If that doesn't work, hold **BOOT**, tap **RESET**, release
**BOOT**, and Connect again.

**Raspberry Pi Pico, or nRF52:** hold **BOOTSEL** while you plug the board in (double-tap reset on an nRF52), choose
**Tools → Install firmware…**, click **Raspberry Pi Pico, or nRF52**, pick the drive and the image, and click
**Write it**. The dialog finds the board's serial port when it restarts: click **Install runtime**.

Writing a `.uf2` replaces MicroPython but keeps the board's files, so an old flow survives it: **Install runtime**
replaces the runtime, and **Tools → Remove flow** clears the flow.

Any board with a UF2 drive works the same way, listed or not. If the dialog lists no image for it, get the `.uf2`
for your board from [micropython.org/download](https://micropython.org/download/), pick it under **Or a .uf2 you
downloaded**, and click **Write it**. A board that came with CircuitPython takes MicroPython this way too.

**Something else:** the dialog can't write it. Install MicroPython with the instructions for your board at
[micropython.org/download](https://micropython.org/download/), then choose **Tools → Install runtime…**.

**Advanced…** opens the full dialog: every build and version, your own image file, the address, the speed, and
whether to erase first. It shows each line the tool prints.

The **Build** matters for the heap as much as for compatibility: an ESP32 with extra PSRAM wants
**ESP32 with PSRAM (WROVER / SPIRAM)**, and a single-core SOLO wants **ESP32 single-core (SOLO / UNICORE)**. An ESP32-S3 says how much PSRAM it has inside the chip, so the dialog
offers the build that fits first: the octal-PSRAM build with 8 MB, the generic build with none or 2 MB. PSRAM on a
module beside the chip, as on a classic ESP32 WROVER, isn't reported, so choose that build yourself. Only the
chip families the editor can write are listed, and only builds whose hash is pinned, so what you flash is what was
tested.

The list covers every build ThingStudio pins, so **Or use your own image file** is only for the rest: a build for a
board ThingStudio doesn't list, a chip with no pinned build yet (the ESP32-C5), or an image you downloaded yourself. Pick the `.bin` or `.uf2`; the chip family you
choose decides the address, and the file's own header usually decides the family. **Address**, under **Install
options**, overrides the family's address. A ThingStudio custom image for a classic ESP32 needs `0x0` there: see
[Custom firmware](https://docs.thingstudio.net/custom-firmware/#install-by-hand).

Flashing erases the flow and all settings on the board. Afterwards, [connect](https://docs.thingstudio.net/connecting/) it
and [install the runtime](https://docs.thingstudio.net/installing-runtime/).

## Doing it yourself

For a chip ThingStudio can't write, or a build it doesn't pin, install MicroPython without the editor.

### Get the firmware

Download the firmware for your board from [micropython.org/download](https://micropython.org/download/). Pick your
exact board if it's listed, or the generic build for your chip:

| Chip | Generic build | File type |
| --- | --- | --- |
| ESP32 | `ESP32_GENERIC` | `.bin` |
| ESP32-S2 | `ESP32_GENERIC_S2` | `.bin` |
| ESP32-S3 | `ESP32_GENERIC_S3` | `.bin` |
| ESP32-C3 | `ESP32_GENERIC_C3` | `.bin` |
| ESP32-C5 | `ESP32_GENERIC_C5` | `.bin` |
| RP2040 (Pico, Pico W) | `RPI_PICO`, `RPI_PICO_W` | `.uf2` |
| RP2350 (Pico 2, Pico 2 W) | `RPI_PICO2`, `RPI_PICO2_W` | `.uf2` |

For any other chip, see [Other microcontrollers](#other-microcontrollers).

### RP2040 and RP2350: drag and drop

Copy the firmware onto the board as a file:

1. Hold the **BOOTSEL** button while you plug the board into USB.
2. A drive called `RPI-RP2` (or `RP2350`) appears.
3. Copy the `.uf2` file onto it.

The board restarts into MicroPython by itself.

### ESP32 family: esptool

If ThingStudio is connected to the board, click **Disconnect** first. Only one program can use the board's port at
a time. If another program has it open, esptool reports `Resource busy` or `could not open port`.

Install `esptool` once:

```sh
pip install esptool
```

Erase the flash, then write the firmware. `ADDRESS` depends on the chip:

```sh
esptool.py --port PORT erase_flash
esptool.py --port PORT --baud 460800 write_flash ADDRESS firmware.bin
```

| Chip | `ADDRESS` |
| --- | --- |
| ESP32, ESP32-S2 | `0x1000` |
| ESP32-S3, ESP32-C3 | `0` |
| ESP32-C5 | `0x2000` |

`PORT` is the board's serial port. On macOS and Linux it starts with `/dev/`, on Windows it's `COM` followed by a
number. To find it, run `esptool.py flash_id` with no `--port`: esptool searches for the board and prints the port
it found.

If esptool can't talk to the board, put it into download mode and try again: hold **BOOT**, press and release
**RESET**, then release **BOOT**. Boards with a separate USB-serial chip usually do this by themselves. If writing
fails partway, leave out `--baud 460800`.

Press **RESET** when it finishes. A board that uses the chip's own USB (most ESP32-S2 and S3 boards) may show up on
a different port afterwards.

### Without a terminal: Thonny

[Thonny](https://thonny.org) installs MicroPython on the board through a GUI. Open
**Tools → Options → Interpreter** and use **Install or update MicroPython**.

When it's done, close Thonny. Like esptool, it needs the board's port to itself.

Thonny can't install MicroPython on an ESP32-C5. It writes the image at `0`, but a C5 needs `0x2000`, and Thonny
doesn't offer that address. The board then restarts in a loop printing `invalid header`. Use ThingStudio or
esptool instead. ([Thonny issue #3963](https://github.com/thonny/thonny/issues/3963))

### Other microcontrollers

Other chips, such as STM32, nRF or SAMD, each have their own way of installing MicroPython. See your board's page
on [micropython.org/download](https://micropython.org/download/) and the
[MicroPython documentation](https://docs.micropython.org/en/latest/).

[Supported hardware](https://docs.thingstudio.net/supported-hardware/) lists the chips ThingStudio is tested on. Another chip needs a
processor definition: see [Other boards](https://docs.thingstudio.net/supported-hardware/#other-boards).

Stuck here? Say so in the ["First impressions" thread](https://github.com/mkarliner/ThingStudio/discussions/20). One line will do.

## Next

Step 4: [connect your board](https://docs.thingstudio.net/connecting/) to ThingStudio.
