# Step 6: Blink an LED

Your first flow: make an LED blink once a second, using three nodes.

Your board should be connected, with the runtime installed: steps [4](https://docs.thingstudio.net/connecting/) and [5](https://docs.thingstudio.net/installing-runtime/).

## Find your LED's pin

Many boards have an LED wired to a GPIO pin. When you connect a board, the console names its LED pins, for example
`LED = GPIO 25`. A board that reports only its processor, such as the CYD, needs picking in the **Board** menu first.
**Pins…**, next to the **Board** menu, shows every pin; the ones the board names, such as `LED`, are listed first.
[Supported hardware](https://docs.thingstudio.net/supported-hardware/) lists the boards ThingStudio has definitions for. For any other board,
check its documentation.

The Pico W and Pico 2 W LEDs are wired through the WiFi chip, not a GPIO pin, so `gpio out` can't reach them. On
those boards, `tutorials/blink-pico-w.flow.json` blinks the board's own LED with a function node instead. On any
board without an LED, wire an LED and a 330 Ω resistor from a free GPIO pin to GND. The LED's
longer leg goes towards the GPIO pin.

Don't leave out the resistor. Without it, the LED draws too much current and can damage the board.

## Build the flow

1. Drag a **timer** onto the canvas. Set **interval (ms)** to `500`.
2. Drag a **function** onto the canvas. Replace its **code** with:

    ```python
    on = not context.get('on', False)
    context.set('on', on)
    msg['payload'] = on
    return msg
    ```

3. Drag a **gpio out** onto the canvas. Set **pin** to your LED's GPIO number.
4. Wire **timer** → **function** → **gpio out**.

This flow is `tutorials/blink.flow.json`, in the [tutorials folder](https://docs.thingstudio.net/tutorial-flows/#where-the-folder-is). Opened from
there, it needs only **pin** set to your LED's GPIO number.

## Deploy

Click **Compile → Deploy**. A successful deploy ends like this in the console:

```text
[deploying "my flow" as 3f2a…]
[deploy OK -- flow is running on the device]
```

The flow name and ID will differ. Set the console's **Show** menu to **Info** or **Debug** to see each stage,
including the board's free memory.

The LED now blinks: on for half a second, off for half a second.

The flow keeps running on the board after you unplug it from your computer and power it another way.

## How it works

The **timer** sends a message every 500 ms.

The **function** node remembers whether the LED is on, in `context`: the node's own store, kept between messages.
`context.get('on', False)` reads the stored value, or `False` while nothing is stored yet. The code flips it,
stores it with `context.set('on', on)`, and sends it on. So the payload goes `True`, `False`, `True`, and so on.

**gpio out** turns the pin on for `True` and off for `False`.

## Next

Two tutorials take the flow further:

- [Two more blinks](https://docs.thingstudio.net/tutorials/two-more-blinks/) — the blink again, two more ways, with nothing stored:
  counting the timer's ticks, or reading the LED's pin back.
- [A sensor display](https://docs.thingstudio.net/sensor-display/) — the next job past blinking: read a sensor and show it on a screen.

## Tell us how it went

One line in the ["First impressions" thread](https://github.com/mkarliner/ThingStudio/discussions/20) is enough: your board, and roughly how long it took. If anything
tripped you up on the way, say where.

With ten minutes to spare, an
[onboarding report](https://github.com/mkarliner/ThingStudio/discussions/new?category=onboarding-reports) helps
most: how long each step took, and every place you stopped or guessed. To keep it private, email info@thingstudio.net.

## If it doesn't blink

Each symptom below has its own fix:

- **Deploy is grayed out:** you aren't connected, so click **Connect**. Deploy is also grayed out after a deploy
  until you change the flow, while the flow is stopped at the Python prompt (**Stop flow & open prompt**), and while
  the board restarts.
- **Compile fails:** usually a mistake in the function node's code, such as a missing quote or wrong
  indentation. The console shows the Python error in red, with its line, and highlights the node. Fix the code and
  deploy again.
- **Deploy works, then the console shows `[NODE_ERROR]`:** the code ran on the board and failed, for example on a
  misspelt name. The message names the error, and the node is highlighted.
- **Deploy fails:** the console says why. See [Board won't connect](https://docs.thingstudio.net/debugging/#board-wont-connect).
- **Deploy works but the LED stays dark:** check the pin number against **Pins…**. Some boards' LEDs light when
  the pin is off; the LED still blinks, the other way round.

For anything else, see [Debugging & troubleshooting](https://docs.thingstudio.net/debugging/). Still stuck? Say so in the
["First impressions" thread](https://github.com/mkarliner/ThingStudio/discussions/20).
