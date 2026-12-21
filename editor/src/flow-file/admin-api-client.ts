// SPDX-License-Identifier: Apache-2.0
// editor/src/flow-file/admin-api-client.ts
//
// The fetch-based half of the backend<->browser persisted-data protocol
// (docs/working-notes/outstanding-items/backend-persisted-data-protocol.md,
// [P1] -- shape decided 2026-09-07, no editor-side consumer built until
// now). Mirrors admin_api.py's route table 1:1: flow and custom-node-
// package CRUD against a running backend's `~/.thingstudio`
// (persisted_store.py). Same split file-io.ts/custom-node-io.ts already
// established for their own (File System Access) storage backends -- this
// module owns raw HTTP access only, not what a flow/custom-node package
// means (flow-file.ts / node-library/custom-node.ts still own parsing and
// validation on top of whatever text comes back from here).
//
// Storage is backend-exclusive as of 2026-09-08 (Mike's own call,
// confirmed before this module was built): every save/load in the editor
// goes through here now, not through file-io.ts/custom-node-io.ts's File
// System Access pickers -- those two modules stay in the tree (WebSerial
// "direct" mode is hidden, not deleted, per main.ts's own header comment)
// but main.ts no longer calls them. This is *why* the admin API needs no
// connection-mode branching of its own: it's reachable independent of
// whether a device transport is even open, which is exactly what made an
// HTTP admin API (rather than extending ws_relay.py's per-socket
// ConnectionSession) the right shape in the first place -- see the
// outstanding-item doc's "Two shapes" section.
//
// Reuses connModeSelect's `backendUrlInput` value (a ws:// URL, already
// the single field the WS transport needs) rather than adding a second
// "storage backend URL" input -- one backend location for the whole
// editor, matching Mike's "all file system ops go through backend" framing.
// backendHttpBaseUrl() below does the ws://->http:// translation every
// call site needs; nothing here assumes the WS transport is actually
// connected.
//
// CORS (backend/src/thingstudio_backend/cors.py, 2026-09-08): the backend
// reflects whatever Origin the request carries, so this works whether the
// editor and backend are same-origin (backend's own static_dir serving
// the built editor) or not (the `npm run dev` workflow; a remote/
// firewalled backend reached through an SSH/VPN tunnel per design doc §4's
// "browser somewhere else" framing --
// docs/working-notes/outstanding-items/posture-2-auth.md's 2026-09-08
// addendum covers the *other* shape, a backend binding to a non-loopback
// address directly, which is NOT what this module assumes).
//
// Error handling: every failure -- a network-level fetch() rejection
// (backend unreachable, CORS blocked, DNS failure) or a non-2xx HTTP
// response -- becomes an AdminApiError naming the operation and, for a
// network failure, the backend URL it couldn't reach, same
// naming-the-operation-and-host convention this project's other transport
// error paths already use (transport.ts, backend-transport.ts). A non-2xx
// response's `{"error": "NODE_ERROR: ..."}` body (admin_api.py's own
// error-response shape) is surfaced as-is rather than re-worded, so the
// backend's own structured message reaches the editor's console verbatim.

/** /api/custom-nodes' listing. The same shape as app/custom-node-loader.ts's CustomNodeListing, declared here
 * because lower layers don't import app/ (module-boundaries.test.ts); TypeScript checks the two agree where main.ts
 * passes this to the loader. */
export interface CustomNodeListing {
  names: string[];
  packages: { name: string; file: string; shadowedBy?: string; bundle?: string; addOn?: string }[];
  skippedBundles?: { bundle: string; folder: string; problems: string[]; addOn?: string }[];
  libraryRefusals?: string[];
}

export const DEFAULT_BACKEND_WS_URL = "ws://127.0.0.1:8765/ws"; // matches __main__.py's --host 127.0.0.1 --port 8765 default and app.py's /ws route

export class AdminApiError extends Error {
  /** The HTTP status, where the caller needs it (a credential that isn't saved on this computer is a 404). */
  constructor(message: string, readonly status?: number) {
    super(message);
  }
}

