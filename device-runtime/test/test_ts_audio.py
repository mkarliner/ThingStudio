# SPDX-License-Identifier: Apache-2.0
# device-runtime/test/test_ts_audio.py
#
# ts_midi and ts_audio (src/vendor/thingstudio_audio/) under the real MicroPython unix port: MIDI parsing, tuning,
# and the synth's samples captured from a fake I2S, with a fake ES8311 on a fake I2C bus. Not here: whether the codec
# really makes a sound; test-flows/synth-freenove-s3-4in.flow.json covers that on the board.
#
#   cd device-runtime/test && micropython test_ts_audio.py

import sys

import minitest

minitest.add_src_to_path()

_HERE = __file__.rsplit("/", 1)[0] if "/" in __file__ else "."
sys.path.insert(0, _HERE + "/../src/vendor/thingstudio_audio")


class FakePin:
    OUT = 1
    made = {}

    def __init__(self, n, mode=None, value=None):
        self.n = n
        self.log = [value]
        FakePin.made[n] = self

    def value(self, v):
        self.log.append(v)


class FakeI2C:
    present = True
    ident = (0x83, 0x11)

    def __init__(self, bus, scl=None, sda=None, freq=0):
        self.regs = {0xFD: FakeI2C.ident[0], 0xFE: FakeI2C.ident[1]}
        FakeI2C.last = self

    def writeto_mem(self, addr, reg, data):
        if not FakeI2C.present or addr != 0x18:
            raise OSError(19)
        self.regs[reg] = data[0]

    def readfrom_mem(self, addr, reg, n):
        if not FakeI2C.present or addr != 0x18:
            raise OSError(19)
        return bytes((self.regs.get(reg, 0),))


class FakeI2S:
    TX = 1
    MONO = 0

    def __init__(self, bus, **kw):
        self.kw = kw
        self.open = True
        FakeI2S.last = self

    def deinit(self):
        self.open = False


class FakeMachine:
    Pin = FakePin
    I2C = FakeI2C
    I2S = FakeI2S


sys.modules["machine"] = FakeMachine

import asyncio  # noqa: E402
import struct  # noqa: E402

import runtime  # noqa: E402
import ts_audio  # noqa: E402
import ts_midi  # noqa: E402

STATUS = []
runtime.on_node_status = lambda node, state, text: STATUS.append((state, text))


class FakeWriter:
    """Collects the samples, and yields for a moment as a full I2S buffer would."""

    def __init__(self, i2s, extra):
        self.out_buf = b""
        self.data = bytearray()
        FakeWriter.last = self

    async def drain(self):
        self.data.extend(self.out_buf)
        await asyncio.sleep_ms(1)


asyncio.StreamWriter = FakeWriter


def cfg(**kw):
    c = {"chip": "es8311", "bus": 0, "bclk": 5, "ws": 7, "dout": 8, "enable": 1, "enableLevel": "low", "volume": 100, "bufferMs": 60}
    c.update(kw)
    return c


I2C = {"bus": 0, "scl": 15, "sda": 16, "freq": 400000}


def held(notes):
    return [h[:3] for h in notes.held]


def raises(fn):
    try:
        fn()
    except ValueError as e:
        return str(e)
    raise AssertionError("no ValueError")


def test_midi_forms():
    for payload in (b"\x90\x3c\x64", [0x90, 60, 100], "90 3C 64", "0x90,0x3c,0x64"):
        n = ts_midi.Notes()
        n.feed(payload, 0)
        assert held(n) == [(1, 60, 100)], payload


def test_midi_note_off_and_order():
    n = ts_midi.Notes()
    n.feed([0x90, 60, 100, 0x90, 64, 90], 0)
    assert n.top(0, lambda a, b: a - b)[1] == 64
    n.feed([0x90, 64, 0], 0)  # velocity 0
    assert held(n) == [(1, 60, 100)]
    n.feed("80 3C 40", 0)
    assert held(n) == []


def test_midi_all_notes_off_is_per_channel():
    n = ts_midi.Notes()
    n.feed([0x90, 60, 1, 0x91, 62, 1, 0xB0, 123, 0], 0)
    assert held(n) == [(2, 62, 1)]


