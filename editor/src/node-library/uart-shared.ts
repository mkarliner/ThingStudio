// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/uart-shared.ts
//
// UART as a keyed singleton (2026-12-18, Mike: "it's a resource that can only be configured once, so it's a
// singleton"; decisions/hardware-singletons.md). A flow's `thingstudio/config/uart` config carries one UART's pins
// and line settings; every node on that UART names it with `uartConfigId`, and on the board they share one
// machine.UART from runtime.shared('uart', <number>, ...).
//
// Two claims at compile time, through a node descriptor's `resources: [{kind: "uart", ...}]` (resource-check.ts):
//
//   - "UART <n>", with its pins and line settings as the use. Two configs on one UART number with different
//     settings clash on this claim, so no list of "nodes that use a UART" is needed to find them (the I2C bus
//     has one, i2c-shared.ts's I2C_NODE_TYPES). The TX and RX pins are claimed as GPIO too.
//   - "UART <n> reader", for a node that reads (`reader: true`). A UART has one reader: two nodes reading it
//     would each get some of the bytes and lose the rest to the other. So it is an exclusive claim, and a second
//     reader is a compile error naming both.
//
// The machine.UART is built on the board by UART_SETUP_PY, spliced into each UART package's Python, so the
// signature every node passes to runtime.shared() comes from one place and can't drift between packages.

import { CompileError } from "../compiler/errors.js";
import type { GraphNode } from "../compiler/graph.js";
import type { CodegenContext } from "../compiler/node-definition.js";
import { pinLabel, type PinId } from "../definitions/definitions.js";
import { checkPin, checkUart } from "../definitions/pin-check.js";
import { claimExclusive, claimResource } from "./hardware-shared.js";
import { nodeLabel } from "../gui/screens.js";

export const UART_CONFIG_TYPE = "thingstudio/config/uart";

export const UART_DEFAULTS = { baudrate: 9600, bits: 8, parity: "none", stop: 1, rxbuf: 512 } as const;

export interface UartSettings {
  bus: number;
  tx: PinId;
  rx: PinId;
  baudrate: number;
  bits: number;
  parity: "none" | "even" | "odd";
  stop: number;
  rxbuf: number;
  /** Hardware flow control pins, both or neither. */
  rts: PinId | null;
  cts: PinId | null;
}

function blank(v: unknown): boolean {
  return v === null || v === undefined || v === "";
}

function wholeNumber(v: unknown, fallback: number, what: string): number {
  const n = blank(v) ? fallback : Number(v);
  if (!Number.isInteger(n)) throw new CompileError(`${what} "${String(v)}" must be a whole number`);
  return n;
}

/** "TX 27, RX 26, 9600 8N1" -- the claim's use text, and how messages name a UART's settings. */
export function uartSettingsText(s: UartSettings): string {
  const flow = s.rts !== null && s.cts !== null ? `, RTS ${s.rts}, CTS ${s.cts}` : "";
  return `TX ${s.tx}, RX ${s.rx}${flow}, ${s.baudrate} ${s.bits}${s.parity[0]!.toUpperCase()}${s.stop}, rxbuf ${s.rxbuf}`;
}

/** Who uses each UART in one compile: the owning config (a modem's), if any, and every other node on it. */
const usersSeen = new WeakMap<CodegenContext, Map<number, { owner: { config: string; who: string } | null; others: string[] }>>();

/** An owner (a modem config) reads and writes its UART itself, so it has the UART alone: refuse any other user. The
 * nodes that share the one owning config share the UART. */
