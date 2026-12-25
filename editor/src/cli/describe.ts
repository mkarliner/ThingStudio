// SPDX-License-Identifier: Apache-2.0
// editor/src/cli/describe.ts
//
// What an author (a person or an AI agent) needs to know to write a node into a flow file: its type id, its ports and
// their payload types, and every property it takes with the default the editor gives it. Generated from the editor's
// own node classes and node definitions, the same code that opens a flow, so it can't drift from them. Used by
// `thingstudio-compile --describe` and to generate docs/user-guide/nodes-catalog.md (a test fails when that file is
// out of date; regenerate it with the command in the test's message).
//
// Not here: what a property means. That is the node's user-guide page (`nodePage()`), which each entry links to; the
// catalog keeps only what the code owns (types, defaults, allowed options, config ids, and PROPERTY_NOTES).

import type { PortDefinition } from "../compiler/node-definition.js";
import { resolvePortType } from "../compiler/node-definition.js";
import { SOURCE_TOPIC_FIELD } from "../compiler/node-descriptor.js";
import { CONFIG_TYPES } from "../app/rete/config-types.js";
import { NODE_FACTORIES } from "../app/rete/nodes.js";
import { paletteStyleFor } from "../app/rete/node-descriptors.js";
import { buildRegistry } from "../node-library/registry.js";

export interface PortInfo { name: string; type: string }
export interface PropertyInfo {
  /** What the property means, when the name and default don't say: a hand-written note, else the descriptor's help. */
  note?: string;
  name: string;
  /** The label the editor shows for it, which is how a user-guide page names it. */
  label?: string;
  /** The values a choice property allows. */
  options?: string[];
  /** string, number, boolean, or object for anything else. */
  type: string;
  default: unknown;
  /** A property that holds the id of a config node: "thingstudio/config/i2c-bus" etc. when known. */
  configType?: string;
}
export interface NodeInfo {
  type: string;
  /** Not offered in the palette. */
  hidden?: true;
  kind: string;
  label: string;
  /** One line saying what the node does. Hand-written in NODE_PURPOSES. */
  purpose: string;
  /** The node's user-guide page, relative to docs/user-guide/ (nodes/<kind>.md; every GUI node is nodes/gui.md). */
  page: string;
  group: string;
  inputs: PortInfo[];
  outputs: PortInfo[];
  /** The number of outputs depends on a property (the function node's outputCount). */
  variableOutputs: boolean;
  properties: PropertyInfo[];
  /** Hardware capabilities the node needs (e.g. `["espnow"]`); empty for most. A flow using one of
   * these is refused at compile time on a board without it (definitions/capability-check.ts). */
  requires: string[];
}
export interface ConfigFieldInfo { name: string; kind: string; options?: string[]; configType?: string; help?: string }
export interface ConfigInfo { type: string; label: string; singleton: boolean; fields: ConfigFieldInfo[]; defaults: Record<string, unknown> }
export interface Catalog {
  nodes: NodeInfo[];
  /** Node types the compiler knows that the canvas has no node for (a flow file can still use them). */
  compileOnly: string[];
  configs: ConfigInfo[];
}

// Which config type a `...ConfigId` property points at. The property name says which kind of config it takes.
const CONFIG_BY_PROPERTY: Record<string, string> = {
  i2cConfigId: "thingstudio/config/i2c-bus",
  uartConfigId: "thingstudio/config/uart",
  modemConfigId: "thingstudio/config/modem",
  speakerConfigId: "thingstudio/config/speaker",
  loraConfigId: "thingstudio/config/lora",
  channelConfigId: "thingstudio/config/lora-channel",
  linkConfigId: "thingstudio/config/link",
  wifiConfigId: "thingstudio/config/wifi",
  brokerConfigId: "thingstudio/config/mqtt-broker",
  touchPanelConfigId: "thingstudio/config/touch-panel",
  bleConfigId: "thingstudio/config/ble",
  peerConfigId: "thingstudio/config/ble-peer",
};

