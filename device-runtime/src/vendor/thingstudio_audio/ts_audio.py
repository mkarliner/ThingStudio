# SPDX-License-Identifier: Apache-2.0
# device-runtime/src/vendor/thingstudio_audio/ts_audio.py
#
# ThingStudio's speaker over I2S, and the synth that plays notes on it (2026-12-25; Freenove ESP32-S3 4.0" first).
#
# Speaker: one per I2S number (runtime.shared('speaker', n)), from the flow's speaker config. The chip between the
# I2S pins and the loudspeaker is a row in _CHIPS: "none" for an amplifier that needs no set-up (a MAX98357A), or a
# codec set up over I2C (ES8311). Another codec is another row. The amplifier's enable pin goes on last and off first,
# so neither end pops.
#
# The codec is clocked from the bit clock: MicroPython's ESP32 port has no master clock output. That, and the
# ES8311's divider table, is why the rate is 22050 Hz at 16 bits.
#
# Synth: one note at a time, the newest held. Python is too slow to compute samples as they play, so a note is one
# short buffer holding a whole number of cycles, computed when it starts and written over and over. The buffer length
# is chosen for the best tuning (within about 3 cents). Ramps of 6 ms at each end stop clicks.
#
# Timing: the I2S buffer is kept full, with silence between notes, so every note is late by the same buffer_ms and a
# tune keeps its rhythm. After a second of silence the writing stops, and the next note fills the buffer first.
#
# ES8311 register values: Espressif's es8311 component (Apache-2.0), see README.md.

import array
import asyncio
import math
import time

import machine
import runtime
import ts_midi
import uctypes

RATE = 22050
_LOOP = 512  # samples in a note's buffer, unless one cycle is longer
_CHUNK = 256  # samples per write: how soon a change is noticed (12 ms)
_RAMP = 128
_AMP_MAX = 32767


class SpeakerError(Exception):
    pass


async def _es8311(i2c, addr, where):
    def put(reg, value):
        i2c.writeto_mem(addr, reg, bytes((value,)))

    def get(reg):
        return i2c.readfrom_mem(addr, reg, 1)[0]

    if (get(0xFD), get(0xFE)) != (0x83, 0x11):
        raise SpeakerError("the chip at %s isn't an ES8311" % where)
    put(0x00, 0x1F)  # reset, then power on
    await asyncio.sleep_ms(20)
    put(0x00, 0x00)
    put(0x00, 0x80)
    put(0x01, 0xBF)  # all clocks on, the master clock taken from the bit clock
    put(0x06, get(0x06) & 0xDF)
    # Dividers for a 705600 Hz bit clock (22050 Hz, 16 bits, 2 slots).
    put(0x02, (get(0x02) & 0x07) | 0x18)
    put(0x03, 0x10)
    put(0x04, 0x10)
    put(0x05, 0x00)
    put(0x06, (get(0x06) & 0xE0) | 0x03)
    put(0x07, get(0x07) & 0xC0)
    put(0x08, 0xFF)
    put(0x00, get(0x00) & 0xBF)  # the board drives the I2S clocks
    put(0x09, 0x0C)  # 16-bit I2S in and out
    put(0x0A, 0x0C)
    put(0x0D, 0x01)  # analog power, DAC and output driver on
    put(0x0E, 0x02)
    put(0x12, 0x00)
    put(0x13, 0x10)
    put(0x1C, 0x6A)
    put(0x37, 0x08)
    put(0x32, 0xBF)  # 0 dB: the volume is applied to the samples, so it works the same on every chip


# name: for messages. addr: its I2C address, or None for a chip with nothing to set up. setup: the coroutine.
_CHIPS = {
    "none": {"name": "I2S amplifier", "addr": None, "setup": None},
    "es8311": {"name": "ES8311", "addr": 0x18, "setup": _es8311},
}


def _out(pin, value):
    return runtime.shared("pin", pin, ("out", "none"), lambda: machine.Pin(pin, machine.Pin.OUT, value=value))


