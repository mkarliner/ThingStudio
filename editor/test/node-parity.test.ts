// SPDX-License-Identifier: Apache-2.0
// editor/test/node-parity.test.ts
//
// How far custom nodes are from parity with the built-in ones, held to a list. The numbers are the items in
// docs/working-notes/node-parity-remaining.md (measured 2026-12-21).
//
// It runs AGENTS.md's own test, "could a built-in be rewritten as a package with no loss": every core package is
// written out as a custom one, put through the real validator, and swapped into the repo's flows.
//
// Each expectation below is a known gap, compared exactly, so this fails in two cases:
//   - a new gap: a core package uses something a custom node can't have. Give custom nodes it too, in the same change.
//     If it has to be core-only, that is Mike's decision: add it here and to the list.
//   - a gap closed: take it out of here and out of the list.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CONFIG_TYPES } from "../src/app/rete/config-types.js";
import { checkFlowText, type CheckResult } from "../src/cli/check-flow.js";
import type { NodeDescriptor, PropertyFieldDescriptor } from "../src/compiler/node-descriptor.js";
import { PROPERTY_KINDS, validateCustomNodeDescriptor, type CustomNodeDescriptor } from "../src/node-library/custom-node.js";
import { buildRegistry } from "../src/node-library/registry.js";
import { computeWifiProvisionMarker } from "../src/node-library/wifi-status.js";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const SRC = join(ROOT, "editor", "src");

// ---- the known gaps -------------------------------------------------------------------------------------------

/** What a core package loses as a custom one -> the packages that lose it. Items 1 to 9. */
const KNOWN_LOSSES: Record<string, string[] | "every package"> = {
  // item 1
  "drops resources": [
    "adc", "bme280", "display_i2c", "display_spi", "ebutton", "encoder", "eswitch", "i2c", "interrupt", "link_in",
    "link_out", "neopixel", "pwm_out", "sms_in", "sms_out", "synth", "touch_i2c", "uart_in",
    "uart_out",
  ],
  // item 2
  "refuses a select value that is a number or blank": [
    "bme280", "display_spi", "eswitch", "mqtt_publish", "mqtt_subscribe", "touch_i2c",
  ],
  // item 3
  "drops allowUnwired": ["ble_advertise", "ha_number", "ha_select", "ha_switch", "ntp"],
  // item 4
  "refuses a polled source with no intervalMs field": ["udp_receive", "wifi_status"],
  // item 5
  "drops a field's retype": ["ble_characteristic_in", "ble_notify", "ble_read", "inject", "startup", "uart_in"],
  // item 6
  "drops a field's hidden": ["display_i2c", "touch_i2c"],
  "drops a field's lessThan": ["ebutton"],
  "refuses a pin field with a blank default": ["display_i2c"],
  // item 7
  "refuses field kind palette": ["display_spi"],
  // item 9
  "drops width": "every package",
};

/** Node types that aren't packages at all: decided residue, not gaps. A new one is a decision for Mike. */
const RESIDUE = [
  "comment", "function", "gui_bar", "gui_button", "gui_label", "gui_led", "gui_modal", "gui_navigator", "gui_readout",
  "gui_screen", "gui_trend",
];

/** Packages whose custom copy compiles to different code: core finds them by type name. Items 12 and 13. */
const KNOWN_CODE_DIFFERENCES = ["ble_characteristic_in", "ble_characteristic_out", "display_spi", "ha_device"];