function checkOwner(ctx: CodegenContext, bus: number, who: string, ownerConfig: string | null): void {
  let byBus = usersSeen.get(ctx);
  if (!byBus) usersSeen.set(ctx, (byBus = new Map()));
  let users = byBus.get(bus);
  if (!users) byBus.set(bus, (users = { owner: null, others: [] }));
  const refuse = (owner: string, other: string): never => {
    throw new CompileError(
      `UART ${bus} belongs to the config ${owner} uses, which reads and writes the UART itself, so ${other} can't use ` +
        "it too. Wire the other device to another UART.",
    );
  };
  if (ownerConfig !== null) {
    if (users.owner && users.owner.config !== ownerConfig) {
      throw new CompileError(`UART ${bus}: ${users.owner.who} and ${who} use two different configs that each need the UART to themselves. Use one config, or another UART.`);
    }
    if (users.others.length > 0) refuse(who, users.others[0]!);
    if (!users.owner) users.owner = { config: ownerConfig, who };
  } else {
    if (users.owner) refuse(users.owner.who, who);
    users.others.push(who);
  }
}

/** The settings each UART number has been given in one compile, for a clear message when two configs disagree. */
const settingsSeen = new WeakMap<CodegenContext, Map<number, string>>();

/** Validates a UART config's properties against the board, and claims the UART and its two pins. */
export function uartFromConfig(ctx: CodegenContext, raw: Record<string, unknown>): UartSettings {
  const bus = wholeNumber(raw.bus, NaN, "UART number");
  if (bus < 0) throw new CompileError(`UART number ${bus} must be 0 or more`);
  const what = `UART ${bus}`;
  if (blank(raw.tx)) throw new CompileError(`${what} has no TX pin set`);
  if (blank(raw.rx)) throw new CompileError(`${what} has no RX pin set`);
  const tx = checkPin(ctx, `${what} tx pin`, raw.tx, "output");
  const rx = checkPin(ctx, `${what} rx pin`, raw.rx, "input");
  if (tx === rx) throw new CompileError(`${what} uses pin ${tx} for both TX and RX`);
  checkUart(ctx, what, bus, { tx, rx });

  const baudrate = wholeNumber(raw.baudrate, UART_DEFAULTS.baudrate, `${what} baud rate`);
  if (baudrate <= 0) throw new CompileError(`${what} baud rate ${baudrate} must be above 0`);
  const bits = wholeNumber(raw.bits, UART_DEFAULTS.bits, `${what} data bits`);
  if (bits !== 7 && bits !== 8) throw new CompileError(`${what} data bits must be 7 or 8, not ${bits}`);
  const parity = blank(raw.parity) ? UART_DEFAULTS.parity : String(raw.parity);
  if (parity !== "none" && parity !== "even" && parity !== "odd") {
    throw new CompileError(`${what} parity must be none, even or odd, not "${parity}"`);
  }
  const stop = wholeNumber(raw.stop, UART_DEFAULTS.stop, `${what} stop bits`);
  if (stop !== 1 && stop !== 2) throw new CompileError(`${what} stop bits must be 1 or 2, not ${stop}`);
  const rxbuf = wholeNumber(raw.rxbuf, UART_DEFAULTS.rxbuf, `${what} receive buffer`);
  if (rxbuf < 32) throw new CompileError(`${what} receive buffer must be at least 32 bytes, not ${rxbuf}`);

  if (blank(raw.rts) !== blank(raw.cts)) {
    throw new CompileError(`${what} has only one of its RTS and CTS pins set. Flow control needs both, or leave both blank.`);
  }
  const rts = blank(raw.rts) ? null : checkPin(ctx, `${what} rts pin`, raw.rts, "output");
  const cts = blank(raw.cts) ? null : checkPin(ctx, `${what} cts pin`, raw.cts, "input");
  const used = [tx, rx, rts, cts].filter((p): p is PinId => p !== null);
  if (new Set(used).size !== used.length) throw new CompileError(`${what} uses one pin for two of TX, RX, RTS and CTS`);

  const settings: UartSettings = { bus, tx, rx, baudrate, bits, parity, stop, rxbuf, rts, cts };
  // Two configs on one UART number with different settings: say so plainly, before the generic claim would word
  // it as "UART 1 sets it up as ..., but UART 1 already has it as ...".
  const text = uartSettingsText(settings);
  let seen = settingsSeen.get(ctx);
  if (!seen) settingsSeen.set(ctx, (seen = new Map()));
  const earlier = seen.get(bus);
  if (earlier !== undefined && earlier !== text) {
    throw new CompileError(
      `Two UART settings both say UART ${bus}: ${earlier}, and ${text}. Give one a different UART number, or pick the same one on every node.`,
    );
  }
  seen.set(bus, text);
  claimResource(ctx, what, text, what);
  claimResource(ctx, pinLabel(tx), `${what} TX`, what);
  claimResource(ctx, pinLabel(rx), `${what} RX`, what);
  if (rts !== null && cts !== null) {
    claimResource(ctx, pinLabel(rts), `${what} RTS`, what);
    claimResource(ctx, pinLabel(cts), `${what} CTS`, what);
  }
  return settings;
}

