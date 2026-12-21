// SPDX-License-Identifier: Apache-2.0
// editor/src/definitions/definitions.ts
//
// Processor and board definitions (MVP item 4, docs/working-notes/decisions/
// chip-board-definitions.md). A definition is a small hand-writable JSON
// file: built-ins live next to this file (processors/*.json, boards/*.json,
// loaded by builtin.ts), and a user's own files live in
// ~/.thingstudio/processors/ and ~/.thingstudio/boards/ (served by the
// backend's GET /api/definitions). The id is the file name without `.json`,
// never a field inside the file, so the two can't disagree. An installed
// add-on's boards/ and processors/ come the same way. Same id: the user's file,
// then an Extras add-on's, then the built-in, then any other index's add-on
// (interfaces/package-index/SPEC.md §12), whole files -- no field-level merging.
//
// This module is pure: parsing, validating and merging only. It doesn't
// fetch anything or know about the DOM, so it's unit-testable and usable
// from dev-tools scripts. Validation is strict on purpose: these files are
// written by hand, and a typo'd key ("reserverd") silently ignored would
// mean a pin check silently not happening. Every problem is reported with
// the file it came from, never dropped (presets.md's "invalid must be
// flagged loudly" rule).

/**
 * A pin identifier: a GPIO number, or a named pin on processors whose pins aren't numbered (the STM32
 * pyboard's "X1", "A13"). A string in a pin list is a range ("4-7") when it looks numeric -- those still
 * expand to numbers, so every existing definition and flow is unchanged -- and a named pin otherwise.
 */
export type PinId = number | string;

/** Pin list as written in a file: numbers, "a-b" range strings, or named pins. */
export type PinListJson = Array<number | string>;
/** Pin -> reason, keyed by "n", "a-b", or a named pin. */
export type PinReasonsJson = Record<string, string>;

/** "GPIO 5" for a number, "pin X1" for a name -- the wording every message and resource key uses. */
export function pinLabel(pin: PinId): string {
  return typeof pin === "number" ? `GPIO ${pin}` : `pin ${pin}`;
}

export interface SpiBusDef {
  /** Pins that reach this bus without the GPIO matrix (ESP32 family). Not a restriction. */
  readonly fastPins?: { readonly sck?: PinId; readonly mosi?: PinId; readonly miso?: PinId };
  /** When present, the ONLY pins this bus can use per role (RP2 family). */
  readonly pins?: { readonly sck?: readonly PinId[]; readonly mosi?: readonly PinId[]; readonly miso?: readonly PinId[] };
}

export interface I2cBusDef {
  /** When present, the ONLY pins this bus can use per role (RP2 family). */
  readonly pins?: { readonly sda?: readonly PinId[]; readonly scl?: readonly PinId[] };
}

export interface UartBusDef {
  /** When present, the ONLY pins this UART can use per role (RP2 family). */
  readonly pins?: { readonly tx?: readonly PinId[]; readonly rx?: readonly PinId[] };
}

export interface ProcessorDef {
  readonly id: string;
  readonly name: string;
  /** Substrings matched against the MCU part of HELLO's chipType (after " with "). */
  readonly match: readonly string[];
  readonly nativeArch: string;
  readonly nativeArchConfirmed: boolean;
  /** Hardware features the chip has (e.g. "wifi", "espnow", "pio"); a node's `requires` is checked
   * against these (capability-check.ts). Open vocabulary, lower-case words. */
  readonly capabilities: ReadonlySet<string>;
  readonly gpio: ReadonlySet<PinId>;
  readonly inputOnly: ReadonlySet<PinId>;
  readonly noPull: ReadonlySet<PinId>;
  /** Pins on the chip's second ADC (ESP32 family). ADC2 can't be used while WiFi is up, so the adc
   * node refuses one when the flow uses the network. Empty when the chip has no separate ADC2. */
  readonly adc2: ReadonlySet<PinId>;
  readonly reserved: ReadonlyMap<PinId, string>;
  readonly avoid: ReadonlyMap<PinId, string>;
  readonly spi: { readonly maxHz?: number; readonly otherPinsMaxHz?: number; readonly buses: ReadonlyMap<number, SpiBusDef> } | null;
  readonly i2c: { readonly buses: ReadonlyMap<number, I2cBusDef> } | null;
  /** UARTs a flow may use (board-descriptor 1.1). A UART that carries the link to ThingStudio is left out. */
  readonly uart: { readonly buses: ReadonlyMap<number, UartBusDef> } | null;
  readonly notes: string;
  /** How a board on this chip is flashed, or null when the editor cannot flash it (no `dfu` yet). */
  readonly flash: ProcessorFlashDef | null;
}

/** How this chip family is flashed from blank (decisions/firmware-catalogue.md, 2026-10-25). The family owns the
 * knowledge: which tool writes it, esptool's chip id, and where an image starts (0x1000 for ESP32/S2, 0 for the
 * rest). A board names a build; it never names an image. */