/** Core files that name a package's node type, outside the package itself. Items 1, 11 and 12. */
const WIFI_NODES = ["http_in", "http_request", "mqtt_publish", "mqtt_subscribe", "udp_receive", "udp_send", "wifi_gate", "wifi_status"];
const KNOWN_NAMES: Record<string, string[]> = {
  "cli/thingstudio-compile.ts": ["timer"], // the example in its help text
  "node-library/gui.ts": ["display_spi", "journal"],
  "node-library/i2c-shared.ts": ["bme280", "display_i2c", "i2c", "touch_i2c"],
  "node-library/mqtt-usage.ts": ["mqtt_publish", "mqtt_subscribe"], // only a fallback for tests; the real rule reads the config
  "node-library/orientation-shared.ts": ["display_spi"],
  "node-library/resource-check.ts": [...WIFI_NODES, "http_response"].sort(),
  "node-library/touch-panel-shared.ts": ["touch_i2c"],
  "node-library/wifi-status.ts": WIFI_NODES,
};

/** Config node types: only core can add one. Item 14. */
const KNOWN_CONFIG_TYPES = [
  "ble", "ble-peer", "gui-theme", "i2c-bus", "link", "lora", "lora-channel", "modem", "mqtt-broker", "speaker", "touch-panel",
  "uart", "wifi",
];

// ---- core packages, as custom ones ----------------------------------------------------------------------------

interface CoreModule {
  descriptor?: NodeDescriptor;
  python?: string;
  compileHook?: string;
}

const short = (type: string): string => type.replace("thingstudio/", "");
const copyType = (type: string): string => type.replace("thingstudio/", "copy/");
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

const modules = import.meta.glob("../src/node-library/core-packages/*.ts", { eager: true }) as Record<string, CoreModule>;
const packages = Object.values(modules)
  .filter((m): m is CoreModule & { descriptor: NodeDescriptor; python: string } => m.descriptor !== undefined && m.python !== undefined)
  .sort((a, b) => a.descriptor.type.localeCompare(b.descriptor.type));

const sinkWith = (field: PropertyFieldDescriptor) => ({
  type: "copy/field", kind: "sink", label: "field", ports: { inputs: [{ name: "msg", type: "any" }] }, properties: [field],
});

/** Why the validator refuses this one field, or the attributes it drops from it. */
function fieldLosses(field: PropertyFieldDescriptor): { refused: boolean; losses: string[] } {
  let kept: object;
  try {
    kept = validateCustomNodeDescriptor(sinkWith(field)).properties![0]!;
  } catch (err) {
    const values = field.options?.map((o) => o.value) ?? [];
    if (!(PROPERTY_KINDS as readonly string[]).includes(field.kind)) return { refused: true, losses: [`refuses field kind ${field.kind}`] };
    if (values.some((v) => typeof v !== "string" || v === "")) return { refused: true, losses: ["refuses a select value that is a number or blank"] };
    if (field.kind === "pin" && typeof field.default !== "number") return { refused: true, losses: ["refuses a pin field with a blank default"] };
    return { refused: true, losses: [`refuses a field: ${(err as Error).message}`] };
  }
  return { refused: false, losses: Object.keys(field).filter((k) => !(k in kept)).map((k) => `drops a field's ${k}`) };
}

/** The core package as a custom one, with refused fields put back so a flow can still use it, and what it lost. */
function asCustom(core: NodeDescriptor): { losses: Set<string>; descriptor: CustomNodeDescriptor } {
  const d = plain(core);
  const losses = new Set<string>();
  const fields = d.properties ?? [];
  const accepted = fields.filter((f) => {
    const r = fieldLosses(f);
    r.losses.forEach((l) => losses.add(l));
    return !r.refused;
  });
  const raw = { ...d, type: copyType(d.type), properties: accepted };
  if (d.kind === "source" && !d.eventSource && !d.runOnce && !fields.some((f) => f.name === "intervalMs")) {
    losses.add("refuses a polled source with no intervalMs field");
    raw.properties = [...accepted, { name: "intervalMs", label: "interval", kind: "number", default: 1000 }];
  }
  const kept = validateCustomNodeDescriptor(raw);
  // paletteId is derived for a custom node ("custom"), so it isn't a loss.
  for (const k of Object.keys(raw)) if (!(k in kept) && k !== "paletteId") losses.add(`drops ${k}`);
  const properties = fields.map((f) => kept.properties!.find((p) => p.name === f.name) ?? f);
  return { losses, descriptor: { ...kept, properties } as CustomNodeDescriptor };
}

