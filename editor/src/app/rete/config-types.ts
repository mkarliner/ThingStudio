// SPDX-License-Identifier: Apache-2.0
// editor/src/app/rete/config-types.ts
//
// Config nodes (config-node-and-palette-implementation-briefing.md): the
// small, editor-only descriptor table the briefing calls for -- "a config
// type's 'descriptor' only matters to the editor... doesn't belong in
// compiler/node-definition.ts at all," matching how palette.ts already
// keeps per-kind editor metadata (color/icon/label) separate from the
// compiler's own registry. ConfigRefField.vue is parameterized by a
// `configType` key into this table rather than hardcoding WiFi's own
// fields -- a second config type (e.g. a later `mqtt_broker`) costs one
// entry here, not a new component.
//
// Was deliberately just one entry for the original session's success bar
// -- `thingstudio/config/wifi`, `{ssid, password}` -- matching the one
// config type that briefing scoped as required (a `mqtt_broker` config
// type was explicitly optional/deferred at the time). Built 2026-08-21,
// on Mike's own request once mqtt_publish/mqtt_subscribe got their first
// canvas presence: `thingstudio/config/mqtt-broker`, `{broker, port,
// username, password}` -- broker/port move out of each mqtt node's own
// properties into a referenced config, same "stop duplicating the same
// value across every node pointed at the same target" fix the wifi
// config already gave ssid/password. `username`/`password` here are
// mqtt_as's own broker-level auth fields (`config['user']`/
// `config['password']`) -- a different credential pair from the
// referenced WiFi config's own `ssid`/`password`, which authenticates to
// the WiFi network, not the broker. See mqtt-shared.ts's own header for
// how a node resolves both configs together.
//
// `security` field added (redeploy-cleanup-and-network-fault-detection-
// briefing.md, Problem 2b/3): three states, not two --
//   - "password" (default): a normal WPA/WPA2/WPA3 network. An empty
//     password on a "password"-security config is a loud CompileError
//     (wifi-status.ts's wifiSetupStatement), not a silent open connect --
//     Problem 2's "barf on undefined network details," applied here.
//   - "open": an intentionally open, no-password network. Mechanically
//     identical to what an empty password already did before this field
//     existed (MicroPython's `.connect(ssid, "")`) -- this state's whole
//     job is making that a labeled, explicit choice instead of
//     indistinguishable from a forgotten password.
//   - "unmanaged": this config declares NO connection of its own -- the
//     referencing node's wifiSetupStatement brings the station interface
//     up (`.active(True)`) but issues no `.connect()` call at all, riding
//     on whatever the device is already connected to. This is the
//     explicit replacement for what an *omitted* wifiConfigId used to
//     mean implicitly (see wifi-status.ts's header) -- Problem 2b's
//     Option B makes referencing a wifi config mandatory for
//     wifi_status/udp_send/udp_receive, so "ride on an existing
//     connection" now has to be a flow author's own labeled choice
//     (create/pick an "unmanaged" config) rather than a silent omission.
//     Deliberately kept open, not removed by Option B: a device that
//     provisions its own WiFi outside of any deployed flow (a soft-AP/
//     captive-portal fallback, raised by Mike 2026-08-20 -- BUILT
//     2026-09-14, device-runtime/src/wifi_provision.py, see
//     outstanding-items/wifi-provisioning-captive-portal.md) is exactly
//     the real case this state exists for -- a flow's network nodes still
//     need a way to say "someone else manages this connection" without
//     that way being an easy-to-miss blank field. The new
//     `allowReprovisioning` field below is what actually opts a config
//     into this feature's fallback-reprovisioning behavior; "unmanaged"
//     alone (this field) is what tells the compiler this feature is in
//     play for the flow at all (computeWifiProvisionMarker(), wifi-status.ts).

