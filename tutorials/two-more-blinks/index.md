# Two more blinks

If you've followed the steps in [Getting started](https://docs.thingstudio.net/getting-started/) you'll now have a board with a blinking LED. This tutorial starts from there and shows you two other methods to get the same effect. In the process you'll directly access the hardware through MicroPython and see how a flow can do without remembering anything.

The [Blink an LED](https://docs.thingstudio.net/first-flow/) flow contained three nodes, a **timer** → **function** → **gpio out**. We'll just be changing the function node in this tutorial.

The first variant is **Count the ticks**: the timer's message already carries a count, and the `function` node turns
it into on and off.

The second variant is **Read the pin, write it back**: the blink's state lives on the board, in the pin, and the
`function` node runs your own MicroPython to reach it.

You can build this flow up yourself or start from the finished flow,
[two-more-blinks.flow.json](https://github.com/mkarliner/ThingStudio/blob/main/tutorials/two-more-blinks.flow.json),
in the [tutorials folder](https://docs.thingstudio.net/tutorial-flows/#where-the-folder-is), with **File → Open…**. It carries the second of the two
blinks: change `15` in `machine.Pin(15)` to your LED's GPIO number.

If a step misbehaves on the way, start at [Debugging & troubleshooting](https://docs.thingstudio.net/debugging/).

## Count the ticks

!!! note "An important point to understand"

    [Blink an LED](https://docs.thingstudio.net/first-flow/) kept the LED's state in the function node, in `context`. Most flows don't need
    to: a flow is stateless, each event handled on its own, without regard to what came before. In general this is a
    good thing:

    - An error shows up with the message that caused it, not in some state built over earlier operations.
    - Recovery is doing nothing: the next message starts clean. A crashed stateful component needs its data
      restored to an acceptable earlier version, with nothing to say which that is.

    When a flow does need to remember, `context` is private to one node and `flow` is shared across the whole flow.
    All three stores, `settings` among them, are in
    [Context, flow and settings](https://docs.thingstudio.net/nodes/function/#context-flow-and-settings); `settings` even survives a reboot.

The **timer**'s payload is a count: 1, 2, 3, and so on. Replace the function's code with:

```python
msg['payload'] = msg['payload'] % 2
return msg
```

Deploy. The same blink, with nothing stored in the flow: `% 2` turns the count into 1, 0, 1, 0, and **gpio out**
turns the pin on for any payload that isn't zero. The timer keeps the count; the function only reads it.

## Read the pin, write it back

Counting works while the timer is the only thing switching the LED. Let the pin say where it is instead. Replace
the function's code with this, using your LED's GPIO number in place of `PIN`:

```python
import machine
msg['payload'] = 0 if machine.Pin(PIN).value() else 1
return msg
```

Deploy. The LED blinks as before, but the reason has changed: each message now reads the pin and writes back the
opposite of what it found. The state, what the LED is actually showing, lives on the board between messages, so
the flow can't contradict it.

`machine.Pin` is MicroPython's own pin API. Constructed with a number and no other settings, it takes the pin as it
is and `.value()` reads the level the `gpio out` node has written. The write itself goes out of the function's
output, through to `gpio out`.

The pin fields on gpio nodes are checked against your board at compile time, but code inside a function isn't. If
`PIN` isn't a pin number your board has, the compile check passes and the error arrives when the flow runs, as a
`[NODE_ERROR]` in the console. See [Reading a node error](https://docs.thingstudio.net/debugging/#reading-a-node-error); **Pins…** next to
the **Board** menu lists your board's pins.

## Next

The next tutorial, the next job, and the node pages behind the code:

- [Web Blink](https://docs.thingstudio.net/tutorials/blink-from-your-network/) — the next tutorial: the same LED, driven by an `http in`
  node from anywhere on your WiFi.
- [A sensor display](https://docs.thingstudio.net/sensor-display/) — the next job: read a sensor and show it on a screen.
- [gpio out](https://docs.thingstudio.net/nodes/gpio-out/) — what else the node that drives the LED can do.
- [function](https://docs.thingstudio.net/nodes/function/) — `context`, `flow` and `settings`, and several outputs from one function node.