def test_midi_channel_filter():
    n = ts_midi.Notes(channel=2)
    n.feed([0x90, 60, 1, 0x91, 62, 1], 0)
    assert held(n) == [(2, 62, 1)]


def test_midi_stream_split_running_status_and_noise():
    n = ts_midi.Notes()
    for part in (b"\x05\x90", b"\x3c\xf8", b"\x64\x40\x65", b"\xf0\x01\x02\xf7", b"\x3e\x01", b"\xc0\x05\xe0\x00\x40"):
        n.feed(part, 0)
    assert held(n) == [(1, 60, 100), (1, 64, 101)], held(n)


def test_midi_refuses_what_it_cannot_read():
    n = ts_midi.Notes()
    n.feed([0x90, 60, 100], 0)
    for bad in ([0x90, 60], [60, 100], [0x90, 62, 100, 5], [0x90, 62, 100, 0x80], [], "", "90", "90 3C 640", "hello", "903C64", "-1", [0x90, 300, 1], [0x90, 1.5, 1], 60, None, True):
        assert raises(lambda: n.feed(bad, 0)), bad
    assert held(n) == [(1, 60, 100)]
    n.feed([0xC0, 5], 0)  # whole, but nothing to do


def test_midi_longest_note():
    n = ts_midi.Notes(max_ms=100)
    n.feed([0x90, 60, 1], 0)
    n.feed([0x90, 62, 1], 60)
    d = lambda a, b: a - b
    assert n.top(99, d)[1] == 62
    n.top(100, d)
    assert held(n) == [(1, 62, 1)]
    assert n.top(160, d) is None


def test_tuning():
    import math
    worst = 0
    for note in range(21, 109):
        f = ts_audio.frequency(note)
        n, k = ts_audio.fit(f)
        assert n <= 1024
        worst = max(worst, abs(1200 * math.log(ts_audio.RATE * k / n / f) / math.log(2)))
    assert worst < 4, worst


def _run(coro):
    STATUS.clear()
    FakePin.made.clear()
    FakeI2C.present = True
    FakeI2C.ident = (0x83, 0x11)

    async def go():
        try:
            await coro()
        finally:
            await runtime.cancel_running()
    asyncio.run(go())