export interface ProcessorFlashDef {
  readonly tool: "esptool" | "uf2";
  /** esptool's chip id ("esp32", "esp32s3", ...). null for a tool that needs none. */
  readonly chip: string | null;
  /** Where the image is written, in bytes. Only meaningful for esptool. */
  readonly address: number;
  /** UF2 only: what this chip's bootloader drive calls itself (INFO_UF2.TXT's Board-ID), matched as a
   * case-insensitive prefix. Lets the install dialog offer only this chip's images (2026-12-09). Empty for esptool. */
  readonly uf2BoardIds: readonly string[];
}

/** A LoRa radio built into a board (board-descriptor 1.2, 2026-12-19): what a LoRa radio config set to "the board's
 * own radio" takes, so the user sets no pins (node-library/lora-shared.ts's resolveBoardRadios). */
export interface BoardLora {
  readonly chip: string;
  readonly spiBus: number;
  readonly sck: PinId;
  readonly mosi: PinId;
  readonly miso: PinId;
  readonly cs: PinId;
  readonly busy: PinId;
  readonly dio1: PinId | null;
  readonly reset: PinId | null;
  readonly dio2RfSwitch: boolean;
  readonly tcxoMv: number;
}

export interface BoardDef {
  readonly id: string;
  readonly name: string;
  readonly processor: string;
  /** Exact (case-insensitive) matches for the board part of HELLO's chipType (before " with "). */
  readonly match: readonly string[];
  /** Label -> GPIO number, or a named pin on processors whose pins aren't numbered. UI only; flows store
   * whatever pin value the flow author picked. */
  readonly pins: ReadonlyMap<string, PinId>;
  /** Narrows the processor's gpio set when present. */
  readonly gpio: ReadonlySet<PinId> | null;
  readonly reserved: ReadonlyMap<PinId, string>;
  readonly avoid: ReadonlyMap<PinId, string>;
  /** Pins the processor reserves or warns about that are free on this board (2026-10-12: the LuatOS
   * ESP32C3-CORE runs its flash in DIO mode, so the C3's GPIO 12-13 flash pins carry its LEDs). */
  readonly free: ReadonlySet<PinId>;
  /** Whether the board has a WiFi radio (WiFi transport, 2026-09-24). false hides the network
   * connection and board password; null (not stated) offers them -- Mike's call: only a definition
   * that says "no radio" takes the option away. Folded into `capabilities` by target.ts's
   * effectiveCapabilities (false denies "wifi", true adds it). */
  readonly wifi: boolean | null;
  /** Hardware features this board adds to (or, via `wifi: false`, takes from) its processor's set. */
  readonly capabilities: ReadonlySet<string>;
  readonly notes: string;
  /** Physical header pin -> the GPIO on it, a named pin, or a label such as "GND", "3V3" or "RUN"
   * (2026-09-30). A string value that's a declared pin on this board is that pin; any other string is a
   * free label. Empty when the file doesn't say. Keys are as written ("1".."40", or "P3-1" for a board with
   * several connectors); in insertion order, except that JS sorts integer-like keys ascending. */
  readonly header: ReadonlyMap<string, PinId | string>;
  /** How a 1..N dual-row header is numbered (2026-10-12): "around" goes down the left side and back up the
   * right (the Pico), "down" goes down both sides (pin N/2+1 top right, the LuatOS ESP32C3-CORE). */
  readonly headerOrder: "around" | "down";
  /** Which end of the header drawing the USB connector is at: "top" is the pin 1 end. Needs `header`. */
  readonly usb: "top" | "bottom" | null;
  /** The catalogue build this board normally takes (`firmware/builds.json`), or null when the catalogue has
   * nothing for it. A shortcut for the dialog: the user can still pick any build of the board's family. */
  readonly variant: string | null;
  /** Labels in `pins` that drive addressable LEDs (WS2812/NeoPixel): a plain on/off output can't light them,
   * the neopixel node can (2026-12-09, the ESP32-C5-340X's RGB_LED: a blink on it deployed and did nothing). */
  readonly addressable: ReadonlySet<string>;
  /** The board's built-in LoRa radio, or null (board-descriptor 1.2). */
  readonly lora: BoardLora | null;
}

export type DefinitionKind = "processor" | "board";

/** The add-on a definition came with. `overBuiltins`: its index is placed before the built-ins, so it can replace
 * one; otherwise it only adds (package-index SPEC §12). */
export interface DefinitionAddOn {
  readonly label: string;
  readonly overBuiltins: boolean;
}

/** One definition file as it arrived, before validation. */
export interface RawDefinitionFile {
  readonly kind: DefinitionKind;
  /** File name without .json. */
  readonly id: string;
  /** Where it came from, for messages: "built-in" or "~/.thingstudio/boards/x.json". */
  readonly source: string;
  /** The add-on it came with; absent for a built-in or the user's own. */
  readonly addOn?: DefinitionAddOn | null;
  /** Parsed JSON, or null when the file didn't parse. */
  readonly data: unknown;
  /** Set when the file didn't even parse (the backend reports this). */
  readonly parseError?: string | null;
}

export interface DefinitionProblem {
  readonly kind: DefinitionKind;
  readonly id: string;
  readonly source: string;
  readonly message: string;
}

