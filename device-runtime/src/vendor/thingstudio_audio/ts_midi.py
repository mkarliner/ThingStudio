# SPDX-License-Identifier: Apache-2.0
# device-runtime/src/vendor/thingstudio_audio/ts_midi.py
#
# The MIDI a note-playing node takes as its payload (2026-12-25): Note On, Note Off, and the channel-mode messages
# that silence a channel. Apart from ts_audio so another output (a PWM buzzer, say) can take the same messages.
#
# A payload is bytes, a list of numbers, or text in hex ("90 3C 64"), holding any number of messages. Bytes are read
# as a stream, as they come from a MIDI keyboard through uart in: a message may be split between payloads, and
# running status works. A list or text was written by someone, so it must be whole messages, or it's an error.
#
# MIDI this doesn't act on (other controllers, program change, pitch bend, clock, SysEx) is read and ignored.

# Channel mode controllers that end every note on the channel: all sound off, all notes off, and the four mode
# changes, which the MIDI spec says also do.
_SILENCE = (120, 123, 124, 125, 126, 127)
_MAX_HELD = 16


class _Stream:
    def __init__(self):
        self.status = 0  # running status; 0 when there is none
        self.need = 0
        self.data = []
        self.sysex = False
        self.stray = False

    def byte(self, b):
        """Takes one byte. Returns (status, data) when it completes a channel message."""
        if b >= 0xF8:  # realtime (clock, active sensing): may arrive inside another message
            return None
        if b & 0x80:
            if self.data:
                self.stray = True
            self.data = []
            self.sysex = b == 0xF0
            if b < 0xF0:
                self.status = b
                self.need = 1 if 0xC0 <= b < 0xE0 else 2
            else:
                self.status = -1  # a system message ends running status; its data is skipped
                self.need = {0xF1: 1, 0xF2: 2, 0xF3: 1}.get(b, 0)
            return None
        if self.sysex:
            return None
        if not self.need:
            self.stray = True
            return None
        self.data.append(b)
        if len(self.data) < self.need:
            return None
        data = self.data
        self.data = []
        if self.status < 0:
            self.need = 0
            return None
        return self.status, data


def _numbers(payload):
    if isinstance(payload, str):
        out = []
        for word in payload.replace(",", " ").split():
            digits = word[2:] if word[:2] in ("0x", "0X") else word
            try:
                n = int(digits, 16)
            except ValueError:
                n = -1
            if not 1 <= len(digits) <= 2 or n < 0:
                raise ValueError("%r isn't a MIDI byte: write each as two hex digits, e.g. 90 3C 64" % word)
            out.append(n)
        return out
    if isinstance(payload, (list, tuple)):
        for n in payload:
            if not isinstance(n, int) or not 0 <= n <= 255:
                raise ValueError("%r isn't a MIDI byte: use whole numbers from 0 to 255" % (n,))
        return payload
    raise ValueError("payload must be MIDI as bytes, a list or hex text, e.g. 90 3C 64, not %s" % type(payload).__name__)


class Notes:
    """The notes held down, newest last. `channel` is 1 to 16, or 0 for all of them."""

    def __init__(self, channel=0, max_ms=0):
        self.channel = channel
        self.max_ms = max_ms
        self.held = []  # (channel, note, velocity, started)
        self._stream = _Stream()

    def feed(self, payload, now):
        """Applies a payload. Raises ValueError, changing nothing, for a list or text that isn't whole messages."""
        if isinstance(payload, (bytes, bytearray, memoryview)):
            stream = self._stream
            data = payload
        else:
            stream = _Stream()
            data = _numbers(payload)
        messages = []
        for b in data:
            m = stream.byte(b)
            if m:
                messages.append(m)
        whole = data and not (stream.stray or stream.data or stream.sysex or 0x80 <= data[-1] < 0xF0)
        if stream is not self._stream and not whole:
            raise ValueError("not whole MIDI messages: %r. A note on is 90, the note, then the velocity" % (payload,))
        for status, d in messages:
            self._apply(status, d, now)

    def _apply(self, status, d, now):
        ch = (status & 0x0F) + 1
        if self.channel and ch != self.channel:
            return
        kind = status & 0xF0
        if kind == 0x90 and d[1]:
            self._drop(ch, d[0])
            if len(self.held) >= _MAX_HELD:
                self.held.pop(0)
            self.held.append((ch, d[0], d[1], now))
        elif kind == 0x80 or kind == 0x90:  # a note on with velocity 0 is a note off
            self._drop(ch, d[0])
        elif kind == 0xB0 and d[0] in _SILENCE:
            self.held = [h for h in self.held if h[0] != ch]

    def _drop(self, ch, note):
        self.held = [h for h in self.held if h[0] != ch or h[1] != note]

    def clear(self):
        self.held = []

    def top(self, now, diff):
        """The note to sound, or None. `diff(a, b)` is time.ticks_diff. Notes held past max_ms are let go."""
        if self.max_ms and self.held:
            for h in self.held:
                if diff(now, h[3]) >= self.max_ms:
                    self.held = [h for h in self.held if diff(now, h[3]) < self.max_ms]
                    break
        return self.held[-1] if self.held else None
