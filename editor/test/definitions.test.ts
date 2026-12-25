// SPDX-License-Identifier: Apache-2.0
// editor/test/definitions.test.ts
//
// Processor/board definitions (src/definitions/): the built-in files, the
// validator a hand-written file goes through, HELLO chipType detection, and
// the pin/SPI/I2C checks the pin-taking nodes now call.

import { describe, expect, it } from "vitest";
import { CompileError } from "../src/compiler/errors.js";
import type { GraphLink, GraphNode } from "../src/compiler/graph.js";
import type { CodegenContext } from "../src/compiler/node-definition.js";
import { BUILTIN_DEFINITION_FILES } from "../src/definitions/builtin.js";
import { buildDefinitionSet, formatPinSet, parsePinSpec, type RawDefinitionFile, installedDefinitionFiles, originSuffix, overrideLine } from "../src/definitions/definitions.js";
import { checkUart, FALLBACK_MAX_PIN, NO_TARGET_WARNING } from "../src/definitions/pin-check.js";
import { buildTarget, choiceForConnectedBoard, resolveTarget, widestGpio, type Target } from "../src/definitions/target.js";
import { inferNativeArch } from "../src/app/native-arch.js";
import { descriptor as gpioOutDescriptor, python as gpioOutPython } from "../src/node-library/core-packages/gpio-out.js";
import { buildCoreNodeDefinition } from "../src/node-library/custom-node.js";

const gpioOutNode = buildCoreNodeDefinition(gpioOutDescriptor, gpioOutPython);
import { descriptor as ebuttonDescriptor, python as ebuttonPython } from "../src/node-library/core-packages/ebutton.js";
import { descriptor as displayI2cDescriptor, python as displayI2cPython } from "../src/node-library/core-packages/display-i2c.js";
import { descriptor as displaySpiDescriptor, python as displaySpiPython } from "../src/node-library/core-packages/display-spi.js";

const displaySpiNode = buildCoreNodeDefinition(displaySpiDescriptor, displaySpiPython);
const displayI2cNode = buildCoreNodeDefinition(displayI2cDescriptor, displayI2cPython);

const ebuttonNode = buildCoreNodeDefinition(ebuttonDescriptor, ebuttonPython);
import { descriptor as neopixelDescriptor, python as neopixelPython } from "../src/node-library/core-packages/neopixel.js";
const neopixelNode = buildCoreNodeDefinition(neopixelDescriptor, neopixelPython);

const defs = buildDefinitionSet(BUILTIN_DEFINITION_FILES, []);

function targetFor(choice: string): Target {
  const r = resolveTarget(defs, choice, null);
  if (!r.target) throw new Error(`no target for ${choice}`);
  return r.target;
}

function ctxFor(target: Target | null): CodegenContext & { warnings: string[] } {
  const warnings: string[] = [];
  let n = 0;
  return {
    warnings,
    target,
    warn: (m) => {
      if (!warnings.includes(m)) warnings.push(m);
    },
    uniqueName: (hint) => `_${hint}_${++n}`,
    resolveConfig: () => ({}),
  };
}

function node(type: string, properties: Record<string, unknown>): GraphNode {
  return { id: "1", type, properties };
}

function user(kind: "processor" | "board", id: string, data: unknown): RawDefinitionFile {
  return { kind, id, source: `~/.thingstudio/${kind === "processor" ? "processors" : "boards"}/${id}.json`, data };
}

const minimalProcessor = { name: "Test", match: ["TEST1"], nativeArch: "armv6m", gpio: ["0-9"] };

describe("built-in definitions", () => {
  it("all load with no problems", () => {
    expect(defs.problems).toEqual([]);
    expect([...defs.processors.keys()].sort()).toEqual(["esp32", "esp32-c3", "esp32-c5", "esp32-s2", "esp32-s3", "esp8266", "nrf52840", "rp2040", "rp2350", "stm32f405"]);
    expect([...defs.boards.keys()].sort()).toEqual(["ai-thinker-esp32-cam", "cyd", "esp32-c5-340x", "freenove-s3-4in", "heltec-wifi-lora-32-v3", "kitchen-sink-c3", "lilygo-t-call", "lolin-s2-mini", "luatos-esp32c3-core", "pico", "pico-2", "pico-w", "pyboard-v10", "ttgo-t-display", "ucompute", "ucompute-junior", "ucompute-junior-2", "wemos-d1-mini", "wemos-d1-r32", "xiao-nrf52840"]);
  });

  it("FALLBACK_MAX_PIN is the widest range any built-in processor has", () => {
    expect(Math.max(...widestGpio(defs))).toBe(FALLBACK_MAX_PIN);
  });

  it("keeps each processor's native arch in step with inferNativeArch's MCU mapping", () => {
    const samples: Record<string, string> = {
      esp32: "Generic ESP32 module with ESP32",
      "esp32-s2": "LOLIN_S2_MINI with ESP32-S2FN4R2",
      "esp32-s3": "Generic ESP32S3 module with ESP32-S3",
      "esp32-c3": "LuatOS-Core-ESP32C3 with ESP32C3",
      "esp32-c5": "ESP32C5 module with ESP32C5",
      esp8266: "ESP module with ESP8266",
      rp2040: "Raspberry Pi Pico W with RP2040",
      rp2350: "Raspberry Pi Pico2 with RP2350",
      stm32f405: "PYBv1.0 with STM32F405RG",
    };
    for (const [id, chipType] of Object.entries(samples)) {
      const p = defs.processors.get(id)!;
      expect({ arch: p.nativeArch, confirmed: p.nativeArchConfirmed }).toEqual(inferNativeArch(chipType));
    }
  });
});