// Credential storage (docs/working-notes/outstanding-items/
// credential-storage-design.md, confirmed with Mike 2026-09-13): a WiFi
// or MQTT-broker config's own secret-shaped fields (ssid/password, or
// broker/port/username/password) moved OUT of this file's `defaults`/
// `fields` entirely -- the whole named bundle now lives in the backend's
// own credential store (persisted_store.py), referenced by
// `credentialName`, not split field-by-field the way a partial-secrecy
// design would. `security` stays here for the WiFi type -- it's a
// per-flow compile-behavior flag (wifi-status.ts), not part of "which
// network," so it isn't a secret and doesn't move.
//
// `kind: "credential"` is the new field kind this adds:
// `ConfigRefField.vue`'s edit panel shows the saved credential's own fields (2026-10-29; it used to nest
// `CredentialRefField.vue` there). `credentialType` says which
// credential-store namespace ("wifi" or "mqtt-broker") the field resolves
// against; see credential-types.ts for that store's own field shapes.

import type { PropertyFieldKind } from "../../compiler/node-descriptor.js";
import { THEME_ROLE_LABELS, THEME_ROLES, themePresetOptions } from "../../node-library/gui-theme-shared.js";

export interface ConfigFieldDescriptor {
  /** Must match the key this field is stored under in a config's own `properties`. */
  name: string;
  label: string;
  /** The shared property-field vocabulary (compiler/node-descriptor.ts) -- a config's fields and a
   * node's fields are the same shapes, so one panel renderer can dispatch on either. */
  kind: PropertyFieldKind;
  /** Only meaningful when `kind` is "configRef" -- the config type this field points at (another config's id),
   * edited with a nested ConfigRefField. First user: a touch panel's I2C bus. */
  configType?: string;
  /** Only meaningful when `kind` is "select" -- the fixed set of allowed values. */
  options?: { value: string; label: string }[];
  /** Only meaningful when `kind` is "credential" -- which credential-store
   * namespace this field resolves against (credential-types.ts). */
  credentialType?: "wifi" | "mqtt-broker" | "link";
  /** Short plain-text note rendered under the field, any kind -- added for
   * "boolean" (`allowReprovisioning` below) specifically because a checkbox's
   * label alone can't carry the security caveat Mike asked for (a loud
   * warning, not a quiet default-off setting easy to flip without reading) --
   * see docs/working-notes/outstanding-items/wifi-provisioning-captive-
   * portal.md's "Trigger condition" decision. Generic on the descriptor
   * (not hardcoded to this one field) so any future field can use it the
   * same way, matching this file's own established "derive from field/
   * option data, don't hardcode to WiFi" convention. */
  help?: string;
}

export interface ConfigTypeDescriptor {
  /** e.g. "thingstudio/config/wifi" -- matches GraphConfigNode/FlowFileConfig's own `type` string. */
  type: string;
  /** Short label for the dropdown/pencil/+ widget, e.g. "WiFi". */
  label: string;
  fields: ConfigFieldDescriptor[];
  /** Seed properties for a freshly "+"-added config of this type. */
  defaults: Record<string, unknown>;
  /** Given one config's properties, a short human-readable summary for the
   * dropdown option text (e.g. the SSID itself) -- falls back to the
   * config's own id (below) when this returns an empty/falsy value (a
   * freshly-added, not-yet-filled-in config). */
  summarize(properties: Record<string, unknown>): string;
  /** At most one config of this type exists in a flow (2026-09-25, Mike's call, for WiFi: a board has one
   * radio). Any node can still pick or create one from its own field; store.ts's createConfig() hands back
   * the existing instance, updated, instead of adding a second -- so every node that asks gets the same one
   * and nothing else needs to know. */
  singleton?: boolean;
  /** Keyed singleton (2026-09-26, I2C bus): at most one config per value of this field. store.ts's
   * createConfig() hands back the existing config with the same key, and ConfigRefField's "+" starts a new
   * one on the lowest unused key. Two configs made to share a key by editing are a compile error in the
   * nodes that use them (i2c-shared.ts). Values are compared as numbers. */
  keyField?: string;
  /** Preset type (admin API /api/presets/{type}) for a save/load control in the edit panel (2026-10-09, touch panel).
   * Applying a preset copies its values into the config being edited; config references (the I2C bus) stay put. */
  presetType?: string;
}