/** The backend URL the editor starts with. When the backend itself served this page (the normal
 * case since 2026-09-23 -- editor_site.py), the backend is wherever the page came from, whatever
 * port it was started on. Under the Vite dev server (`dev`), the page's origin is Vite's, so fall
 * back to the backend's default address. For the MVP the editor and backend are always on the same
 * machine (Mike, 2026-09-23), so no other case needs handling. */
export function initialBackendWsUrl(dev: boolean, page: { protocol: string; host: string }): string {
  if (dev || (page.protocol !== "http:" && page.protocol !== "https:")) return DEFAULT_BACKEND_WS_URL;
  return `${page.protocol === "https:" ? "wss" : "ws"}://${page.host}/ws`;
}

/** ws://host:port/ws -> http://host:port ; wss:// -> https://. The admin
 * API and the WS relay share one host:port (app.py wires both into the
 * same aiohttp Application), so this is a scheme swap plus stripping the
 * WS relay's own `/ws` path, not a second piece of user-facing config. */
export function backendHttpBaseUrl(wsUrl: string): string {
  let url: URL;
  try {
    url = new URL(wsUrl);
  } catch {
    throw new AdminApiError(`invalid backend URL "${wsUrl}" -- expected e.g. "${DEFAULT_BACKEND_WS_URL}"`);
  }
  if (url.protocol === "ws:") url.protocol = "http:";
  else if (url.protocol === "wss:") url.protocol = "https:";
  else throw new AdminApiError(`backend URL "${wsUrl}" must start with "ws://" or "wss://"`);
  url.pathname = url.pathname.replace(/\/ws\/?$/, "");
  url.search = "";
  url.hash = "";
  const base = url.toString();
  return base.endsWith("/") ? base.slice(0, -1) : base;
}

// Mirrors persisted_store.py's own _NAME_RE exactly (letters, digits, '_',
// '-', 1-100 characters) -- kept in sync by hand since the backend
// deliberately doesn't expose its validation regex over the wire; a name
// this produces is guaranteed to pass the backend's own check, so a
// PUT built from it never comes back a 400 for its name alone.
const MAX_NAME_LENGTH = 100;

/** Turns an arbitrary flow display name (flowNameInput's value, e.g. "My
 * Cool Flow", spaces and all) into a name valid as a backend storage key
 * and URL path segment. Deliberately a *different* string from the flow's
 * own `flowName` field inside the saved JSON (flow-file.ts) -- the display
 * name round-trips through the file's own content on open (main.ts's
 * applyFlowFile already restores flowNameInput from `file.flowName`, not
 * from whatever name it was opened under), so slugifying here loses
 * nothing the user actually sees. */
export function slugifyFlowName(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
  return (slug === "" ? "untitled" : slug).slice(0, MAX_NAME_LENGTH);
}

async function parseErrorBody(res: Response): Promise<string> {
  try {
    const body: unknown = await res.json();
    if (body !== null && typeof body === "object" && typeof (body as { error?: unknown }).error === "string") {
      return (body as { error: string }).error;
    }
  } catch {
    // Not JSON, or JSON without the expected shape -- fall through to the
    // generic status-line message below rather than throwing from inside
    // an error handler.
  }
  return `HTTP ${res.status} ${res.statusText}`;
}

async function request(wsUrl: string, path: string, init?: RequestInit): Promise<Response> {
  const base = backendHttpBaseUrl(wsUrl);
  try {
    return await fetch(`${base}${path}`, init);
  } catch (err) {
    throw new AdminApiError(`could not reach backend at ${base} -- ${err instanceof Error ? err.message : String(err)}`);
  }
}

// -- flows -------------------------------------------------------------

export async function listFlows(wsUrl: string): Promise<string[]> {
  const res = await request(wsUrl, "/api/flows");
  if (!res.ok) throw new AdminApiError(`list flows failed: ${await parseErrorBody(res)}`);
  const body = (await res.json()) as { flows: string[] };
  return body.flows;
}

export async function readFlow(wsUrl: string, name: string): Promise<string> {
  const res = await request(wsUrl, `/api/flows/${encodeURIComponent(name)}`);
  if (!res.ok) throw new AdminApiError(`open flow "${name}" failed: ${await parseErrorBody(res)}`);
  return res.text();
}