export interface DefinitionSet {
  readonly processors: ReadonlyMap<string, ProcessorDef>;
  readonly boards: ReadonlyMap<string, BoardDef>;
  /** The file each definition in use came from, by definitionKey(). */
  readonly files: ReadonlyMap<string, RawDefinitionFile>;
  /** Files not in use, with why, and files that replaced another. Show every one. */
  readonly problems: readonly DefinitionProblem[];
  readonly overrides: readonly DefinitionOverride[];
}

/** `by` is in use instead of `replaced`, which has the same kind and id. */
export interface DefinitionOverride {
  readonly by: RawDefinitionFile;
  readonly replaced: RawDefinitionFile;
}

export function definitionKey(kind: DefinitionKind, id: string): string {
  return `${kind}:${id}`;
}

function isBuiltin(f: RawDefinitionFile): boolean {
  return f.source === "built-in";
}

/** The console line for one replacement (package-index SPEC §12). */
export function overrideLine({ by, replaced }: DefinitionOverride): string {
  const mine = `your ${by.kind === "board" ? "boards" : "processors"}/${by.id}.json`;
  const what = isBuiltin(replaced) ? "the built-in" : `${by.id} from ${replaced.addOn?.label ?? replaced.source}`;
  if (by.addOn) return `[add-ons] ${by.kind} ${by.id} from ${by.addOn.label} replaces ${what}`;
  return `[${isBuiltin(replaced) ? "definitions" : "add-ons"}] ${mine} replaces ${what}`;
}

/** Where a definition came from, for the Board menu: " (yours)", " (Extras cyd 1.2.0)", or "" for a built-in. */
export function originSuffix(set: DefinitionSet, kind: DefinitionKind, id: string): string {
  const f = set.files.get(definitionKey(kind, id));
  if (!f || isBuiltin(f)) return "";
  return ` (${f.addOn?.label ?? "yours"})`;
}

export class DefinitionError extends Error {}

const ID_RE = /^[a-z0-9][a-z0-9_-]*$/;
const MAX_PIN = 255;

// ---------------------------------------------------------------------
// Small parsers. Each throws DefinitionError with a message naming the key.
// ---------------------------------------------------------------------

function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function checkKeys(obj: Record<string, unknown>, allowed: readonly string[], where: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) {
      throw new DefinitionError(`${where}: unknown key "${key}" (allowed: ${allowed.join(", ")})`);
    }
  }
}

function pinNumber(v: unknown, where: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 0 || v > MAX_PIN) {
    throw new DefinitionError(`${where}: ${JSON.stringify(v)} isn't a GPIO number`);
  }
  return v;
}

/** A named pin (STM32's "X1", "A13"): a letter first, then letters/digits/underscore/hyphen. */
const NAMED_PIN_RE = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** True for a string that can be a named pin ("X1", "A13"), not a numeric pin or range. The one rule the
 * pin-check and the UI share. */
export function isNamedPinName(s: string): boolean {
  return NAMED_PIN_RE.test(s) && !isNumericPinToken(s);
}

/** True for "5" and "6-11" -- the strings parsePinSpec expands to numbers. */
function isNumericPinToken(spec: string): boolean {
  return /^\s*\d+\s*(?:-\s*\d+\s*)?$/.test(spec);
}

/** "5" -> [5], "6-11" -> [6..11]. Named pins never reach here. */
export function parsePinSpec(spec: string, where: string): number[] {
  const m = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(spec);
  if (!m) throw new DefinitionError(`${where}: "${spec}" isn't a pin or a range like "0-19"`);
  const a = Number(m[1]);
  const b = m[2] === undefined ? a : Number(m[2]);
  if (a > MAX_PIN || b > MAX_PIN || b < a) throw new DefinitionError(`${where}: "${spec}" isn't a valid range`);
  const out: number[] = [];
  for (let p = a; p <= b; p++) out.push(p);
  return out;
}

/** One pin-list item -> the pin id(s) it names: a number, a numeric range string, or a named pin. */
function parsePinToken(item: unknown, where: string): PinId[] {
  if (typeof item === "number") return [pinNumber(item, where)];
  if (typeof item === "string") {
    if (isNumericPinToken(item)) return parsePinSpec(item, where);
    const name = item.trim();
    if (NAMED_PIN_RE.test(name)) return [name];
  }
  throw new DefinitionError(`${where}: ${JSON.stringify(item)} isn't a pin or a range like "0-19", or a pin name`);
}

function pinList(v: unknown, where: string): PinId[] {
  if (!Array.isArray(v)) throw new DefinitionError(`${where}: must be a list, e.g. [0, 2, "4-7"]`);
  const out: PinId[] = [];
  for (const item of v) out.push(...parsePinToken(item, where));
  return out;
}

