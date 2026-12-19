// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/lora-shared.ts
//
// The LoRa config (2026-12-19; config-types.ts's thingstudio/config/lora), shared by the packages that use a LoRa
// radio: the link nodes first (phase 1, docs/working-notes/radio-links-roadmap-briefing.md). On the board every one
// of them gets the same ts_lora.Radio, one per CS pin (device-runtime/src/vendor/thingstudio_lora/ts_lora.py).
//
// The radio owns its chip. Its SPI bus is declared from the config (an `spi` resource with `config` and `miso`), so
// the bus and pins are checked against the board and claimed, and a write-only display can't share that bus; its
// CS, BUSY, DIO1 and reset pins are `pin` resources from the config, so a gpio node on one is refused.
//
// The band rules live here and only here: LORA_HOOK_PY checks the frequency, bandwidth and power against the band's
// sub-bands and passes the sub-band's duty cycle to the board, where ts_lora enforces the airtime
// (decisions/radio-links.md, decisions 5 and 6). EU868 is ERC Recommendation 70-03, Annex 1 (bands h1.3-h1.8), with
// power as conducted at the radio (a 0 dBi antenna). The amateur 70 cm band comes with phase 4.

import { CompileError } from "../compiler/errors.js";
import type { GraphData } from "../compiler/graph.js";
import type { ResourceSpec } from "../compiler/node-descriptor.js";
import type { Target } from "../definitions/target.js";

export const LORA_CONFIG_TYPE = "thingstudio/config/lora";
export const LORA_CHANNEL_CONFIG_TYPE = "thingstudio/config/lora-channel";
const CHANNEL_FIELDS = ["band", "freqKhz", "sf", "bw", "cr"] as const;
const BOARD_FIELDS = ["chip", "spiBus", "sck", "mosi", "miso", "cs", "busy", "dio1", "reset", "dio2RfSwitch", "tcxoMv"] as const;

/** The flow with each LoRa radio config made whole, before the compile hooks and the compile see it (Mike, 2026-12-19:
 * the channel is what boards share, the radio what one board has). Each radio takes its channel's settings, and a
 * radio set to "the board's own radio" takes the chip, bus and pins from the target board's `lora` block
 * (board-descriptor 1.2), so the usual resource checks and claims then apply. Called by the editor and the
 * command-line check alike. */
export function resolveLoraConfigs(graph: GraphData, target: Target | null | undefined): GraphData {
  const configs = graph.configs;
  if (!configs || !configs.some((c) => c.type === LORA_CONFIG_TYPE)) return graph;
  const byId = new Map(configs.map((c) => [c.id, c]));
  const resolved = configs.map((c) => {
    if (c.type !== LORA_CONFIG_TYPE) return c;
    const p: Record<string, unknown> = { ...c.properties };
    const channel = typeof p.channelConfigId === "string" && p.channelConfigId ? byId.get(p.channelConfigId) : undefined;
    if (channel && channel.type === LORA_CHANNEL_CONFIG_TYPE) {
      for (const f of CHANNEL_FIELDS) p[f] = channel.properties[f];
    }
    if (p.hardware === "board") {
      const board = target?.board ?? null;
      if (!board) {
        throw new CompileError(
          "a LoRa radio is set to the board's own radio, but no board is picked: pick the board in the Board menu, or set the radio's hardware to wired by hand",
        );
      }
      if (!board.lora) {
        throw new CompileError(
          `a LoRa radio is set to the board's own radio, but ${board.name} has none described: set the radio's hardware to wired by hand, and its pins`,
        );
      }
      for (const f of BOARD_FIELDS) p[f] = board.lora[f];
      p.tcxoMv = String(board.lora.tcxoMv);
      if (p.spiBaud === undefined || p.spiBaud === null || p.spiBaud === "") p.spiBaud = 2000000;
    }
    return { ...c, properties: p };
  });
  return { ...graph, configs: resolved };
}

/** The property field a LoRa package picks its radio with. */
export const LORA_CONFIG_FIELD = {
  name: "loraConfigId",
  label: "LoRa radio",
  kind: "configRef",
  configType: LORA_CONFIG_TYPE,
  default: "",
} as const;

/** The resources every LoRa package claims: the radio's SPI bus (it reads back, so with MISO) and its pins. */
export const LORA_RESOURCES: readonly ResourceSpec[] = [
  { kind: "spi", config: "loraConfigId", bus: "spiBus", sck: "sck", mosi: "mosi", miso: "miso", baudrate: "spiBaud" },
  { kind: "pin", config: "loraConfigId", property: "cs", direction: "output", use: "LoRa CS" },
  { kind: "pin", config: "loraConfigId", property: "busy", direction: "input", use: "LoRa BUSY" },
  { kind: "pin", config: "loraConfigId", property: "dio1", direction: "input", optional: true, use: "LoRa DIO1" },
  { kind: "pin", config: "loraConfigId", property: "reset", direction: "output", optional: true, use: "LoRa reset" },
];

/** Python for a LoRa package's compile hook: `_lora_props(ctx, properties)` resolves the LoRa config, checks its
 * settings against the band, and returns `(props, None)` or `(None, error)`; props is what ts_lora.radio() takes. */