export async function writeFlow(wsUrl: string, name: string, text: string): Promise<void> {
  const res = await request(wsUrl, `/api/flows/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: text,
  });
  if (!res.ok) throw new AdminApiError(`save flow "${name}" failed: ${await parseErrorBody(res)}`);
}

export async function deleteFlow(wsUrl: string, name: string): Promise<void> {
  const res = await request(wsUrl, `/api/flows/${encodeURIComponent(name)}`, { method: "DELETE" });
  if (!res.ok) throw new AdminApiError(`delete flow "${name}" failed: ${await parseErrorBody(res)}`);
}

// -- custom node packages ------------------------------------------------

export interface CustomNodePackageText {
  descriptor: string;
  implementation: string;
  /** Optional compile-time hook source (<name>.compile.py); null/absent for a package without one. */
  compile?: string | null;
}

export async function listCustomNodes(wsUrl: string): Promise<string[]> {
  const res = await request(wsUrl, "/api/custom-nodes");
  if (!res.ok) throw new AdminApiError(`list custom nodes failed: ${await parseErrorBody(res)}`);
  const body = (await res.json()) as { customNodes: string[] };
  return body.customNodes;
}

/** The full listing: names to load, every package file found, skipped bundles and refused user libraries
 * (custom-node-loader.ts; node-descriptor SPEC §3.1, library-format SPEC §4). */
export async function listCustomNodePackages(wsUrl: string): Promise<CustomNodeListing> {
  const res = await request(wsUrl, "/api/custom-nodes");
  if (!res.ok) throw new AdminApiError(`list custom nodes failed: ${await parseErrorBody(res)}`);
  const body = (await res.json()) as {
    customNodes: string[];
    packages?: CustomNodeListing["packages"];
    skippedBundles?: CustomNodeListing["skippedBundles"];
    libraryRefusals?: string[];
  };
  return {
    names: body.customNodes,
    // A backend older than 2026-09-30 sends names only; one older than 2026-11-24 no bundles or libraries.
    packages: body.packages ?? body.customNodes.map((name) => ({ name, file: `${name}.node.json` })),
    ...(body.skippedBundles ? { skippedBundles: body.skippedBundles } : {}),
    ...(body.libraryRefusals ? { libraryRefusals: body.libraryRefusals } : {}),
  };
}

export async function readCustomNode(wsUrl: string, name: string): Promise<CustomNodePackageText> {
  const res = await request(wsUrl, `/api/custom-nodes/${encodeURIComponent(name)}`);
  if (!res.ok) throw new AdminApiError(`load custom node "${name}" failed: ${await parseErrorBody(res)}`);
  const body = (await res.json()) as { descriptor: string; implementation: string; compile?: string | null };
  return { descriptor: body.descriptor, implementation: body.implementation, compile: body.compile ?? null };
}

// write/delete for custom nodes are provided for parity with admin_api.py's
// full route table (and because a future "save this custom node I'm
// authoring" UI will need exactly this, not a different shape), but
// nothing calls them yet -- the editor has no custom-node authoring UI
// today; custom nodes are only read (custom-node-loader.ts).
// Named explicitly rather than silently built as unreachable dead code.
export async function writeCustomNode(wsUrl: string, name: string, descriptor: string, implementation: string): Promise<void> {
  const res = await request(wsUrl, `/api/custom-nodes/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ descriptor, implementation }),
  });
  if (!res.ok) throw new AdminApiError(`save custom node "${name}" failed: ${await parseErrorBody(res)}`);
}

export async function deleteCustomNode(wsUrl: string, name: string): Promise<void> {
  const res = await request(wsUrl, `/api/custom-nodes/${encodeURIComponent(name)}`, { method: "DELETE" });
  if (!res.ok) throw new AdminApiError(`delete custom node "${name}" failed: ${await parseErrorBody(res)}`);
}

// -- WiFi/MQTT-broker credentials ------------------------------------------
// docs/working-notes/outstanding-items/credential-storage-design.md.
// Same shape as the flow functions above -- a credential bundle is an
// opaque JSON blob to this module too, same as flow text; credential-
// types.ts is what knows a "wifi" bundle looks like {ssid, password}.