function pinReasons(v: unknown, where: string): Map<PinId, string> {
  if (!isObject(v)) throw new DefinitionError(`${where}: must be an object like {"6-11": "reason"}`);
  const out = new Map<PinId, string>();
  for (const [spec, reason] of Object.entries(v)) {
    if (typeof reason !== "string" || reason.trim() === "") {
      throw new DefinitionError(`${where}."${spec}": the reason must be a non-empty string`);
    }
    for (const p of parsePinToken(spec, where)) out.set(p, reason);
  }
  return out;
}

function str(v: unknown, where: string): string {
  if (typeof v !== "string" || v.trim() === "") throw new DefinitionError(`${where}: must be a non-empty string`);
  return v;
}

function strList(v: unknown, where: string): string[] {
  if (!Array.isArray(v) || v.some((s) => typeof s !== "string" || s.trim() === "")) {
    throw new DefinitionError(`${where}: must be a list of strings (may be empty)`);
  }
  return v as string[];
}

function positiveInt(v: unknown, where: string): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v <= 0) throw new DefinitionError(`${where}: must be a positive whole number`);
  return v;
}

function busId(key: string, where: string): number {
  if (!/^\d+$/.test(key)) throw new DefinitionError(`${where}: bus id "${key}" must be a number, e.g. "1"`);
  return Number(key);
}

function subset(pins: Iterable<PinId>, gpio: ReadonlySet<PinId>, where: string): void {
  for (const p of pins) {
    if (!gpio.has(p)) throw new DefinitionError(`${where}: ${pinLabel(p)} isn't in "gpio"`);
  }
}

/** A single pin value (a board's `pins` map value): a number or a named pin. */
function parsePinValue(v: unknown, where: string): PinId {
  const pins = parsePinToken(v, where);
  if (pins.length !== 1) throw new DefinitionError(`${where}: ${JSON.stringify(v)} names more than one pin`);
  return pins[0]!;
}

// ---------------------------------------------------------------------
// Processor and board validation
// ---------------------------------------------------------------------

// The exact key set each definition file may contain. Exported so
// editor/test/board-descriptor-schema.test.ts can assert the published JSON
// Schemas in interfaces/board-descriptor/ list the same keys -- the schema is
// a contract for people writing ~/.thingstudio/{processors,boards}/*.json, so
// it must not drift from this parser.
export const PROCESSOR_KEYS = ["name", "match", "nativeArch", "nativeArchConfirmed", "capabilities", "gpio", "inputOnly", "noPull", "adc2", "reserved", "avoid", "spi", "i2c", "uart", "notes", "flash"];
export const BOARD_KEYS = ["name", "processor", "match", "pins", "gpio", "reserved", "avoid", "notes", "wifi", "capabilities", "header", "free", "headerOrder", "usb", "variant", "addressable", "lora"];

function parseSpi(v: unknown, gpio: ReadonlySet<PinId>): ProcessorDef["spi"] {
  if (!isObject(v)) throw new DefinitionError(`"spi": must be an object`);
  checkKeys(v, ["maxHz", "otherPinsMaxHz", "buses"], `"spi"`);
  const maxHz = v.maxHz === undefined ? undefined : positiveInt(v.maxHz, `"spi.maxHz"`);
  const otherPinsMaxHz = v.otherPinsMaxHz === undefined ? undefined : positiveInt(v.otherPinsMaxHz, `"spi.otherPinsMaxHz"`);
  if (!isObject(v.buses)) throw new DefinitionError(`"spi.buses": must be an object like {"1": {}}`);
  const buses = new Map<number, SpiBusDef>();
  for (const [key, raw] of Object.entries(v.buses)) {
    const where = `"spi.buses.${key}"`;
    const id = busId(key, where);
    if (!isObject(raw)) throw new DefinitionError(`${where}: must be an object (use {} for "any pins")`);
    checkKeys(raw, ["fastPins", "pins"], where);
    const bus: { fastPins?: SpiBusDef["fastPins"]; pins?: SpiBusDef["pins"] } = {};
    if (raw.fastPins !== undefined) {
      if (!isObject(raw.fastPins)) throw new DefinitionError(`${where}.fastPins: must be an object`);
      checkKeys(raw.fastPins, ["sck", "mosi", "miso"], `${where}.fastPins`);
      const fp: { sck?: PinId; mosi?: PinId; miso?: PinId } = {};
      for (const role of ["sck", "mosi", "miso"] as const) {
        if (raw.fastPins[role] !== undefined) fp[role] = parsePinValue(raw.fastPins[role], `${where}.fastPins.${role}`);
      }
      subset(Object.values(fp), gpio, `${where}.fastPins`);
      bus.fastPins = fp;
    }
    if (raw.pins !== undefined) {
      if (!isObject(raw.pins)) throw new DefinitionError(`${where}.pins: must be an object`);
      checkKeys(raw.pins, ["sck", "mosi", "miso"], `${where}.pins`);
      const pins: { sck?: PinId[]; mosi?: PinId[]; miso?: PinId[] } = {};
      for (const role of ["sck", "mosi", "miso"] as const) {
        if (raw.pins[role] !== undefined) {
          pins[role] = pinList(raw.pins[role], `${where}.pins.${role}`);
          subset(pins[role]!, gpio, `${where}.pins.${role}`);
        }
      }
      bus.pins = pins;
    }
    buses.set(id, bus);
  }
  return { maxHz, otherPinsMaxHz, buses };
}

