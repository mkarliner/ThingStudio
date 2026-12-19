# SPDX-License-Identifier: Apache-2.0
# device-runtime/src/vendor/thingstudio_modem/ts_modem.py
#
# Thingstudio's SIMCom AT modem, a flow dependency (a flow with no modem node never carries it). Written for the
# SIM800L on the LILYGO T-Call (2026-12-18), but for the SIMCom family: the chip is a setting, and what differs
# between chips lives in _CHIPS, so a 4G board (an A7670E T-Call, say) is a new row, not a new library. Mike,
# 2026-12-18: 2G is going (EE from 2029, Vodafone 2030, all UK networks by 2033), so the SIM800L proves the design
# but isn't it.
#
# One modem per UART (runtime.shared('modem', <UART number>)), and the modem owns that UART: it reads and writes it
# itself, so no uart in or uart out node can share it (the editor refuses that at compile time, uart-shared.ts).
# The sms nodes and, later, a cellular network all go through modem().
#
# What it does, in order (_run):
#   1. switches the modem on: power pin high, reset high, power key held low (the T-Call's sequence);
#   2. waits for it to answer AT (a few seconds after power-up), and turns echo off and worded errors on;
#   3. checks the SIM, then turns SMS text mode and new-SMS notices on. A SIM800L refuses both for some seconds
#      after power-up (found on the T-Call, 2026-12-19), so each is retried; then it waits to be registered;
#   4. reads any texts that arrived while it was off, then stays up: it watches registration, and if the modem stops
#      answering it power-cycles it and starts again.
#
# The AT engine (_Engine) is one reader task over the UART and one command at a time under a lock. Lines that
# arrive while a command is waiting are its response, up to OK or an error; lines that are notices (+CMTI for a
# new text, and the rest of _URC) are handled whenever they arrive. AT+CMGS answers with a "> " prompt and no line
# ending, so the reader also watches for that.
#
# Failure lines follow AGENTS.md: what happened, the figure, what to do. Every one goes to the nodes attached to
# the modem as a status, so the editor shows it on the canvas.

import asyncio
import machine
import runtime

# What differs between SIMCom chips. boot_ms: how long after power-up the modem may take to answer AT.
# sms_chars: longest text sent as one SMS in the GSM alphabet.
_CHIPS = {
    "sim800l": {"name": "SIM800L", "boot_ms": 12000, "sms_chars": 160},
}

_URC = (b"+CMTI:", b"RING", b"NORMAL POWER DOWN", b"UNDER-VOLTAGE", b"OVER-VOLTAGE", b"RDY", b"Call Ready",
        b"SMS Ready", b"+CFUN:", b"+CPIN:")
_LINE_MAX = 1024
_INBOX_LIMIT = 20
_WATCH_MS = 30000


class ModemError(Exception):
    pass


def _fields(s):
    """Splits an AT response's comma-separated fields, keeping quoted commas, and drops the quotes."""
    out = []
    cur = ""
    quoted = False
    for c in s:
        if c == '"':
            quoted = not quoted
        elif c == "," and not quoted:
            out.append(cur)
            cur = ""
        else:
            cur += c
    out.append(cur)
    return [f.strip() for f in out]


def check_number(number):
    """A phone number the modem can send to: digits, optionally after a +, 3 to 20 of them."""
    n = str(number).replace(" ", "")
    digits = n[1:] if n.startswith("+") else n
    if not (3 <= len(digits) <= 20) or not all("0" <= c <= "9" for c in digits):
        raise ValueError("%r isn't a phone number: use digits, with + and the country code, e.g. +447700900123" % (number,))
    return n


def check_text(text, limit):
    """Text for one SMS in text mode: printable ASCII and newlines, up to `limit` characters."""
    for c in text:
        o = ord(c)
        if not (32 <= o < 127 or c in "\n\r"):
            raise ValueError("an SMS can't carry %r yet: use plain ASCII letters, digits and punctuation" % (c,))
    if len(text) > limit:
        raise ValueError("an SMS is %d characters at most, and this one is %d. Send it as several" % (limit, len(text)))
    if not text:
        raise ValueError("an SMS can't be empty")
    return text


class UartIO:
    """The modem's transport on the board: the UART, through asyncio streams."""

    def __init__(self, uart):
        self._r = asyncio.StreamReader(uart)
        self._w = asyncio.StreamWriter(uart, {})

    async def read(self):
        return await self._r.read(256)

    async def write(self, data):
        self._w.write(data)
        await self._w.drain()