/** "board" (2026-09-24, WiFi transport): {password}, named by the board's hostname -- what the
 * backend answers a board's WiFi challenge with. */
export type CredentialType = "wifi" | "mqtt-broker" | "board" | "link";

export async function listCredentials(wsUrl: string, type: CredentialType): Promise<string[]> {
  const res = await request(wsUrl, `/api/credentials/${type}`);
  if (!res.ok) throw new AdminApiError(`list ${type} credentials failed: ${await parseErrorBody(res)}`);
  const body = (await res.json()) as { credentials: string[] };
  return body.credentials;
}

export async function getCredential(wsUrl: string, type: CredentialType, name: string): Promise<Record<string, unknown>> {
  const res = await request(wsUrl, `/api/credentials/${type}/${encodeURIComponent(name)}`);
  if (!res.ok) throw new AdminApiError(`load ${type} credential "${name}" failed: ${await parseErrorBody(res)}`, res.status);
  return (await res.json()) as Record<string, unknown>;
}

export async function putCredential(wsUrl: string, type: CredentialType, name: string, data: Record<string, unknown>): Promise<void> {
  const res = await request(wsUrl, `/api/credentials/${type}/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new AdminApiError(`save ${type} credential "${name}" failed: ${await parseErrorBody(res)}`);
}

export async function deleteCredential(wsUrl: string, type: CredentialType, name: string): Promise<void> {
  const res = await request(wsUrl, `/api/credentials/${type}/${encodeURIComponent(name)}`, { method: "DELETE" });
  if (!res.ok) throw new AdminApiError(`delete ${type} credential "${name}" failed: ${await parseErrorBody(res)}`);
}

// -- per-node presets ------------------------------------------------------
// docs/working-notes/outstanding-items/presets-design.md (design confirmed
// with Mike 2026-09-22) -- MVP item 4 / road-to-mvp.md's "spi setup should
// be saveable with a name to be selected later." Structurally the closest
// cousin of the credential functions just above, with one real difference:
// `presetType` is an open string (any node kind, e.g. "display_spi"), not a
// fixed CredentialType union -- persisted_store.py's own header explains
// why (presets cover whichever node kinds are complex enough to deserve
// one, no code change needed to add a new type). The other real difference
// is `PresetInfo` itself: unlike listCredentials()'s plain `string[]`,
// listPresets() returns a `valid`/`error` flag per entry, because presets
// are meant to be hand-edited directly in ~/.thingstudio/presets/<type>/
// (Mike's own "human editable files" framing) -- a broken hand-edit has to
// surface here loudly, not just fail later when something tries to apply
// it. PresetRefField.vue is this module's one caller.
//
// Deliberately NOT credential-shaped in one other way: there is no
// `defaults`/`fields` descriptor table the way credential-types.ts gives
// CredentialRefField.vue one. A preset's content is simply an entire node's
// `properties` object, snapshotted as-is -- the node's own already-existing
// PropertyPanel.vue fields ARE the editing UI; a preset never needs a
// second, bespoke edit form the way a credential (whose fields live nowhere
// else) does.

export interface PresetInfo {
  name: string;
  /** false when the on-disk file failed to parse as JSON -- see this
   * section's header on why that has to be caught and shown, not just
   * silently skipped. */
  valid: boolean;
  error: string | null;
  /** The add-on it came with ("Extras cyd 1.2.0"); null or absent for the user's own. */
  addOn?: string | null;
}

export async function listPresets(wsUrl: string, presetType: string): Promise<PresetInfo[]> {
  const res = await request(wsUrl, `/api/presets/${encodeURIComponent(presetType)}`);
  if (!res.ok) throw new AdminApiError(`list ${presetType} presets failed: ${await parseErrorBody(res)}`);
  const body = (await res.json()) as { presets: PresetInfo[] };
  return body.presets;
}

export async function getPreset(wsUrl: string, presetType: string, name: string): Promise<Record<string, unknown>> {
  const res = await request(wsUrl, `/api/presets/${encodeURIComponent(presetType)}/${encodeURIComponent(name)}`);
  if (!res.ok) throw new AdminApiError(`load ${presetType} preset "${name}" failed: ${await parseErrorBody(res)}`);
  return (await res.json()) as Record<string, unknown>;
}

export async function putPreset(wsUrl: string, presetType: string, name: string, data: Record<string, unknown>): Promise<void> {
  const res = await request(wsUrl, `/api/presets/${encodeURIComponent(presetType)}/${encodeURIComponent(name)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new AdminApiError(`save ${presetType} preset "${name}" failed: ${await parseErrorBody(res)}`);
}

export async function deletePreset(wsUrl: string, presetType: string, name: string): Promise<void> {
  const res = await request(wsUrl, `/api/presets/${encodeURIComponent(presetType)}/${encodeURIComponent(name)}`, { method: "DELETE" });
  if (!res.ok) throw new AdminApiError(`delete ${presetType} preset "${name}" failed: ${await parseErrorBody(res)}`);
}

// -- processor and board definitions ---------------------------------------
// docs/working-notes/decisions/chip-board-definitions.md. Read-only: the
// user's own ~/.thingstudio/processors/ and boards/ files, then each
// installed add-on's in order of precedence, each already
// JSON-parsed by the backend (or flagged invalid with the reason). Field
// validation happens in definitions/definitions.ts, not here.

export interface DefinitionFileInfo {
  name: string;
  valid: boolean;
  error: string | null;
  data: unknown;
  /** Where the file is, for messages. */
  file?: string;
  /** The add-on it came with; null for the user's own. */
  addOn?: { label: string; overBuiltins: boolean } | null;
}

export interface InstalledDefinitionFiles {
  processors: DefinitionFileInfo[];
  boards: DefinitionFileInfo[];
}

export async function listDefinitions(wsUrl: string): Promise<InstalledDefinitionFiles> {
  const res = await request(wsUrl, "/api/definitions");
  if (!res.ok) throw new AdminApiError(`load processor/board definitions failed: ${await parseErrorBody(res)}`);
  return (await res.json()) as InstalledDefinitionFiles;
}

// -- installed add-ons (interfaces/package-index/SPEC.md §12) ----------------
// What the App is using, with no index asked: example flows, and what isn't used as installed. An add-on's boards,
// nodes and presets come from those kinds' own routes above.

export interface LoadedAddOn {
  index: string;
  id: string;
  /** "VL53L0X distance sensor". */
  name: string;
  /** "Extras vl53l0x 1.0.0". */
  label: string;
  /** Example flow names, without `.flow.json`. */
  examples: string[];
}

export interface LoadedAddOns {
  addOns: LoadedAddOn[];
  /** One console line each: an add-on that isn't loaded, a preset that is replaced. */
  messages: string[];
}

export async function listLoadedAddOns(wsUrl: string): Promise<LoadedAddOns> {
  const res = await request(wsUrl, "/api/packages/loaded");
  if (!res.ok) throw new AdminApiError(`list the installed add-ons failed: ${await parseErrorBody(res)}`);
  return (await res.json()) as LoadedAddOns;
}

export async function readExample(wsUrl: string, addOn: LoadedAddOn, name: string): Promise<string> {
  const path = [addOn.index, addOn.id, "examples", name].map(encodeURIComponent).join("/");
  const res = await request(wsUrl, `/api/packages/${path}`);
  if (!res.ok) throw new AdminApiError(await parseErrorBody(res));
  return res.text();
}

// -- the Add-ons window (interfaces/package-index/SPEC.md §3.4, §4.3, §8) ---
// Every message is written by the backend and shown as it is, so errors here carry no prefix.

export interface AddOnRefusal {
  /** SPEC §8's code, for logs and tests. */
  code: string;
  message: string;
}

export interface AddOnVersion {
  version: string;
  contains: string[];
  hasCode: boolean;
  size: number;
  /** Why this App can't use this version; null when it can. */
  problem: AddOnRefusal | null;
}

export interface InstalledAddOn {
  /** Null, like hasCode, when its package.json can't be read; `problem` then says so. */
  version: string | null;
  contains: string[];
  hasCode: boolean | null;
  problem: AddOnRefusal | null;
}

export interface AddOnPackage {
  id: string;
  name: string;
  summary: string;
  docs: string;
  /** "unknown": installed, with no index to ask. */
  standing: "listed" | "unlisted" | "refused" | "unknown";
  problem: AddOnRefusal | null;
  /** The newest version this App can use. */
  offered: string | null;
  versions: AddOnVersion[];
  installed: InstalledAddOn | null;
  updateAvailable: boolean;
}

export interface AddOnIndex {
  id: string;
  name: string;
  source: "fetched" | "saved" | null;
  serial: number | null;
  refusal: AddOnRefusal | null;
  packages: AddOnPackage[];
  refused: (AddOnRefusal & { entry: string | number })[];
}

function addOnPath(indexId: string, packageId: string): string {
  return `/api/packages/${encodeURIComponent(indexId)}/${encodeURIComponent(packageId)}`;
}

/** Every index with its add-ons. Asks the network: up to about 15 s an index when its host doesn't answer. */
export async function listAddOns(wsUrl: string): Promise<AddOnIndex[]> {
  const res = await request(wsUrl, "/api/packages");
  if (!res.ok) throw new AdminApiError(await parseErrorBody(res));
  return ((await res.json()) as { indexes: AddOnIndex[] }).indexes;
}

/** Installs, updates or goes back to `version`. */
export async function installAddOn(wsUrl: string, indexId: string, packageId: string, version: string): Promise<InstalledAddOn> {
  const res = await request(wsUrl, addOnPath(indexId, packageId), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ version }),
  });
  if (!res.ok) throw new AdminApiError(await parseErrorBody(res));
  return ((await res.json()) as { installed: InstalledAddOn }).installed;
}