function parseI2c(v: unknown, gpio: ReadonlySet<PinId>): ProcessorDef["i2c"] {
  if (!isObject(v)) throw new DefinitionError(`"i2c": must be an object`);
  checkKeys(v, ["buses"], `"i2c"`);
  if (!isObject(v.buses)) throw new DefinitionError(`"i2c.buses": must be an object like {"0": {}}`);
  const buses = new Map<number, I2cBusDef>();
  for (const [key, raw] of Object.entries(v.buses)) {
    const where = `"i2c.buses.${key}"`;
    const id = busId(key, where);
    if (!isObject(raw)) throw new DefinitionError(`${where}: must be an object (use {} for "any pins")`);
    checkKeys(raw, ["pins"], where);
    const bus: { pins?: I2cBusDef["pins"] } = {};
    if (raw.pins !== undefined) {
      if (!isObject(raw.pins)) throw new DefinitionError(`${where}.pins: must be an object`);
      checkKeys(raw.pins, ["sda", "scl"], `${where}.pins`);
      const pins: { sda?: PinId[]; scl?: PinId[] } = {};
      for (const role of ["sda", "scl"] as const) {
        if (raw.pins[role] !== undefined) {
          pins[role] = pinList(raw.pins[role], `${where}.pins.${role}`);
          subset(pins[role]!, gpio, `${where}.pins.${role}`);
        }
      }
      bus.pins = pins;
    }
    buses.set(id, bus);
  }
  return { buses };
}

function parseUart(v: unknown, gpio: ReadonlySet<PinId>): ProcessorDef["uart"] {
  if (!isObject(v)) throw new DefinitionError(`"uart": must be an object`);
  checkKeys(v, ["buses"], `"uart"`);
  if (!isObject(v.buses)) throw new DefinitionError(`"uart.buses": must be an object like {"1": {}}`);
  const buses = new Map<number, UartBusDef>();
  for (const [key, raw] of Object.entries(v.buses)) {
    const where = `"uart.buses.${key}"`;
    const id = busId(key, where);
    if (!isObject(raw)) throw new DefinitionError(`${where}: must be an object (use {} for "any pins")`);
    checkKeys(raw, ["pins"], where);
    const bus: { pins?: UartBusDef["pins"] } = {};
    if (raw.pins !== undefined) {
      if (!isObject(raw.pins)) throw new DefinitionError(`${where}.pins: must be an object`);
      checkKeys(raw.pins, ["tx", "rx"], `${where}.pins`);
      const pins: { tx?: PinId[]; rx?: PinId[] } = {};
      for (const role of ["tx", "rx"] as const) {
        if (raw.pins[role] !== undefined) {
          pins[role] = pinList(raw.pins[role], `${where}.pins.${role}`);
          subset(pins[role]!, gpio, `${where}.pins.${role}`);
        }
      }
      bus.pins = pins;
    }
    buses.set(id, bus);
  }
  return { buses };
}

export function parseProcessor(id: string, data: unknown): ProcessorDef {
  if (!ID_RE.test(id)) throw new DefinitionError(`file name "${id}" must be lowercase letters, digits, "-" or "_"`);
  if (!isObject(data)) throw new DefinitionError(`must be a JSON object`);
  checkKeys(data, PROCESSOR_KEYS, "processor");
  for (const required of ["name", "match", "nativeArch", "gpio"]) {
    if (data[required] === undefined) throw new DefinitionError(`missing required key "${required}"`);
  }
  const gpio = new Set(pinList(data.gpio, `"gpio"`));
  if (gpio.size === 0) throw new DefinitionError(`"gpio": must list at least one pin`);
  const inputOnly = new Set(data.inputOnly === undefined ? [] : pinList(data.inputOnly, `"inputOnly"`));
  const noPull = new Set(data.noPull === undefined ? [] : pinList(data.noPull, `"noPull"`));
  const adc2 = new Set(data.adc2 === undefined ? [] : pinList(data.adc2, `"adc2"`));
  const reserved = data.reserved === undefined ? new Map<PinId, string>() : pinReasons(data.reserved, `"reserved"`);
  const avoid = data.avoid === undefined ? new Map<PinId, string>() : pinReasons(data.avoid, `"avoid"`);
  subset(inputOnly, gpio, `"inputOnly"`);
  subset(noPull, gpio, `"noPull"`);
  subset(adc2, gpio, `"adc2"`);
  subset(reserved.keys(), gpio, `"reserved"`);
  subset(avoid.keys(), gpio, `"avoid"`);
  if (data.nativeArchConfirmed !== undefined && typeof data.nativeArchConfirmed !== "boolean") {
    throw new DefinitionError(`"nativeArchConfirmed": must be true or false`);
  }
  return {
    id,
    name: str(data.name, `"name"`),
    match: strList(data.match, `"match"`),
    nativeArch: str(data.nativeArch, `"nativeArch"`),
    nativeArchConfirmed: data.nativeArchConfirmed !== false,
    capabilities: new Set(data.capabilities === undefined ? [] : strList(data.capabilities, `"capabilities"`)),
    gpio,
    inputOnly,
    noPull,
    adc2,
    reserved,
    avoid,
    spi: data.spi === undefined ? null : parseSpi(data.spi, gpio),
    i2c: data.i2c === undefined ? null : parseI2c(data.i2c, gpio),
    uart: data.uart === undefined ? null : parseUart(data.uart, gpio),
    notes: data.notes === undefined ? "" : str(data.notes, `"notes"`),
    flash: data.flash === undefined ? null : parseFlash(data.flash),
  };
}