function ports(list: PortDefinition[] | undefined, props: Record<string, unknown>): PortInfo[] {
  return (list ?? []).map((p) => ({ name: p.name, type: String(resolvePortType(p, props)) }));
}

// One line for the properties whose name and default don't say enough (units, which of several values, what a number
// counts). Hand-written, keyed "<kind>.<property>"; a test fails if a key names a property that no longer exists.
export const PROPERTY_NOTES: Record<string, string> = {
  "timer.intervalMs": "milliseconds between messages; the payload is a count that rises 1, 2, 3...",
  "function.code": "the body of a MicroPython function; `msg` in, return the message, None, or a list with one entry per output",
  "function.outputCount": "how many outputs, 1 to 10",
  "display_i2c.addr": "the I2C address as a plain number: 60 is 0x3C, the usual SSD1306 address",
  "gui_modal.screen": "the id of the gui_screen node this modal belongs to",
  "gui_modal.timeout": "seconds before the modal closes itself; 0 never",
  "gui_modal.priority": "a higher priority takes the screen from a lower one; the other waits",
  "bme280.address": "the I2C address as a plain number: 118 is 0x76, 119 is 0x77",
  "bme280.intervalMs": "milliseconds between readings, at least 100",
  "journal.rows": "how many rows are kept, 1 to 256",
  "journal.stepSeconds": "seconds per row; 0 makes every message its own row",
  "journal.steps": "rows per roll-up to the second output; 0 sends none",
  "journal.xff": "0 to 1: a roll-up becomes a gap if more than this fraction of its rows are gaps",
  "gui_screen.minInterval": "least milliseconds between screen updates",
  "gui_screen.wrap": "whether next/prev wrap around at the ends of the pages",
  "gui_screen.touchPanelConfigId": "the touch-panel config to read touches from; empty for none",
  "display_spi.orientation": "empty = off (the raw `rotation`), or 0, 90, 180, 270 as a string: the picture turned clockwise. Portrait 320x480 needs none",
  "display_spi.rotation": "how the panel is mounted, 0 to 7 (MADCTL); with an orientation, 0 to 3 only",
  "display_spi.width": "the panel's own width in pixels",
  "display_spi.height": "the panel's own height in pixels",
  "display_spi.frameFormat": "rgb565, gs4, gs2 or mono; must match the gui screen",
  "display_spi.xstart": "-1 lets the driver choose; set both only for an unusual panel offset",
  "display_spi.reset": "GPIO, or -1 for none",
  "display_spi.cs": "GPIO, or -1 for none",
  "display_spi.backlight": "GPIO, or -1 for none",
  "gui_readout.units": "text shown after the number",
  "gui_readout.lo": "lowest value it will show; with hi, sizes the space the number gets",
  "gui_readout.hi": "highest value it will show; with lo, sizes the space the number gets",
  "gui_readout.staleAfter": "seconds without a new value before it dims; 0 = never",
  "gui_label.maxChars": "room for this many characters",
  "gui_label.staleAfter": "seconds without a new value before it dims; 0 = never",
  "gui_bar.lo": "the value at which the bar is empty",
  "gui_bar.hi": "the value at which the bar is full",
  "gui_bar.staleAfter": "seconds without a new value before it dims; 0 = never",
  "gui_trend.lo": "value at the bottom of the bars; the range is fixed",
  "gui_trend.hi": "value at the top of the bars; the range is fixed",
  "gui_trend.columns": "natural width in bars; in a layout it can stretch to show more",
  "gui_trend.colWidth": "pixels per bar",
  "gui_trend.height": "natural height in pixels",
  "gui_trend.staleAfter": "seconds without a new row before it dims; 0 = never",
  "gui_led.staleAfter": "seconds without a new value before it goes grey; 0 = never",
  "gui_button.mode": "momentary, toggle or navigate",
  "gui_button.text": "what is drawn on the button; empty uses `name`",
  "gui_button.maxChars": "room for this many characters (a value replaces the text)",
  "gui_button.valueType": "bool, string or number: the type of what it sends",
  "gui_button.value": "momentary: what it sends; empty sends true, 'ON' or 1 by valueType",
  "gui_button.onValue": "toggle: what it sends to turn on",
  "gui_button.offValue": "toggle: what it sends to turn off",
  "gui_button.fireOn": "release (default: the finger lifts inside the button) or press",
  "gui_button.target": "navigate: next, prev, back, home or a page name from `screens`",
  "gui_button.pendingTimeout": "toggle with a wired input: seconds to wait for the input to confirm before going back",
  "ntp.utcOffset": "hours from UTC for standard time, -12 to 14 (5.5 for India); the summer hour is added by `dst`",
  "ntp.dst": "eu adds the UK/EU summer hour automatically; none adds nothing",
  "ntp.format": "what goes in payload: unix (int), time (14:05), time_seconds, time_12h (2:05 pm), date (Wed 14 Oct), date_iso, iso. Every message also carries all seven as fields of those names",
  "mqtt_publish.qos": "0 or 1",
  "ble_scan.namePrefix": "only devices whose advertised name starts with this; many send a name only to an active scan",
  "ble_scan.addr": "only this device, aa:bb:cc:dd:ee:ff",
  "ble_scan.mfrId": "only this manufacturer id, decimal or hex with 0x (0x0499 Ruuvi)",
  "ble_scan.serviceUuid": "only advertisements listing this service or carrying its data: 16-bit (fcd2, BTHome) or 128-bit",
  "ble_scan.active": "also request each device's scan response (usually its name)",
  "ble_scan.repeatMs": "drop an advertisement identical to the same device's last one within this time; 0 sends all",
  "ble_scan.scanIntervalMs": "how often the radio listens, 2.5-10240 ms; every ble_scan in a flow must agree",
  "ble_scan.scanWindowMs": "how long each listen lasts, up to the interval; longer misses less and leaves WiFi less time",
  "ble_advertise.bleConfigId": "the flow's BLE config, whose name is advertised; name and payload share 31 bytes",
  "ble_characteristic_in.serviceUuid": "the service it belongs to: 16-bit (181a) or 128-bit; nodes for one service's characteristics share it",
  "ble_characteristic_in.charUuid": "the characteristic a connected device writes: 16-bit or 128-bit",
  "ble_characteristic_in.encoding": "how the written bytes become payload: bytes, text, int8/uint8/int16/uint16/int32/uint32 or float32 (little-endian); sets the output type",
  "ble_characteristic_out.serviceUuid": "the service it belongs to: 16-bit (181a) or 128-bit",
  "ble_characteristic_out.charUuid": "the characteristic a connected device reads: 16-bit or 128-bit; one out node per characteristic",
  "ble_characteristic_out.encoding": "how payload becomes bytes: as for ble_characteristic_in; a value that doesn't fit is reported and dropped",
  "ble_characteristic_out.notify": "also push each value to subscribed devices",
  "ble_uart_in.lines": "one message per line the connected device sends (\\n ends a line, \\r is dropped); off: one per write",
  "ble_uart_out.newline": "add \\n after each payload",
  "uart_in.uartConfigId": "the flow's UART config: number, pins and line settings; only one node may read a UART",
  "uart_in.mode": "lines: one string per line (\\n ends a line, \\r is dropped); bytes: each chunk as it arrives; sets the output type",
  "uart_out.uartConfigId": "the flow's UART config",
  "synth.speakerConfigId": "the flow's speaker config: I2S pins, codec, volume",
  "synth.channel": "1 to 16, or 0 for every channel",
  "synth.maxMs": "milliseconds before a note with no note off is stopped; 0 never",
  "synth.wave": "sine, triangle or square",
  "sms_in.modemConfigId": "the flow's modem config: chip, UART and power pins; the modem owns its UART",
  "sms_in.allowFrom": "numbers to accept, +country code, comma-separated; blank accepts every text",
  "sms_out.modemConfigId": "the flow's modem config",
  "sms_out.to": "the number to text, +country code; msg.to overrides it",
  "sms_out.minIntervalMs": "a message sooner than this after the last text is dropped and reported; 0 sends every one",
  "link_in.loraConfigId": "the LoRa radio: chip, SPI bus and pins, band and settings; both ends' settings must match",
  "link_in.linkConfigId": "the link: the shared secret (a saved credential) and the message budget, the same on every board",
  "link_in.onlyFrom": "the boards to accept, by send as or ID, comma-separated; blank accepts every board on the link",
  "link_out.loraConfigId": "the LoRa radio: chip, SPI bus and pins, band and settings; both ends' settings must match",
  "link_out.linkConfigId": "the link: the shared secret (a saved credential) and the message budget, the same on every board",
  "link_out.sendAs": "a name for the other boards to show in msg.from; optional, and may be shared: frames also carry the chip ID (msg.fromId)",
  "uart_out.ending": "added after text payloads: none, lf (\\n), crlf (\\r\\n, AT commands) or cr; bytes are sent as they are",
  "ble_read.peerConfigId": "the ble peer config: the device to connect to, by address or name",
  "ble_read.serviceUuid": "the peer's service: 16-bit or 128-bit",
  "ble_read.charUuid": "the characteristic read for each message in",
  "ble_read.encoding": "how the bytes read become payload (bytes, text, int8..uint32, float32 little-endian); sets the output type",
  "ble_write.peerConfigId": "the ble peer config",
  "ble_write.serviceUuid": "the peer's service: 16-bit or 128-bit",
  "ble_write.charUuid": "the characteristic written",
  "ble_write.encoding": "how payload becomes bytes; a value that doesn't fit is reported and dropped",
  "ble_write.response": "wait for the peer to confirm each write; off writes without response",
  "ble_notify.peerConfigId": "the ble peer config",
  "ble_notify.serviceUuid": "the peer's service: 16-bit or 128-bit",
  "ble_notify.charUuid": "the characteristic subscribed to (notify, or indicate if that's all it has)",
  "ble_notify.encoding": "how each value becomes payload; sets the output type",
  "ble_advertise.field": "manufacturer (payload after a 2-byte manufacturer id), service (after a service UUID) or none (name only)",
  "ble_advertise.mfrId": "manufacturer id, decimal or hex with 0x; 0xFFFF is for testing",
  "ble_advertise.serviceUuid": "service UUID for service data: 16-bit (fcd2, BTHome) or 128-bit",
  "ble_advertise.advIntervalMs": "how often the advertisement is sent, 20-10240 ms",
  "adc.pin": "the ADC pin to read; on ESP32, use an ADC1 pin if the flow uses WiFi (ADC2 can't with the radio on)",
  "adc.mode": "relative (current value +- delta) or absolute (lower..upper)",
  "adc.delta": "relative mode: how far the reading must move from the last sent one to fire",
  "adc.lower": "absolute mode: the low bound",
  "adc.upper": "absolute mode: the high bound",
  "adc.sense": "outside (fire when the value leaves the bounds) or inside (fire when it returns)",
  "adc.pollMs": "also send every this many ms; 0 = only on a bounds crossing",
  "encoder.pinX": "one of the two quadrature switch pins",
  "encoder.pinY": "the other quadrature switch pin",
  "encoder.div": "divide the count by this to track detents; 1 counts every pulse",
  "encoder.value": "the starting value",
  "encoder.vmin": "lowest value, or blank for no limit",
  "encoder.vmax": "highest value, or blank for no limit",
  "encoder.mod": "wrap the value at this number, or blank for none",
  "encoder.delay": "ms to wait for motion to settle; also limits how often it sends",
  "neopixel.pin": "the strip's data pin",
  "neopixel.count": "how many pixels on the strip",
  "neopixel.order": "RGB, GRB, RGBW or GRBW: the wire colour order of your strip",
};

