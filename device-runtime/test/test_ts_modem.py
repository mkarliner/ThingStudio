# SPDX-License-Identifier: Apache-2.0
# device-runtime/test/test_ts_modem.py
#
# ts_modem (src/vendor/thingstudio_modem/ts_modem.py) under the real MicroPython unix port, against a scripted fake
# SIMCom modem (FakeModem below) in place of the UART: bring-up to "connected", the SIM and network failures it must
# name, sending a text through the "> " prompt, receiving one from a +CMTI notice, and the number and text checks.
# The power pins are fakes too; machine.Pin isn't touched.
#
# Not here: the board itself. test-flows/tcall-sim800l-at.flow.json (and the sms test flow) cover the real modem.
#
# Each test tears down inside its own event loop (runtime.cancel_running()), not with a second asyncio.run() before
# it: see test_ts_ha.py's header for the MicroPython 1.29.0 unix-port segfault that avoids.
#
#   cd device-runtime/test && micropython test_ts_modem.py

import sys

import minitest

minitest.add_src_to_path()

_HERE = __file__.rsplit("/", 1)[0] if "/" in __file__ else "."
_VENDOR = _HERE + "/../src/vendor/thingstudio_modem"
if _VENDOR not in sys.path:
    sys.path.insert(0, _VENDOR)

import asyncio  # noqa: E402

import runtime  # noqa: E402
import ts_modem  # noqa: E402

# Short waits, so a test that expects a failure doesn't sit out the real boot time.
ts_modem._CHIPS["test"] = {"name": "SIM800L", "boot_ms": 1500, "sms_chars": 160}

STATUS = []


def _on_status(node, state, text):
    STATUS.append((node, state, text))


runtime.on_node_status = _on_status


class FakePin:
    def __init__(self):
        self.values = []

    def value(self, v):
        self.values.append(v)


class FakeModem:
    """A SIMCom modem in text mode. `replies` maps a command to the lines it answers with (without OK), or to a
    final error line; `creg` is the registration states AT+CREG? reports in turn (the last one repeats)."""

    def __init__(self, answers=True, cpin="READY", creg=(1,), stored=(), noise=False, fail_once=None, sms_late=0, sim_busy=0):
        self.answers = answers
        self.noise = noise  # send bytes that aren't text first, as a SIM800L does while it powers up
        self.fail_once = fail_once  # a command whose first write raises, as an unexpected fault
        self.sms_late = sms_late  # AT+CMGF=1 refused this many times, as before a SIM800L's "SMS Ready"
        self.sim_busy = sim_busy  # AT+CPIN? answers "SIM busy" this many times
        self.cpin = cpin
        self.creg = list(creg)
        self.stored = dict(stored)  # index -> (from, text)
        self.out = []  # bytes waiting to be read by the modem's reader
        self.event = asyncio.Event()
        self.commands = []
        self.sent = []  # (number, body) for each AT+CMGS
        self._cmgs = None

    def say(self, *lines):
        for l in lines:
            self.out.append(l.encode() + b"\r\n")
        self.event.set()

    async def read(self):
        while not self.out:
            self.event.clear()
            await self.event.wait()
        return self.out.pop(0)

    async def write(self, data):
        if self._cmgs is not None:
            body = data[:-1] if data.endswith(b"\x1a") else data
            self.sent.append((self._cmgs, body.decode()))
            self._cmgs = None
            self.say("+CMGS: 12", "OK")
            return
        cmd = data.decode().strip()
        self.commands.append(cmd)
        if self.noise:
            self.noise = False
            self.out.append(b"\xff\xfe\x00\x80\r\n")
            self.event.set()
        if cmd == self.fail_once:
            self.fail_once = None
            raise RuntimeError("the fake modem's UART broke")
        if not self.answers:
            return
        if cmd.startswith('AT+CMGS="'):
            self._cmgs = cmd[9:-1]
            self.out.append(b"\r\n> ")
            self.event.set()
            return
        if cmd == "AT+CMGF=1" and self.sms_late:
            self.sms_late -= 1
            self.say("+CME ERROR: operation not allowed")
            return
        if cmd == "AT+CPIN?" and self.sim_busy:
            self.sim_busy -= 1
            self.say("+CME ERROR: SIM busy")
            return
        if cmd == "AT+CPIN?":
            if self.cpin == "NOT INSERTED":
                self.say("+CME ERROR: SIM not inserted")
            else:
                self.say("+CPIN: %s" % self.cpin, "OK")
            return
        if cmd == "AT+CREG?":
            state = self.creg.pop(0) if len(self.creg) > 1 else self.creg[0]
            self.say("+CREG: 0,%d" % state, "OK")
            return
        if cmd == "AT+COPS?":
            self.say('+COPS: 0,0,"EE"', "OK")
            return
        if cmd == "AT+CSQ":
            self.say("+CSQ: 18,0", "OK")
            return
        if cmd == 'AT+CMGL="ALL"':
            self.say(*['+CMGL: %d,"REC UNREAD","%s","","24/12/19,11:00:00+00"' % (i, f) for i, (f, _t) in self.stored.items()])
            self.say("OK")
            return
        if cmd.startswith("AT+CMGR="):
            i = int(cmd[8:])
            f, t = self.stored[i]
            self.say('+CMGR: "REC UNREAD","%s","","24/12/19,11:05:00+00"' % f, *t.split("\n"))
            self.say("OK")
            return
        if cmd.startswith("AT+CMGD="):
            self.stored.pop(int(cmd[8:]), None)
        self.say("OK")