/** The config properties a flow file may hold (and a compile hook may see in flow.configs): only the fields the
 * config type declares, never resolved secrets. Shared by the save path and the hook-context redaction so the two
 * cannot disagree. */
export function visibleConfigProperties(type: string, properties: Record<string, unknown>): Record<string, unknown> {
  const descriptor = CONFIG_TYPES[type];
  if (!descriptor) return properties;
  const allowed = new Set(descriptor.fields.map((f) => f.name));
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (allowed.has(key)) out[key] = value;
  }
  return out;
}

export const CONFIG_TYPES: Record<string, ConfigTypeDescriptor> = {
  "thingstudio/config/wifi": {
    type: "thingstudio/config/wifi",
    label: "WiFi",
    singleton: true,
    fields: [
      { name: "credentialName", label: "saved network", kind: "credential", credentialType: "wifi" },
      {
        name: "security",
        label: "security",
        kind: "select",
        options: [
          { value: "password", label: "Password (WPA/WPA2/WPA3)" },
          { value: "open", label: "Open (no password)" },
          { value: "unmanaged", label: "Unmanaged (device connects itself, e.g. captive portal)" },
        ],
      },
      {
        // wifi-provisioning-captive-portal.md (2026-09-14, confirmed with Mike): kept as its own
        // field rather than folded into `security` above -- same reasoning wifi-status.ts's own
        // `deferToMqtt` is kept separate from `security` (a flow author's declared intent vs. a
        // second, independently-toggled choice). Only meaningful when security is "unmanaged" --
        // computeWifiProvisionMarker() (wifi-status.ts) only ever reads it in that branch -- but
        // always shown, same as `security` itself; no conditional-field-visibility mechanism exists
        // in this generic per-kind loop yet, not worth building for one field.
        name: "allowReprovisioning",
        label: "Allow reprovisioning on connect failure",
        kind: "boolean",
        help:
          "Off by default: the device only opens its setup AP on first run. Turning this on lets " +
          "it reopen that AP any time WiFi drops, not just once -- only do this on a trusted, " +
          "physically-controlled network. Anyone in radio range while WiFi is down could otherwise " +
          "connect to the AP and redirect this device to a different network.",
      },
    ],
    defaults: { credentialName: "", security: "password", allowReprovisioning: false },
    // The credential's own name doubles as the summary -- Fork #1 (the
    // design doc) already makes it a human-chosen nickname for a real
    // network ("home-wifi"), so there's no separate SSID to show anymore.
    summarize: (properties) => (typeof properties.credentialName === "string" ? properties.credentialName : ""),
  },
  // I2C bus (2026-09-26): pins and clock, set once per bus and shared by every I2C node on it
  // (node-library/i2c-shared.ts). Keyed by bus number.
  "thingstudio/config/i2c-bus": {
    type: "thingstudio/config/i2c-bus",
    label: "I2C bus",
    keyField: "bus",
    fields: [
      { name: "bus", label: "bus", kind: "number" },
      { name: "scl", label: "scl pin", kind: "pin" },
      { name: "sda", label: "sda pin", kind: "pin" },
      { name: "freq", label: "frequency (Hz)", kind: "number", help: "100000 suits most sensors; 400000 for displays that can take it." },
    ],
    defaults: { bus: 0, scl: null, sda: null, freq: 100000 },
    summarize: (p) => {
      const pins = p.scl !== null && p.scl !== undefined && p.sda !== null && p.sda !== undefined ? `SCL ${String(p.scl)}, SDA ${String(p.sda)}` : "pins not set";
      return `bus ${String(p.bus ?? 0)}: ${pins}`;
    },
  },
  // UART (2026-12-18, for the SIM800L): pins and line settings, set once per UART and shared by the nodes on it
  // (node-library/uart-shared.ts). Keyed by UART number, like the I2C bus. A UART has one reader: see uart-shared.ts.
  "thingstudio/config/uart": {
    type: "thingstudio/config/uart",
    label: "UART",
    keyField: "bus",
    fields: [
      { name: "bus", label: "UART", kind: "number", help: "The chip's UART number. On the ESP32 family, 1 or 2: UART 0 carries the link to ThingStudio." },
      { name: "tx", label: "tx pin", kind: "pin", help: "The board's transmit pin: wire it to the device's RX." },
      { name: "rx", label: "rx pin", kind: "pin", help: "The board's receive pin: wire it to the device's TX." },
      { name: "baudrate", label: "baud rate", kind: "number" },
      { name: "bits", label: "data bits", kind: "select", options: [{ value: "8", label: "8" }, { value: "7", label: "7" }] },
      {
        name: "parity",
        label: "parity",
        kind: "select",
        options: [{ value: "none", label: "none" }, { value: "even", label: "even" }, { value: "odd", label: "odd" }],
      },
      { name: "stop", label: "stop bits", kind: "select", options: [{ value: "1", label: "1" }, { value: "2", label: "2" }] },
      { name: "rxbuf", label: "receive buffer (bytes)", kind: "number", help: "Bytes held while no node is reading. Raise it if a device sends long bursts." },
      { name: "rts", label: "rts pin", kind: "pin", help: "Hardware flow control. Blank if the device's RTS/CTS aren't wired." },
      { name: "cts", label: "cts pin", kind: "pin", help: "Hardware flow control. Set both RTS and CTS, or neither." },
    ],
    defaults: { bus: 1, tx: null, rx: null, baudrate: 9600, bits: "8", parity: "none", stop: "1", rxbuf: 512, rts: null, cts: null },
    summarize: (p) => {
      const pins = p.tx !== null && p.tx !== undefined && p.rx !== null && p.rx !== undefined ? `TX ${String(p.tx)}, RX ${String(p.rx)}` : "pins not set";
      return `UART ${String(p.bus ?? 1)}: ${pins}, ${String(p.baudrate ?? 9600)}`;
    },
  },
  // Speaker (2026-12-25, Freenove ESP32-S3 4.0" first; node-library/core-packages/synth.ts, ts_audio on the board): the
  // I2S port, what drives the loudspeaker (a plain amplifier, or a codec set up over I2C) and the volume. Keyed by
  // I2S number: a port is set up once.
  "thingstudio/config/speaker": {
    type: "thingstudio/config/speaker",
    label: "Speaker",
    keyField: "bus",
    presetType: "speaker",
    fields: [
      {
        name: "chip",
        label: "chip",
        kind: "select",
        options: [
          { value: "none", label: "I2S amplifier (MAX98357A and similar)" },
          { value: "es8311", label: "ES8311 codec (Freenove ESP32-S3 displays)" },
        ],
      },
      { name: "bus", label: "I2S", kind: "number", help: "The chip's I2S number. 0 works on every chip that has I2S." },
      { name: "bclk", label: "bit clock pin", kind: "pin", help: "BCLK or SCK." },
      { name: "ws", label: "word select pin", kind: "pin", help: "WS, LRC or LRCK." },
      { name: "dout", label: "data pin", kind: "pin", help: "The board's data out: DIN on an amplifier." },
      { name: "enable", label: "enable pin", kind: "pin", help: "Switches the amplifier on. Blank if it's always on." },
      { name: "enableLevel", label: "on when enable is", kind: "select", options: [{ value: "high", label: "high" }, { value: "low", label: "low" }] },
      { name: "i2cConfigId", label: "I2C bus", kind: "configRef", configType: "thingstudio/config/i2c-bus", help: "For a codec: the bus it's set up over. Leave blank for an amplifier." },
      { name: "volume", label: "volume (0-100)", kind: "number" },
      { name: "bufferMs", label: "buffer (ms)", kind: "number", help: "Every note sounds this much late. Raise it if the sound breaks up while a screen redraws; lower it to play live." },
    ],
    defaults: { chip: "none", bus: 0, bclk: null, ws: null, dout: null, enable: null, enableLevel: "high", i2cConfigId: "", volume: 50, bufferMs: 60 },
    summarize: (p) => `${p.chip === "es8311" ? "ES8311" : "amplifier"} on I2S ${String(p.bus ?? 0)}, volume ${String(p.volume ?? 50)}`,
  },
  // Modem (2026-12-19, SIMCom AT modem, SIM800L first; node-library/modem-shared.ts, ts_modem on the board): the chip,
  // its UART and its power pins. The modem owns its UART: no uart in or uart out node can share it.
  "thingstudio/config/modem": {
    type: "thingstudio/config/modem",
    label: "Modem",
    fields: [
      { name: "chip", label: "chip", kind: "select", options: [{ value: "sim800l", label: "SIM800L (2G)" }], help: "SIMCom modems. 2G networks are closing: in the UK, all by 2033." },
      { name: "uartConfigId", label: "UART", kind: "configRef", configType: "thingstudio/config/uart" },
      { name: "powerPin", label: "power pin", kind: "pin", help: "Switches the modem's supply on. Blank if it's always on." },
      { name: "resetPin", label: "reset pin", kind: "pin", help: "Held high while the modem runs. Blank if not wired." },
      { name: "pwrkeyPin", label: "power key pin", kind: "pin", help: "Held low to switch the modem on. Blank if not wired." },
    ],
    defaults: { chip: "sim800l", uartConfigId: "", powerPin: null, resetPin: null, pwrkeyPin: null },
    summarize: (p) => String(p.chip ?? "sim800l").toUpperCase(),
  },
  // LoRa channel (2026-12-19, Mike: split from the radio): what every board talking together must share, so the same
  // channel is picked on each. The band rules are checked against it (node-library/lora-shared.ts).
  "thingstudio/config/lora-channel": {
    type: "thingstudio/config/lora-channel",
    label: "LoRa channel",
    fields: [
      {
        name: "band",
        label: "band",
        kind: "select",
        options: [{ value: "eu868", label: "EU868 (licence-free, Europe and the UK)" }],
        help: "Decides the frequencies, power and airtime you may use.",
      },
      { name: "freqKhz", label: "frequency (kHz)", kind: "number", help: "869525 is in EU868's 869.4-869.65 MHz sub-band: 10% airtime, up to 27 dBm." },
      {
        name: "sf",
        label: "spreading factor",
        kind: "select",
        options: ["7", "8", "9", "10", "11", "12"].map((v) => ({ value: v, label: `SF${v}` })),
        help: "Higher reaches further but takes longer on air.",
      },
      { name: "bw", label: "bandwidth", kind: "select", options: ["62.5", "125", "250", "500"].map((v) => ({ value: v, label: `${v} kHz` })) },
      { name: "cr", label: "coding rate", kind: "select", options: ["5", "6", "7", "8"].map((v) => ({ value: v, label: `4/${v}` })) },
    ],
    defaults: { band: "eu868", freqKhz: 869525, sf: "9", bw: "125", cr: "5" },
    summarize: (p) => `${Number(p.freqKhz ?? 0) / 1000} MHz, SF${String(p.sf ?? "9")}, ${String(p.bw ?? "125")} kHz`,
  },
  // LoRa radio (2026-12-19, SX1262 on the Heltec V3 first; node-library/lora-shared.ts, ts_lora on the board): this
  // board's radio: its channel, its power, and its hardware, which is the board file's own radio (its "lora" block)
  // or pins set by hand for a module wired up separately.
  "thingstudio/config/lora": {
    type: "thingstudio/config/lora",
    label: "LoRa radio",
    fields: [
      { name: "channelConfigId", label: "channel", kind: "configRef", configType: "thingstudio/config/lora-channel" },
      { name: "powerDbm", label: "power (dBm)", kind: "number", help: "At the radio, before the antenna. The channel's band limit is checked." },
      {
        name: "hardware",
        label: "hardware",
        kind: "select",
        options: [
          { value: "board", label: "the board's own radio" },
          { value: "wired", label: "wired by hand (the pins below)" },
        ],
        help: "The board's own radio takes its pins from the board picked in the Board menu, such as the Heltec V3.",
      },
      { name: "chip", label: "chip", kind: "select", options: [{ value: "sx1262", label: "SX1262" }] },
      { name: "spiBus", label: "SPI bus", kind: "number" },
      { name: "sck", label: "sck pin", kind: "pin" },
      { name: "mosi", label: "mosi pin", kind: "pin" },
      { name: "miso", label: "miso pin", kind: "pin" },
      { name: "spiBaud", label: "SPI speed (Hz)", kind: "number" },
      { name: "cs", label: "cs pin", kind: "pin", help: "The radio's chip select (NSS)." },
      { name: "busy", label: "busy pin", kind: "pin" },
      { name: "dio1", label: "dio1 pin", kind: "pin", help: "The radio's interrupt. Blank if not wired: the radio is polled instead." },
      { name: "reset", label: "reset pin", kind: "pin", help: "Blank if not wired." },
      { name: "dio2RfSwitch", label: "DIO2 switches the antenna", kind: "boolean", help: "On for most SX1262 modules." },
      {
        name: "tcxoMv",
        label: "TCXO voltage",
        kind: "select",
        options: [
          { value: "0", label: "none (crystal)" },
          ...["1600", "1700", "1800", "2200", "2400", "2700", "3000", "3300"].map((v) => ({ value: v, label: `${Number(v) / 1000} V` })),
        ],
        help: "The voltage the radio's DIO3 gives its TCXO. Wrong, and the radio doesn't start.",
      },
    ],
    defaults: {
      channelConfigId: "",
      powerDbm: 14,
      hardware: "board",
      chip: "sx1262",
      spiBus: 1,
      sck: null,
      mosi: null,
      miso: null,
      spiBaud: 2000000,
      cs: null,
      busy: null,
      dio1: null,
      reset: null,
      dio2RfSwitch: true,
      tcxoMv: "0",
    },
    summarize: (p) => `${p.hardware === "wired" ? `${String(p.chip ?? "sx1262").toUpperCase()} on CS ${String(p.cs ?? "?")}` : "the board's radio"}, ${String(p.powerDbm ?? 14)} dBm`,
  },
  // Link (2026-12-19, radio links; node-library/link-shared.ts, ts_link on the board): what every board on the link
  // shares, so the same link is picked on each: the saved secret and the message budget. What a board sends as is
  // link out's own field (Mike, 2026-12-19: "'link' is overloaded").
  "thingstudio/config/link": {
    type: "thingstudio/config/link",
    label: "Link",
    fields: [
      { name: "credentialName", label: "secret", kind: "credential", credentialType: "link" },
      { name: "perMinute", label: "at most messages a minute", kind: "number", help: "Per board. A message over this is dropped and reported. 0: no limit (the band's airtime still applies)." },
    ],
    defaults: { credentialName: "", perMinute: 10 },
    summarize: (p) => (typeof p.credentialName === "string" ? p.credentialName : ""),
  },
  // BLE (2026-11-03, BLE phase 2): the board's Bluetooth name, one per flow (a board has one radio). Optional: without
  // one the board is called "thingstudio". Read by the ble_* packages' hooks (core-packages/ble-shared.ts).
  "thingstudio/config/ble": {
    type: "thingstudio/config/ble",
    label: "BLE",
    singleton: true,
    fields: [
      { name: "name", label: "name", kind: "text", help: "What other devices show when they find the board, up to 26 bytes. Shorter leaves more room in an advertisement." },
    ],
    defaults: { name: "thingstudio" },
    summarize: (p) => String(p.name ?? ""),
  },
  // BLE peer (2026-11-04, BLE phase 3): a device the board connects to as a central, by address or advertised name.
  // Several per flow (one per device); every central node naming one shares its connection (ts_ble's _Peer).
  "thingstudio/config/ble-peer": {
    type: "thingstudio/config/ble-peer",
    label: "BLE peer",
    fields: [
      { name: "addr", label: "address", kind: "text", help: "aa:bb:cc:dd:ee:ff. Leave blank to find the device by its name instead." },
      { name: "namePrefix", label: "name starts with", kind: "text", help: "Used when there's no address. Phones change their address; most sensors don't." },
      { name: "timeoutMs", label: "timeout (ms)", kind: "number", help: "How long finding and connecting may each take before it tries again." },
    ],
    defaults: { addr: "", namePrefix: "", timeoutMs: 10000 },
    summarize: (p) => String(p.addr || p.namePrefix || ""),
  },
  // Touch panel (2026-10-09, button rework): the controller, its I2C bus and the panel's geometry, set once. A gui
  // screen names one and polls it itself; a touch_i2c node can name one for raw {x, y}. Using one panel from two
  // places is a compile error (node-library/touch-panel-shared.ts).
  "thingstudio/config/touch-panel": {
    type: "thingstudio/config/touch-panel",
    label: "Touch panel",
    presetType: "touch_panel",
    fields: [
      {
        name: "controller",
        label: "controller",
        kind: "select",
        options: [{ value: "ft6336u", label: "FT6336U (Freenove ESP32 displays)" }],
        help: "Other controllers (GT911, CST820) aren't supported yet.",
      },
      { name: "i2cConfigId", label: "I2C bus", kind: "configRef", configType: "thingstudio/config/i2c-bus" },
      { name: "address", label: "address", kind: "text", help: "7-bit, e.g. 0x38." },
      { name: "rstPin", label: "reset pin", kind: "pin", help: "Blank if the panel has none." },
      { name: "pollMs", label: "poll every (ms)", kind: "number" },
      { name: "width", label: "panel width", kind: "number" },
      { name: "height", label: "panel height", kind: "number", help: "The panel's own size. If the display is rotated, tick swap/flip until a touch lands where you pressed." },
      { name: "swapXY", label: "swap x and y", kind: "boolean" },
      { name: "flipX", label: "flip x", kind: "boolean" },
      { name: "flipY", label: "flip y", kind: "boolean" },
    ],
    defaults: { controller: "ft6336u", i2cConfigId: "", address: "0x38", rstPin: "", pollMs: 20, width: 320, height: 480, swapXY: false, flipX: false, flipY: false },
    summarize: (p) => `${String(p.controller ?? "ft6336u").toUpperCase()} ${String(p.width ?? "?")}x${String(p.height ?? "?")}`,
  },
  // GUI theme (2026-10-23, gui-widget-styles-and-colour-scoping.md): ten named roles a gui screen draws with, so
  // one theme works on every frame format. Presets seed the roles and stay editable -- "create your own palette" is
  // the normal case, not a special one (Mike, 2026-10-23).
  "thingstudio/config/gui-theme": {
    type: "thingstudio/config/gui-theme",
    label: "GUI theme",
    // Save/load a named theme as ~/.thingstudio/presets/gui_theme/<name>.json (the same control the touch panel
    // and display nodes have). The built-in starting points stay in code: a flow that names one must compile
    // without a backend or a home directory (headless `thingstudio-compile`), so they are the portable floor.
    presetType: "gui_theme",
    fields: [
      {
        name: "preset",
        label: "starting point",
        kind: "select",
        options: themePresetOptions(),
        help: "Choosing a starting point replaces the colours below; editing one makes the theme custom.",
      },
      ...THEME_ROLES.map((role) => ({ name: role, label: THEME_ROLE_LABELS[role], kind: "colour" as const })),
    ],
    defaults: {
      preset: "dark-slate",
      bg: 0x10a2,
      card: 0x2124,
      fg: 0xffff,
      muted: 0x8c71,
      track: 0x4208,
      accent: 0x3ef1,
      on_accent: 0x0841,
      ok: 0x3e66,
      warn: 0xfc60,
      alarm: 0xf800,
    },
    summarize: (p) => `${String(p.preset || "custom")} theme`,
  },
  "thingstudio/config/mqtt-broker": {
    type: "thingstudio/config/mqtt-broker",
    label: "MQTT Broker",
    // One broker per flow, like WiFi (Mike, 2026-10-29): a broker picked per node was a trap for new users, whose
    // flows only ever talk to one. Several brokers can come back later as a non-singleton type.
    singleton: true,
    fields: [{ name: "credentialName", label: "saved broker", kind: "credential", credentialType: "mqtt-broker" }],
    defaults: { credentialName: "" },
    summarize: (properties) => (typeof properties.credentialName === "string" ? properties.credentialName : ""),
  },
};
