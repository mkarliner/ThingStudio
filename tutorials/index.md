# Tutorials

[Getting started](https://docs.thingstudio.net/getting-started/) ends with a blinking LED. The first two tutorials continue from it, each
starting from the flow the last one ends with. The MQTT tutorial starts a new flow, and the sensor display is a separate
project.

1. [Two more blinks](https://docs.thingstudio.net/tutorials/two-more-blinks/) — the blink again, two more ways, with nothing stored: counting the
   timer's ticks, and reading the LED's state back from the hardware.
2. [Web Blink](https://docs.thingstudio.net/tutorials/blink-from-your-network/) — the same LED, driven by an `http in` node arriving over
   WiFi: putting the board on your network, finding it again, and what an open port on the board means.

    !!! info "More tutorials coming"

        Web Blink is the last finished tutorial. The two after it are still being worked on, and more are on the way.

3. [Blink from anywhere](https://docs.thingstudio.net/tutorials/blink-from-anywhere/) — the same LED through an MQTT broker: publishing from the board,
   subscribing to switch it, and why every topic carries a number of your own.
4. [A sensor display](https://docs.thingstudio.net/sensor-display/) — read a sensor and show it on a touch display. It is a work in
   progress.

The finished flow for each tutorial is in the tutorials folder. [Tutorial flows](https://docs.thingstudio.net/tutorial-flows/) says where the folder
is and what to change in each flow.

If you've built something past the tutorials, what worked and what stalled is a useful report: what you tried next,
and what happened. [File it on the issue tracker](https://github.com/mkarliner/ThingStudio/issues).