const converted = new Map(packages.map((p) => [p.descriptor.type, { ...asCustom(p.descriptor), core: p }]));

function check(flow: string, board: string | undefined, loaded: { descriptor: CustomNodeDescriptor; pythonSource: string; compileHook?: string }[] = []): CheckResult {
  const options = { customNodes: { dir: "test", problems: [], loaded: loaded.map((l) => ({ ...l, file: "test" })) } };
  return checkFlowText(flow, board === undefined ? options : { ...options, board });
}

describe("a core package written as a custom one", () => {
  it("loses only what is on the list (items 1 to 9)", () => {
    const found: Record<string, string[]> = {};
    for (const [type, c] of converted) for (const loss of c.losses) (found[loss] ??= []).push(short(type));
    const all = [...converted.keys()].map(short);
    const known = Object.fromEntries(Object.entries(KNOWN_LOSSES).map(([loss, who]) => [loss, who === "every package" ? all : who]));
    for (const who of Object.values(found)) who.sort();
    for (const who of Object.values(known)) who.sort();
    expect(found).toEqual(known);
  });

  it("covers every node type but the residue", () => {
    const rest = [...buildRegistry().keys()].filter((t) => !converted.has(t)).map(short).sort();
    expect(rest).toEqual(RESIDUE);
  });
});

// ---- swapped into real flows ----------------------------------------------------------------------------------

const node = (id: string, type: string, properties: Record<string, unknown> = {}) => ({ id, type, properties });
const flow = (nodes: object[], edges: unknown[], configs: object[] = []): string =>
  JSON.stringify({ formatVersion: 1, flowName: "parity", nodes, edges, configs, layout: {} });
const INJECT = node("i", "thingstudio/inject", { payloadType: "bool", payloadValue: "true" });
const DEBUG = node("d", "thingstudio/debug");
const i2cBus = (id: string, scl: number) => ({ id, type: "thingstudio/config/i2c-bus", properties: { bus: 0, scl, sda: 21, freq: 400000 } });

/** Nodes no flow in the repo uses, so that every package is swapped somewhere. */
const EXTRA_FLOWS = [
  flow([INJECT, node("c", "thingstudio/change", { operation: "set", scope: "msg", property: "payload", valueFrom: "literal", valueType: "number", value: "1" }), DEBUG],
    [["i", 0, "c", 0], ["c", 0, "d", 0]]),
  flow([node("t", "thingstudio/touch_i2c", { touchPanelConfigId: "p" }), DEBUG], [["t", 0, "d", 0]], [
    i2cBus("b", 22),
    { id: "p", type: "thingstudio/config/touch-panel", properties: { ...CONFIG_TYPES["thingstudio/config/touch-panel"]!.defaults, i2cConfigId: "b" } },
  ]),
];

const BOARDS = ["board:heltec-wifi-lora-32-v3", "processor:esp32s3", "processor:esp32", undefined];

/** Every flow in the repo. A blank credential name (left for the user to pick) gets one, or the flow can't compile. */
function flowFiles(): string[] {
  return ["test-flows", "tutorials"].flatMap((dir) =>
    (readdirSync(join(ROOT, dir), { recursive: true }) as string[]).filter((f) => f.endsWith(".json")).map((f) => readFileSync(join(ROOT, dir, f), "utf8")),
  ).filter((text) => Array.isArray((JSON.parse(text) as { nodes?: unknown }).nodes))
    .map((text) => text.replace(/"credentialName": ""/g, '"credentialName": "test"'));
}

/** Generated code with the header's timestamp and the copy's name taken out. */
const code = (r: CheckResult): string => r.source!.replace(/\(20\d\d-[^)]*Z\)/g, "()").replace(/copy([_/])/g, "thingstudio$1");