export const LORA_HOOK_PY = `# (low kHz, high kHz, duty per mille, max dBm): ERC Recommendation 70-03, Annex 1.
_EU868 = (
    (863000, 865000, 1, 14),
    (865000, 868000, 10, 14),
    (868000, 868600, 10, 14),
    (868700, 869200, 1, 14),
    (869400, 869650, 100, 27),
    (869700, 870000, 10, 14),
)
_LORA_BANDS = {'eu868': ('EU868', _EU868)}
_LORA_BW_HZ = {'62.5': 62500, '125': 125000, '250': 250000, '500': 500000}
_LORA_CHIPS = {'sx1262': (-9, 22)}


def _lora_mhz(khz):
    s = '%d.%03d' % (khz // 1000, khz % 1000)
    return s.rstrip('0').rstrip('.')


def _lora_duty(permille):
    return '%d%%' % (permille // 10) if permille % 10 == 0 else '%d.%d%%' % (permille // 10, permille % 10)


def _lora_int(v):
    try:
        return int(v)
    except (TypeError, ValueError):
        return None


def _lora_props(ctx, properties):
    who = ctx['node']['type'].split('/')[-1]
    lora_id = str(properties.get('loraConfigId') or '')
    if not lora_id:
        return None, '%s has no LoRa radio. Pick one, or add one with +.' % who
    cfg = (ctx.get('referencedConfigs') or {}).get(lora_id)
    if cfg is None:
        return None, 'could not resolve the LoRa config -- reopen the flow in the editor'
    chip = str(cfg.get('chip') or 'sx1262')
    if chip not in _LORA_CHIPS:
        return None, "the LoRa chip %s isn't known. Known: %s" % (chip, ', '.join(sorted(_LORA_CHIPS)))
    if not str(cfg.get('channelConfigId') or '') or cfg.get('freqKhz') in (None, ''):
        return None, 'the LoRa radio has no channel. Pick one, or add one with +.'
    band = str(cfg.get('band') or 'eu868')
    if band not in _LORA_BANDS:
        return None, "the LoRa band %s isn't known. Known: %s" % (band, ', '.join(sorted(_LORA_BANDS)))
    band_name, subs = _LORA_BANDS[band]
    freq = _lora_int(cfg.get('freqKhz'))
    if freq is None:
        return None, 'the LoRa radio has no frequency set'
    bw = str(cfg.get('bw') or '125')
    if bw not in _LORA_BW_HZ:
        return None, 'the LoRa bandwidth %s kHz isn\\'t one of: %s' % (bw, ', '.join(sorted(_LORA_BW_HZ)))
    low = freq * 1000 - _LORA_BW_HZ[bw] // 2
    high = freq * 1000 + _LORA_BW_HZ[bw] // 2
    sub = None
    for s in subs:
        if s[0] * 1000 <= low and high <= s[1] * 1000:
            sub = s
            break
    if sub is None:
        allowed = ', '.join('%s-%s (%s)' % (_lora_mhz(s[0]), _lora_mhz(s[1]), _lora_duty(s[2])) for s in subs)
        return None, ('%s MHz at %s kHz bandwidth doesn\\'t fit inside one of %s\\'s sub-bands: %s MHz'
                      % (_lora_mhz(freq), bw, band_name, allowed))
    power = _lora_int(cfg.get('powerDbm'))
    lo, hi = _LORA_CHIPS[chip]
    if power is None or power < lo or power > hi:
        return None, 'the %s sends at %d to %d dBm; the LoRa config says %s' % (chip.upper(), lo, hi, cfg.get('powerDbm'))
    if power > sub[3]:
        return None, ('%d dBm is over the %d dBm limit for %s-%s MHz in %s. Lower the power, or use 869.4-869.65 MHz (27 dBm)'
                      % (power, sub[3], _lora_mhz(sub[0]), _lora_mhz(sub[1]), band_name))
    sf = _lora_int(cfg.get('sf'))
    if sf is None or sf < 7 or sf > 12:
        return None, 'the LoRa spreading factor must be 7 to 12; it is %s' % cfg.get('sf')
    cr = _lora_int(cfg.get('cr'))
    if cr is None or cr < 5 or cr > 8:
        return None, 'the LoRa coding rate must be 4/5 to 4/8'
    return {
        'lora': {
            'chip': chip,
            'spi': {'bus': _lora_int(cfg.get('spiBus')), 'sck': cfg.get('sck'), 'mosi': cfg.get('mosi'),
                    'miso': cfg.get('miso'), 'baudrate': _lora_int(cfg.get('spiBaud')) or 2000000},
            'cs': cfg.get('cs'),
            'busy': cfg.get('busy'),
            'dio1': cfg.get('dio1'),
            'reset': cfg.get('reset'),
            'dio2RfSwitch': cfg.get('dio2RfSwitch') is not False,
            'tcxoMv': _lora_int(cfg.get('tcxoMv')) or 0,
            'freqKhz': freq,
            'sf': sf,
            'bw': bw,
            'cr': cr,
            'powerDbm': power,
            'band': '%s %s-%s MHz' % (band_name, _lora_mhz(sub[0]), _lora_mhz(sub[1])),
            'dutyPermille': sub[2],
        },
    }, None
`;

/** Python every LoRa package starts with: `_lora`, the flow's radio. The SPI bus is the same runtime.shared('spi')
 * entry, with the same signature, as hardware-shared.ts's sharedSpi() gives a bus with MISO. */
export const LORA_SETUP_PY = `import machine
import ts_lora

_lora_cfg = properties['lora']
_lora_s = _lora_cfg['spi']
_lora_spi = runtime.shared('spi', _lora_s['bus'], (_lora_s['sck'], _lora_s['mosi'], _lora_s['miso'], _lora_s['baudrate']),
    lambda: machine.SPI(_lora_s['bus'], baudrate=_lora_s['baudrate'], polarity=0, phase=0, sck=machine.Pin(_lora_s['sck']),
                        mosi=machine.Pin(_lora_s['mosi']), miso=machine.Pin(_lora_s['miso'])))
_lora = ts_lora.radio(_lora_spi, _lora_cfg)
`;