/**
 * Resolves a node's `uartConfigId` to its UART, validated and claimed; with `reader`, also claims the UART's one
 * reader for `node`. `what` names the node in messages, e.g. "uart in".
 */
export function resolveUart(
  ctx: CodegenContext,
  node: GraphNode,
  what: string,
  configId: unknown,
  reader: boolean,
  ownerConfig: string | null = null,
): UartSettings {
  if (typeof configId !== "string" || configId === "") {
    throw new CompileError(
      ownerConfig !== null ? `${what}: its config has no UART. Pick one, or add one with +.` : `${what} has no UART. Pick one, or add one with +.`,
    );
  }
  const settings = uartFromConfig(ctx, ctx.resolveConfig(configId));
  checkOwner(ctx, settings.bus, nodeLabel(node), ownerConfig);
  if (reader) {
    claimExclusive(
      ctx,
      `UART ${settings.bus} reader`,
      node,
      "Each would get some of what arrives and miss the rest. Read it with one node, or wire the device to another UART.",
    );
  }
  return settings;
}

/**
 * Python for a UART package's `.node.py`: `_ts_uart(cfg, who)` returns `(number, uart)`, the flow's shared
 * machine.UART for the config `cfg` (the resolved `uartConfigId`). `who` names the node in the error raised when
 * no UART is picked. The compile-time checks above have already validated `cfg`. Needs `import machine`.
 */
export const UART_SETUP_PY = `def _ts_uart(cfg, who):
    if cfg is None:
        raise ValueError(who + ': pick a UART in the node properties')
    num = int(cfg['bus'])
    tx = cfg['tx']
    rx = cfg['rx']
    baud = int(cfg.get('baudrate') or ${UART_DEFAULTS.baudrate})
    bits = int(cfg.get('bits') or ${UART_DEFAULTS.bits})
    parity = cfg.get('parity') or '${UART_DEFAULTS.parity}'
    stop = int(cfg.get('stop') or ${UART_DEFAULTS.stop})
    rxbuf = int(cfg.get('rxbuf') or ${UART_DEFAULTS.rxbuf})
    rts = cfg.get('rts')
    cts = cfg.get('cts')
    if rts == '':
        rts = None
    if cts == '':
        cts = None

    def make():
        kw = {}
        if rts is not None and cts is not None:
            kw = {'rts': machine.Pin(rts), 'cts': machine.Pin(cts), 'flow': machine.UART.RTS | machine.UART.CTS}
        u = machine.UART(num, baudrate=baud, bits=bits, parity={'none': None, 'even': 0, 'odd': 1}[parity],
                         stop=stop, tx=machine.Pin(tx), rx=machine.Pin(rx), rxbuf=rxbuf, **kw)
        runtime.register_cleanup('uart-%d' % num, u.deinit)
        return u

    return num, runtime.shared('uart', num, (tx, rx, rts, cts, baud, bits, parity, stop, rxbuf), make)
`;