describe("definition file validation", () => {
  it("parses pin specs and formats pin sets", () => {
    expect(parsePinSpec("6-9", "x")).toEqual([6, 7, 8, 9]);
    expect(parsePinSpec(" 5 ", "x")).toEqual([5]);
    expect(() => parsePinSpec("9-6", "x")).toThrow(/valid range/);
    expect(() => parsePinSpec("a", "x")).toThrow(/isn't a pin/);
    expect(formatPinSet([3, 0, 1, 2, 5, 7, 8])).toBe("0-3, 5, 7-8");
  });

  it("accepts a minimal user processor and board", () => {
    const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [
      user("processor", "test-chip", minimalProcessor),
      user("board", "test-board", { name: "Test board", processor: "test-chip", match: [], pins: { LED: 3 } }),
    ]);
    expect(set.problems).toEqual([]);
    expect(set.boards.get("test-board")!.pins.get("LED")).toBe(3);
  });

  it("rejects an unknown key, naming it -- a typo must not silently disable a check", () => {
    const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("processor", "typo", { ...minimalProcessor, reserverd: { "1": "x" } })]);
    expect(set.processors.has("typo")).toBe(false);
    expect(set.problems).toHaveLength(1);
    expect(set.problems[0]!.message).toMatch(/unknown key "reserverd"/);
    expect(set.problems[0]!.source).toBe("~/.thingstudio/processors/typo.json");
  });

  it("rejects missing required keys, bad pins, and pins outside gpio", () => {
    const cases: [unknown, RegExp][] = [
      [{ ...minimalProcessor, gpio: undefined }, /missing required key "gpio"/],
      [{ ...minimalProcessor, gpio: ["0-x"] }, /isn't a pin or a range/],
      [{ ...minimalProcessor, inputOnly: [12] }, /"inputOnly": GPIO 12 isn't in "gpio"/],
      [{ ...minimalProcessor, avoid: { "3": "" } }, /reason must be a non-empty string/],
      [{ ...minimalProcessor, spi: { buses: { one: {} } } }, /bus id "one" must be a number/],
      [[], /must be a JSON object/],
    ];
    for (const [data, re] of cases) {
      const set = buildDefinitionSet([], [user("processor", "bad", data)]);
      expect(set.problems[0]?.message).toMatch(re);
    }
  });

  it("rejects a board naming an unknown processor, or a pin its processor lacks", () => {
    const a = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "b", { name: "B", processor: "esp99", match: [], pins: {} })]);
    expect(a.problems[0]!.message).toMatch(/no processor "esp99"/);
    const b = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "b", { name: "B", processor: "rp2040", match: [], pins: { LED: 40 } })]);
    expect(b.problems[0]!.message).toMatch(/GPIO 40 doesn't exist on this board/);
  });

  it("takes addressable LED labels from pins, and rejects one that isn't there", () => {
    const board = { name: "B", processor: "esp32-c3", match: [], pins: { RGB_LED: 8 } };
    const ok = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "b", { ...board, addressable: ["RGB_LED"] })]);
    expect(ok.problems).toEqual([]);
    expect([...ok.boards.get("b")!.addressable]).toEqual(["RGB_LED"]);
    const bad = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "b", { ...board, addressable: ["LED"] })]);
    expect(bad.problems[0]?.message).toMatch(/"addressable": "LED" isn't a label in "pins"/);
  });

  it("rejects a board's free pin that it also reserves or avoids, or doesn't have", () => {
    const board = { name: "B", processor: "esp32-c3", match: [], pins: {} };
    const cases: [unknown, RegExp][] = [
      [{ ...board, free: [12], reserved: { "12": "x" } }, /"free": GPIO 12 is also in this board's own "reserved"/],
      [{ ...board, free: [12], avoid: { "12": "x" } }, /"free": GPIO 12 is also in this board's own "avoid"/],
      [{ ...board, free: [30] }, /"free": GPIO 30 isn't in "gpio"/],
    ];
    for (const [data, re] of cases) {
      expect(buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "b", data)]).problems[0]?.message).toMatch(re);
    }
  });

  it("rejects a file name that isn't a plain id", () => {
    const set = buildDefinitionSet([], [user("processor", "My Chip", minimalProcessor)]);
    expect(set.problems[0]!.message).toMatch(/file name "My Chip"/);
  });

  it("lets a valid user file replace a built-in, and reports it", () => {
    const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [
      user("board", "pico", { name: "My Pico", processor: "rp2040", match: ["Raspberry Pi Pico"], pins: { LED: 25, BUZZER: 15 } }),
    ]);
    expect(set.boards.get("pico")!.name).toBe("My Pico");
    expect(set.overrides.map(overrideLine)).toEqual(["[definitions] your boards/pico.json replaces the built-in"]);
    expect(originSuffix(set, "board", "pico")).toBe(" (yours)");
    expect(originSuffix(set, "board", "pico-w")).toBe("");
  });

  it("doesn't report an untouched copy of a built-in as an override", () => {
    const pico = BUILTIN_DEFINITION_FILES.find((f) => f.kind === "board" && f.id === "pico")!;
    const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "pico", JSON.parse(JSON.stringify(pico.data)))]);
    expect(set.overrides).toEqual([]);
    expect(set.problems).toEqual([]);
  });

  it("uses a user's own definition under another name beside the built-ins", () => {
    const custom = user("board", "my-pico", { name: "My Pico", processor: "rp2040", match: ["Raspberry Pi Pico"], pins: { LED: 25 } });
    const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [custom]);
    expect(set.overrides).toEqual([]);
    expect(set.boards.get("my-pico")!.name).toBe("My Pico");
    expect(set.boards.get("pico")!.name).toBe("Raspberry Pi Pico");
  });

  it("keeps the built-in and reports the problem when a replacing user file is invalid", () => {
    const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "pico", { name: "My Pico" })]);
    expect(set.boards.get("pico")!.name).toBe("Raspberry Pi Pico");
    expect(set.problems[0]!.message).toMatch(/missing required key "processor"/);
  });

  // package-index SPEC §12: the user's own, then Extras, then the built-in, then any other index.
  describe("with add-ons", () => {
    const pico = (name: string) => ({ name, processor: "rp2040", match: [], pins: {} });
    const from = (label: string, id: string, data: unknown, overBuiltins = true, kind: "board" | "processor" = "board"): RawDefinitionFile => ({
      kind, id, source: `${kind}s/${id}.json from ${label}`, data, addOn: { label, overBuiltins },
    });

    it("an Extras add-on replaces the built-in, and the user's file replaces that", () => {
      const extras = from("Extras cyd 1.2.0", "pico", pico("Extras Pico"));
      const one = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [extras]);
      expect(one.boards.get("pico")!.name).toBe("Extras Pico");
      expect(one.overrides.map(overrideLine)).toEqual(["[add-ons] board pico from Extras cyd 1.2.0 replaces the built-in"]);
      expect(originSuffix(one, "board", "pico")).toBe(" (Extras cyd 1.2.0)");

      const both = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "pico", pico("My Pico")), extras]);
      expect(both.boards.get("pico")!.name).toBe("My Pico");
      expect(both.overrides.map(overrideLine)).toEqual([
        "[add-ons] board pico from Extras cyd 1.2.0 replaces the built-in",
        "[add-ons] your boards/pico.json replaces pico from Extras cyd 1.2.0",
      ]);
    });

    it("does the same for processors, and a board can name an add-on's", () => {
      const chip = from("Extras chip 1.0.0", "newchip", minimalProcessor, true, "processor");
      const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [
        user("board", "mine", { name: "Mine", processor: "newchip", match: [], pins: { LED: 3 } }),
        chip,
        from("Extras chip 1.0.0", "rp2040", { ...minimalProcessor, name: "Extras RP2040", gpio: ["0-29"] }, true, "processor"),
      ]);
      expect(set.boards.get("mine")!.processor).toBe("newchip");
      expect(set.processors.get("rp2040")!.name).toBe("Extras RP2040");
      expect(set.overrides.map(overrideLine)).toEqual(["[add-ons] processor rp2040 from Extras chip 1.0.0 replaces the built-in"]);
    });

    it("the earlier of two add-ons wins", () => {
      const set = buildDefinitionSet([], [
        user("processor", "rp2040", minimalProcessor),
        from("Extras a 1.0.0", "x", pico("A")),
        from("Extras b 1.0.0", "x", pico("B")),
      ]);
      expect(set.boards.get("x")!.name).toBe("A");
      expect(set.overrides.map(overrideLine)).toEqual(["[add-ons] board x from Extras a 1.0.0 replaces x from Extras b 1.0.0"]);
    });

    it("an add-on from a later index adds, and replaces nothing", () => {
      const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [
        user("board", "mine", pico("Mine")),
        from("Extras a 1.0.0", "x", pico("X")),
        ...["mine", "x", "pico", "new"].map((id) => from("Other o 1.0.0", id, pico("Other"), false)),
        from("Other p 1.0.0", "new", pico("Later"), false),
      ]);
      expect(["mine", "x", "pico", "new"].map((id) => set.boards.get(id)!.name)).toEqual(["Mine", "X", "Raspberry Pi Pico", "Other"]);
      expect(set.problems.map((p) => `${p.source}: ${p.message}`)).toEqual([
        "boards/mine.json from Other o 1.0.0: ~/.thingstudio/boards/mine.json has the same id and is used instead",
        "boards/x.json from Other o 1.0.0: Extras a 1.0.0 has the same id and is used instead",
        "boards/pico.json from Other o 1.0.0: the built-in has the same id and is used instead",
        "boards/new.json from Other p 1.0.0: Other o 1.0.0 has the same id and is used instead",
      ]);
      expect(set.overrides).toEqual([]);
    });

    it("a broken file leaves the next one in use, and says which file", () => {
      const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [user("board", "pico", { name: "typo" }), from("Extras a 1.0.0", "pico", pico("Extras Pico"))]);
      expect(set.boards.get("pico")!.name).toBe("Extras Pico");
      expect(set.problems.map((p) => p.source)).toEqual(["~/.thingstudio/boards/pico.json"]);
    });

    it("reads both origins from the backend's listing", () => {
      const entry = { name: "x", valid: true, error: null, data: {} };
      const files = installedDefinitionFiles({
        processors: [],
        boards: [{ ...entry, file: "/data/boards/x.json", addOn: null }, { ...entry, addOn: { label: "Extras a 1.0.0", overBuiltins: true } }],
      });
      expect(files.map((f) => [f.source, f.addOn?.label])).toEqual([["/data/boards/x.json", undefined], ["boards/x.json from Extras a 1.0.0", "Extras a 1.0.0"]]);
    });
  });

  it("passes a file's JSON syntax error straight through as a problem", () => {
    const set = buildDefinitionSet(BUILTIN_DEFINITION_FILES, [
      { kind: "board", id: "broken", source: "~/.thingstudio/boards/broken.json", data: null, parseError: "Expecting ',' delimiter: line 3 column 5" },
    ]);
    expect(set.problems).toEqual([
      { kind: "board", id: "broken", source: "~/.thingstudio/boards/broken.json", message: "Expecting ',' delimiter: line 3 column 5" },
    ]);
  });
});

