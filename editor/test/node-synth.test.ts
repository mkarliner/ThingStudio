// SPDX-License-Identifier: Apache-2.0
// editor/test/node-synth.test.ts
//
// The synth package and its speaker config (2026-12-25): what compiles, what the board is handed, and what stops a
// deploy. The board side (MIDI, tuning, the samples, the codec's absence) is device-runtime/test/test_ts_audio.py.

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { checkFlowText } from "../src/cli/check-flow.js";

type N = { id: string; type: string; properties: Record<string, unknown> };
const I2C: N = { id: "i", type: "thingstudio/config/i2c-bus", properties: { bus: 0, scl: 15, sda: 16, freq: 400000 } };
const SPEAKER = { chip: "es8311", bus: 0, bclk: 5, ws: 7, dout: 8, enable: 1, enableLevel: "low", i2cConfigId: "i", volume: 50, bufferMs: 60 };
const speaker = (p: Record<string, unknown> = {}, id = "s"): N => ({ id, type: "thingstudio/config/speaker", properties: { ...SPEAKER, ...p } });
const synth = (id = "play", p: Record<string, unknown> = {}): N => ({ id, type: "thingstudio/synth", properties: { speakerConfigId: "s", ...p } });
const inject: N = { id: "go", type: "thingstudio/inject", properties: { payloadType: "string", payloadValue: "90 3C 64" } };

function check(nodes: N[], configs: N[] = [I2C, speaker()], board = "board:freenove-s3-4in") {
  const edges = nodes.map((n) => ["go", 0, n.id, 0]);
  return checkFlowText(JSON.stringify({ formatVersion: 1, flowName: "t", nodes: [inject, ...nodes], edges, layout: {}, configs }), { board });
}
const errors = (...a: Parameters<typeof check>) => check(...a).errors.map((e) => e.message);

describe("synth", () => {
  it("compiles the shipped flow for the Freenove board, with no warnings", () => {
    const text = readFileSync(new URL("../../test-flows/synth-freenove-s3-4in.flow.json", import.meta.url), "utf8");
    const r = checkFlowText(text, { board: "board:freenove-s3-4in" });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("shares the codec's I2C bus with another device on it", () => {
    const sensor: N = { id: "t", type: "thingstudio/bme280", properties: { i2cConfigId: "i" } };
    const debug: N = { id: "d", type: "thingstudio/debug", properties: {} };
    const r = checkFlowText(
      JSON.stringify({ formatVersion: 1, flowName: "t", nodes: [inject, synth(), sensor, debug], edges: [["go", 0, "play", 0], ["t", 0, "d", 0]], layout: {}, configs: [I2C, speaker()] }),
      { board: "board:freenove-s3-4in" },
    );
    expect(r.errors).toEqual([]);
  });

  it("needs no I2C bus or enable pin for a plain amplifier", () => {
    expect(errors([synth()], [speaker({ chip: "none", i2cConfigId: "", enable: null })])).toEqual([]);
  });

  it("stops the deploy, saying what is missing or wrong", () => {
    expect(errors([synth("play", { speakerConfigId: "" })])[0]).toMatch(/synth has no speaker\. Pick one/);
    expect(errors([synth()], [speaker({ i2cConfigId: "" })])[0]).toMatch(/speaker's ES8311 has no I2C bus/);
    expect(errors([synth()], [I2C, speaker({ dout: null })])[0]).toMatch(/speaker data pin/);
    expect(errors([synth()], [I2C, speaker({ ws: 5 })])[0]).toMatch(/GPIO 5/);
    expect(errors([synth()], [I2C, speaker({ volume: 101 })])[0]).toMatch(/speaker volume "101" must be a whole number from 0 to 100/);
    expect(errors([synth()], [I2C, speaker({ bufferMs: "" , volume: "loud" })])[0]).toMatch(/speaker volume "loud"/);
    expect(errors([synth("play", { channel: 17 })])[0]).toMatch(/MIDI channel "17"/);
  });

  it("refuses a pin the board hasn't got, one another node drives, and the codec's I2C pins driven as outputs", () => {
    const gpio = (pin: number): N => ({ id: "g", type: "thingstudio/gpio_out", properties: { pin } });
    expect(errors([synth()], [I2C, speaker({ dout: 99 })])[0]).toMatch(/99 doesn't exist/);
    expect(errors([synth(), gpio(8)])[0]).toMatch(/GPIO 8: .*speaker data/);
    expect(errors([synth(), gpio(16)])[0]).toMatch(/GPIO 16: .*I2C bus 0 SDA/);
  });

  it("checks the codec's I2C bus before the deploy", () => {
    const bus = (id: string, p: Record<string, unknown>): N => ({ id, type: I2C.type, properties: { ...I2C.properties, ...p } });
    expect(errors([synth()], [bus("i", { bus: 5 }), speaker()])[0]).toMatch(/I2C bus 5/);
    expect(errors([synth()], [bus("i", { sda: null }), speaker()])[0]).toMatch(/I2C bus 0.*sda/i);
    const sensor: N = { id: "t", type: "thingstudio/bme280", properties: { i2cConfigId: "other" } };
    const r = checkFlowText(
      JSON.stringify({ formatVersion: 1, flowName: "t", nodes: [inject, synth(), sensor, { id: "d", type: "thingstudio/debug", properties: {} }], edges: [["go", 0, "play", 0], ["t", 0, "d", 0]], layout: {}, configs: [I2C, bus("other", { scl: 2, sda: 3 }), speaker()] }),
      { board: "board:freenove-s3-4in" },
    );
    expect(r.errors.map((e) => e.message).join()).toMatch(/Two I2C bus settings both say bus 0/);
  });

  it("allows one synth per speaker, naming both", () => {
    const e = errors([synth("one"), synth("two")]);
    expect(e[0]).toMatch(/I2S 0: .*synth one.*synth two|I2S 0: .*synth two.*synth one/);
  });
});
