# synth

Plays notes through a [speaker](speaker.md), one at a time. Each message is MIDI: a note on starts a note, and a note
off stops it.

## Properties

- **speaker** — the [speaker](speaker.md) to play through. Required. Pick one, or add one with **+**.
- **sound** — `sine`, `triangle` or `square`. Default `triangle`. `square` is the loudest, and carries low notes best
  on a speaker a few centimetres across.
- **MIDI channel** — the channel to play, 1 to 16, or 0 for every channel. Default 0.
- **longest note (ms)** — stops a note whose note off never arrives. Default 10000. 0 means no limit.

## Wiring

**Input** — `payload` is one or more MIDI messages, in any of these forms:

- hex text, such as `90 3C 64`, which an [inject](inject.md) node can send
- a list of numbers, such as `[0x90, 60, 100]`, from a [function](function.md) node
- bytes, such as those from a MIDI keyboard through [uart in](uart-in.md) at 31250 baud, set to send bytes as they arrive

These messages do something. The first byte is for channel 1: add 1 to it for channel 2, and so on.

| Message | Bytes | What it does |
| --- | --- | --- |
| Note on | `90`, note, velocity | Starts the note. Velocity, 1 to 127, is how loud. 0 is a note off. |
| Note off | `80`, note, any | Stops the note. |
| All notes off | `B0 7B 00` | Stops every note on the channel. `B0 78 00`, all sound off, does the same. |

Middle C is note 60 (`3C`), and each semitone is one more. Other MIDI messages are ignored.

This node has no output.

## Behavior

The newest note sounds. When it stops, the newest one still held comes back.

MIDI has no note lengths, so the flow decides when each note off is sent. This [function](function.md) node, after a
[timer](timer.md), plays a rising scale, stopping each note as it starts the next:

```python
SCALE = (60, 62, 64, 65, 67, 69, 71, 72)
n = msg['payload']
msg['payload'] = [0x80, SCALE[(n - 1) % 8], 0, 0x90, SCALE[n % 8], 100]
return msg
```

Every note sounds late by the speaker's **buffer (ms)**, so a tune keeps its rhythm. If something else on the board holds
it up for longer than that, such as a large screen redraw, the sound breaks up: raise the buffer.

Several nodes can be wired to one synth. A speaker takes one synth.

The status dot shows the speaker's chip once it's ready.

## Errors

- **The speaker's codec doesn't answer.** The dot shows `no reply from ES8311 at 0x18 on I2C bus 0`. The next note
  tries again.
- **The payload isn't whole MIDI messages.** The console shows a `[NODE_ERROR]` naming this node, and the notes
  playing carry on. Bytes are the exception: a message may be split between payloads, so a part of one waits for the
  rest. See [Reading a node error](../debugging.md#reading-a-node-error).
- **The MicroPython on the board has no I2S.** The dot shows `this board's MicroPython has no I2S`. See
  [Speaker](speaker.md#boards).
- **No speaker, a pin already in use, or two synths on one speaker.** Deploy stops and says which.