describe("target resolution from HELLO chipType", () => {
  const detect = (chipType: string): string | null => {
    const t = resolveTarget(defs, "auto", chipType).target;
    return t ? `${t.board?.id ?? "-"}/${t.processor.id}` : null;
  };

  it("recognises every board seen on real hardware by its exact board name", () => {
    expect(detect("LOLIN_S2_MINI with ESP32-S2FN4R2")).toBe("lolin-s2-mini/esp32-s2");
    expect(detect("Raspberry Pi Pico with RP2040")).toBe("pico/rp2040");
    expect(detect("Raspberry Pi Pico W with RP2040")).toBe("pico-w/rp2040");
    expect(detect("Raspberry Pi Pico2 with RP2350")).toBe("pico-2/rp2350");
    expect(detect("PYBv1.0 with STM32F405RG")).toBe("pyboard-v10/stm32f405");
  });

  it("falls back to the processor alone when the board isn't known (the CYD reports as a generic ESP32)", () => {
    expect(detect("Generic ESP32 module with ESP32")).toBe("-/esp32");
    expect(detect("LuatOS-Core-ESP32C3 with ESP32C3")).toBe("-/esp32-c3");
    expect(detect("Generic ESP32S3 module with ESP32-S3")).toBe("-/esp32-s3");
    expect(detect("ESP module with ESP8266")).toBe("-/esp8266");
  });

  it("prefers the longest processor match (ESP32-S2 over ESP32)", () => {
    expect(detect("Some S2 board with ESP32S2")).toBe("-/esp32-s2");
    // MicroPython's ESP32_GENERIC_C5 names itself "ESP32C5 module" / "ESP32-C5" (mpconfigboard.h).
    expect(detect("ESP32C5 module with ESP32-C5")).toBe("-/esp32-c5");
  });

  it("returns no target, with a note saying what to do, for an unknown chip or no board", () => {
    const r = resolveTarget(defs, "auto", "Mystery board with XYZ123");
    expect(r.target).toBeNull();
    expect(r.note).toMatch(/Pick your board in the Board menu/);
    expect(resolveTarget(defs, "auto", null).target).toBeNull();
  });

  it("uses a manual pick over detection, and flags a processor mismatch", () => {
    const r = resolveTarget(defs, "board:cyd", "Raspberry Pi Pico with RP2040");
    expect(r.target!.label).toBe("CYD (ESP32-2432S028, ST7789) (ESP32)");
    expect(r.how).toBe("manual");
    expect(r.mismatch).toMatch(/connected board reports "Raspberry Pi Pico with RP2040"/);
    expect(resolveTarget(defs, "board:cyd", "Generic ESP32 module with ESP32").mismatch).toBeNull();
  });

  it("drops a manual pick back to Auto when a board with a different processor connects", () => {
    const r = choiceForConnectedBoard(defs, "board:cyd", "Raspberry Pi Pico with RP2040");
    expect(r.choice).toBe("auto");
    expect(r.note).toMatch(/was set to CYD .* Switched it back to Auto \(Raspberry Pi Pico \(RP2040\)\)/);
    expect(choiceForConnectedBoard(defs, "processor:esp32-s3", "LOLIN_S2_MINI with ESP32-S2FN4R2").choice).toBe("auto");
  });

  it("keeps a manual pick for the same processor, Auto, and picks it can't judge", () => {
    expect(choiceForConnectedBoard(defs, "board:cyd", "Generic ESP32 module with ESP32")).toEqual({ choice: "board:cyd", note: null });
    expect(choiceForConnectedBoard(defs, "auto", "Raspberry Pi Pico with RP2040")).toEqual({ choice: "auto", note: null });
    expect(choiceForConnectedBoard(defs, "board:cyd", "Mystery board with XYZ123")).toEqual({ choice: "board:cyd", note: null });
  });

  it("carries on as Auto, and says so, when a manual pick no longer exists", () => {
    const r = resolveTarget(defs, "board:gone", "Raspberry Pi Pico with RP2040");
    expect(r.target!.board!.id).toBe("pico");
    expect(r.note).toMatch(/"board:gone" isn't defined any more/);
  });

  it("lets a board's own reserved entry override the processor's avoid entry", () => {
    const t = targetFor("board:lolin-s2-mini");
    expect(t.reserved.has(19)).toBe(true);
    expect(t.avoid.has(19)).toBe(false);
  });

  it("lifts the processor's reserved and avoid entries for a board's free pins, and only those", () => {
    expect(targetFor("processor:esp32-c3").reserved.has(12)).toBe(true);
    const t = targetFor("board:luatos-esp32c3-core");
    expect(t.reserved.has(12)).toBe(false);
    expect(t.reserved.has(13)).toBe(false);
    expect(t.avoid.has(12)).toBe(false);
    expect(t.reserved.has(11)).toBe(true);
    expect(t.avoid.has(8)).toBe(true);
  });

  it("narrows the pin set on a board with a smaller package (Pico 2 is RP2350A)", () => {
    const maxPin = (t: Target) => Math.max(...[...t.gpio].filter((p): p is number => typeof p === "number"));
    expect(maxPin(targetFor("board:pico-2"))).toBe(29);
    expect(maxPin(targetFor("processor:rp2350"))).toBe(47);
  });
});

describe("pin checks in nodes", () => {
  const gpioOut = (pin: unknown, target: Target | null) => {
    const ctx = ctxFor(target);
    gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin }), ctx);
    return ctx.warnings;
  };

  it("accepts S2 pins above the old 0-39 limit, and rejects pins the chip doesn't have", () => {
    expect(gpioOut(40, targetFor("board:lolin-s2-mini"))).toEqual([]);
    expect(() => gpioOut(23, targetFor("board:lolin-s2-mini"))).toThrow(/23 doesn't exist on LOLIN S2 Mini \(ESP32-S2\)\. Pins: 0-21, 26-46/);
    expect(() => gpioOut(30, targetFor("processor:rp2040"))).toThrow(/doesn't exist on RP2040/);
  });

  it("rejects reserved pins with the reason, and outputs on input-only pins", () => {
    expect(() => gpioOut(25, targetFor("board:pico-w"))).toThrow(/25 can't be used on Raspberry Pi Pico W \(RP2040\): Wired to the WiFi chip/);
    expect(() => gpioOut(8, targetFor("processor:esp32"))).toThrow(/Wired to the flash chip/);
    expect(() => gpioOut(46, targetFor("processor:esp32-s2"))).toThrow(/input-only on ESP32-S2/);
  });

  it("warns, but compiles, for an avoid pin", () => {
    expect(gpioOut(45, targetFor("board:lolin-s2-mini"))).toEqual([
      expect.stringContaining("45 on LOLIN S2 Mini (ESP32-S2): Strapping pin. Sets flash voltage at reset."),
    ]);
    expect(gpioOut(15, targetFor("board:lolin-s2-mini"))).toEqual([]);
  });

  it("drops the processor's avoid warning for a pin the board labels, but keeps the board's own", () => {
    expect(gpioOut(0, targetFor("processor:esp32-s2"))).toHaveLength(1);
    expect(gpioOut(0, targetFor("board:lolin-s2-mini"))).toEqual([]);
    expect(gpioOut(24, targetFor("board:pico"))).toEqual([expect.stringContaining("24 on Raspberry Pi Pico (RP2040): Senses USB power (VBUS).")]);
  });

  it("warns when gpio out drives a board's addressable LED, and not when neopixel does", () => {
    const t = targetFor("board:esp32-c5-340x");
    expect(gpioOut(27, t)).toEqual([expect.stringContaining("27 is RGB_LED on ESP32-C5-340X (ESP32-C5), an addressable LED")]);
    const ctx = ctxFor(t);
    neopixelNode.codegenSink!(node("thingstudio/neopixel", { pin: 27, count: 1, order: "GRB", nodeId: "" }), ctx);
    expect(ctx.warnings.filter((w) => w.includes("addressable"))).toEqual([]);
    expect(gpioOut(27, targetFor("processor:esp32-c5")).filter((w) => w.includes("addressable"))).toEqual([]);
  });

  it("compiles the LuatOS ESP32C3-CORE's LEDs with no warning, but still stops on GPIO 11", () => {
    const t = targetFor("board:luatos-esp32c3-core");
    expect(gpioOut(12, t)).toEqual([]);
    expect(gpioOut(13, t)).toEqual([]);
    expect(() => gpioOut(11, t)).toThrow(/Powers the flash chip/);
    expect(() => gpioOut(12, targetFor("processor:esp32-c3"))).toThrow(/Wired to the flash chip/);
  });

  it("with no target, allows 0-48 and named pins, and warns once that checks are limited", () => {
    expect(gpioOut(40, null)).toEqual([NO_TARGET_WARNING]);
    expect(() => gpioOut(49, null)).toThrow(/out of range \(0-48/);
    expect(gpioOut("X1", null)).toEqual([NO_TARGET_WARNING]);
    expect(() => gpioOut("2x", null)).toThrow(/isn't a GPIO number or a pin name/);
  });

  it("warns when a pull resistor is asked of a pin without one", () => {
    const ctx = ctxFor(targetFor("processor:esp32"));
    ebuttonNode.codegenEventSource!(node("thingstudio/ebutton", { pin: 34, pull: "up" }), ctx);
    expect(ctx.warnings.join("\n")).toMatch(/no internal pull resistor on ESP32/);
    const ok = ctxFor(targetFor("processor:esp32"));
    ebuttonNode.codegenEventSource!(node("thingstudio/ebutton", { pin: 34 }), ok);
    expect(ok.warnings).toEqual([]);
  });

  it("works through compile() end to end: warnings come back on the result", async () => {
    const { compile } = await import("../src/compiler/compile.js");
    const { buildRegistry } = await import("../src/node-library/registry.js");
    const graph = {
      nodes: [
        { id: "1", type: "thingstudio/inject", properties: { payloadType: "bool", payloadValue: "true" } },
        { id: "2", type: "thingstudio/gpio_out", properties: { pin: 45 } },
      ],
      links: [[1, "1", 0, "2", 0, "bool"]] as GraphLink[],
    };
    const result = compile(graph, buildRegistry(), { target: targetFor("board:lolin-s2-mini") });
    expect(result.warnings).toHaveLength(1);
    expect(() => compile({ ...graph, nodes: [graph.nodes[0]!, { id: "2", type: "thingstudio/gpio_out", properties: { pin: 22 } }] }, buildRegistry(), { target: targetFor("board:lolin-s2-mini") })).toThrow(CompileError);
  });
});

describe("SPI and I2C checks", () => {
  const cydDisplay = { controller: "st7789", spiBus: 2, sck: 14, mosi: 13, dc: 2, cs: 15, reset: -1, backlight: 21, width: 240, height: 320 };
  const spi = (props: Record<string, unknown>, target: Target | null) => {
    const ctx = ctxFor(target);
    displaySpiNode.codegenSink!(node("thingstudio/display_spi", props), ctx);
    return ctx.warnings;
  };

  it("accepts the CYD's tested setup (bus 2, pins 14/13, 27 MHz)", () => {
    expect(spi({ ...cydDisplay, baudrate: 27000000 }, targetFor("board:cyd"))).toEqual([]);
  });

  it("rejects the CYD at 40 MHz on those pins -- the setting that crashed it -- and points at bus 1", () => {
    expect(() => spi({ ...cydDisplay, baudrate: 40000000 }, targetFor("board:cyd"))).toThrow(
      /baudrate 40 MHz is too fast for these pins on CYD.*Use 27 MHz or less, or move SCK and MOSI to bus 2's fast pins \(18 and 23\)\. These pins are SPI bus 1's fast pins, so spiBus 1 would also work\./,
    );
    expect(spi({ ...cydDisplay, spiBus: 1, baudrate: 40000000 }, targetFor("board:cyd"))).toEqual([]);
  });

  it("rejects an SPI bus the chip doesn't have (ESP32-C3 has only bus 1)", () => {
    expect(() => spi({ ...cydDisplay, sck: 6, mosi: 7, dc: 3, cs: 10, backlight: -1, baudrate: 40000000 }, targetFor("processor:esp32-c3"))).toThrow(
      /spiBus 2 doesn't exist on ESP32-C3\. SPI buses: 1/,
    );
  });

  it("rejects RP2040 pins that can't carry the chosen bus's signal", () => {
    const pico = { ...cydDisplay, spiBus: 0, sck: 18, mosi: 19, dc: 20, cs: 17, backlight: -1, baudrate: 40000000 };
    expect(spi(pico, targetFor("board:pico"))).toEqual([]);
    expect(() => spi({ ...pico, sck: 10 }, targetFor("board:pico"))).toThrow(/sck pin 10 can't be SPI bus 0 SCK on Raspberry Pi Pico \(RP2040\)\. Use one of: 2, 6, 18, 22/);
    expect(() => spi({ ...pico, baudrate: 70000000 }, targetFor("board:pico"))).toThrow(/faster than .* SPI maximum of 62.5 MHz/);
  });

  it("checks I2C bus and pins on RP2040, and bus count on ESP32-C3", () => {
    const i2c = (props: Record<string, unknown>, target: Target) => displayI2cNode.codegenSink!(node("thingstudio/display_i2c", props), ctxFor(target));
    expect(() => i2c({ i2cBus: 0, scl: 5, sda: 4 }, targetFor("board:pico"))).not.toThrow();
    expect(() => i2c({ i2cBus: 1, scl: 5, sda: 4 }, targetFor("board:pico"))).toThrow(/scl pin 5 can't be I2C bus 1 SCL/);
    expect(() => i2c({ i2cBus: 1, scl: 5, sda: 4 }, targetFor("processor:esp32-c3"))).toThrow(/i2cBus 1 doesn't exist on ESP32-C3/);
  });

  it("refuses every I2C and SPI bus on a processor that lists none (SPI on the ESP8266, which takes other settings)", () => {
    const i2c = (target: Target, i2cBus = 0) => displayI2cNode.codegenSink!(node("thingstudio/display_i2c", { i2cBus, scl: 5, sda: 4 }), ctxFor(target));
    const none = buildDefinitionSet([], [user("processor", "none", { ...minimalProcessor, i2c: { buses: {} } })]);
    expect(() => i2c(buildTarget(none.processors.get("none")!, null))).toThrow(/has no I2C bus a flow can use/);
    const d1 = targetFor("board:wemos-d1-mini");
    expect(() => i2c(d1)).not.toThrow();
    expect(() => i2c(d1, 1)).toThrow(/i2cBus 1 doesn't exist on/);
    expect(() => spi({ ...cydDisplay, spiBus: 1, sck: 14, mosi: 13, dc: 4, cs: 15, backlight: -1, baudrate: 20000000 }, d1)).toThrow(/has no SPI bus a flow can use/);
  });

  it("skips bus checks with no target", () => {
    expect(spi({ ...cydDisplay, baudrate: 40000000 }, null)).toEqual([NO_TARGET_WARNING]);
  });
});

describe("UARTs (board-descriptor 1.1)", () => {
  it("parses a processor's uart and rejects a bad one", () => {
    const ok = buildDefinitionSet([], [user("processor", "u", { ...minimalProcessor, uart: { buses: { "1": {}, "0": { pins: { tx: [0], rx: [1] } } } } })]);
    expect(ok.problems).toEqual([]);
    expect(ok.processors.get("u")!.uart!.buses.get(0)!.pins!.tx).toEqual([0]);
    const cases: [unknown, RegExp][] = [
      [{ buses: { one: {} } }, /bus id "one" must be a number/],
      [{ buses: { "1": { pins: { tx: [12] } } } }, /GPIO 12 isn't in "gpio"/],
      [{ buses: { "1": { pins: { cts: [1] } } } }, /unknown key "cts"/],
    ];
    for (const [uart, re] of cases) {
      const set = buildDefinitionSet([], [user("processor", "bad", { ...minimalProcessor, uart })]);
      expect(set.problems[0]?.message).toMatch(re);
    }
  });

  it("leaves UART0 out on the ESP32 family: it carries the link to ThingStudio", () => {
    for (const id of ["esp32", "esp32-s2", "esp32-s3", "esp32-c3", "esp32-c5"]) {
      const buses = targetFor(`processor:${id}`).processor.uart!.buses;
      expect(buses.size).toBeGreaterThan(0);
      expect(buses.has(0)).toBe(false);
    }
  });

  it("checks the UART number and, on the RP2 family, its pins", () => {
    const pins = { tx: 27, rx: 26 };
    expect(() => checkUart(ctxFor(targetFor("processor:esp32")), "uart", 2, pins)).not.toThrow();
    expect(() => checkUart(ctxFor(targetFor("processor:esp32")), "uart", 0, pins)).toThrow(/UART 0 can't be used on ESP32. A flow can use UART 1 or 2./);
    expect(() => checkUart(ctxFor(targetFor("board:pico")), "uart", 0, { tx: 0, rx: 1 })).not.toThrow();
    expect(() => checkUart(ctxFor(targetFor("board:pico")), "uart", 0, { tx: 4, rx: 1 })).toThrow(/tx pin 4 can't be UART 0 TX/);
    expect(() => checkUart(ctxFor(targetFor("processor:stm32f405")), "uart", 1, { tx: "X9", rx: "X10" })).toThrow(/has no UART a flow can use/);
    expect(() => checkUart(ctxFor(null), "uart", 0, pins)).not.toThrow();
  });
});

describe("buildTarget", () => {
  it("labels a processor-only target with just the processor name", () => {
    expect(buildTarget(defs.processors.get("esp32")!, null).label).toBe("ESP32");
  });
});

describe("named pins (processors whose pins aren't numbered, e.g. the STM32 pyboard)", () => {
  const namedProcessor = { name: "Pyboard", match: ["STM32F405"], nativeArch: "armv7emsp", gpio: ["X1", "X2", "Y1", "Y2"] };
  const defSet = (board?: unknown) =>
    buildDefinitionSet([], [
      user("processor", "pyboard", namedProcessor),
      ...(board === undefined ? [] : [user("board", "pyboard-v1", board)]),
    ]);
  const namedTarget = () => buildTarget(defSet().processors.get("pyboard")!, null);

  it("parses named pins, a named board, and mixed sets; formats names after the numeric ranges", () => {
    const set = defSet({ name: "Pyboard v1.0", processor: "pyboard", match: ["PYBv1.0"], pins: { LED_RED: "X1", USER: "X2" } });
    expect(set.problems).toEqual([]);
    expect(set.processors.get("pyboard")!.gpio.has("X1")).toBe(true);
    expect(set.boards.get("pyboard-v1")!.pins.get("LED_RED")).toBe("X1");
    expect(formatPinSet([3, "X1", 1, 2, "A13", 5])).toBe("1-3, 5, A13, X1");
  });

  it("resolves a header value that names a pin to that pin, leaving other strings as labels", () => {
    const set = defSet({
      name: "Pyboard v1.0",
      processor: "pyboard",
      match: [],
      pins: {},
      header: { "1": "X1", "2": "GND", "3": "X2" },
    });
    const header = set.boards.get("pyboard-v1")!.header;
    expect(header.get("1")).toBe("X1");
    expect(header.get("2")).toBe("GND");
    expect(header.get("3")).toBe("X2");
  });

  it("refuses a header that names the same pin twice", () => {
    const set = defSet({ name: "B", processor: "pyboard", match: [], pins: {}, header: { "1": "X1", "2": "X1" } });
    expect(set.problems[0]!.message).toMatch(/pin X1 is already on header pin 1/);
  });

  it("checks a named pin against the target, and emits it as a quoted Python literal", () => {
    const t = namedTarget();
    const ok = ctxFor(t);
    const result = gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin: "X1" }), ok);
    expect(result.statements![0]!.code).toContain('"pin": "X1"');
    expect(result.statements![0]!.code).toContain("machine.Pin(properties['pin']");
    expect(() => gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin: "Z9" }), ctxFor(t))).toThrow(/Z9 doesn't exist on Pyboard/);
    // A numeric pin isn't on a named-pin board.
    expect(() => gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin: 5 }), ctxFor(t))).toThrow(/5 doesn't exist on Pyboard/);
  });

  it("explains a number/name mismatch instead of a bare 'doesn't exist'", () => {
    const named = namedTarget();
    expect(() => gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin: 15 }), ctxFor(named))).toThrow(
      /doesn't exist on Pyboard -- this board names its pins \(X1, X2, Y1\), it has no GPIO numbers\. Pins: /,
    );
    expect(() => gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin: "X1" }), ctxFor(targetFor("processor:esp32")))).toThrow(
      /doesn't exist on ESP32 -- this board uses GPIO numbers, not pin names\. Pins: /,
    );
  });

  it("gates a named pin behind the pin pattern, not arbitrary text", () => {
    expect(() => gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin: "not a pin" }), ctxFor(namedTarget()))).toThrow(/isn't a GPIO number or a pin name/);
  });

  it("exposes and labels the built-in pyboard's onboard LEDs and switch", () => {
    const t = targetFor("board:pyboard-v10");
    expect(t.gpio.has("A13")).toBe(true);
    expect(t.pinLabels.get("A13")).toEqual(["LED_RED"]);
    expect(t.pinLabels.get("A15")).toEqual(["LED_YELLOW"]);
    expect(t.pinLabels.get("X17")).toEqual(["SW"]);
    expect(() => gpioOutNode.codegenSink!(node("thingstudio/gpio_out", { pin: "A13" }), ctxFor(t))).not.toThrow();
  });
});

