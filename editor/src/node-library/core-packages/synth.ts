// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/core-packages/synth.ts
//
// synth (2026-12-25): plays the notes in a MIDI payload through the flow's speaker, over I2S. The speaker is a config
// (config-types.ts's thingstudio/config/speaker): an I2S port is set up once, like a UART, and a later node that
// plays something else picks the same one. ts_midi reads the payload and ts_audio plays it, both on the board
// (device-runtime/src/vendor/thingstudio_audio/).
//
// The I2S and enable pins are claimed through `resources`. The I2C bus isn't: only a codec has one, and an `i2c`
// resource can't be optional, so the hook makes the same two claims i2c-shared.ts does. The I2S port has one player,
// whose stream it carries, so the hook claims it with the node's id as the use and a second synth is refused. Several
// sources can feed one synth.

import type { NodeDescriptor } from "../../compiler/node-descriptor.js";

export const descriptor: NodeDescriptor = {
  type: "thingstudio/synth",
  kind: "sink",
  paletteId: "synth",
  label: "synth",
  group: "hardware",
  priority: 43,
  color: "#8a2e5a",
  bgcolor: "#4a1f30",
  icon: "♪",
  width: 90,
  description:
    "Plays notes through an I2S speaker, one at a time. msg.payload is MIDI: 90 3C 64 starts middle C and " +
    "80 3C 00 stops it, as hex text, a list of numbers or bytes.",
  ports: {
    inputs: [{ name: "msg", type: "any" }],
  },
  resources: [
    { kind: "pin", config: "speakerConfigId", property: "bclk", direction: "output", use: "speaker bit clock" },
    { kind: "pin", config: "speakerConfigId", property: "ws", direction: "output", use: "speaker word select" },
    { kind: "pin", config: "speakerConfigId", property: "dout", direction: "output", use: "speaker data" },
    { kind: "pin", config: "speakerConfigId", property: "enable", direction: "output", optional: true, use: "speaker enable" },
  ],
  properties: [
    { name: "speakerConfigId", label: "speaker", kind: "configRef", configType: "thingstudio/config/speaker", default: "" },
    {
      name: "wave",
      label: "sound",
      kind: "select",
      default: "triangle",
      options: [
        { value: "sine", label: "sine (pure)" },
        { value: "triangle", label: "triangle (soft)" },
        { value: "square", label: "square (buzzy, loudest)" },
      ],
    },
    { name: "channel", label: "MIDI channel", kind: "number", default: 0, min: 0, max: 16, help: "1 to 16, or 0 to play every channel." },
    {
      name: "maxMs",
      label: "longest note (ms)",
      kind: "number",
      default: 10000,
      min: 0,
      help: "Stops a note whose note off never comes. 0 for no limit.",
    },
    { name: "nodeId", label: "node id", kind: "nodeId", default: "" },
  ],
};

export const compileHook = `CHIPS = ('none', 'es8311')


def _whole(v, dflt, low, high, what):
    if v is None or v == '':
        v = dflt
    try:
        n = int(v)
        ok = n == float(v) and low <= n <= high
    except (TypeError, ValueError):
        ok = False
    if not ok:
        raise ValueError('%s "%s" must be a whole number from %d to %d' % (what, v, low, high))
    return n


def _pin_label(pin):
    return 'GPIO %d' % pin if isinstance(pin, int) else 'pin %s' % pin


def _blank(v):
    return v is None or v == ''


def _speaker(ctx, properties):
    speaker_id = str(properties.get('speakerConfigId') or '')
    if not speaker_id:
        raise ValueError('synth has no speaker. Pick one, or add one with +.')
    raw = (ctx.get('referencedConfigs') or {}).get(speaker_id)
    if raw is None:
        raise ValueError('could not resolve the speaker config -- reopen the flow in the editor')
    chip = str(raw.get('chip') or 'none')
    if chip not in CHIPS:
        raise ValueError('speaker chip "%s" is not supported' % chip)
    enable = raw.get('enable')
    if _blank(enable) or (isinstance(enable, int) and enable < 0):
        enable = None
    pins = [raw.get('bclk'), raw.get('ws'), raw.get('dout')]
    if enable is not None:
        pins.append(enable)
    for i in range(len(pins)):
        if pins[i] in pins[:i]:
            raise ValueError('the speaker uses %s twice' % _pin_label(pins[i]))
    speaker = {
        'chip': chip,
        'bus': _whole(raw.get('bus'), 0, 0, 7, 'speaker I2S number'),
        'bclk': pins[0], 'ws': pins[1], 'dout': pins[2],
        'enable': enable,
        'enableLevel': 'low' if raw.get('enableLevel') == 'low' else 'high',
        'volume': _whole(raw.get('volume'), 50, 0, 100, 'speaker volume'),
        'bufferMs': _whole(raw.get('bufferMs'), 60, 24, 500, 'speaker buffer (ms)'),
    }
    if chip == 'none':
        return speaker, None
    bus_id = str(raw.get('i2cConfigId') or '')
    if not bus_id:
        raise ValueError("the speaker's %s has no I2C bus. Pick one, or add one with +." % chip.upper())
    for config in ctx['flow']['configs']:
        if config['id'] == bus_id:
            bus = config.get('properties') or {}
            break
    else:
        raise ValueError("could not resolve the speaker's I2C bus -- reopen the flow in the editor")
    if _blank(bus.get('scl')) or _blank(bus.get('sda')):
        raise ValueError("the speaker's I2C bus has no SCL or SDA pin set")
    return speaker, {
        'bus': _whole(bus.get('bus'), 0, 0, 7, 'I2C bus'), 'scl': bus['scl'], 'sda': bus['sda'],
        'freq': _whole(bus.get('freq'), 100000, 1, 1000000, 'I2C frequency'),
    }


def compile(ctx, properties):
    try:
        speaker, i2c = _speaker(ctx, properties)
        channel = _whole(properties.get('channel'), 0, 0, 16, 'MIDI channel')
        max_ms = _whole(properties.get('maxMs'), 10000, 0, 86400000, 'longest note (ms)')
    except ValueError as e:
        return {'errors': [str(e)]}
    claims = [{'resource': 'I2S %d' % speaker['bus'], 'use': 'the player for synth %s' % ctx['node']['id']}]
    if i2c is not None:
        claims.append({'resource': _pin_label(i2c['scl']), 'use': 'I2C bus %d SCL' % i2c['bus']})
        claims.append({'resource': _pin_label(i2c['sda']), 'use': 'I2C bus %d SDA' % i2c['bus']})
    return {'properties': {'speaker': speaker, 'i2c': i2c, 'channel': channel, 'maxMs': max_ms}, 'claims': claims}
`;

export const python = `import ts_audio

_node_id = properties['nodeId']
_synth = ts_audio.Synth(ts_audio.speaker(properties['speaker'], properties['i2c']), _node_id,
                        properties['wave'], properties['channel'], properties['maxMs'])


async def run(msg, properties):
    try:
        _synth.play(msg.get('payload'))
    except ValueError as e:
        runtime._report_error(_node_id, ValueError('synth: %s' % e))
`;