// One line for each node saying what it does, the first thing the catalog says about it. Hand-written, keyed by the
// node's kind (the key in NODE_FACTORIES); a test fails when a node has none or a key names no node.
export const NODE_PURPOSES: Record<string, string> = {
  comment: "Shows a note on the canvas; does nothing on the board.",
  change: "Sets or deletes one value on each message, then passes the message on.",
  debug: "Prints a message's payload to the console.",
  delay: "Holds each message for a set time, then passes it on unchanged.",
  filter: "Passes a message on only when it is worth sending, and drops the rest.",
  function: "Runs your own MicroPython on each message.",
  inject: "Sends one message with a fixed payload when you click its \u25b6 icon.",
  journal: "Keeps the recent history of a number as rows of average, minimum and maximum.",
  startup: "Sends one message with a fixed payload each time the flow starts.",
  timer: "Sends an increasing count at a fixed interval.",
  gui_bar: "Shows `msg.payload` as a bar that fills between two values.",
  gui_button: "A touch button: its input sets what it shows, and it sends a message when tapped.",
  gui_label: "Shows `msg.payload` as text.",
  gui_led: "A light that is on when `msg.payload` is true and off when it is false.",
  gui_modal: "A full-screen message: any payload opens it, `None` closes it.",
  gui_navigator: "Takes page commands (next, prev, back, home or a page name) and sends the page when it changes.",
  gui_readout: "Shows `msg.payload` as a number with units.",
  gui_screen: "Draws a display's pages of widgets and sends the screen to a display spi node.",
  gui_trend: "A moving histogram: a row of bars, oldest on the left, newest on the right.",
  adc: "Reads an ADC pin and sends a message when the reading leaves, or returns to, a set range.",
  bme280: "Reads a BME280 or BMP280 temperature, humidity and pressure sensor at a fixed interval.",
  display_i2c: "Pushes an already-rendered frame to an I2C monochrome OLED panel.",
  display_spi: "Pushes an already-rendered frame to an SPI color TFT panel.",
  ebutton: "Reports press, release, long-press and double-click events from one debounced button.",
  encoder: "Reads a rotary encoder and sends its value each time it turns.",
  eswitch: "Reports when a debounced switch opens or closes.",
  gpio_out: "Drives a GPIO pin high or low from each incoming message.",
  i2c: "Talks to an I2C device that has no node of its own; each message does one transfer.",
  interrupt: "Fires immediately when a GPIO pin changes state.",
  neopixel: "Drives a WS2812 (NeoPixel) strip: sets the pixels from each message and writes.",
  pwm_out: "Drives a PWM signal on a GPIO pin, for dimming or any variable duty cycle.",
  touch_i2c: "Raw touch input from an I2C touch panel: sends a message when a finger lands and when it lifts.",
  ble_advertise: "Advertises over Bluetooth LE: the board's name, and each message's payload as manufacturer or service data.",
  ble_characteristic_in: "Sends a message each time a connected device writes a Bluetooth LE characteristic.",
  ble_characteristic_out: "Sets a Bluetooth LE characteristic to each message's payload for a connected device to read, and notifies subscribed devices.",
  ble_notify: "Subscribes to a characteristic of another Bluetooth LE device and sends a message for each new value.",
  ble_read: "Reads a characteristic of another Bluetooth LE device for each message that arrives, and sends the value on.",
  ble_scan: "Listens for Bluetooth LE advertisements, such as beacons and BLE sensors, and sends one message per advertisement.",
  ble_uart_in: "Receives text from a connected device over Bluetooth LE, through the Nordic UART Service.",
  ble_uart_out: "Sends text to the devices connected over Bluetooth LE, through the Nordic UART Service.",
  ble_write: "Writes each message's payload to a characteristic of another Bluetooth LE device.",
  uart_in: "Sends what a device writes to a UART on the board: one message per line, or bytes as they arrive.",
  synth: "Plays MIDI notes through an I2S speaker, one at a time: [0x90, note, velocity] starts one, [0x80, note, 0] stops it.",
  sms_in: "Sends a message for each text the modem receives, with the sender in msg.from.",
  sms_out: "Sends each message's payload as a text through the modem, to a set number or msg.to.",
  link_in: "Outputs a message for each LoRa packet received over the link, signed and not a replay, with msg.from, msg.fromId, msg.rssi and msg.snr.",
  link_out: "Sends each whole message over a LoRa link to the other ThingStudio boards on it, signed with the link's secret.",
  uart_out: "Writes each message's payload to a UART on the board.",
  http_in: "Starts (or joins) an HTTP server on the board and sends a message for each matching request.",
  http_request: "Makes one HTTP request per incoming message and returns the response.",
  http_response: "Completes a request that arrived through an http in node.",
  mqtt_publish: "Publishes each message's payload to an MQTT topic.",
  mqtt_subscribe: "Sends one message for each message that arrives on a subscribed MQTT topic.",
  ntp: "Sets the board's clock from the internet and sends the time.",
  ha_device: "Makes the board a Home Assistant device over MQTT, and sends Home Assistant's own online/offline status.",
  ha_sensor: "Shows each message's payload in Home Assistant as a sensor: a number or text.",
  ha_binary_sensor: "Shows each message's payload in Home Assistant as on or off.",
  ha_switch: "A switch in Home Assistant: sends the command out, and shows the state you send back.",
  ha_number: "A number in Home Assistant: sends the value out, and shows the value you send back.",
  ha_select: "A list of options in Home Assistant: sends the chosen one out, and shows the option you send back.",
  ha_button: "A button in Home Assistant: sends a message each time it is pressed.",
  udp_receive: "Listens on a UDP port and sends one message per datagram received.",
  udp_send: "Sends each message's payload as a UDP datagram to a fixed host and port.",
  wifi_gate: "Passes a message through unchanged while the board's WiFi is connected, and drops it while it isn't.",
  wifi_status: "Reports the board's WiFi connection state.",
};

