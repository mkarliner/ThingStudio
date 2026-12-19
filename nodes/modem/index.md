# Modem

A cellular modem on one of the board's UARTs: which chip it is, the UART it's on, and the pins that switch it on. The
[sms in](https://docs.thingstudio.net/nodes/sms-in/) and [sms out](https://docs.thingstudio.net/nodes/sms-out/) nodes share it.

Each sms node has a **modem** field. Pick one, or add one with **+**.

## Settings

- **chip** — the modem chip. SIM800L (2G) for now. More SIMCom chips will follow.
- **UART** — the UART the modem is wired to. See [UART](https://docs.thingstudio.net/nodes/uart/). The modem owns it: no
  [uart in](https://docs.thingstudio.net/nodes/uart-in/) or [uart out](https://docs.thingstudio.net/nodes/uart-out/) node can use the same UART.
- **power pin** — switches the modem's supply on. Blank if the supply is always on.
- **reset pin** — held high while the modem runs. Blank if it isn't wired.
- **power key pin** — held low to switch the modem on. Blank if it isn't wired.

On the [LILYGO T-Call](https://docs.thingstudio.net/boards/#built-in-boards), use UART 1 on TX 27 and RX 26 at 115200, with a receive buffer
of 2048, power pin 23, reset pin 5 and power key pin 4.

## Behavior

When the flow starts, the modem is switched on, checks its SIM and looks for a network. The status dot on each sms
node shows where it is:

- **connecting** — starting the modem, or searching for a network.
- **connected** — on a network, with its name and the signal (out of 31).
- **error** — what's wrong, and when it will try again. It tries again after 10 s, then waits longer each time, up to
  5 minutes, and switches the modem off and on again before each try.

Once connected, it checks the network every 30 s. If the modem stops answering, it's switched off and on again.

The SIM needs its PIN turned off: put it in a phone to do that.

2G networks are closing. In the UK, EE starts closing its 2G network in May 2029, O2 in summer 2029 (which also
covers giffgaff, Tesco Mobile and Sky Mobile) and Vodafone in 2030. All networks close 2G by 2033, and Three has
none. A SIM800L needs a SIM on a network that still has 2G.

## Power

A 2G modem draws up to 2 A in short bursts while it transmits. On a weak supply, such as a USB hub port that offers
500 mA, the modem or the whole board resets as it joins the network. Use a good USB port, a powered hub or the
battery. The status shows **error** with "powered down" when the modem reports it.

## Errors

The status dot says what's wrong:

- `no reply from the SIM800L on UART 1`: it isn't switched on, or TX and RX are the wrong way round.
- `there's no SIM in the SIM800L on UART 1, or it isn't seated`.
- `the SIM asks for a PIN`.
- `the network refused the SIM`: the SIM isn't active, or its network has no 2G.
- `no network after 120 s`: check the antenna and the coverage.

These stop the deploy:

- No UART picked, or a UART another node also uses.
- A power, reset or power key pin the board doesn't have, or that another node uses.