class _Engine:
    """AT commands over a transport: one reader, one command at a time."""

    def __init__(self, io, on_urc):
        self.io = io
        self.on_urc = on_urc
        self.lock = asyncio.Lock()
        self.lines = None  # the response of the command waiting, or None
        self.final = None
        self.done = asyncio.Event()
        self.prompt = asyncio.Event()

    async def read_loop(self):
        """Reads the UART for as long as the flow runs. A failing read is reported and retried, never the end."""
        while True:
            try:
                await self._read()
            except asyncio.CancelledError:
                raise
            except Exception as e:  # noqa: BLE001 -- the reader must outlive a bad read
                print("ts_modem: reading the UART failed: %r. Retrying in 1 s" % (e,))
                await asyncio.sleep_ms(1000)

    async def _read(self):
        buf = b""
        while True:
            data = await self.io.read()
            if not data:
                await asyncio.sleep_ms(10)
                continue
            buf += data
            while b"\n" in buf:
                line, buf = buf.split(b"\n", 1)
                self._line(line.strip(b"\r").strip())
            if buf.endswith(b"> ") or buf == b">":
                self.prompt.set()
                buf = b""
            if len(buf) > _LINE_MAX:  # noise with no line ending: drop it rather than grow without bound
                buf = b""

    def _line(self, line):
        if not line:
            return
        try:
            line.decode()
        except UnicodeError:
            # Not text: a modem sends noise while it powers up (and at the wrong baud rate). Drop it.
            return
        if line.startswith(b"+CMTI:") or (self.lines is None and line.startswith(_URC)):
            self.on_urc(line)
            return
        if self.lines is None:
            return  # nothing is waiting: an unknown notice
        if line == b"OK" or line == b"ERROR" or line.startswith(b"+CME ERROR") or line.startswith(b"+CMS ERROR"):
            self.final = line
            self.done.set()
            return
        if line.startswith(b"AT"):
            return  # the modem echoing a command back
        self.lines.append(line)

    async def command(self, cmd, timeout_ms=5000, body=None):
        """Sends `cmd` and returns its response lines (text) once the modem says OK. With `body`, waits for the
        modem's "> " prompt, then sends `body` and Ctrl-Z (AT+CMGS). Raises ModemError on an error reply,
        asyncio.TimeoutError when the modem doesn't answer in time."""
        async with self.lock:
            self.lines = []
            self.final = None
            self.done.clear()
            self.prompt.clear()
            try:
                await self.io.write(cmd.encode() + b"\r")
                if body is not None:
                    await asyncio.wait_for_ms(self.prompt.wait(), timeout_ms)
                    await self.io.write(body + b"\x1a")
                await asyncio.wait_for_ms(self.done.wait(), timeout_ms)
                lines = [l.decode() for l in self.lines]
                final = self.final.decode()
            finally:
                self.lines = None
            if final != "OK":
                raise ModemError("%s: %s" % (cmd, final))
            return lines


class _Inbox:
    """One sms node's queue of received texts."""

    def __init__(self, node_id):
        self.node_id = node_id
        self.items = []
        self.event = asyncio.Event()

    def put(self, sms):
        if len(self.items) >= _INBOX_LIMIT:
            self.items.pop(0)
            runtime.report_status(self.node_id, "error", "texts arrived faster than the flow took them: dropped the oldest")
        self.items.append(sms)
        self.event.set()

    async def next(self):
        while not self.items:
            self.event.clear()
            await self.event.wait()
        return self.items.pop(0)