def _eq(what, got, want):
    if got != want:
        raise AssertionError("%s: got %r, want %r" % (what, got, want))


def _modem(fake, chip="test"):
    pins = (FakePin(), FakePin(), FakePin())
    return ts_modem.Modem(fake, 1, chip, *pins), pins


async def _until(pred, ms=5000):
    waited = 0
    while not pred():
        if waited >= ms:
            raise AssertionError("timed out; last status %r" % (STATUS[-1:],))
        await asyncio.sleep_ms(10)
        waited += 10


def _last(node="n1"):
    mine = [s for s in STATUS if s[0] == node]
    return mine[-1][1:] if mine else None


async def _teardown():
    await runtime.cancel_running()
    STATUS.clear()


# -- bring-up ------------------------------------------------------------------------------------------------------

async def _bring_up():
    fake = FakeModem(creg=(2, 2, 1))
    m, (power, reset, pwrkey) = _modem(fake)
    m.attach("n1")
    _eq("first status", _last(), ("connecting", "starting the SIM800L"))
    await _until(lambda: m.ready.is_set(), 10000)
    await _until(lambda: _last() == ("connected", "EE, signal 18/31"))
    _eq("power sequence", (power.values[0], reset.values[0], pwrkey.values[0]), (1, 1, 0))
    for cmd in ("ATE0", "AT+CMEE=2", "AT+CMGF=1", 'AT+CSCS="GSM"', "AT+CNMI=2,1,0,0,0"):
        if cmd not in fake.commands:
            raise AssertionError("bring-up didn't send %s: %r" % (cmd, fake.commands))
    if ("n1", "connecting", "searching for a network") not in STATUS:
        raise AssertionError("no 'searching' status while unregistered: %r" % (STATUS,))
    await _teardown()


def test_bring_up():
    asyncio.run(_bring_up())


async def _no_sim():
    m, _ = _modem(FakeModem(cpin="NOT INSERTED"))
    m.attach("n1")
    await _until(lambda: (_last() or ("",))[0] == "error", 15000)  # the SIM check retries for 10 s first
    st = _last()[1]
    if "there's no SIM in the SIM800L on UART 1" not in st or "Trying again in 10 s" not in st:
        raise AssertionError(st)
    await _teardown()


def test_no_sim():
    asyncio.run(_no_sim())


async def _sim_pin():
    m, _ = _modem(FakeModem(cpin="SIM PIN"))
    m.attach("n1")
    await _until(lambda: (_last() or ("",))[0] == "error")
    if "the SIM asks for a PIN" not in _last()[1]:
        raise AssertionError(_last())
    await _teardown()


def test_sim_pin():
    asyncio.run(_sim_pin())


async def _refused():
    m, _ = _modem(FakeModem(creg=(3,)))
    m.attach("n1")
    await _until(lambda: (_last() or ("",))[0] == "error")
    if "the network refused the SIM" not in _last()[1] or "?." in _last()[1]:
        raise AssertionError(_last())
    if m.ready.is_set():
        raise AssertionError("ready after a refusal")
    await _teardown()


def test_refused():
    asyncio.run(_refused())


async def _no_reply():
    m, _ = _modem(FakeModem(answers=False))
    m.attach("n1")
    await _until(lambda: (_last() or ("",))[0] == "error", 5000)
    if "no reply from the SIM800L on UART 1 after 1 s" not in _last()[1]:
        raise AssertionError(_last())
    await _teardown()


def test_no_reply():
    asyncio.run(_no_reply())


async def _slow_sim():
    fake = FakeModem(sim_busy=2, sms_late=3)
    m, _ = _modem(fake)
    m.attach("n1")
    await _until(lambda: m.ready.is_set(), 15000)
    if fake.commands.index("AT+CMGF=1") < fake.commands.index("AT+CPIN?"):
        raise AssertionError("SMS text mode asked for before the SIM was checked: %r" % (fake.commands,))
    await _teardown()