/** The user-guide page that explains a node's properties, relative to docs/user-guide/. A test checks it exists. */
export function nodePage(kind: string): string {
  return kind.startsWith("gui_") ? "nodes/gui.md" : `nodes/${kind.replace(/_/g, "-")}.md`;
}

const typeOf = (v: unknown): string => (typeof v === "string" || typeof v === "number" || typeof v === "boolean" ? typeof v : "object");

export function buildCatalog(): Catalog {
  const registry = buildRegistry();
  const nodes: NodeInfo[] = [];
  const seen = new Set<string>();
  for (const [kind, factory] of Object.entries(NODE_FACTORIES)) {
    const node = factory() as unknown as { nodeType: string; properties: Record<string, unknown> };
    const def = registry.get(node.nodeType);
    const style = paletteStyleFor(kind);
    seen.add(node.nodeType);
    // Internal plumbing fields (a package's nodeId) and hidden legacy fields don't belong in the catalog users read.
    const internal = new Set((def?.properties ?? []).filter((f) => f.kind === "nodeId" || f.hidden).map((f) => f.name));
    const properties = Object.entries(node.properties)
      .filter(([name]) => !internal.has(name))
      .map(([name, value]): PropertyInfo => {
        const field = (def?.properties ?? []).find((f) => f.name === name);
        // A colour has no meaningful default in a flow file (absent means "use the theme's role"), and the
        // factory leaves it undefined; the descriptor's own kind says what it is.
        const p: PropertyInfo = { name, type: field?.kind === "colour" ? "colour" : typeOf(value), default: value };
        // The descriptor is the authority (it carries `configType` for the panel); the map above is the
        // fallback for node types whose descriptor has not been filled in yet.
        const declared = (def?.properties ?? []).find((f) => f.name === name)?.configType;
        if (declared) p.configType = declared;
        else if (CONFIG_BY_PROPERTY[name]) p.configType = CONFIG_BY_PROPERTY[name];
        if (field?.label) p.label = field.label;
        if (field?.options?.length) p.options = field.options.map((o) => String(o.value));
        // Only the hand-written notes: what a property means is the node page's job (one home for each fact).
        // The generic source topic is on every source and has no node page of its own, so it carries its note here.
        const note = PROPERTY_NOTES[`${kind}.${name}`] ?? (field === SOURCE_TOPIC_FIELD ? "sets msg.topic on every message; blank keeps the node's own" : undefined);
        if (note) p.note = note;
        return p;
      });
    nodes.push({
      type: node.nodeType,
      ...(style?.hidden ? { hidden: true as const } : {}),
      kind: def?.canvasOnly ? "canvas only" : def?.kind ?? "?",
      label: style?.label ?? kind,
      purpose: NODE_PURPOSES[kind] ?? "",
      page: nodePage(kind),
      group: style?.group ?? "",
      inputs: ports(def?.ports?.inputs, node.properties),
      outputs: ports(def?.ports?.outputs, node.properties),
      variableOutputs: def?.dynamicOutputs !== undefined,
      properties,
      requires: [...(def?.requires?.capabilities ?? [])],
    });
  }
  nodes.sort((a, b) => a.group.localeCompare(b.group) || a.type.localeCompare(b.type));
  const compileOnly = [...registry.keys()].filter((t) => !seen.has(t)).sort();
  const configs = Object.values(CONFIG_TYPES)
    .map((c): ConfigInfo => ({
      type: c.type,
      label: c.label,
      singleton: c.singleton === true,
      defaults: c.defaults,
      fields: c.fields.map((f) => ({
        name: f.name,
        kind: f.kind,
        ...(f.options ? { options: f.options.map((o) => o.value) } : {}),
        ...(f.configType ? { configType: f.configType } : {}),
        ...(f.help ? { help: f.help } : {}),
      })),
    }))
    .sort((a, b) => a.type.localeCompare(b.type));
  return { nodes, compileOnly, configs };
}

