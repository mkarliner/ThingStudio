# SPDX-License-Identifier: Apache-2.0
# device-runtime/test/test_ts_lora.py
#
# ts_lora (src/vendor/thingstudio_lora/ts_lora.py) under the real MicroPython unix port, against a fake radio
# (FakeModem below) with the asyncio driver's surface: bring-up, a radio that won't start, packets to every
# listener with SNR in dB, bad CRCs counted, the MTU, the airtime guard (one-minute buckets over an hour, on fake
# ticks), and an inbox that overflows.
#
# Not here: the real SX1262. pocs/lora-spike/ and the link nodes' test flows cover the board.
#
# Each test tears down inside its own event loop (runtime.cancel_running()): see test_ts_ha.py's header.
#
#   cd device-runtime/test && micropython test_ts_lora.py

import sys

import minitest

minitest.add_src_to_path()

_HERE = __file__.rsplit("/", 1)[0] if "/" in __file__ else "."
_VENDOR = _HERE + "/../src/vendor/thingstudio_lora"
if _VENDOR not in sys.path:
    sys.path.insert(0, _VENDOR)

import asyncio  # noqa: E402

import runtime  # noqa: E402
import ts_lora  # noqa: E402

STATUS = []


def _on_status(node, state, text):
    STATUS.append((node, state, text))


runtime.on_node_status = _on_status

CFG = {"chip": "sx1262", "cs": 8, "busy": 13, "dio1": 14, "reset": 12, "tcxoMv": 1800, "freqKhz": 869525, "sf": 9,
       "bw": "125", "cr": 5, "powerDbm": 14, "band": "EU868 869.4-869.65 MHz", "dutyPermille": 100}


class FakeRx(bytearray):
    def __init__(self, data, rssi, snr):
        super().__init__(data)
        self.rssi = rssi
        self.snr = snr


class FakeReceiver:
    def __init__(self, modem):
        self.modem = modem

    def __aiter__(self):
        return self

    async def __anext__(self):
        while not self.modem.air:
            self.modem.heard.clear()
            await self.modem.heard.wait()
        data, rssi, snr, crc_bad = self.modem.air.pop(0)
        if crc_bad:
            self.modem.crc_errors += 1
            return await self.__anext__()
        return FakeRx(data, rssi, snr)


class FakeModem:
    """The asyncio SX1262 driver's surface: 2 ms of airtime per byte, sends recorded, packets put on `air`."""

    def __init__(self):
        self.sent = []
        self.air = []
        self.heard = asyncio.Event()
        self.crc_errors = 0
        self.standby_called = False

    def get_time_on_air_us(self, n):
        return 2000 * n

    async def send(self, packet):
        await asyncio.sleep_ms(1)
        self.sent.append(bytes(packet))
        return 1

    def recv_continuous(self):
        return FakeReceiver(self)

    def standby(self):
        self.standby_called = True

    def hear(self, data, rssi=-80, snr=24, crc_bad=False):
        self.air.append((data, rssi, snr, crc_bad))
        self.heard.set()


class FakeTicks:
    def __init__(self):
        self.ms = 0

    def __call__(self):
        return self.ms


def _eq(what, got, want):
    if got != want:
        raise AssertionError("%s: got %r, want %r" % (what, got, want))


async def _until(pred, ms=2000):
    waited = 0
    while not pred():
        if waited >= ms:
            raise AssertionError("timed out; last status %r" % (STATUS[-1:],))
        await asyncio.sleep_ms(5)
        waited += 5


def _last(node="n1"):
    mine = [s for s in STATUS if s[0] == node]
    return mine[-1][1:] if mine else None


async def _teardown():
    await runtime.cancel_running()
    STATUS.clear()


def _radio(cfg=CFG, ticks=None, fail=None):
    modem = FakeModem()

    def make():
        if fail:
            raise OSError(fail)
        return modem

    return ts_lora.Radio(make, cfg, ticks), modem


# -- bring-up and receiving ------------------------------------------------------------------------------------------

async def _bring_up_and_receive():
    r, modem = _radio()
    box1 = r.listen("n1")
    box2 = r.listen("n2")
    _eq("first status", STATUS[0], ("n1", "connecting", "starting the SX1262 radio (CS 8)"))
    await _until(lambda: _last() == ("connected", "869.525 MHz, SF9, EU868 869.4-869.65 MHz"))
    modem.hear(b"one", rssi=-88, snr=6)
    modem.hear(b"bad", crc_bad=True)
    modem.hear(b"two", rssi=-24, snr=47)
    p1 = await box1.get()
    p2 = await box1.get()
    _eq("first packet", (p1.data, p1.rssi, p1.snr), (b"one", -88, 1.5))
    _eq("SNR in dB", p2.snr, 11.75)
    q1 = await box2.get()
    _eq("second listener", q1.data, b"one")
    _eq("counts", (r.counts["received"], r.counts["bad_crc"]), (2, 1))
    await _teardown()


