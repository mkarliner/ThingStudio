// SPDX-License-Identifier: Apache-2.0
// editor/test/node-uart.test.ts
//
// The UART config and the uart_in/uart_out packages (2026-12-18; node-library/uart-shared.ts): the compile-time half
// of the keyed singleton. A UART the board can't use, two configs on one UART number, a second reader, a pin
// already used by another node and half-set flow control are all compile errors; one reader and any number of
// writers on a UART compile. The board side is checked on a LILYGO T-Call (test-flows/tcall-sim800l-at.flow.json).

import { describe, expect, it } from "vitest";
import { checkFlowText } from "../src/cli/check-flow.js";
import { UART_SETUP_PY } from "../src/node-library/uart-shared.js";

const UART1 = {
  id: "u1",
  type: "thingstudio/config/uart",
  properties: { bus: 1, tx: 27, rx: 26, baudrate: 115200, bits: "8", parity: "none", stop: "1", rxbuf: 2048, rts: null, cts: null },
};

type N = { id: string; type: string; properties: Record<string, unknown> };

const uartIn = (id = "in", p: Record<string, unknown> = {}): N => ({ id, type: "thingstudio/uart_in", properties: { uartConfigId: "u1", ...p } });
const uartOut = (id = "out", p: Record<string, unknown> = {}): N => ({ id, type: "thingstudio/uart_out", properties: { uartConfigId: "u1", ...p } });
const debug = (id: string): N => ({ id, type: "thingstudio/debug", properties: {} });
const inject = (id: string): N => ({ id, type: "thingstudio/inject", properties: {} });

function check(nodes: N[], edges: [string, number, string, number][], configs: N[] = [UART1], board = "board:lilygo-t-call") {
  return checkFlowText(JSON.stringify({ formatVersion: 1, flowName: "t", nodes, edges, layout: {}, configs }), { board });
}

function errors(...args: Parameters<typeof check>): string[] {
  return check(...args).errors.map((e) => e.message);
}

// One reader and two writers on UART 1: the usual shape of a flow talking to a device.
const OK_NODES = [uartIn(), debug("d"), inject("i"), uartOut(), uartOut("out2")];
const OK_EDGES: [string, number, string, number][] = [["in", 0, "d", 0], ["i", 0, "out", 0], ["i", 0, "out2", 0]];