class Modem:
    def __init__(self, io, num, chip, power=None, reset=None, pwrkey=None):
        if chip not in _CHIPS:
            raise ValueError("modem chip %r isn't known. Known: %s" % (chip, ", ".join(sorted(_CHIPS))))
        self.chip = _CHIPS[chip]
        self.where = "%s on UART %d" % (self.chip["name"], num)
        self.at = _Engine(io, self._urc)
        self.power, self.reset, self.pwrkey = power, reset, pwrkey
        self.ready = asyncio.Event()
        self.nodes = []
        self.inboxes = []
        self.pending = []  # SIM storage indexes of texts announced and not read yet
        self.new_text = asyncio.Event()
        self.status = ("connecting", "starting the %s" % self.chip["name"])
        self.started = False

    # -- nodes ------------------------------------------------------------------------------------------------

    def attach(self, node_id):
        if node_id not in self.nodes:
            self.nodes.append(node_id)
        runtime.report_status(node_id, self.status[0], self.status[1])
        self.start()

    def inbox(self, node_id):
        box = _Inbox(node_id)
        self.inboxes.append(box)
        self.attach(node_id)
        return box

    def _set_status(self, state, text):
        if self.status == (state, text):
            return
        self.status = (state, text)
        for n in self.nodes:
            runtime.report_status(n, state, text)

    def start(self):
        if not self.started:
            self.started = True
            runtime.spawn(self.at.read_loop(), self.nodes[0] if self.nodes else None)
            runtime.spawn(self._run(), self.nodes[0] if self.nodes else None)
            runtime.spawn(self._read_texts(), self.nodes[0] if self.nodes else None)

    def stop(self):
        if self.power is not None:
            self.power.value(0)

    # -- sending --------------------------------------------------------------------------------------------------

    async def send_sms(self, number, text, wait_ms=60000):
        number = check_number(number)
        text = check_text(str(text), self.chip["sms_chars"])
        try:
            await asyncio.wait_for_ms(self.ready.wait(), wait_ms)
        except asyncio.TimeoutError:
            raise ModemError("the %s isn't on a network yet (%s), so the text to %s wasn't sent" % (self.where, self.status[1], number))
        lines = await self.at.command('AT+CMGS="%s"' % number, timeout_ms=60000, body=text.replace("\n", "\r").encode())
        for l in lines:
            if l.startswith("+CMGS:"):
                return int(l.split(":", 1)[1])
        return None

    # -- receiving ------------------------------------------------------------------------------------------------

    def _urc(self, line):
        if line.startswith(b"+CMTI:"):
            f = _fields(line.decode()[6:])
            try:
                self.pending.append(int(f[1]))
                self.new_text.set()
            except (IndexError, ValueError):
                print("ts_modem: couldn't read the notice %r" % (line,))
        elif line.startswith(b"UNDER-VOLTAGE") or line.startswith(b"NORMAL POWER DOWN"):
            self.ready.clear()
            self._set_status("error", "the %s powered down (%s): it needs a supply that gives 2 A in bursts" % (self.where, line.decode()))

    def _deliver(self, sms):
        for box in self.inboxes:
            box.put(dict(sms))

    async def _read_one(self, index):
        lines = await self.at.command("AT+CMGR=%d" % index, timeout_ms=10000)
        if lines and lines[0].startswith("+CMGR:"):
            f = _fields(lines[0][6:])
            self._deliver({"from": f[1] if len(f) > 1 else "", "time": f[3] if len(f) > 3 else "", "text": "\n".join(lines[1:])})
        await self.at.command("AT+CMGD=%d" % index, timeout_ms=10000)

    async def _read_texts(self):
        while True:
            await self.new_text.wait()
            self.new_text.clear()
            while self.pending and self.ready.is_set():
                index = self.pending.pop(0)
                try:
                    await self._read_one(index)
                except asyncio.CancelledError:
                    raise
                except Exception as e:  # noqa: BLE001 -- one unreadable text must not stop the next
                    print("ts_modem: couldn't read text %d: %r" % (index, e))

    async def _read_stored(self):
        lines = await self.at.command('AT+CMGL="ALL"', timeout_ms=20000)
        for l in lines:
            if l.startswith("+CMGL:"):
                try:
                    self.pending.append(int(_fields(l[6:])[0]))
                except (IndexError, ValueError):
                    pass
        if self.pending:
            self.new_text.set()

    # -- bring-up and watch ---------------------------------------------------------------------------------------

    async def _power_on(self):
        if self.power is not None:
            self.power.value(1)
        if self.reset is not None:
            self.reset.value(1)
        if self.pwrkey is not None:
            self.pwrkey.value(0)

    async def _power_cycle(self):
        if self.power is not None:
            self.power.value(0)
            await asyncio.sleep_ms(1500)
        await self._power_on()

    async def _answers(self):
        waited = 0
        while waited < self.chip["boot_ms"]:
            try:
                await self.at.command("AT", timeout_ms=500)
                return True
            except (ModemError, asyncio.TimeoutError):
                waited += 500
        return False

    async def _retry(self, cmd, total_ms, timeout_ms=5000):
        """Sends `cmd` until the modem accepts it or `total_ms` has passed, then raises its last error. Right after
        power-up a SIM800L refuses SIM and SMS commands for some seconds (SIM busy, operation not allowed)."""
        waited = 0
        while True:
            try:
                return await self.at.command(cmd, timeout_ms=timeout_ms)
            except ModemError:
                if waited >= total_ms:
                    raise
            await asyncio.sleep_ms(1000)
            waited += 1000

    async def _sim(self):
        try:
            lines = await self._retry("AT+CPIN?", 10000)
        except ModemError as e:
            text = str(e).lower()
            if "not inserted" in text:
                raise ModemError("there's no SIM in the %s, or it isn't seated" % self.where)
            raise ModemError("the %s can't read its SIM (%s)" % (self.where, str(e).split(": ", 1)[-1]))
        state = lines[0].split(":", 1)[1].strip() if lines and ":" in lines[0] else ""
        if state == "READY":
            return
        if state == "SIM PIN":
            raise ModemError("the SIM asks for a PIN. Turn its PIN off in a phone, then put it back")
        raise ModemError("the SIM in the %s is locked (%s)" % (self.where, state))

    async def _registration(self):
        """1 or 5: registered (home, roaming). 2: searching. 3: refused. 0: not searching."""
        lines = await self.at.command("AT+CREG?", timeout_ms=5000)
        for l in lines:
            if l.startswith("+CREG:"):
                return int(_fields(l[6:])[1])
        return 0

    async def _network_text(self):
        op = ""
        sig = ""
        try:
            for l in await self.at.command("AT+COPS?", timeout_ms=10000):
                if l.startswith("+COPS:"):
                    f = _fields(l[6:])
                    op = f[2] if len(f) > 2 else ""
            for l in await self.at.command("AT+CSQ", timeout_ms=5000):
                if l.startswith("+CSQ:"):
                    rssi = int(_fields(l[5:])[0])
                    sig = "no signal" if rssi == 99 else "signal %d/31" % rssi
        except (ModemError, asyncio.TimeoutError, ValueError):
            pass
        return ", ".join(x for x in (op or "registered", sig) if x)

    async def _bring_up(self):
        self._set_status("connecting", "starting the %s" % self.chip["name"])
        await self._power_on()
        if not await self._answers():
            raise ModemError("no reply from the %s after %d s. Check its power and that TX and RX aren't swapped"
                             % (self.where, self.chip["boot_ms"] // 1000))
        for cmd in ("ATE0", "AT+CMEE=2"):
            await self.at.command(cmd)
        await self._sim()
        # SMS commands only once the modem's SMS side has started ("SMS Ready", a few seconds after the SIM).
        try:
            await self._retry("AT+CMGF=1", 20000)
        except ModemError as e:
            raise ModemError("the %s won't accept text messages yet (%s). Is the SIM active?"
                             % (self.where, str(e).split("ERROR: ", 1)[-1]))
        for cmd in ('AT+CSCS="GSM"', "AT+CNMI=2,1,0,0,0"):
            await self.at.command(cmd)
        self._set_status("connecting", "searching for a network")
        waited = 0
        while True:
            reg = await self._registration()
            if reg in (1, 5):
                break
            if reg == 3:
                raise ModemError("the network refused the SIM. Is it active, and on a network with 2G (not Three)?")
            if waited >= 120000:
                raise ModemError("no network after %d s: %s" % (waited // 1000,
                                 "the modem has stopped searching" if reg == 0 else "check the antenna and the coverage"))
            await asyncio.sleep_ms(2000)
            waited += 2000
        self.ready.set()
        self._set_status("connected", await self._network_text())
        await self._read_stored()

    async def _run(self):
        backoff = 10000
        while True:
            try:
                await self._bring_up()
                backoff = 10000
                misses = 0
                while True:
                    await asyncio.sleep_ms(_WATCH_MS)
                    try:
                        reg = await self._registration()
                        misses = 0
                    except asyncio.TimeoutError:
                        misses += 1
                        if misses >= 3:
                            raise ModemError("the %s stopped answering" % self.where)
                        continue
                    if reg in (1, 5):
                        if not self.ready.is_set():
                            self.ready.set()
                            self._set_status("connected", await self._network_text())
                    else:
                        self.ready.clear()
                        self._set_status("connecting", "lost the network, searching")
            except asyncio.CancelledError:
                raise  # a redeploy stopping the modem is not a fault
            except (ModemError, asyncio.TimeoutError) as e:
                self.ready.clear()
                text = str(e) or "the %s stopped answering" % self.where
                end = " " if text[-1:] in ".?!" else ". "
                self._set_status("error", "%s%sTrying again in %d s" % (text, end, backoff // 1000))
                await asyncio.sleep_ms(backoff)
                backoff = min(backoff * 2, 300000)
                await self._power_cycle()
            except Exception as e:  # noqa: BLE001 -- anything else must not end the modem: report it and start again
                self.ready.clear()
                print("ts_modem: %s stopped: %r" % (self.where, e))
                self._set_status("error", "the %s stopped: %s %s. Trying again in %d s"
                                 % (self.where, type(e).__name__, e, backoff // 1000))
                await asyncio.sleep_ms(backoff)
                backoff = min(backoff * 2, 300000)
                await self._power_cycle()


def _pin(num):
    if num is None or num == "":
        return None
    n = int(num)
    return runtime.shared("pin", n, ("out", "none"), lambda: machine.Pin(n, machine.Pin.OUT))


def modem(num, uart, cfg):
    """The flow's one modem on UART `num`, built on first use. `uart` is the shared machine.UART; `cfg` the modem
    config's properties (chip and the power, reset and power-key pins)."""
    chip = str(cfg.get("chip") or "sim800l")
    sig = (chip, cfg.get("powerPin"), cfg.get("resetPin"), cfg.get("pwrkeyPin"))

    def make():
        m = Modem(UartIO(uart), num, chip, _pin(cfg.get("powerPin")), _pin(cfg.get("resetPin")), _pin(cfg.get("pwrkeyPin")))
        runtime.register_cleanup("modem-%d" % num, m.stop)
        return m

    return runtime.shared("modem", num, sig, make)