def _samples():
    d = FakeWriter.last.data
    return struct.unpack("<%dh" % (len(d) // 2), d)


def _steepest(x):
    return max(abs(x[i] - x[i - 1]) for i in range(1, len(x)))


def test_plays_a_note_in_tune_then_silence():
    async def go():
        s = ts_audio.Synth(ts_audio.speaker(cfg(), I2C), "n1", "sine")
        await asyncio.sleep_ms(60)
        assert STATUS == [("connected", "ES8311")], STATUS
        assert FakePin.made[1].log == [True, False], FakePin.made[1].log  # off, then on once the codec is up
        assert FakeI2C.last.regs[0x01] == 0xBF and FakeI2C.last.regs[0x02] == 0x18
        assert FakeI2S.last.kw["rate"] == 22050 and FakeI2S.last.kw["ibuf"] == 3072
        assert not FakeWriter.last.data
        s.play("90 45 7F")
        await asyncio.sleep_ms(150)
        s.play("80 45 00")
        await asyncio.sleep_ms(400)
        w = FakeWriter.last
        x = _samples()
        assert not any(x[:1536])  # the buffer is filled with silence first
        assert not any(x[-2000:])
        size = len(w.data)
        await asyncio.sleep_ms(50)
        assert len(w.data) == size  # stopped writing
        body = [i for i in range(1, len(x)) if x[i - 1] < 0 <= x[i]]
        f = 22050 * (len(body) - 3) / (body[-2] - body[1])
        assert abs(f - 440) < 1.5, f
        assert 32000 < max(x) <= 32767, max(x)
        assert _steepest(x) < 4500  # no clicks: a 440 Hz sine's own slope is 4108
    _run(go)
    assert FakePin.made[1].log[-1] is True and not FakeI2S.last.open


def test_every_change_is_click_free_and_returns_to_the_held_note():
    async def go():
        s = ts_audio.Synth(ts_audio.speaker(cfg(), I2C), "n1", "sine")
        s.play([0x90, 57, 127])
        await asyncio.sleep_ms(80)
        s.play([0x90, 69, 127])
        await asyncio.sleep_ms(40)
        s.play([0x80, 69, 0])
        await asyncio.sleep_ms(40)
        assert s._n == ts_audio.fit(220)[0]
        x = _samples()
        assert _steepest(x) < 4500
    _run(go)


def test_every_wave_and_note_stays_in_range():
    async def go():
        for i, wave in enumerate(ts_audio.WAVES):
            s = ts_audio.Synth(ts_audio.speaker(cfg(bus=i, enable=None), I2C), "n", wave)
            await asyncio.sleep_ms(20)
            assert len(s._tables) == len(ts_audio.WAVES[wave])
            for count, t in enumerate(s._tables, 1):
                import math
                v = [sum([a * math.sin(2 * math.pi * h * j / 1024) for h, a in ts_audio.WAVES[wave][:count]]) for j in range(1024)]
                assert max([abs(t[j] - v[j] / max(v) * 32767) for j in range(1024)]) < 1.01, (wave, count)
            for note in (0, 21, 60, 108, 127):
                s._build(note, 127)
                assert max(s._loop[:s._n]) <= 32767
                s._fade(s._n - 1, False)
            s._build(60, 1)
            assert max(s._loop[:s._n]) < 10
    _run(go)


def test_no_codec_says_so_and_the_next_note_tries_again():
    async def go():
        FakeI2C.present = False
        s = ts_audio.Synth(ts_audio.speaker(cfg(), I2C), "n1")
        await asyncio.sleep_ms(20)
        assert STATUS == [("error", "no reply from ES8311 at 0x18 on I2C bus 0")], STATUS
        assert FakePin.made[1].log == [True]  # the amplifier stays off
        s.play([0x90, 60, 100])
        await asyncio.sleep_ms(20)
        assert s.notes.held == [] and not FakeWriter.last.data
        FakeI2C.present = True
        s.play([0x90, 60, 100])
        await asyncio.sleep_ms(100)
        assert STATUS[-1] == ("connected", "ES8311") and any(_samples())
    _run(go)


def test_wrong_chip_no_i2s_and_bare_amplifier():
    async def go():
        FakeI2C.ident = (1, 2)
        ts_audio.Synth(ts_audio.speaker(cfg(), I2C), "n1")
        await asyncio.sleep_ms(20)
        assert STATUS == [("error", "the chip at 0x18 on I2C bus 0 isn't an ES8311")], STATUS
        STATUS.clear()
        ts_audio.Synth(ts_audio.speaker(cfg(bus=1, chip="none", enable=None), None), "n2")
        await asyncio.sleep_ms(20)
        assert STATUS == [("connected", "I2S amplifier")], STATUS
        STATUS.clear()
        i2s = FakeMachine.I2S
        del FakeMachine.I2S
        try:
            ts_audio.Synth(ts_audio.speaker(cfg(bus=2, chip="none", enable=None), None), "n3")
            await asyncio.sleep_ms(20)
        finally:
            FakeMachine.I2S = i2s
        assert STATUS[0][0] == "error" and "no I2S" in STATUS[0][1], STATUS
    _run(go)


minitest.run([
    test_midi_forms,
    test_midi_note_off_and_order,
    test_midi_all_notes_off_is_per_channel,
    test_midi_channel_filter,
    test_midi_stream_split_running_status_and_noise,
    test_midi_refuses_what_it_cannot_read,
    test_midi_longest_note,
    test_tuning,
    test_plays_a_note_in_tune_then_silence,
    test_every_change_is_click_free_and_returns_to_the_held_note,
    test_every_wave_and_note_stays_in_range,
    test_no_codec_says_so_and_the_next_note_tries_again,
    test_wrong_chip_no_i2s_and_bare_amplifier,
])