def test_slow_sim():
    """A busy SIM and an SMS side that isn't ready yet are waited for (T-Call, 2026-12-19)."""
    asyncio.run(_slow_sim())


async def _sms_never_ready():
    m, _ = _modem(FakeModem(sms_late=99))
    m.attach("n1")
    await _until(lambda: (_last() or ("",))[0] == "error", 30000)
    if "won't accept text messages yet (operation not allowed). Is the SIM active?" not in _last()[1]:
        raise AssertionError(_last())
    await _teardown()


def test_sms_never_ready():
    asyncio.run(_sms_never_ready())


async def _noise():
    m, _ = _modem(FakeModem(noise=True))
    m.attach("n1")
    await _until(lambda: m.ready.is_set(), 10000)
    await _teardown()


def test_noise():
    """Bytes that aren't text (a SIM800L powering up) are dropped, not an error (T-Call, 2026-12-19)."""
    asyncio.run(_noise())


async def _unexpected_fault():
    m, _ = _modem(FakeModem(fail_once="ATE0"))
    m.attach("n1")
    await _until(lambda: (_last() or ("",))[0] == "error")
    st = _last()[1]
    if "the SIM800L on UART 1 stopped: RuntimeError" not in st or "Trying again in 10 s" not in st:
        raise AssertionError(st)
    if not m.started:
        raise AssertionError("modem not started")
    await _teardown()


def test_unexpected_fault():
    """Any other fault is reported as the status and retried, never the end of the modem."""
    asyncio.run(_unexpected_fault())


# -- texts ---------------------------------------------------------------------------------------------------------

async def _send():
    fake = FakeModem()
    m, _ = _modem(fake)
    m.attach("n1")
    ref = await m.send_sms("+44 7700 900123", "hello\nworld", wait_ms=10000)
    _eq("message reference", ref, 12)
    _eq("sent", fake.sent, [("+447700900123", "hello\rworld")])
    await _teardown()


def test_send():
    asyncio.run(_send())


async def _send_before_network():
    m, _ = _modem(FakeModem(creg=(2,)))
    m.attach("n1")
    try:
        await m.send_sms("+447700900123", "hi", wait_ms=300)
    except ts_modem.ModemError as e:
        if "isn't on a network yet" not in str(e):
            raise
    else:
        raise AssertionError("sent with no network")
    await _teardown()


def test_send_before_network():
    asyncio.run(_send_before_network())


async def _receive():
    fake = FakeModem(stored={1: ("+447700900001", "while you were off")})
    m, _ = _modem(fake)
    box = m.inbox("n1")
    first = await asyncio.wait_for_ms(box.next(), 10000)
    _eq("stored text", (first["from"], first["text"]), ("+447700900001", "while you were off"))
    fake.stored[3] = ("+447700900002", "two\nlines")
    fake.say('+CMTI: "SM",3')
    second = await asyncio.wait_for_ms(box.next(), 5000)
    _eq("new text", (second["from"], second["text"], second["time"]), ("+447700900002", "two\nlines", "24/12/19,11:05:00+00"))
    await _until(lambda: "AT+CMGD=3" in fake.commands)
    _eq("deleted from the SIM", fake.stored, {})
    await _teardown()


def test_receive():
    asyncio.run(_receive())


def test_checks():
    _eq("number", ts_modem.check_number("+44 7700 900123"), "+447700900123")
    for bad in ("", "12", "+44-7700", "07700 900123x"):
        try:
            ts_modem.check_number(bad)
        except ValueError:
            continue
        raise AssertionError("accepted %r" % (bad,))
    ts_modem.check_text("x" * 160, 160)
    for bad, why in (("x" * 161, "160 characters at most"), ("café", "can't carry"), ("", "can't be empty")):
        try:
            ts_modem.check_text(bad, 160)
        except ValueError as e:
            if why not in str(e):
                raise AssertionError("%r: %s" % (bad, e))
            continue
        raise AssertionError("accepted %r" % (bad,))
    _eq("fields", ts_modem._fields(' "REC UNREAD","+44,1","","24/12/19,11:05:00+00"'), ["REC UNREAD", "+44,1", "", "24/12/19,11:05:00+00"])


minitest.run(
    [
        test_bring_up,
        test_no_sim,
        test_sim_pin,
        test_refused,
        test_no_reply,
        test_noise,
        test_slow_sim,
        test_sms_never_ready,
        test_unexpected_fault,
        test_send,
        test_send_before_network,
        test_receive,
        test_checks,
    ]
)