/** Finds a node by full type ("thingstudio/timer") or short name ("timer"). */
export function findNode(catalog: Catalog, name: string): NodeInfo | undefined {
  return catalog.nodes.find((n) => n.type === name || n.type === `thingstudio/${name}`);
}

const lit = (v: unknown): string => (v === "" ? '`""`' : `\`${JSON.stringify(v)}\``);
// A port named `msg` carries a whole message, typed by its payload; any other port is named with its type.
const portText = (x: PortInfo): string =>
  x.name === "msg" ? (x.type === "any" ? "message, any payload" : `message, payload ${x.type}`) : `${x.name} (${x.type})`;
const portList = (p: PortInfo[]): string => (p.length ? p.map(portText).join("; ") : "none");

const shortType = (t: string): string => t.replace(/^thingstudio\//, "");
const cell = (v: string): string => v.replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");

export function renderNode(n: NodeInfo, heading = "###"): string {
  const lines = [`${heading} ${n.label}`, ""];
  if (n.purpose) lines.push(n.purpose, "");
  lines.push(`Type: \`${shortType(n.type)}\`. Kind: ${n.kind}.${n.group ? ` Palette group: ${n.group}.` : ""}`, "");
  lines.push(`Properties explained: [${n.label}](${n.page})`, "");
  lines.push(`- Inputs: ${portList(n.inputs)}`);
  lines.push(`- Outputs: ${portList(n.outputs)}${n.variableOutputs ? " (the number of outputs is the node's `outputCount` property)" : ""}`);
  if (n.requires.length) lines.push(`- Needs hardware: ${n.requires.join(", ")} (checked against the board at compile time)`);
  if (n.properties.length === 0) {
    lines.push("- Properties: none");
  } else {
    lines.push("", "| Property | Editor label | Type | Default | Allowed values and notes |", "| --- | --- | --- | --- | --- |");
    for (const p of n.properties) {
      const meaning = [
        p.options ? `one of ${p.options.map((o) => `\`${o}\``).join(", ")}` : "",
        (p.note ?? "").replace(/\.$/, ""),
        p.configType ? `the id of a \`${p.configType}\` config` : "",
      ].filter(Boolean).join("; ");
      const def = p.default === undefined ? "none" : lit(p.default);
      lines.push(`| \`${p.name}\` | ${cell(p.label ?? "")} | ${p.type} | ${cell(def)} | ${cell(meaning)} |`);
    }
  }
  return lines.join("\n");
}