class Speaker:
    def __init__(self, cfg, i2c_cfg):
        self.cfg = cfg
        self.i2c_cfg = i2c_cfg
        self.chip = _CHIPS[cfg["chip"]]
        self.gain = (cfg["volume"] / 100) ** 2  # squared, so half the setting sounds about half as loud
        self.ibuf = max(2, (cfg["bufferMs"] * RATE + 255999) // 256000) * 512  # whole 256-sample DMA buffers
        self.ready = False
        self._on = cfg["enableLevel"] != "low"
        self._enable = None if cfg["enable"] is None else _out(cfg["enable"], not self._on)
        self._i2s = None
        self._w = None
        self._quiet = memoryview(bytearray(_CHUNK * 2))

    def _open(self):
        c = self.cfg
        try:
            I2S = machine.I2S
        except AttributeError:
            raise SpeakerError("this board's MicroPython has no I2S. Use firmware that has it")
        try:
            self._i2s = runtime.shared(
                "i2s", c["bus"], (c["bclk"], c["ws"], c["dout"], RATE),
                lambda: I2S(c["bus"], sck=machine.Pin(c["bclk"]), ws=machine.Pin(c["ws"]), sd=machine.Pin(c["dout"]),
                            mode=I2S.TX, bits=16, format=I2S.MONO, rate=RATE, ibuf=self.ibuf))
        except (OSError, ValueError) as e:
            raise SpeakerError("I2S %d didn't start (%s). Check its number and pins" % (c["bus"], e))
        self._w = asyncio.StreamWriter(self._i2s, {})

    async def start(self):
        """Sets the hardware up. Raises SpeakerError saying what's wrong."""
        if self.ready:
            return
        if self._w is None:
            self._open()
        if self.chip["setup"]:
            b = self.i2c_cfg
            where = "0x%02x on I2C bus %d" % (self.chip["addr"], b["bus"])
            try:
                i2c = runtime.shared("i2c", b["bus"], (b["scl"], b["sda"], b["freq"]),
                                     lambda: machine.I2C(b["bus"], scl=machine.Pin(b["scl"]), sda=machine.Pin(b["sda"]), freq=b["freq"]))
                await self.chip["setup"](i2c, self.chip["addr"], where)
            except OSError:
                raise SpeakerError("no reply from %s at %s" % (self.chip["name"], where))
            except ValueError as e:  # the bus: a bad number or pin, or another node set it up differently
                raise SpeakerError("I2C bus %d: %s" % (b["bus"], e))
        if self._enable:
            self._enable.value(self._on)
        self.ready = True

    async def write(self, mv):
        # Setting out_buf rather than calling write() saves a copy per call (as MicroPython's I2S examples do).
        self._w.out_buf = mv
        await self._w.drain()

    async def silence(self, samples):
        while samples > 0:
            await self.write(self._quiet)
            samples -= _CHUNK

    def stop(self):
        self.ready = False
        if self._enable:
            self._enable.value(not self._on)
        if self._i2s:
            self._i2s.deinit()


def speaker(cfg, i2c_cfg):
    """The flow's speaker for this config, built on first use."""
    num = cfg["bus"]

    def make():
        s = Speaker(cfg, i2c_cfg)
        runtime.register_cleanup("speaker-%d" % num, s.stop)
        return s

    return runtime.shared("speaker", num, tuple(sorted((k, str(v)) for k, v in cfg.items())), make)


# Each waveform as (harmonic, level) pairs, odd harmonics only (_make_tables relies on it). A note uses only the harmonics that fit below half the rate.
WAVES = {
    "sine": ((1, 1.0),),
    "triangle": ((1, 1.0), (3, -1 / 9), (5, 1 / 25), (7, -1 / 49)),
    "square": ((1, 1.0), (3, 1 / 3), (5, 1 / 5), (7, 1 / 7), (9, 1 / 9)),
}


def frequency(note):
    return 440 * 2 ** ((note - 69) / 12)


def fit(freq):
    """(samples, cycles): the buffer of about _LOOP samples that holds whole cycles closest to `freq`."""
    period = RATE / freq
    best = None
    k = max(1, math.ceil(_LOOP / 2 / period))
    while best is None or k * period <= _LOOP:
        n = round(k * period)
        err = abs(n - k * period) / k
        if best is None or err < best[0]:
            best = (err, n, k)
        k += 1
    return best[1], best[2]


def _bytes(arr, samples):
    return memoryview(uctypes.bytearray_at(uctypes.addressof(arr), samples * 2))


class Synth:
    def __init__(self, spk, node_id, wave="triangle", channel=0, max_ms=0):
        self.spk = spk
        self.node_id = node_id
        self.wave = WAVES[wave]
        self.notes = ts_midi.Notes(channel, max_ms)
        self._tables = []  # by number of harmonics, less one
        self._loop = array.array("h", bytes(_LOOP * 2))
        self._ramp = array.array("h", bytes(_RAMP * 2))
        self._n = 0
        self._wake = asyncio.Event()
        self._last = None
        runtime.spawn(self._run(), node_id)

    def play(self, payload):
        """Takes one payload of MIDI. Raises ValueError if it can't be played."""
        self.notes.feed(payload, time.ticks_ms())
        self._wake.set()

    def _status(self, state, text):
        if self._last != (state, text):
            self._last = (state, text)
            runtime.report_status(self.node_id, state, text)

    async def _start(self):
        try:
            await self.spk.start()
        except SpeakerError as e:
            self._status("error", str(e))
            return False
        self._status("connected", self.spk.chip["name"])
        return True

    async def _run(self):
        await self._make_tables()
        await self._start()
        while True:
            await self._wake.wait()
            self._wake.clear()
            if not self._top():
                continue
            # A speaker that didn't start is tried again on the next note, and that note is let go if it still won't.
            if not self.spk.ready and not await self._start():
                self.notes.clear()
                continue
            await self.spk.silence(self.spk.ibuf // 2)
            await self._sound()

    def _top(self):
        return self.notes.top(time.ticks_ms(), time.ticks_diff)

    async def _sound(self):
        """Plays until there has been a second of silence."""
        spk = self.spk
        now = None
        mv = None
        pos = 0
        quiet = 0
        while quiet < RATE:
            want = self._top()
            if want is not now:
                if now:
                    self._fade(pos, False)
                    await spk.write(_bytes(self._ramp, _RAMP))
                now = want
                if now:
                    self._build(now[1], now[2])
                    mv = _bytes(self._loop, self._n)
                    self._fade(0, True)
                    await spk.write(_bytes(self._ramp, _RAMP))
                    pos = _RAMP % self._n
                quiet = 0
            elif now:
                end = min(pos + _CHUNK, self._n)
                await spk.write(mv[pos * 2:end * 2])
                pos = end % self._n
            else:
                await spk.silence(_CHUNK)
                quiet += _CHUNK

    async def _make_tables(self):
        """One cycle of the waveform, 1024 samples, for each number of harmonics a note may have room for.

        All of them before the first note, a little at a time, because it's the one slow sum here: done in one go it
        would hold the board up for about 0.1 s. The harmonics are all odd, so a quarter of the cycle gives the rest."""
        quarter = [0.0] * 257
        for h, level in self.wave:
            for i in range(257):
                quarter[i] += level * math.sin(2 * math.pi * h * i / 1024)
                if i & 63 == 63:
                    await asyncio.sleep_ms(0)
            scale = _AMP_MAX / max(quarter)
            t = array.array("h", bytes(2048))
            for i in range(257):
                v = int(quarter[i] * scale)
                t[i] = t[512 - i] = v
                t[512 + i] = t[-i] = -v
            self._tables.append(t)
            await asyncio.sleep_ms(0)

    def _table(self, freq):
        """The table with the harmonics that fit under half the rate."""
        fits = sum([1 for h, _ in self.wave if h * freq < RATE / 2])
        return self._tables[max(fits, 1) - 1]

    def _build(self, note, velocity):
        freq = frequency(note)
        n, k = fit(freq)
        if n > len(self._loop):
            self._loop = array.array("h", bytes(n * 2))
        loop = self._loop
        table = self._table(freq)
        amp = int(_AMP_MAX * self.spk.gain * (velocity / 127) ** 2)
        step = (k << 24) // n
        p = 0
        for i in range(n):
            loop[i] = table[p >> 14] * amp >> 15
            p = (p + step) & 0xFFFFFF
        self._n = n

    def _fade(self, pos, up):
        loop = self._loop
        ramp = self._ramp
        n = self._n
        for i in range(_RAMP):
            ramp[i] = loop[pos] * (i if up else _RAMP - 1 - i) >> 7
            pos += 1
            if pos == n:
                pos = 0