def test_bring_up_and_receive():
    asyncio.run(_bring_up_and_receive())


async def _wont_start():
    r, _ = _radio(fail="BUSY stayed high")
    r.attach("n1")
    await _until(lambda: _last() is not None and _last()[0] == "error")
    _eq("error text", _last()[1],
        "the SX1262 radio (CS 8) didn't start (OSError: BUSY stayed high). Check its pins and TCXO voltage in the LoRa config")
    try:
        await r.send(b"x")
        raise AssertionError("send on a failed radio didn't raise")
    except ts_lora.LoraError as e:
        if "didn't start" not in str(e):
            raise AssertionError("send's error doesn't say why: %s" % e)
    await _teardown()


def test_wont_start():
    asyncio.run(_wont_start())


# -- sending --------------------------------------------------------------------------------------------------------

async def _send():
    r, modem = _radio()
    r.attach("n1")
    ms = await r.send(b"hello")
    _eq("airtime", ms, 10)
    _eq("sent", modem.sent, [b"hello"])
    _eq("counted", (r.counts["sent"], r.airtime.used_ms()), (1, 10))
    try:
        await r.send(bytes(256))
        raise AssertionError("a 256-byte packet was accepted")
    except ts_lora.LoraError as e:
        _eq("MTU text", str(e), "a LoRa packet holds at most 255 bytes; this one is 256")
    await _teardown()


def test_send():
    asyncio.run(_send())


async def _budget():
    ticks = FakeTicks()
    cfg = dict(CFG)
    cfg["dutyPermille"] = 1  # 0.1%: 3600 ms an hour
    r, modem = _radio(cfg, ticks)
    r.attach("n1")
    for _ in range(7):
        await r.send(bytes(250))  # 500 ms each
    _eq("used", r.airtime.used_ms(), 3500)
    try:
        await r.send(bytes(250))
        raise AssertionError("the eighth send passed the duty cycle")
    except ts_lora.BudgetError as e:
        _eq("budget text", str(e),
            "not sent: 500 ms more airtime would pass the 0.1% duty cycle (3 of 3 s used in the last hour). Room again in about 3600 s")
    _eq("refusal counted, nothing sent", (r.counts["over_budget"], len(modem.sent)), (1, 7))
    await r.send(bytes(50))  # 100 ms still fits
    ticks.ms = 61 * 60000  # an hour and a minute later: all of it has aged out
    _eq("aged out", r.airtime.used_ms(), 0)
    await r.send(bytes(250))
    await _teardown()


def test_budget():
    asyncio.run(_budget())


def test_airtime_buckets():
    ticks = FakeTicks()
    a = ts_lora.Airtime(1000, ticks)
    a.add(400)
    ticks.ms = 30 * 60000
    a.add(500)
    _eq("both in the hour", a.used_ms(), 900)
    _eq("fits", a.wait_s(100), 0)
    _eq("waits for the first minute to age out", a.wait_s(200), 30 * 60)
    ticks.ms = 60 * 60000 + 1
    _eq("first aged out", a.used_ms(), 500)


# -- inbox ----------------------------------------------------------------------------------------------------------

async def _overflow():
    r, modem = _radio()
    box = r.listen("n1")
    await _until(lambda: r.ready.is_set())
    for i in range(ts_lora._INBOX_LIMIT + 2):
        modem.hear(str(i).encode())
    await _until(lambda: r.counts["received"] == ts_lora._INBOX_LIMIT + 2)
    _eq("dropped", r.counts["dropped"], 2)
    _eq("oldest kept is the third", (await box.get()).data, b"2")
    _eq("status says so", _last(), ("error", "packets arrived faster than the flow took them: dropped the oldest"))
    await _teardown()


def test_overflow():
    asyncio.run(_overflow())


def test_factory_refuses_unknown_chip():
    try:
        ts_lora.radio(None, dict(CFG, chip="sx9999"))
        raise AssertionError("an unknown chip was accepted")
    except ValueError as e:
        if "sx1262" not in str(e):
            raise AssertionError("the error doesn't list the known chips: %s" % e)


minitest.run(
    [
        test_bring_up_and_receive,
        test_wont_start,
        test_send,
        test_budget,
        test_airtime_buckets,
        test_overflow,
        test_factory_refuses_unknown_chip,
    ]
)