export async function removeAddOn(wsUrl: string, indexId: string, packageId: string): Promise<void> {
  const res = await request(wsUrl, addOnPath(indexId, packageId), { method: "DELETE" });
  if (!res.ok) throw new AdminApiError(await parseErrorBody(res));
}

// -- firmware flashing ------------------------------------------------------
// decisions/firmware-catalogue.md. The backend owns the tools, the catalogue and the files; the editor picks a
// target and a build (or a file), uploads the file when there is one, and polls a job.

export interface FirmwareFamily {
  id: string;
  label: string;
  tool: "esptool" | "uf2";
  /** esptool's chip id, or null when the tool needs none. */
  chip: string | null;
  /** Where an image starts, in bytes (0x1000 for ESP32/S2). */
  address: number;
  /** UF2 only: Board-ID prefixes of this chip's bootloader drive (the processor definition's flash.uf2BoardIds). */
  uf2BoardIds?: string[];
}

export interface FirmwareVersion {
  version: string;
  date: string;
  url: string;
  sha256: string;
  /** Already downloaded, so flashing it needs no network. */
  cached: boolean;
}

export interface FirmwareBuild {
  id: string;
  family: string;
  supplier: string;
  label: string;
  infoUrl: string;
  /** "install" means the image carries no Thingstudio runtime, so Install runtime is the next step. */
  runtime: "none" | "install";
  /** Anything the user should know before choosing this build, shown under the list. */
  note?: string;
  /** Where this build is written, when it differs from its family's address (a merged image goes at 0). */
  address?: number | null;
  /** The embedded PSRAM, in MB, the build is made for; absent or null for any chip (install/psram.ts). */
  psramMB?: number | null;
  tool: "esptool" | "uf2";
  versions: FirmwareVersion[];
}