const FLASH_TOOLS = ["esptool", "uf2"] as const;

function parseFlash(v: unknown): ProcessorFlashDef {
  if (!isObject(v)) throw new DefinitionError(`"flash": must be an object like {"tool": "esptool", "chip": "esp32", "address": 4096}`);
  checkKeys(v, ["tool", "chip", "address", "uf2BoardIds"], `"flash"`);
  const tool = oneOf(v.tool, FLASH_TOOLS, `"flash.tool"`);
  if (tool === "uf2") {
    if (v.chip !== undefined || v.address !== undefined) {
      throw new DefinitionError(`"flash": "uf2" takes no "chip" or "address" — the address is inside the .uf2`);
    }
    const uf2BoardIds = v.uf2BoardIds === undefined ? [] : strList(v.uf2BoardIds, `"flash.uf2BoardIds"`);
    return { tool, chip: null, address: 0, uf2BoardIds };
  }
  if (v.uf2BoardIds !== undefined) throw new DefinitionError(`"flash.uf2BoardIds": only for "uf2"`);
  const chip = v.chip === undefined ? null : str(v.chip, `"flash.chip"`);
  const address = v.address === undefined ? 0 : v.address;
  if (typeof address !== "number" || !Number.isInteger(address) || address < 0) {
    throw new DefinitionError(`"flash.address": must be a whole number of bytes (0 for the start of flash)`);
  }
  return { tool, chip, address, uf2BoardIds: [] };
}

export function parseBoard(id: string, data: unknown, processors: ReadonlyMap<string, ProcessorDef>): BoardDef {
  if (!ID_RE.test(id)) throw new DefinitionError(`file name "${id}" must be lowercase letters, digits, "-" or "_"`);
  if (!isObject(data)) throw new DefinitionError(`must be a JSON object`);
  checkKeys(data, BOARD_KEYS, "board");
  for (const required of ["name", "processor", "match", "pins"]) {
    if (data[required] === undefined) throw new DefinitionError(`missing required key "${required}"`);
  }
  const processorId = str(data.processor, `"processor"`);
  const processor = processors.get(processorId);
  if (!processor) {
    throw new DefinitionError(`"processor": no processor "${processorId}" (known: ${[...processors.keys()].sort().join(", ")})`);
  }
  let gpio: Set<PinId> | null = null;
  if (data.gpio !== undefined) {
    gpio = new Set(pinList(data.gpio, `"gpio"`));
    subset(gpio, processor.gpio, `"gpio" (must be pins ${processor.name} has)`);
  }
  const available = gpio ?? processor.gpio;
  if (!isObject(data.pins)) throw new DefinitionError(`"pins": must be an object like {"LED": 15}`);
  const pins = new Map<string, PinId>();
  for (const [label, pin] of Object.entries(data.pins)) {
    if (label.trim() === "") throw new DefinitionError(`"pins": labels can't be empty`);
    const p = parsePinValue(pin, `"pins.${label}"`);
    if (!available.has(p)) throw new DefinitionError(`"pins.${label}": ${pinLabel(p)} doesn't exist on this board`);
    pins.set(label, p);
  }
  const reserved = data.reserved === undefined ? new Map<PinId, string>() : pinReasons(data.reserved, `"reserved"`);
  const avoid = data.avoid === undefined ? new Map<PinId, string>() : pinReasons(data.avoid, `"avoid"`);
  subset(reserved.keys(), available, `"reserved"`);
  subset(avoid.keys(), available, `"avoid"`);
  const free = new Set(data.free === undefined ? [] : pinList(data.free, `"free"`));
  subset(free, available, `"free"`);
  const headerOrder = data.headerOrder === undefined ? "around" : oneOf(data.headerOrder, ["around", "down"] as const, `"headerOrder"`);
  const usb = data.usb === undefined ? null : oneOf(data.usb, ["top", "bottom"] as const, `"usb"`);
  if ((data.headerOrder !== undefined || usb !== null) && data.header === undefined) {
    throw new DefinitionError(`"${data.usb !== undefined ? "usb" : "headerOrder"}": needs "header", the pins it describes`);
  }
  const addressable = new Set(data.addressable === undefined ? [] : strList(data.addressable, `"addressable"`));
  for (const label of addressable) {
    if (!pins.has(label)) throw new DefinitionError(`"addressable": "${label}" isn't a label in "pins"`);
  }
  for (const p of free) {
    if (reserved.has(p) || avoid.has(p)) {
      throw new DefinitionError(`"free": ${pinLabel(p)} is also in this board's own "${reserved.has(p) ? "reserved" : "avoid"}"`);
    }
  }
  return {
    id,
    name: str(data.name, `"name"`),
    processor: processorId,
    match: strList(data.match, `"match"`),
    pins,
    gpio,
    reserved,
    avoid,
    free,
    notes: data.notes === undefined ? "" : str(data.notes, `"notes"`),
    wifi: data.wifi === undefined ? null : bool(data.wifi, `"wifi"`),
    capabilities: new Set(data.capabilities === undefined ? [] : strList(data.capabilities, `"capabilities"`)),
    header: data.header === undefined ? new Map() : parseHeader(data.header, available),
    headerOrder,
    usb,
    variant: data.variant === undefined ? null : str(data.variant, `"variant"`),
    addressable,
    lora: data.lora === undefined ? null : parseBoardLora(data.lora, available),
  };
}