describe("a core package swapped for its custom copy in the repo's flows", () => {
  it("compiles to the same code, except where core finds it by name (items 12 and 13)", () => {
    const swapped = new Set<string>();
    const different = new Set<string>();
    for (const text of [...flowFiles(), ...EXTRA_FLOWS]) {
      const board = BOARDS.find((b) => check(text, b).ok);
      const original = check(text, board);
      if (!original.ok) continue; // a flow that needs a board not listed above; the coverage check below catches a loss
      const types = new Set((JSON.parse(text) as { nodes: { type: string }[] }).nodes.map((n) => n.type));
      for (const type of types) {
        const c = converted.get(type);
        if (!c) continue;
        swapped.add(short(type));
        const f = JSON.parse(text) as { nodes: { type: string }[] };
        for (const n of f.nodes) if (n.type === type) n.type = copyType(type);
        const copy = check(JSON.stringify(f), board, [
          { descriptor: c.descriptor, pythonSource: c.core.python, ...(c.core.compileHook !== undefined ? { compileHook: c.core.compileHook } : {}) },
        ]);
        if (!copy.ok || code(copy) !== code(original)) different.add(short(type));
      }
    }
    expect([...swapped].sort(), "every package is swapped in at least one flow").toEqual([...converted.keys()].map(short).sort());
    expect([...different].sort()).toEqual(KNOWN_CODE_DIFFERENCES);
  }, 120_000);
});

// ---- the same mistake, built-in and custom --------------------------------------------------------------------

type Loaded = { descriptor: CustomNodeDescriptor; pythonSource: string; compileHook?: string };
const EMIT = "async def wait(properties):\n    pass\n\nasync def emit(properties):\n    return {'payload': 1, 'topic': ''}\n";
const RUN = "async def run(msg, properties):\n    pass\n";
const ref = (name: string, config: string) => ({ name, label: name, kind: "configRef", configType: `thingstudio/config/${config}`, default: "" });
const customSource = (type: string, properties: object[]): Loaded => ({
  descriptor: validateCustomNodeDescriptor({ type, kind: "source", eventSource: true, label: type, ports: { outputs: [{ name: "msg", type: "any" }] }, properties }),
  pythonSource: EMIT,
});
const customSink = (type: string, properties: object[], compileHook?: string): Loaded => ({
  descriptor: validateCustomNodeDescriptor({ type, kind: "sink", label: type, ports: { inputs: [{ name: "msg", type: "any" }] }, properties }),
  pythonSource: RUN,
  ...(compileHook !== undefined ? { compileHook } : {}),
});

const I2C = customSource("custom/sensor", [ref("i2cConfigId", "i2c-bus")]);
const UART = customSource("custom/reader", [ref("uartConfigId", "uart")]);
const NET = customSink("custom/net", [{ ...ref("wifiConfigId", "wifi"), singleton: true }]);
const uart = { id: "u", type: "thingstudio/config/uart", properties: { ...CONFIG_TYPES["thingstudio/config/uart"]!.defaults, bus: 1, tx: 17, rx: 16 } };
const wifi = { id: "w", type: "thingstudio/config/wifi", properties: { ssid: "s", password: "p", security: "password" } };
const toDebug = (...ids: string[]) => ids.map((id) => [id, 0, "d", 0]);
const STILL_A_GAP = "a custom node is now checked like a built-in: take this case out and update the list";