/** Where the list of builds came from (backend catalogue_source.py): the signed copy on the docs site, the last
 *  one saved from it, or the copy that shipped with this install; `note` says why the site's copy wasn't used. */
export interface FirmwareCatalogueSource {
  source: "site" | "saved" | "bundled";
  serial: number;
  note: string;
}

export interface FirmwareCatalogue {
  families: FirmwareFamily[];
  builds: FirmwareBuild[];
  catalogue?: FirmwareCatalogueSource;
}

export interface FirmwareTarget {
  kind: "serial" | "volume";
  value: string;
  label: string;
  /** A UF2 bootloader's own board id (INFO_UF2.TXT), used only to preselect a build. */
  model?: string | null;
  /** A UF2 bootloader's own name for the board (INFO_UF2.TXT's Model line), for messages. */
  boardName?: string | null;
}

export interface FirmwareJobState {
  id: string;
  state: "running" | "done" | "failed";
  line: string;
  progress: number;
  error: string;
  step: string;
  family: string;
  build: string;
  version: string;
  tool: string;
  target: string;
  /** Every line the tool printed, capped by the backend at 200. */
  log: string[];
}

export interface FirmwareImageUpload {
  path: string;
  sha256: string;
  size: number;
  name: string;
  /** The family esptool read out of the image, or null when it could not tell. */
  family: string | null;
}