const LORA_KEYS = ["chip", "spiBus", "sck", "mosi", "miso", "cs", "busy", "dio1", "reset", "dio2RfSwitch", "tcxoMv"];

/** `"lora": {"chip": "sx1262", "spiBus": 1, "sck": 9, ...}`: the board's built-in LoRa radio. Every pin must exist on
 * the board; dio1 and reset may be null (not wired). */
function parseBoardLora(v: unknown, available: ReadonlySet<PinId>): BoardLora {
  if (!isObject(v)) throw new DefinitionError(`"lora": must be an object like {"chip": "sx1262", "spiBus": 1, ...}`);
  checkKeys(v, LORA_KEYS, `"lora"`);
  for (const required of ["chip", "spiBus", "sck", "mosi", "miso", "cs", "busy"]) {
    if (v[required] === undefined) throw new DefinitionError(`"lora": missing required key "${required}"`);
  }
  const pin = (key: string, nullable: boolean): PinId | null => {
    if (nullable && (v[key] === undefined || v[key] === null)) return null;
    const p = parsePinValue(v[key], `"lora.${key}"`);
    if (!available.has(p)) throw new DefinitionError(`"lora.${key}": ${pinLabel(p)} doesn't exist on this board`);
    return p;
  };
  const spiBus = v.spiBus;
  if (typeof spiBus !== "number" || !Number.isInteger(spiBus) || spiBus < 0) throw new DefinitionError(`"lora.spiBus": must be a whole number`);
  const tcxoMv = v.tcxoMv === undefined ? 0 : v.tcxoMv;
  if (typeof tcxoMv !== "number" || !Number.isInteger(tcxoMv) || tcxoMv < 0) throw new DefinitionError(`"lora.tcxoMv": must be a whole number of millivolts, 0 for none`);
  return {
    chip: str(v.chip, `"lora.chip"`),
    spiBus,
    sck: pin("sck", false)!,
    mosi: pin("mosi", false)!,
    miso: pin("miso", false)!,
    cs: pin("cs", false)!,
    busy: pin("busy", false)!,
    dio1: pin("dio1", true),
    reset: pin("reset", true),
    dio2RfSwitch: v.dio2RfSwitch === undefined ? true : bool(v.dio2RfSwitch, `"lora.dio2RfSwitch"`),
    tcxoMv,
  };
}

/** `"header": {"1": 0, "3": "GND", ...}`. A GPIO must exist on the board and appear once: a header that
 * says two physical pins carry the same GPIO is a typo, and this page exists to prevent wiring mistakes.
 * A string value that names a pin on this board is that pin; any other string is a free label ("GND"). */
function parseHeader(v: unknown, available: ReadonlySet<PinId>): Map<string, PinId | string> {
  if (!isObject(v)) throw new DefinitionError(`"header": must be an object like {"1": 0, "3": "GND"}`);
  const out = new Map<string, PinId | string>();
  const seen = new Map<PinId, string>();
  const claim = (pin: string, id: PinId): void => {
    const other = seen.get(id);
    if (other !== undefined) throw new DefinitionError(`"header.${pin}": ${pinLabel(id)} is already on header pin ${other}`);
    seen.set(id, pin);
    out.set(pin, id);
  };
  for (const [pin, what] of Object.entries(v)) {
    if (pin.trim() === "") throw new DefinitionError(`"header": physical pin names can't be empty`);
    if (typeof what === "string") {
      if (what.trim() === "") throw new DefinitionError(`"header.${pin}": the label can't be empty`);
      if (available.has(what)) claim(pin, what);
      else out.set(pin, what);
      continue;
    }
    const id = parsePinValue(what, `"header.${pin}"`);
    if (!available.has(id)) throw new DefinitionError(`"header.${pin}": ${pinLabel(id)} doesn't exist on this board`);
    claim(pin, id);
  }
  return out;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], where: string): T {
  if (typeof v !== "string" || !allowed.includes(v as T)) {
    throw new DefinitionError(`${where}: must be ${allowed.map((a) => `"${a}"`).join(" or ")}`);
  }
  return v as T;
}