describe("UART compile checks", () => {
  it("compiles one reader and two writers on one UART", () => {
    expect(errors(OK_NODES, OK_EDGES)).toEqual([]);
  });

  it("refuses UART 0 on the ESP32 family: it carries the link to ThingStudio", () => {
    const cfg = { ...UART1, properties: { ...UART1.properties, bus: 0 } };
    expect(errors(OK_NODES, OK_EDGES, [cfg])[0]).toMatch(/UART 0 can't be used on .*A flow can use UART 1 or 2/);
  });

  it("refuses a UART on a processor that lists none", () => {
    const cfg = { ...UART1, properties: { ...UART1.properties, tx: "X9", rx: "X10" } };
    expect(errors(OK_NODES, OK_EDGES, [cfg], "board:pyboard-v10")[0]).toMatch(/has no UART a flow can use/);
  });

  it("checks fixed UART pins on the RP2040", () => {
    const good = { ...UART1, properties: { ...UART1.properties, bus: 0, tx: 0, rx: 1 } };
    const bad = { ...UART1, properties: { ...UART1.properties, bus: 0, tx: 4, rx: 1 } };
    expect(errors(OK_NODES, OK_EDGES, [good], "board:pico")).toEqual([]);
    expect(errors(OK_NODES, OK_EDGES, [bad], "board:pico")[0]).toMatch(/tx pin 4 can't be UART 0 TX on .* Use one of: 0, 12, 16, 28/);
  });

  it("refuses a second reader, naming both nodes", () => {
    const e = errors([...OK_NODES, uartIn("in2"), debug("d2")], [...OK_EDGES, ["in2", 0, "d2", 0]]);
    expect(e[0]).toMatch(/UART 1 reader: only one node can have it, and uart_in in and uart_in in2 both do/);
  });

  it("refuses two UART settings on one number, saying what each sets", () => {
    const other = { id: "u2", type: "thingstudio/config/uart", properties: { bus: 1, tx: 32, rx: 33, baudrate: 9600 } };
    const e = errors([uartIn(), debug("d"), inject("i"), uartOut("out", { uartConfigId: "u2" })], [["in", 0, "d", 0], ["i", 0, "out", 0]], [UART1, other]);
    expect(e[0]).toMatch(/Two UART settings both say UART 1: .*TX 27, RX 26, 115200 8N1.*TX 32, RX 33, 9600 8N1/);
  });

  it("refuses another node on the UART's pins", () => {
    const gpio = { id: "g", type: "thingstudio/gpio_out", properties: { pin: 27 } };
    expect(errors([...OK_NODES, gpio], [...OK_EDGES, ["i", 0, "g", 0]])[0]).toMatch(/GPIO 27: .*UART 1 TX/);
  });

  it("needs a UART picked, both pins, and both or neither flow-control pins", () => {
    expect(errors([uartIn("in", { uartConfigId: "" }), debug("d")], [["in", 0, "d", 0]])[0]).toMatch(/uart_in has no UART. Pick one/);
    const noTx = { ...UART1, properties: { ...UART1.properties, tx: null } };
    expect(errors(OK_NODES, OK_EDGES, [noTx])[0]).toMatch(/UART 1 has no TX pin set/);
    const halfFlow = { ...UART1, properties: { ...UART1.properties, rts: 32 } };
    expect(errors(OK_NODES, OK_EDGES, [halfFlow])[0]).toMatch(/only one of its RTS and CTS pins set/);
    const flow = { ...UART1, properties: { ...UART1.properties, rts: 32, cts: 33 } };
    expect(errors(OK_NODES, OK_EDGES, [flow])).toEqual([]);
  });

  it("passes the same signature to runtime.shared() from every UART package (one snippet, uart-shared.ts)", () => {
    expect(UART_SETUP_PY).toMatch(/runtime\.shared\('uart', num, \(tx, rx, rts, cts, baud, bits, parity, stop, rxbuf\), make\)/);
    expect(UART_SETUP_PY).toMatch(/register_cleanup\('uart-%d' % num, u\.deinit\)/);
  });
});

// The modem config (2026-12-19; node-library/modem-shared.ts): it owns its UART, and its pins come from the config.
describe("modem compile checks", () => {
  const MODEM = { id: "m1", type: "thingstudio/config/modem", properties: { chip: "sim800l", uartConfigId: "u1", powerPin: 23, resetPin: 5, pwrkeyPin: 4 } };
  const smsIn: N = { id: "texts", type: "thingstudio/sms_in", properties: { modemConfigId: "m1", allowFrom: "" } };
  const smsOut = (p: Record<string, unknown> = {}): N => ({ id: "send", type: "thingstudio/sms_out", properties: { modemConfigId: "m1", to: "+447700900123", ...p } });
  const NODES = [smsIn, debug("d"), inject("i"), smsOut()];
  const EDGES: [string, number, string, number][] = [["texts", 0, "d", 0], ["i", 0, "send", 0]];
  const configs = (modem: N = MODEM) => [UART1, modem];

  it("compiles sms in and sms out sharing one modem", () => {
    expect(errors(NODES, EDGES, configs())).toEqual([]);
  });

  it("refuses a uart node on the modem's UART: the modem owns it", () => {
    const e = errors([...NODES, uartOut("raw")], [...EDGES, ["i", 0, "raw", 0]], configs());
    expect(e[0]).toMatch(/UART 1 belongs to the config sms_in texts uses, which reads and writes the UART itself, so uart_out raw can't use it too/);
  });

  it("refuses two modem configs on one UART", () => {
    const other = { ...MODEM, id: "m2", properties: { ...MODEM.properties, powerPin: null, resetPin: null, pwrkeyPin: null } };
    const e = errors([smsIn, debug("d"), inject("i"), smsOut({ modemConfigId: "m2" })], EDGES, [UART1, MODEM, other]);
    expect(e[0]).toMatch(/UART 1: .* use two different configs that each need the UART to themselves/);
  });

  it("checks and claims the modem's pins from its config", () => {
    const gpio = { id: "g", type: "thingstudio/gpio_out", properties: { pin: 23 } };
    expect(errors([...NODES, gpio], [...EDGES, ["i", 0, "g", 0]], configs())[0]).toMatch(/GPIO 23: .*modem power/);
    const bad = { ...MODEM, properties: { ...MODEM.properties, powerPin: 24 } };
    expect(errors(NODES, EDGES, configs(bad))[0]).toMatch(/sms_in modem power pin 24 doesn't exist/);
    const none = { ...MODEM, properties: { ...MODEM.properties, powerPin: null, resetPin: null, pwrkeyPin: null } };
    expect(errors(NODES, EDGES, configs(none))).toEqual([]);
  });

  it("needs a modem, and numbers with + and the country code", () => {
    expect(errors([smsIn, debug("d"), inject("i"), smsOut({ modemConfigId: "" })], EDGES, configs())[0]).toMatch(/sms_out has no modem/);
    expect(errors([smsIn, debug("d"), inject("i"), smsOut({ to: "07700900123" })], EDGES, configs())[0]).toMatch(/must be a number with \+ and the country code/);
    const fussy = { ...smsIn, properties: { ...smsIn.properties, allowFrom: "+447700900123, nope" } };
    expect(errors([fussy, debug("d"), inject("i"), smsOut()], EDGES, configs())[0]).toMatch(/"nope" in only from/);
    const noUart = { ...MODEM, properties: { ...MODEM.properties, uartConfigId: "" } };
    expect(errors(NODES, EDGES, configs(noUart)).join(" ")).toMatch(/has no UART/);
  });
});