/** One flash request: a target plus either a catalogue build and version, or an uploaded file. */
export interface FirmwareFlashRequest {
  target: { kind: "serial" | "volume"; value: string };
  family?: string;
  build?: string;
  version?: string;
  imagePath?: string;
  address?: number;
  baud?: number;
  noStub?: boolean;
  erase?: boolean;
}

export async function listFirmwareCatalogue(wsUrl: string): Promise<FirmwareCatalogue> {
  const res = await request(wsUrl, "/api/firmware/catalogue");
  if (!res.ok) throw new AdminApiError(`read the firmware catalogue failed: ${await parseErrorBody(res)}`);
  return (await res.json()) as FirmwareCatalogue;
}

export async function listFirmwareTargets(wsUrl: string, transport: "serial" | "volume"): Promise<FirmwareTarget[]> {
  const res = await request(wsUrl, `/api/firmware/targets?transport=${encodeURIComponent(transport)}`);
  if (!res.ok) throw new AdminApiError(`list ${transport} targets failed: ${await parseErrorBody(res)}`);
  return ((await res.json()) as { targets: FirmwareTarget[] }).targets;
}

/** The browser cannot hand the backend a local path, so the bytes go over HTTP and the backend keeps them
 * under `~/.thingstudio/firmware/uploads/`. The returned `path` is what a flash job names. */
export async function uploadFirmwareImage(wsUrl: string, name: string, body: Blob): Promise<FirmwareImageUpload> {
  const res = await request(wsUrl, `/api/firmware/image?name=${encodeURIComponent(name)}`, {
    method: "POST",
    body,
    headers: { "Content-Type": "application/octet-stream" },
  });
  if (!res.ok) throw new AdminApiError(`upload ${name} failed: ${await parseErrorBody(res)}`);
  return (await res.json()) as FirmwareImageUpload;
}

export async function startFirmwareFlash(wsUrl: string, flash: FirmwareFlashRequest): Promise<string> {
  const res = await request(wsUrl, "/api/firmware/flash", {
    method: "POST",
    body: JSON.stringify(flash),
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) throw new AdminApiError(`start flash failed: ${await parseErrorBody(res)}`);
  return ((await res.json()) as { id: string }).id;
}

/** What esptool read from the chip on `port` (backend firmware_flash.detect_chip). `family` is null when no family
 * in this install matches the chip. */
export interface DetectedChip {
  chip: string;
  description: string;
  family: string | null;
  /** esptool's Features line, "" when it printed none (an older backend sends nothing). */
  features?: string;
}

export async function detectFirmwareChip(wsUrl: string, port: string): Promise<DetectedChip> {
  const res = await request(wsUrl, "/api/firmware/detect", {
    method: "POST",
    body: JSON.stringify({ port }),
    headers: { "Content-Type": "application/json" },
  });
  if (!res.ok) throw new AdminApiError(await parseErrorBody(res));
  return (await res.json()) as DetectedChip;
}

export async function getFirmwareJob(wsUrl: string, id: string): Promise<FirmwareJobState> {
  const res = await request(wsUrl, `/api/firmware/jobs/${encodeURIComponent(id)}`);
  if (!res.ok) throw new AdminApiError(`read flash job ${id} failed: ${await parseErrorBody(res)}`);
  return (await res.json()) as FirmwareJobState;
}