function bool(v: unknown, where: string): boolean {
  if (typeof v !== "boolean") throw new DefinitionError(`${where}: must be true or false`);
  return v;
}

// ---------------------------------------------------------------------
// Merging built-ins with user files
// ---------------------------------------------------------------------

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * Validates and merges definition files. `installed` is the backend's listing: the
 * user's files, then each add-on's in order of precedence. A file replaces a same-id
 * one from a later source, and each replacement is in `overrides` (except a user's
 * unchanged copy of a built-in). An add-on placed after the built-ins replaces
 * nothing: a clash is refused, in `problems`. An invalid file does NOT fall back
 * silently to the one it would have replaced -- it's reported in `problems`, and the
 * other stays in use, so the problem list is the one place to look.
 * Processors are resolved before boards, since a board names its processor.
 */
export function buildDefinitionSet(builtin: readonly RawDefinitionFile[], installed: readonly RawDefinitionFile[]): DefinitionSet {
  const problems: DefinitionProblem[] = [];
  const overrides: DefinitionOverride[] = [];
  const processors = new Map<string, ProcessorDef>();
  const boards = new Map<string, BoardDef>();
  const files = new Map<string, RawDefinitionFile>();
  // Lowest precedence first, each replacing what is there; then the add-ons that may only add.
  const over = installed.filter((f) => f.addOn?.overBuiltins);
  const after = installed.filter((f) => f.addOn && !f.addOn.overBuiltins);
  const ordered = [...builtin, ...over.reverse(), ...installed.filter((f) => !f.addOn), ...after];
  const claimedBy = new Map<string, RawDefinitionFile>(); // whoever has the id, its file valid or not
  for (const f of ordered) if (!after.includes(f)) claimedBy.set(definitionKey(f.kind, f.id), f);

  const tryAdd = (file: RawDefinitionFile): void => {
    const key = definitionKey(file.kind, file.id);
    if (after.includes(file)) {
      const earlier = claimedBy.get(key);
      if (earlier) {
        const who = isBuiltin(earlier) ? "the built-in" : (earlier.addOn?.label ?? earlier.source);
        problems.push({ kind: file.kind, id: file.id, source: file.source, message: `${who} has the same id and is used instead` });
        return;
      }
      claimedBy.set(key, file);
    }
    if (file.parseError) {
      problems.push({ kind: file.kind, id: file.id, source: file.source, message: file.parseError });
      return;
    }
    try {
      if (file.kind === "processor") processors.set(file.id, parseProcessor(file.id, file.data));
      else boards.set(file.id, parseBoard(file.id, file.data, processors));
      const replaced = files.get(key);
      const unchangedCopy = replaced && isBuiltin(replaced) && !file.addOn && JSON.stringify(replaced.data) === JSON.stringify(file.data);
      if (replaced && !unchangedCopy) overrides.push({ by: file, replaced });
      files.set(key, file);
    } catch (err) {
      problems.push({ kind: file.kind, id: file.id, source: file.source, message: errorText(err) });
    }
  };
  for (const f of ordered) if (f.kind === "processor") tryAdd(f);
  for (const f of ordered) if (f.kind === "board") tryAdd(f);
  return { processors, boards, files, problems, overrides };
}

/** "0-19, 21-23, 32-39" -- compact text for named pins, used in messages and the UI. Numbers are
 * range-compacted and listed first; named pins (STM32's "X1") follow, sorted for stable output. */
export function formatPinSet(pins: Iterable<PinId>): string {
  const numbers: number[] = [];
  const names: string[] = [];
  for (const p of pins) {
    if (typeof p === "number") numbers.push(p);
    else if (!names.includes(p)) names.push(p);
  }
  const parts: string[] = [];
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  let i = 0;
  while (i < sorted.length) {
    let j = i;
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j]! + 1) j++;
    parts.push(j === i ? String(sorted[i]) : `${sorted[i]}-${sorted[j]}`);
    i = j + 1;
  }
  parts.push(...names.sort((a, b) => a.localeCompare(b)));
  return parts.join(", ");
}

type DefinitionListingEntry = { name: string; valid: boolean; error: string | null; data: unknown; file?: string; addOn?: DefinitionAddOn | null };

/** Turns the backend's /api/definitions listing (the user's files and the add-ons') into RawDefinitionFiles. */
export function installedDefinitionFiles(listing: {
  processors: readonly DefinitionListingEntry[];
  boards: readonly DefinitionListingEntry[];
}): RawDefinitionFile[] {
  const convert = (kind: DefinitionKind, dir: string) => (f: DefinitionListingEntry) => ({
    kind,
    id: f.name,
    source: f.addOn ? `${dir}/${f.name}.json from ${f.addOn.label}` : f.file || `~/.thingstudio/${dir}/${f.name}.json`,
    ...(f.addOn ? { addOn: f.addOn } : {}),
    data: f.valid ? f.data : null,
    parseError: f.valid ? null : (f.error ?? "invalid file"),
  });
  return [...listing.processors.map(convert("processor", "processors")), ...listing.boards.map(convert("board", "boards"))];
}