/** What the published page lists: the nodes the palette offers, and the configs those reach. A `hidden` node is built but
 * not offered (decisions/radio-links.md, 2026-12-21), so it and a config only it uses are left out. mkdocs.yml's
 * `exclude_docs` leaves out their pages; a test keeps the two in step. */
export function publishedTypes(c: Catalog): ReadonlySet<string> {
  const types = new Set<string>();
  const reach = (type: string | undefined): void => {
    if (type === undefined || types.has(type)) return;
    types.add(type);
    for (const f of c.configs.find((cfg) => cfg.type === type)?.fields ?? []) reach(f.configType);
  };
  for (const n of c.nodes) {
    if (n.hidden) continue;
    types.add(n.type);
    for (const p of n.properties) reach(p.configType);
  }
  return types;
}

export function renderMarkdown(c: Catalog): string {
  const published = publishedTypes(c);
  const out: string[] = [
    "# Node catalog",
    "",
    "<!-- Generated by `node dist-cli/thingstudio-compile.mjs --describe-all --markdown`. Do not edit by hand: a test fails when it is out of date. -->",
    "",
    "This is the flow-file reference. It lists every node a `.flow.json` can use, with the exact names a flow file needs:",
    "the node's type, its ports, and its properties with their types, defaults and allowed values. The editor's code",
    "generates it, so it matches what the compiler accepts.",
    "",
    "It does not explain how to use a node. Each entry links to the node's page, which says what the node does and what",
    "each property means. To build a flow in the editor, start from the [node reference](nodes/index.md). To write or check",
    "a flow file without the editor, see [Check a flow without the editor](check-a-flow.md) and [AI authoring](ai-authoring.md).",
    "",
    "In a flow file a node's type is `thingstudio/` followed by the type shown here: `wifi_status` is written",
    "`thingstudio/wifi_status`. A property's editor label is the name the node's page uses for it. A port described as",
    "\"message, payload bool\" carries a message whose `payload` is a bool.",
    "",
    "Ports are numbered from 0 in a flow file's `edges`: `[fromNodeId, outputNumber, toNodeId, inputNumber]`, in the order listed here.",
    "",
  ];
  let group: string | null = null;
  for (const n of c.nodes) {
    if (!published.has(n.type)) continue;
    if (n.group !== group) {
      group = n.group;
      out.push(`## ${group || "Other"}`, "");
    }
    out.push(renderNode(n), "");
  }
  if (c.compileOnly.length) {
    out.push("## Compile-only types", "", "The compiler accepts these but the canvas has no node for them: " + c.compileOnly.map((t) => `\`${t}\``).join(", ") + ".", "");
  }
  out.push("## Config nodes", "", "A config node is listed under `configs` in a flow file as `{id, type, properties}`, with the full type shown here. A node names it by id in a property such as `i2cConfigId`. Credentials are saved by name (`credentialName`), never as secrets in the file.", "");
  for (const cfg of c.configs) {
    if (!published.has(cfg.type)) continue;
    out.push(`### ${cfg.label}`, "", `Type: \`${cfg.type}\`${cfg.singleton ? " (one per flow)" : ""}.`, "");
    for (const f of cfg.fields) {
      const extra = [f.options ? `one of ${f.options.map((o) => `\`${o}\``).join(", ")}` : "", f.configType ? `the id of a \`${f.configType}\` config` : "", f.help ?? ""].filter(Boolean).join("; ");
      out.push(`- \`${f.name}\`, ${f.kind}${extra ? `: ${extra}` : ""}`);
    }
    out.push("", `Defaults: \`${JSON.stringify(cfg.defaults)}\``, "");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd() + "\n";
}