describe("a mistake core refuses for a built-in and lets through for a custom node", () => {
  const cases: [item: number, what: string, builtin: string, custom: Loaded, build: (type: string) => string][] = [
    [1, "two I2C configs on one bus", "thingstudio/bme280", I2C, (t) =>
      flow([node("a", t, { i2cConfigId: "x" }), node("b", t, { i2cConfigId: "y" }), DEBUG], toDebug("a", "b"), [i2cBus("x", 22), i2cBus("y", 18)])],
    [1, "an I2C pin that doesn't exist", "thingstudio/bme280", I2C, (t) =>
      flow([node("a", t, { i2cConfigId: "x" }), DEBUG], toDebug("a"), [i2cBus("x", 99)])],
    [1, "an output on the I2C bus's pin", "thingstudio/bme280", I2C, (t) =>
      flow([node("a", t, { i2cConfigId: "x" }), INJECT, node("g", "thingstudio/gpio_out", { pin: 22 }), DEBUG], [...toDebug("a"), ["i", 0, "g", 0]], [i2cBus("x", 22)])],
    [1, "a second reader on a UART", "thingstudio/uart_in", UART, (t) =>
      flow([node("a", t, { uartConfigId: "u" }), node("b", "thingstudio/uart_in", { uartConfigId: "u" }), DEBUG], toDebug("a", "b"), [uart])],
    [11, "an ADC2 pin in a flow that uses WiFi", "thingstudio/udp_send", NET, (t) =>
      flow([node("a", "thingstudio/adc", { pin: 25 }), node("b", t, { host: "192.0.2.1", port: 9, wifiConfigId: "w" })], [["a", 0, "b", 0]], [wifi])],
  ];
  it.each(cases)("item %i: %s", (_item, _what, builtin, custom, build) => {
    expect(check(build(builtin), "processor:esp32").ok, "the built-in is refused").toBe(false);
    expect(check(build(custom.descriptor.type), "processor:esp32", [custom]), STILL_A_GAP).toMatchObject({ ok: true, errors: [] });
  });

  it("item 11: WiFi self-provisioning in a flow whose only WiFi node is custom", () => {
    const marker = (type: string) =>
      computeWifiProvisionMarker({ nodes: [node("b", type, { wifiConfigId: "w" })], configs: [{ ...wifi, properties: { security: "unmanaged" } }] });
    expect(marker("thingstudio/udp_send")).not.toBeNull();
    expect(marker("custom/net"), STILL_A_GAP).toBeNull();
  });

  it("item 10: an unknown key in a descriptor is ignored, not reported", () => {
    const d = { ...sinkWith({ name: "x", label: "x", kind: "number", default: 1 }), notAKey: true };
    expect(() => validateCustomNodeDescriptor(d), STILL_A_GAP).not.toThrow();
  });
});

// ---- what only core can add -----------------------------------------------------------------------------------

describe("what only core can add", () => {
  it("names a node type outside its own package only where it already does (items 1, 11 and 12)", () => {
    const found: Record<string, string[]> = {};
    for (const raw of readdirSync(SRC, { recursive: true }) as string[]) {
      if (!/\.(ts|vue)$/.test(raw)) continue;
      const file = relative(SRC, join(SRC, raw)).split("\\").join("/");
      if (file.startsWith("node-library/core-packages/")) continue;
      const text = readFileSync(join(SRC, raw), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      const names = [...text.matchAll(/"(thingstudio\/[a-z0-9_]+)"/g)].map((m) => m[1]!).filter((t) => converted.has(t)).map(short);
      if (names.length > 0) found[file] = [...new Set(names)].sort();
    }
    expect(found).toEqual(KNOWN_NAMES);
  });

  it("has only the config node types it already had (item 14)", () => {
    expect(Object.keys(CONFIG_TYPES).map((t) => t.replace("thingstudio/config/", "")).sort()).toEqual(KNOWN_CONFIG_TYPES);
  });

  it("item 17: a compile hook can't import its bundle's own files", () => {
    const hooked = customSink("custom/hooked", [], "import shared\n\ndef compile(ctx, properties):\n    return None\n");
    const r = check(flow([INJECT, node("a", "custom/hooked")], [["i", 0, "a", 0]]), "processor:esp32", [hooked]);
    expect(r.errors.map((e) => e.message).join("\n"), STILL_A_GAP).toMatch(/no module named 'shared'/);
  });
});