describe("how a chip family is flashed (decisions/firmware-catalogue.md)", () => {
  it("the family owns the tool, the chip id and the address", () => {
    expect(defs.processors.get("esp32")!.flash).toEqual({ tool: "esptool", chip: "esp32", address: 4096, uf2BoardIds: [] });
    expect(defs.processors.get("esp32-s2")!.flash).toEqual({ tool: "esptool", chip: "esp32s2", address: 4096, uf2BoardIds: [] });
    expect(defs.processors.get("esp32-s3")!.flash).toEqual({ tool: "esptool", chip: "esp32s3", address: 0, uf2BoardIds: [] });
    expect(defs.processors.get("esp32-c3")!.flash).toEqual({ tool: "esptool", chip: "esp32c3", address: 0, uf2BoardIds: [] });
    expect(defs.processors.get("rp2040")!.flash).toEqual({ tool: "uf2", chip: null, address: 0, uf2BoardIds: ["RPI-RP2"] });
    // Every UF2 chip says what its bootloader drive calls itself, so the install dialog can match a drive to it.
    for (const p of defs.processors.values()) {
      if (p.flash?.tool === "uf2") expect(p.flash.uf2BoardIds.length, p.id).toBeGreaterThan(0);
    }
    // No dfu tool yet, so the pyboard is not flashable from the editor.
    expect(defs.processors.get("stm32f405")!.flash).toBeNull();
  });

  it("a board points at a catalogue build and never names an image", () => {
    // The D1 R32 takes Thingstudio's classic-ESP32 image too (Mike, 2026-10-31: advise the custom image over
    // stock for standard ESP32s); the flash dialog preselects it from the board's variant.
    expect(defs.boards.get("wemos-d1-r32")!.variant).toBe("thingstudio-classic-esp32");
    expect(defs.boards.get("pico")!.variant).toBe("rpi-pico");
    expect(defs.boards.get("pyboard-v10")!.variant).toBeNull();
    // The CYD takes Thingstudio's own image: that is the board the image was built and tested for. The image it
    // names is in firmware/targets/classic-esp32/tested.json (firmware-assets.test.ts asserts that), and the next build
    // replaces the version, not the board file.
    expect(defs.boards.get("cyd")!.variant).toBe("thingstudio-classic-esp32");
    // The C5 and C3 boards take their chips' Thingstudio images from v0.12.0 (Mike, 2026-11-06): on stock, the C5
    // could not redeploy a BLE flow; on its image it redeploys with 100 KB to spare.
    expect(defs.boards.get("esp32-c5-340x")!.variant).toBe("thingstudio-esp32-c5");
    expect(defs.boards.get("luatos-esp32c3-core")!.variant).toBe("thingstudio-esp32-c3");
    expect(defs.boards.get("kitchen-sink-c3")!.variant).toBe("thingstudio-esp32-c3");
  });

  it("every board's variant names a build the catalogue has, of that board's family", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const catalogue = JSON.parse(
      readFileSync(join(__dirname, "..", "..", "firmware", "builds.json"), "utf8"),
    ) as { builds: { id: string; family: string; versions: { url: string; sha256: string }[] }[] };
    const byId = new Map(catalogue.builds.map((build) => [build.id, build]));
    for (const board of defs.boards.values()) {
      if (!board.variant) continue;
      const build = byId.get(board.variant);
      expect(build, `${board.id} names build ${board.variant}`).toBeTruthy();
      expect(build!.family).toBe(board.processor);
      for (const version of build!.versions) {
        expect(version.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(version.url).toMatch(/^https:\/\//);
      }
    }
  });

  it("refuses a bad flash block or an unknown tool", () => {
    const set = (flash: unknown) =>
      buildDefinitionSet(BUILTIN_DEFINITION_FILES, [
        user("processor", "odd", { name: "Odd", match: ["ODD"], nativeArch: "xtensawin", gpio: ["0-4"], flash }),
      ]);
    expect(set({ tool: "telepathy" }).problems.some((p) => /flash\.tool/.test(p.message))).toBe(true);
    expect(set({ tool: "uf2", chip: "esp32" }).problems.some((p) => /takes no "chip"/.test(p.message))).toBe(true);
    expect(set({ tool: "esptool", address: -1 }).problems.some((p) => /flash\.address/.test(p.message))).toBe(true);
    expect(set({ tool: "esptool", chip: "esp32", address: 4096 }).problems).toEqual([]);
    expect(set(undefined).processors.get("odd")!.flash).toBeNull();
  });
});
