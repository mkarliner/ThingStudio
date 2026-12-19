// SPDX-License-Identifier: Apache-2.0
// editor/test/lora-config.test.ts
//
// The LoRa config (2026-12-19; node-library/lora-shared.ts). Two halves, as the board never sees either:
//   - the resources, through a real compile on the Heltec V3: the radio's SPI bus (with MISO) and pins are checked
//     and claimed from the config, so a display on that bus or a gpio node on one of its pins is refused;
//   - the band rules, by running LORA_HOOK_PY in the real compile-hook interpreter: frequency and bandwidth inside
//     one EU868 sub-band, power under its limit, and the sub-band's duty cycle passed to the board.
// No package uses the config yet (the link nodes are next), so the resources ride on a test-only package.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runHookOnce } from "../src/compile-hook/run-hook.js";
import { compile } from "../src/compiler/compile.js";
import type { GraphData } from "../src/compiler/graph.js";
import type { NodeDescriptor } from "../src/compiler/node-descriptor.js";
import { BUILTIN_DEFINITION_FILES } from "../src/definitions/builtin.js";
import { buildDefinitionSet } from "../src/definitions/definitions.js";
import { resolveTarget } from "../src/definitions/target.js";
import { buildCoreNodeDefinition } from "../src/node-library/custom-node.js";
import { LORA_CONFIG_FIELD, LORA_CONFIG_TYPE, LORA_HOOK_PY, LORA_RESOURCES, LORA_SETUP_PY } from "../src/node-library/lora-shared.js";
import { buildRegistry } from "../src/node-library/registry.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const wasmBytes = new Uint8Array(readFileSync(join(__dirname, "../../micropython-wasi/micropython-wasi.wasm")));

// A radio config as resolveLoraConfigs() leaves it: the board's hardware and the channel's settings merged in.
const HELTEC = {
  channelConfigId: "ch1",
  chip: "sx1262", spiBus: 1, sck: 9, mosi: 10, miso: 11, spiBaud: 2000000, cs: 8, busy: 13, dio1: 14, reset: 12,
  dio2RfSwitch: true, tcxoMv: "1800", band: "eu868", freqKhz: 869525, sf: "9", bw: "125", cr: "5", powerDbm: 14,
};

const testDescriptor: NodeDescriptor = {
  type: "test/lora_user",
  kind: "sink",
  paletteId: "lora_user",
  label: "lora user",
  group: "network",
  ports: { inputs: [{ name: "msg", type: "any" }] },
  resources: LORA_RESOURCES,
  properties: [LORA_CONFIG_FIELD],
} as NodeDescriptor;

const registry = buildRegistry();
registry.set(testDescriptor.type, buildCoreNodeDefinition(testDescriptor, "pass\n"));
const target = resolveTarget(buildDefinitionSet(BUILTIN_DEFINITION_FILES, []), "board:heltec-wifi-lora-32-v3", null).target;

type N = { id: string; type: string; properties: Record<string, unknown> };
const radioCfg = (p: Record<string, unknown> = {}) => ({ id: "r1", type: LORA_CONFIG_TYPE, properties: { ...HELTEC, ...p } });
const user = (id = "u1", p: Record<string, unknown> = {}): N => ({ id, type: "test/lora_user", properties: { loraConfigId: "r1", ...p } });
const inject = (id = "i"): N => ({ id, type: "thingstudio/inject", properties: {} });

