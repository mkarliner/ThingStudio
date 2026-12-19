// SPDX-License-Identifier: Apache-2.0
// editor/test/node-link.test.ts
//
// link out and link in (2026-12-19; node-library/link-shared.ts), through the real compile with their hooks: a
// sensor's link out and a gateway's link in on the Heltec V3, what each refuses (no secret, a bad name, a name in
// only from too long for a board name), the radio's band rules reaching them, and the libraries the flow pulls in.
// The frame itself is checked on the board side: device-runtime/test/test_ts_link.py against
// interfaces/link-frame/vectors.json.

import { describe, expect, it } from "vitest";
import { checkFlowText } from "../src/cli/check-flow.js";

const RADIO = {
  id: "r1",
  type: "thingstudio/config/lora",
  properties: {
    chip: "sx1262", spiBus: 1, sck: 9, mosi: 10, miso: 11, spiBaud: 2000000, cs: 8, busy: 13, dio1: 14, reset: 12,
    dio2RfSwitch: true, tcxoMv: "1800", band: "eu868", freqKhz: 869525, sf: "9", bw: "125", cr: "5", powerDbm: 14,
  },
};
const LINK = { id: "l1", type: "thingstudio/config/link", properties: { credentialName: "home-sensors", perMinute: 10, secret: "a long random test secret" } };

type N = { id: string; type: string; properties: Record<string, unknown> };
const out = (p: Record<string, unknown> = {}): N => ({ id: "out", type: "thingstudio/link_out", properties: { loraConfigId: "r1", linkConfigId: "l1", ...p } });
const inn = (p: Record<string, unknown> = {}): N => ({ id: "in", type: "thingstudio/link_in", properties: { loraConfigId: "r1", linkConfigId: "l1", onlyFrom: "", ...p } });
const inject: N = { id: "i", type: "thingstudio/inject", properties: {} };
const debug: N = { id: "d", type: "thingstudio/debug", properties: {} };

function check(nodes: N[], configs: N[] = [RADIO, LINK]) {
  const edges = [];
  if (nodes.some((n) => n.id === "out")) edges.push(["i", 0, "out", 0]);
  if (nodes.some((n) => n.id === "in")) edges.push(["in", 0, "d", 0]);
  const extra = nodes.some((n) => n.id === "in") ? [inject, debug] : [inject];
  const text = JSON.stringify({ formatVersion: 1, flowName: "t", nodes: [...extra, ...nodes], edges, layout: {}, configs });
  return checkFlowText(text, { board: "board:heltec-wifi-lora-32-v3" });
}

const errors = (...a: Parameters<typeof check>) => check(...a).errors.map((e) => e.message);

describe("link out and link in", () => {
  it("compile together on one radio, pulling in ts_link and ts_lora", () => {
    const r = check([out(), inn()]);
    expect(r.errors).toEqual([]);
    expect(r.source).toMatch(/import ts_link/);
    expect(r.source).toMatch(/import ts_lora/);
    expect(r.source).toMatch(/ts_link\.link\(_lora, properties\['link'\]\)/);
    expect(r.source).toMatch(/["']dutyPermille["']: ?100/);
  });

  it("refuse a link with no secret", () => {
    const noSecret = { ...LINK, properties: { credentialName: "", perMinute: 10 } };
    expect(errors([out()], [RADIO, noSecret])[0]).toMatch(/the link has no secret. Pick a saved link secret, or make one with \+/);
  });

  it("use a stand-in secret in the command-line check, and say so", () => {
    const named = { ...LINK, properties: { credentialName: "home-sensors", perMinute: 10 } };
    const r = check([out()], [RADIO, named]);
    expect(r.errors).toEqual([]);
    expect(r.notes.join(" ")).toMatch(/Link secrets were not resolved/);
  });

  it("send as the board's ID when send as is blank, and refuse a send as that's too long or has spaces", () => {
    expect(check([out()]).source).toMatch(/_link\.send\(msg, _label\)/);
    expect(check([out({ sendAs: "shed" })]).errors).toEqual([]);
    for (const sendAs of ["a name with spaces", "seventeen-chars-x"]) {
      expect(errors([out({ sendAs })])[0]).toMatch(/send as must be up to 16 letters, digits or symbols, no spaces/);
    }
  });

  it("refuse a name in only from longer than a board name can be", () => {
    expect(errors([inn({ onlyFrom: "garden, seventeen-chars-x" })])[0]).toMatch(/"seventeen-chars-x" in only from is longer than a board name can be/);
  });

  it("pass the radio's band rules through", () => {
    const loud = { ...RADIO, properties: { ...RADIO.properties, freqKhz: 868100, powerDbm: 20 } };
    expect(errors([out()], [loud, LINK])[0]).toMatch(/20 dBm is over the 14 dBm limit for 868-868.6 MHz/);
  });

  it("need a radio and a link", () => {
    expect(errors([out({ loraConfigId: "" })]).join(" ")).toMatch(/no LoRa radio|no config picked for its SPI bus/);
    expect(errors([out({ linkConfigId: "" })])[0]).toMatch(/link_out has no link/);
  });
});