function compileErrors(nodes: N[], configs = [radioCfg()]): string | null {
  const links = nodes.map((n, i) => [i + 1, "i", 0, n.id, 0, "any"]);
  const graph = { nodes: [inject(), ...nodes], links, configs } as unknown as GraphData;
  try {
    compile(graph, registry, { target });
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

describe("LoRa config resources", () => {
  it("compiles two nodes sharing one radio on the Heltec's pins", () => {
    expect(compileErrors([user(), user("u2")])).toBeNull();
  });

  it("refuses a write-only display on the radio's SPI bus, naming both settings", () => {
    const display = {
      id: "d", type: "thingstudio/display_spi",
      properties: { spiBus: 1, sck: 9, mosi: 10, baudrate: 2000000, cs: 4, dc: 5, width: 128, height: 64, controller: "st7789" },
    };
    expect(compileErrors([user(), display])).toMatch(/SPI bus 1: display_spi d sets it up as SCK 9, MOSI 10 at 2000000 Hz, but .* already has it as SCK 9, MOSI 10, MISO 11 at 2000000 Hz/);
  });

  it("refuses a gpio out on the radio's CS pin", () => {
    const gpio = { id: "g", type: "thingstudio/gpio_out", properties: { pin: 8 } };
    expect(compileErrors([user(), gpio])).toMatch(/GPIO 8: .*LoRa CS/);
  });

  it("checks the config's pins against the board", () => {
    expect(compileErrors([user()], [radioCfg({ busy: 22 })])).toMatch(/busy|22/i);
  });

  it("needs a radio picked", () => {
    expect(compileErrors([user("u1", { loraConfigId: "" })])).toMatch(/has no config picked for its SPI bus/);
  });

  it("leaves an optional DIO1 and reset unclaimed when blank", () => {
    const gpio = { id: "g", type: "thingstudio/gpio_out", properties: { pin: 14 } };
    expect(compileErrors([user(), gpio], [radioCfg({ dio1: null, reset: null })])).toBeNull();
  });
});

async function hook(cfg: Record<string, unknown>): Promise<{ properties?: { lora: Record<string, unknown> }; errors?: string[] }> {
  const context = {
    version: 1,
    node: { id: "u1", type: "test/lora_user", properties: { loraConfigId: "r1" }, wired: { inputs: [true], outputs: [] } },
    flow: { nodes: [{ id: "u1", type: "test/lora_user", properties: { loraConfigId: "r1" } }], configs: [{ id: "r1", type: LORA_CONFIG_TYPE, properties: cfg }] },
    referencedConfigs: { r1: cfg },
    target: null,
  };
  const source = `${LORA_HOOK_PY}

def compile(ctx, properties):
    props, err = _lora_props(ctx, properties)
    if err:
        return {'errors': [err]}
    return {'properties': props}
`;
  return (await runHookOnce({ wasmBytes, hookSource: source, context, properties: { loraConfigId: "r1" } })) as never;
}

describe("LoRa band rules (the compile hook)", () => {
  it("passes the Heltec's settings, the sub-band and its duty cycle to the board", async () => {
    const r = await hook(HELTEC);
    expect(r.errors).toBeUndefined();
    expect(r.properties!.lora).toMatchObject({
      chip: "sx1262", cs: 8, busy: 13, dio1: 14, reset: 12, tcxoMv: 1800, freqKhz: 869525, sf: 9, bw: "125", cr: 5,
      powerDbm: 14, dio2RfSwitch: true, band: "EU868 869.4-869.65 MHz", dutyPermille: 100,
      spi: { bus: 1, sck: 9, mosi: 10, miso: 11, baudrate: 2000000 },
    });
  });

  it("gives 868.1 MHz the 1% sub-band", async () => {
    const r = await hook({ ...HELTEC, freqKhz: 868100 });
    expect(r.properties!.lora).toMatchObject({ band: "EU868 868-868.6 MHz", dutyPermille: 10 });
  });

  it("refuses a channel whose bandwidth crosses a sub-band edge, listing the sub-bands", async () => {
    expect((await hook({ ...HELTEC, bw: "250" })).errors).toBeUndefined();
    const r = await hook({ ...HELTEC, bw: "500" });
    expect(r.errors![0]).toMatch(/869.525 MHz at 500 kHz bandwidth doesn't fit inside one of EU868's sub-bands: .*869.4-869.65 \(10%\)/);
  });

  it("refuses a frequency outside the band", async () => {
    const r = await hook({ ...HELTEC, freqKhz: 915000 });
    expect(r.errors![0]).toMatch(/915 MHz .* doesn't fit inside one of EU868's sub-bands/);
  });

  it("refuses power over the sub-band's limit, and says where more is allowed", async () => {
    const r = await hook({ ...HELTEC, freqKhz: 868100, powerDbm: 20 });
    expect(r.errors![0]).toBe("20 dBm is over the 14 dBm limit for 868-868.6 MHz in EU868. Lower the power, or use 869.4-869.65 MHz (27 dBm)");
    expect((await hook({ ...HELTEC, powerDbm: 22 })).errors).toBeUndefined();
  });

  it("refuses power the chip can't give", async () => {
    expect((await hook({ ...HELTEC, powerDbm: 27 })).errors![0]).toBe("the SX1262 sends at -9 to 22 dBm; the LoRa config says 27");
  });

  it("needs a channel", async () => {
    expect((await hook({ ...HELTEC, channelConfigId: "" })).errors![0]).toBe("the LoRa radio has no channel. Pick one, or add one with +.");
  });

  it("needs a radio picked", async () => {
    const context = {
      version: 1,
      node: { id: "u1", type: "test/lora_user", properties: { loraConfigId: "" }, wired: { inputs: [true], outputs: [] } },
      flow: { nodes: [], configs: [] },
      referencedConfigs: {},
      target: null,
    };
    const source = `${LORA_HOOK_PY}\n\ndef compile(ctx, properties):\n    props, err = _lora_props(ctx, properties)\n    return {'errors': [err]}\n`;
    const r = (await runHookOnce({ wasmBytes, hookSource: source, context, properties: { loraConfigId: "" } })) as { errors: string[] };
    expect(r.errors[0]).toBe("lora_user has no LoRa radio. Pick one, or add one with +.");
  });
});

describe("LoRa setup Python", () => {
  it("builds the SPI bus with MISO under the same runtime.shared() signature as sharedSpi(), then the radio", () => {
    const script = `
import sys, types
calls = []
machine = types.ModuleType('machine')
class Pin:
    def __init__(self, n): self.n = n
    def __repr__(self): return 'Pin(%r)' % (self.n,)
class SPI:
    def __init__(self, bus, **kw): calls.append(('SPI', bus, sorted((k, repr(v)) for k, v in kw.items())))
machine.Pin, machine.SPI = Pin, SPI
ts_lora = types.ModuleType('ts_lora')
ts_lora.radio = lambda spi, cfg: calls.append(('radio', cfg['cs']))
sys.modules['machine'], sys.modules['ts_lora'] = machine, ts_lora
class Runtime:
    def shared(self, kind, key, sig, factory):
        calls.append(('shared', kind, key, sig))
        return factory()
runtime = Runtime()
properties = {'lora': {'cs': 8, 'spi': {'bus': 1, 'sck': 9, 'mosi': 10, 'miso': 11, 'baudrate': 2000000}}}
exec(compile(${JSON.stringify(LORA_SETUP_PY)}, 'setup', 'exec'))
for c in calls: print(c)
`;
    const out = execFileSync("python3", ["-c", script], { encoding: "utf8" }).trim().split("\n");
    expect(out[0]).toBe("('shared', 'spi', 1, (9, 10, 11, 2000000))");
    expect(out[1]).toContain("('SPI', 1, [('baudrate', '2000000'), ('miso', 'Pin(11)'), ('mosi', 'Pin(10)'), ('phase', '0'), ('polarity', '0'), ('sck', 'Pin(9)')])");
    expect(out[2]).toBe("('radio', 8)");
  });
});
