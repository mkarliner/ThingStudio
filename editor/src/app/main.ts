// SPDX-License-Identifier: Apache-2.0
// editor/src/app/main.ts
//
// Bare-minimum editor app shell: canvas (Rete, five real node types via
// rete/nodes.ts) -> real compiler (compiler/compile.ts, the same one the
// off-device tests exercise) -> real mpy-cross WASM cross-compile
// (vendored from mpy-cross-wasm/, see editor/public/vendor/mpy-cross) ->
// real §13 DEPLOY over WebSerial (protocol/transport.ts). Save/load
// (flow-file/), the HELLO/version gate (version.ts), and node highlighting
// are all wired in below.
//
// Canvas layer rewritten Rete migration Phase 3
// (docs/working-notes/rete-migration-decision.md's scoped task list, items
// 1 and 10-13). app/nodes.ts (Litegraph) is deliberately no longer
// imported from this file -- not deleted (Phase 4 step 17, after the
// hardware round-trip). Per the decision doc's own framing, "the existing
// Litegraph editor stays runnable" now means reversible via git, not
// simultaneously live in this browser tab alongside Rete -- Litegraph and
// Rete both want to own the same canvas element and pointer events, so
// there is no dual-canvas mode. Confirmed with Mike before this rewrite
// started, same as the decision doc asked.
//
// Vue-mounting judgment call (index.html's own open question, decision doc
// item 2): this migration mounts two small standalone Vue apps
// (PaletteSidebar.vue, PropertyPanel.vue) via createApp(...).mount(...)
// into two designated containers, rather than folding the whole app shell
// into one Vue tree. The canvas region's own rendering is already Vue
// internally (rete-vue-plugin, via createThingstudioEditor()) without this
// file mounting anything itself. Toolbar, source-preview, console, and the
// WebSerial connect/deploy flow all stay exactly the vanilla-DOM
// addEventListener style they always were. This is the smaller-blast-
// radius reading of the two options: the canvas-agnostic two-thirds of
// this file (mpy-cross loader, device console, HELLO/version gate,
// Deploy handler) must survive verbatim per the decision doc's stop
// conditions, and a single-Vue-tree rewrite would touch all of it for no
// benefit this migration is scoped to deliver.
//
// Config nodes (config-node-and-palette-implementation-briefing.md):
// rete/store.ts's `configs` map is the single source of truth for a
// flow's config nodes, same role it already plays for `selectedNode`/
// `propertyVersion`. This file folds that store into save (buildFlowFile),
// load (applyFlowFile -> replaceAllConfigs), compile (toGraphData), and
// canvas-clear (clearConfigs) -- the "genuinely new plumbing" the briefing
// calls out, not a couple of extra fields on something that already walks
// the canvas.
//
// Custom node authoring (docs/working-notes/custom-node-authoring-
// scoping.md, 2026-08-20): a loaded custom node type (rete/custom-nodes-
// store.ts) is session-scoped, not flow-scoped -- unlike configs, it is
// NOT cleared by "clear canvas" and is not part of applyFlowFile()'s
// clear-then-repopulate cycle. What IS new here: addCustomNodeOfType()
// (this file's equivalent of addNodeOfKind() for a loaded custom type),
// the drop handler's second MIME check, applyFlowFile()'s per-node branch
// (a saved node whose type matches a *currently loaded* custom package
// constructs via CustomNode instead of NODE_FACTORIES -- one not
// currently loaded already falls through to the pre-existing "unknown
// type, skip + log" path unchanged, no special-casing needed there), and
// currentSource()'s registry merge (custom-node.ts's
// mergeCustomNodeRegistry(), rebuilt fresh each compile since custom
// nodes can be loaded mid-session).

// Editor-backend-wiring, 2026-09-07 (docs/working-notes/outstanding-items/
// backend-persisted-data-protocol.md's own "suggested next-session
// candidates" #1): design doc §4 already requires the connection be an
// "explicit user choice between 'direct' (WebSerial, local-only) and 'via
// backend' connection modes -- not auto-detection." Before this session
// nothing in the browser could reach either backend surface at all
// (backend-auth-overview.md's own finding). This adds that choice
// (connModeSelect in index.html) and a second transport implementation,
// BackendTransport (protocol/backend-transport.ts), alongside the
// existing WebSerialTransport -- both now typed against the shared
// DeviceTransport contract (transport.ts) so the Connect/Deploy/Check
// status/Disconnect/inject-click-to-fire logic below is written once and
// used by either mode, branching only at the point a connection is
// actually opened. Default mode is "via backend" (Mike's own call,
// 2026-09-07); "direct" stays available deliberately, not just left in
// out of inertia -- it needs no backend process running at all (lowest
// friction for a quick one-off session) and remains a working fallback if
// the backend itself is what's broken, and keeping it costs nothing new
// here since WebSerialTransport already existed and already worked.
// Out of scope for this session, named explicitly: a fetch-based client
// for the new /api/flows and /api/custom-nodes admin API (backend-
// persisted-data-protocol.md) -- flow/custom-node save-load still goes
// through the File System Access picker (flow-file/file-io.ts) regardless
// of connection mode; that's its own follow-up, not assumed done here.
//
// Admin-API client wired in, 2026-09-08 (flow-file/admin-api-client.ts):
// custom node loading (PaletteSidebar.vue) goes through the backend's
// /api/custom-nodes routes; backendUrlInput is the single backend
// location for both the device transport and custom-node storage.
//
// Flow save/open briefly went backend-exclusive the same day (every
// save/load through /api/flows, no File System Access picker) before
// Mike's own explicit call, later the same day, reversed it: a flow is
// project material that belongs in whatever git repo it's part of,
// chosen per-save/per-open via the OS's own native file dialog like any
// other editing program -- not tied to a directory fixed at backend
// startup, and not backend-managed at all. flow-file/file-io.ts (File
// System Access API, with manual download/upload as the Safari/Firefox
// fallback) is what btnSaveFlow/btnOpenFlow use below, same as before
// this file ever went backend-exclusive. admin-api-client.ts's flow
// functions (listFlows/readFlow/writeFlow/deleteFlow) and the backend's
// own /api/flows routes stay in the tree, unused -- same "keep it,
// git-reversible" posture this file's header already takes with
// connModeSelect's hidden "direct" option -- custom nodes are the
// genuinely cross-flow case backend storage stays right for.
// "Direct" WebSerial mode's connModeSelect option stays hidden regardless
// -- that's about the device transport, unrelated to where a flow's own
// file lives.

import { createApp, nextTick, watch } from "vue";
import AddOnsWindow from "./AddOnsWindow.vue";
import { boardFromAddOn, loadedAddOns, type AddOnUse } from "./add-ons.js";
import { compile } from "../compiler/compile.js";
import type { NodeLineRange } from "../compiler/compile.js";
import { WIFI_CONFIG_TYPE, computeWifiProvisionMarker, normalizeWifiConfigs } from "../node-library/wifi-status.js";
import { buildRegistry } from "../node-library/registry.js";
import { runCompileHooks } from "../node-library/compile-hooks.js";
import { resolveLoraConfigs } from "../node-library/lora-shared.js";
import { createPreviewQueue } from "./preview-queue.js";
import { browserHookWorkerFactory, createWorkerHookRunner } from "../compile-hook/runner.js";
import { mergeCustomNodeRegistry } from "../node-library/custom-node.js";
import { WebSerialTransport, type WebSerialPort, type DeviceTransport, type TransportEvents } from "../protocol/transport.js";
import { BackendTransport, InstallRuntimeError, NetworkConnectError, type NetworkBoardInfo, type SerialPortInfo } from "../protocol/backend-transport.js";
import {
  MANUAL_NETWORK_VALUE,
  hostnameProblem,
  networkOptionLabel,
  networkOptionValue,
  parseNetworkAddress,
  parsePortSelection,
  passwordProblem,
  wifiReadiness,
  wifiReadyLine,
} from "./network-choice.js";
import { choosePort, isUsbPort } from "./port-choice.js";
import {
  DOC_BOARD_STUCK,
  DOC_BOARD_WONT_CONNECT,
  DOC_INSTALL_MICROPYTHON,
  DOC_COMMANDS,
  classifyDebugLines,
  explainInstallFailure,
  explainNoHello,
  explainNodeError,
  localDocUrl,
  type Advice,
  type DocLink,
} from "./board-diagnosis.js";
import { explainBackendConnectError } from "./connect-error-help.js";
import { CONSOLE_LEVELS, consoleLevel, savedConsoleLevel, shownAt, type ConsoleLevel } from "./console-filter.js";
import { NATIVE_ARCH_OPTIONS, inferNativeArch } from "./native-arch.js";
import { formatMemoryLine, type MemoryFigures } from "./memory-report.js";
import { memoryRows, memoryStamp } from "./memory-panel.js";
import { migrateI2cBusConfigs } from "../node-library/i2c-shared.js";
import { BUILTIN_DEFINITION_FILES } from "../definitions/builtin.js";
import { buildDefinitionSet, installedDefinitionFiles, originSuffix, overrideLine, type DefinitionSet } from "../definitions/definitions.js";
import { choiceForConnectedBoard, resolveTarget, type TargetResolution } from "../definitions/target.js";
import { renderDefinitionPage, renderUnknownBoardPage } from "../definitions/definition-page.js";
import type { BoardSettingsResultMessage, HelloMessage, Message, NodeStatusMessage, ProtocolVersion } from "../protocol/messages.js";
import { checkRuntimeBuild, decideDeploy } from "../protocol/version.js";
import { DEFAULT_TIMING, TransferSession, type TransferEvent, type TransferFailure } from "../protocol/transfer.js";
import { explainDeployImportError, networkWarningBeforeDeploy } from "./import-error-help.js";
import { editorVersionLabel, editorVersionLine } from "./editor-version.js";
import { DEPLOY_MEMORY_DOC, DEPLOY_MEMORY_HINT, POWER_CYCLE_DIALOG_TEXT, deployMemoryAdvice, looksLikeOutOfMemory, lowFlowMemoryWarning, lowMemoryWarningBeforeDeploy } from "./memory-advice.js";
import { dependencyHash, findImportedModules, librariesToSend, libraryMessages, resolveDependencies, topModuleOfBoardFile, type DependencyInfo } from "../compiler/flow-dependencies.js";
import { createThingstudioEditor, type ThingstudioEditor } from "./rete/editor-setup.js";
import { NODE_FACTORIES, CustomNode, type AnyThingstudioNode } from "./rete/nodes.js";
import { resolveOutputCount } from "../compiler/node-descriptor.js";
import { DRAG_MIME, CUSTOM_DRAG_MIME, type NodeKind } from "./rete/palette.js";
import { toGraphData, socketIndex } from "./rete/graph-adapter.js";
import { screens as screensStore, setScreens, setGuiNodeLister } from "./rete/screens-store.js";
import { visibleConfigProperties } from "./rete/config-types.js";
import { propertyVersion, configsVersion, configs as configsStore, replaceAllConfigs, clearConfigs, backendWsUrl, fireInjectNode, updateConfig, activeTarget } from "./rete/store.js";
import { getCustomNodePackage, listCustomNodeDefinitions, missingNodeTypeMessage, replaceAllCustomNodePackages } from "./rete/custom-nodes-store.js";
import { loadAllCustomNodes } from "./custom-node-loader.js";
import { assignNodeToActivePane, paneOfNode, replacePanesFromFlowFile, resetPanes, setActivePane, panes as panesStore } from "./rete/panes-store.js";
import PaletteSidebar from "./rete/PaletteSidebar.vue";
import { setupMenus } from "./menus.js";
import PropertyPanel from "./rete/PropertyPanel.vue";
import PaneTabs from "./rete/PaneTabs.vue";
import {
  buildFlowFile,
  parseFlowFile,
  serializeFlowFileText,
  FlowFileError,
  DEFAULT_FLOW_NAME,
  type FlowFile,
  type FlowFileEdge,
  type FlowFileConfig,
  type CanvasNodeSnapshot,
} from "../flow-file/flow-file.js";
import { DEFAULT_BACKEND_WS_URL, backendHttpBaseUrl, initialBackendWsUrl, slugifyFlowName, getCredential, putCredential, listDefinitions, listCustomNodePackages, listLoadedAddOns, listAddOns, installAddOn, removeAddOn, readCustomNode, readExample, type LoadedAddOn, type CredentialType, listFirmwareCatalogue, listFirmwareTargets, uploadFirmwareImage, detectFirmwareChip, startFirmwareFlash, getFirmwareJob, type FirmwareBuild, type FirmwareCatalogue, type FirmwareFamily, type FirmwareJobState, type FirmwareVersion } from "../flow-file/admin-api-client.js";
import { catalogueLine, choiceProblem, doneLine, flashBoard, imageChoices, uf2FamilyForBoard, jobLine, needsRuntimeInstall, type FirmwareChoice, type FirmwareFile, type ImageChoice } from "./firmware-dialog.js";
// slugifyFlowName is reused here purely for a nicer suggested filename in
// the save dialog below -- its own header's reasoning for why a display
// name isn't a valid storage key applies just as well to a suggested
// filename, even though nothing here treats it as an actual storage key
// anymore. AdminApiError and the flow CRUD functions aren't imported --
// nothing in this file calls them; see the header comment above.
import { downloadTextFile, saveFlowFileAs, openFlowFileFromDisk, writeFlowFile, readFlowFile, currentLastModified, supportsFileHandles, FilePermissionError, type FlowFileRef } from "../flow-file/file-io.js";
import { addRecent, removeRecent, loadRecents, storeRecents, type RecentFile } from "../flow-file/recent-files.js";
import { forgetSavedValues, getCredential as getSavedCredential } from "./rete/saved-values.js";
import { startDemo } from "./demo.js";
import { CAN_REACH_BOARD } from "./edition.js";
import { ledPinsLine } from "./board-leds.js";
import { installRuntimeOn } from "../install/runtime.js";
import { catchPrompt, removeFlow as removeFlowOverRepl } from "../raw-repl/raw-repl.js";
import { openSerialLink } from "../raw-repl/web-serial-link.js";
import { signalsAfterOpen } from "../definitions/usb-connections.js";
import { embeddedPsramMB } from "../install/psram.js";

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

// Flow identity (2026-09-05, "flow identity" -- decisions.md): the name
// input is the single source of truth for this flow's flowName, read at
// save/deploy time and written at load/clear time -- deliberately not
// mirrored into any other in-memory variable, so there's exactly one
// place this can drift from what's on screen.
function currentFlowNameInput(): string {
  const raw = el<HTMLInputElement>("flowNameInput").value.trim();
  return raw === "" ? DEFAULT_FLOW_NAME : raw;
}

// ---------------------------------------------------------------------
// Canvas
// ---------------------------------------------------------------------
// Top-level await, not an async IIFE: createThingstudioEditor() does no
// network/disk I/O (just plugin/DOM setup), so everything below this
// block starts running a single microtask later in practice -- simpler
// than threading an "editor not ready yet" guard through every function
// below that touches reteEditor/reteArea.
const canvasContainer = el("rete-canvas");
const reteHandle: ThingstudioEditor = await createThingstudioEditor(canvasContainer);
const reteEditor = reteHandle.editor;
const reteArea = reteHandle.area;

let placeCount = 0;
function nextGridPosition(): { x: number; y: number } {
  const col = placeCount % 3;
  const row = Math.floor(placeCount / 3);
  placeCount++;
  return { x: 80 + col * 220, y: 80 + row * 160 };
}

async function addNodeOfKind(kind: NodeKind, position?: { x: number; y: number }): Promise<AnyThingstudioNode> {
  const node = NODE_FACTORIES[kind]();
  await reteHandle.addNode(node, position ?? nextGridPosition());
  // Multiple panes (2026-09-13): a new node defaults into whichever pane
  // is currently open -- multi-pane-canvas.md's own resolved design.
  assignNodeToActivePane(node.id);
  return node;
}

/** Custom-node counterpart to addNodeOfKind() above -- `type` must name a
 * package already loaded this session (rete/custom-nodes-store.ts); a
 * stale drag/click referencing a type that's since... never happens today
 * (nothing unloads a custom type once loaded), but a stale flow file
 * reference is real (applyFlowFile() below), so this stays a fallible
 * lookup rather than an assert. */
async function addCustomNodeOfType(type: string, position?: { x: number; y: number }): Promise<AnyThingstudioNode | null> {
  const pkg = getCustomNodePackage(type);
  if (!pkg) {
    logLine(`[${missingNodeTypeMessage(type)}]`, "err");
    return null;
  }
  const node = new CustomNode(pkg.descriptor);
  await reteHandle.addNode(node, position ?? nextGridPosition());
  assignNodeToActivePane(node.id); // see addNodeOfKind()'s own comment just above
  return node;
}

el("clear-canvas").addEventListener("click", async () => {
  await reteHandle.clear();
  placeCount = 0;
  // Configs are flow-scoped, not canvas-node-scoped (they never appear as
  // boxes -- graph.ts's GraphConfigNode header), but "clear canvas" means
  // "start a new empty flow" from the user's point of view, so they reset
  // together rather than leaving orphaned configs no visible node
  // references anymore. Loaded custom node *types* are session-scoped, not
  // flow-scoped (this file's header comment) -- deliberately NOT reset
  // here. The flow name (2026-09-05) is flow-scoped the same way configs
  // are, so it resets to the same default a brand new flow file would get.
  clearConfigs();
  // Panes (2026-09-13) are flow-scoped the same way -- back to the single
  // starting pane, same as a brand new flow file.
  resetPanes();
  setScreens({});
  el<HTMLTextAreaElement>("flowNotes").value = "";
  el<HTMLInputElement>("flowNameInput").value = "";
  // A new flow has no file yet: the next Save asks where (2026-10-17).
  currentFile = null;
  showCurrentFile();
});

// Delete-node/delete-wire (2026-09-08, outstanding-items.md "UI / editor"
// section). Listens on `document`, not `canvasContainer` -- a click on a
// node/wire doesn't necessarily leave DOM focus anywhere in particular, so
// scoping this to the canvas element could miss the very keypress it's
// meant to catch. The real risk of a document-level listener is a
// Backspace/Delete meant for a text field (flowNameInput, a property
// panel field, ConfigRefField.vue's own inputs) instead deleting whatever
// happens to be selected on the canvas -- guarded by checking
// document.activeElement the same way any editor with both a canvas and
// text inputs has to. reteHandle.deleteSelected() itself is a no-op with
// nothing selected, so this doesn't need its own guard for that case.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Delete" && e.key !== "Backspace") return;
  const active = document.activeElement as HTMLElement | null;
  const tag = active?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || active?.isContentEditable) return;
  e.preventDefault();
  void reteHandle.deleteSelected();
});

// Palette (left) -- click-to-add via the `add`/`addCustom` emits, plus
// "Reload custom nodes" (2026-09-30), which reports to the same device
// console every other status line already uses. Vue's programmatic mount treats
// an `onX` prop as a listener for an emitted `x` event, same as if this
// were a child component in a template (PaletteSidebar.vue's own
// `defineEmits<...>()`).
// Toolbar menus (2026-09-30): File / Tools / Help. Only opening and closing; the items keep their ids.
setupMenus();

createApp(PaletteSidebar, {
  onAdd: (kind: NodeKind) => {
    void addNodeOfKind(kind);
  },
  onAddCustom: (type: string) => {
    void addCustomNodeOfType(type);
  },
  onReloadCustomNodes: () => {
    if (!__DEMO__) void reloadInstalled(true);
  },
}).mount(el("palette-mount"));

// Property panel (right) -- reads/writes the selected node via store.ts;
// editor-setup.ts's nodepicked pipe (Phase 3 item 13) keeps `selectedNode`
// in sync with canvas clicks.
createApp(PropertyPanel).mount(el("property-panel-mount"));

// Pane tabs (2026-09-13, multi-pane-canvas.md) -- overlaid on top of the
// canvas itself (index.html's #pane-tabs-mount sits inside #canvas-wrap,
// before #rete-canvas; PaneTabs.vue's own `#pane-tabs` rule does the
// actual `position:absolute` pinning, so #rete-canvas's existing
// absolute-fill sizing is untouched). Only pane *removal* needs
// reteHandle (it deletes the pane's live Rete nodes too, editor-setup.
// ts's deletePane()) -- add/rename are pure panes-store.ts mutations
// PaneTabs.vue makes directly (that component's own header explains the
// split).
createApp(PaneTabs, {
  onDeletePane: (id: string) => {
    void reteHandle.deletePane(id);
  }, // matches PaneTabs.vue's `defineEmits<{ deletePane: ... }>()`
}).mount(el("pane-tabs-mount"));

// Drag-and-drop from the palette onto the canvas -- ported from poc-rete's
// App.vue onDrop(), same graph-space coordinate math: a screen point maps
// back to graph space by subtracting the canvas's own on-screen offset and
// current pan, then dividing by zoom (the inverse of how the canvas
// positions/scales its content layer). PaletteSidebar.vue's own dragstart
// sets DRAG_MIME (built-in kinds) or CUSTOM_DRAG_MIME (loaded custom
// types, checked first below since a custom type is never also a NodeKind
// literal -- the two MIME types are mutually exclusive per drag, not a
// fallback chain); this is the drop-target half, a plain DOM listener
// rather than part of either mounted Vue app since the gesture crosses a
// real DOM boundary between them.
canvasContainer.addEventListener("dragover", (e) => e.preventDefault());
canvasContainer.addEventListener("drop", (e) => {
  e.preventDefault();
  const rect = canvasContainer.getBoundingClientRect();
  const { x: panX, y: panY, k: zoom } = reteArea.area.transform;
  const graphX = (e.clientX - rect.left - panX) / zoom;
  const graphY = (e.clientY - rect.top - panY) / zoom;

  const customType = e.dataTransfer?.getData(CUSTOM_DRAG_MIME);
  if (customType) {
    void addCustomNodeOfType(customType, { x: graphX, y: graphY });
    return;
  }
  const kind = e.dataTransfer?.getData(DRAG_MIME) as NodeKind | "";
  if (!kind) return;
  void addNodeOfKind(kind, { x: graphX, y: graphY });
});

// ---------------------------------------------------------------------
// Flow save/load (flow-file/) -- the canvas-coupled half. flow-file.ts
// owns the actual format (pure, off-device testable); this is just the
// glue reading/writing a live Rete graph, same split transport.ts
// (protocol machinery) vs. main.ts's Connect handler (the raw
// requestPort() call) already uses.
// ---------------------------------------------------------------------
function extractCanvasSnapshot(): { nodes: CanvasNodeSnapshot[]; edges: FlowFileEdge[] } {
  const nodes = reteEditor.getNodes() as AnyThingstudioNode[];
  // Rete node IDs are string UUIDs (ClassicPreset.Node's own constructor,
  // crypto.randomUUID()) -- flow-file.ts's node ids are the same string
  // now (decisions.md's "Stable node IDs" entry, 2026-09-04), so this is
  // a direct pass-through below, not a remap: a node is saved under the
  // exact id it already has on the canvas, stable across save/load and
  // redeploys rather than recomputed fresh on every save.

  const snapshot: CanvasNodeSnapshot[] = nodes.map((n) => {
    const view = reteArea.nodeViews.get(n.id);
    // A missing NodeView would mean the node exists in the editor's data
    // model but was never actually rendered -- shouldn't happen
    // (reteHandle.addNode() always area.translate()s a node right after
    // adding it), but falls back to (0, 0) rather than crashing the save,
    // same "a partially-bad state should still save what it can" reasoning
    // applyFlowFile's load side below uses.
    const pos: [number, number] = view ? [view.position.x, view.position.y] : [0, 0];
    return {
      id: n.id,
      // n.nodeType is each node's own real compiler type string (nodes.ts)
      // -- "thingstudio/xxx" for a first-party kind, or a custom type's own
      // namespaced id verbatim (e.g. "custom/dht22") -- read directly
      // instead of computing `` `thingstudio/${n.kind}` ``, which assumed
      // every node lives in the "thingstudio/" namespace (docs/working-
      // notes/custom-node-authoring-scoping.md, 2026-08-20).
      type: n.nodeType,
      properties: n.properties,
      pos,
      size: [n.width, n.height],
      // Multiple panes (2026-09-13) -- paneOfNode() falls back to the
      // first pane for a node panes-store.ts somehow never tracked
      // (shouldn't happen -- every node gets assigned at creation/load --
      // but a save should still succeed with a sensible default rather
      // than crash, same "a partially-bad state should still save what it
      // can" reasoning this function's own header already documents).
      paneId: paneOfNode(n.id),
    };
  });

  const edges: FlowFileEdge[] = reteEditor.getConnections().map((c) => {
    const sourceNode = reteEditor.getNode(c.source) as AnyThingstudioNode;
    const targetNode = reteEditor.getNode(c.target) as AnyThingstudioNode;
    const originSlot = socketIndex(Object.keys(sourceNode.outputs), c.sourceOutput);
    const targetSlot = socketIndex(Object.keys(targetNode.inputs), c.targetInput);
    return [c.source, originSlot, c.target, targetSlot];
  });

  return { nodes: snapshot, edges };
}

/** rete/store.ts's `configs` map, snapshotted into flow-file.ts's own
 * {id, type, properties} shape -- already agrees field-for-field
 * (store.ts's ConfigEntry header), so this is mostly a plain copy, not a
 * translation.
 *
 * Credential storage (2026-09-13, credential-storage-design.md): a WiFi/
 * MQTT-broker config's real secret values (ssid/password, or broker/
 * port/username/password) get resolved INTO this same in-memory config
 * entry at load time (resolveConfigCredentials() below), so that
 * resolveConfig() (compile.ts) keeps working unchanged -- but that means
 * `c.properties` in memory holds MORE than what's allowed to reach disk.
 * This function is the one save-time choke point that filters back down
 * to exactly config-types.ts's own declared field names for the config's
 * type (`credentialName`/`security`, never the resolved secrets) before
 * anything gets handed to buildFlowFile() -- the actual mechanism behind
 * this design's whole point: a saved flow file never has a real ssid or
 * password in it, only a name. A config type CONFIG_TYPES doesn't
 * recognize (shouldn't happen -- every config on this canvas is one of
 * the two known types) falls back to saving properties unfiltered rather
 * than silently dropping data for a type this function doesn't
 * understand -- CLAUDE.md's fault-handling priority: fail open into "saved
 * something reasonable," not into "silently lost a field." */
function extractConfigsSnapshot(): FlowFileConfig[] {
  return [...configsStore.value.values()].map((c) => ({ id: c.id, type: c.type, properties: visibleConfigProperties(c.type, c.properties) }));
}

/** The reverse direction: after a flow loads, every WiFi/MQTT-broker
 * config on the canvas holds only `{credentialName, ...}` (whatever
 * survived extractConfigsSnapshot()'s filter above) -- no real ssid/
 * password. This walks them and resolves each named credential from the
 * backend (admin-api-client.ts's getCredential()), merging the real
 * values into that config's own in-memory properties via updateConfig()
 * -- the same store mutation ConfigRefField.vue's own saveEdit() uses, so
 * resolveConfig() (compile.ts) sees a fully-populated config exactly as
 * if the values had been typed in directly, with zero changes to that
 * function's own contract.
 *
 * Fetches once, right after load, not per-compile (credential-storage-
 * design.md's "decided" #4) -- keeps compile.ts's resolveConfig() fully
 * synchronous. An empty `credentialName` (a freshly-created, not-yet-
 * filled-in config, or -- for WiFi specifically -- an intentionally blank
 * "unmanaged" config, wifi-status.ts's own header) is skipped, not an
 * error: resolveWifiCredentials()/resolveMqttBrokerConfig() already
 * handle an unresolved config with their own attributed CompileErrors at
 * compile time, so there's nothing this function needs to guess at ahead
 * of time. A resolution failure (backend unreachable, or the named
 * credential no longer exists) is a clear, attributed console line naming
 * the config id and credential name that failed -- not a silent empty
 * value reaching the compiler (this project's standing fault-handling
 * priority; matches wifi-status.ts's/mqtt-shared.ts's own loud-CompileError
 * posture for a missing config reference, one level up). */
// Which credential name each config's values were last fetched for. 2026-09-24, real ESP32-C3: picking
// a saved credential from a WiFi dropdown only set `credentialName` -- values were fetched on flow
// load only -- so the compiler saw a config with no SSID and silently emitted no connect() call.
// Now a changed name is fetched as soon as it's picked (the configsVersion watch below), and every
// Deploy re-fetches all of them (a credential's values may have been edited since).
const resolvedCredentialNames = new Map<string, string>();
// The demo's credentials that had no values when a flow named them, so each is reported only once.
const demoReportedCredentials = new Set<string>();

async function resolveConfigCredentials(onlyChanged = false): Promise<void> {
  const credentialTypeByConfigType: Record<string, CredentialType> = {
    "thingstudio/config/wifi": "wifi",
    "thingstudio/config/mqtt-broker": "mqtt-broker",
    "thingstudio/config/link": "link",
  };
  for (const cfg of [...configsStore.value.values()]) {
    const credentialType = credentialTypeByConfigType[cfg.type];
    if (!credentialType) continue;
    const name = typeof cfg.properties.credentialName === "string" ? cfg.properties.credentialName : "";
    if (!name) continue;
    if (onlyChanged && resolvedCredentialNames.get(cfg.id) === name) continue;
    try {
      const data = await getSavedCredential(credentialType, name);
      updateConfig(cfg.id, data);
      resolvedCredentialNames.set(cfg.id, name);
    } catch (err) {
      if (__DEMO__) {
        // A flow names a credential nobody has filled in here yet: not an error in the demo. Said once per name.
        const key = `${credentialType}:${name}`;
        if (!demoReportedCredentials.has(key)) {
          demoReportedCredentials.add(key);
          logLine(`[demo] ${credentialType} "${name}" has no values here. Open its config in the node's panel to fill in made-up ones.`, "");
        }
        continue;
      }
      logLine(
        `[load: could not resolve ${credentialType} credential "${name}" for config ${cfg.id}] ${err instanceof Error ? err.message : String(err)}`,
        "err",
      );
    }
  }
}

/**
 * Reconstructs the canvas from a parsed flow file. Rete rewrite of the
 * Litegraph version -- rete has no widget layer to sync (no
 * per-node `configure()` call doing double duty the way Litegraph's did),
 * which makes this simpler, not harder: construct each node via
 * NODE_FACTORIES (or, for a custom type, `new CustomNode(descriptor)` --
 * see below), assign its saved properties directly, and place it via
 * reteHandle.addNode(). The fault-handling contract this replaces is not
 * negotiable and is unchanged: a referenced node type that isn't
 * registered (a newer/unknown type, a typo from hand-editing the file, or
 * -- new with custom nodes -- a custom type this session hasn't loaded
 * yet) is reported and skipped, along with any edge touching it, rather
 * than aborting the whole load -- CLAUDE.md's fault-handling priority
 * applied to file I/O: a partially-bad file should still load what it
 * can. An edge naming a valid slot index that doesn't resolve to a real
 * socket key, or a connection Rete's own validation pipe rejects, is
 * reported and skipped the same way rather than treated as fatal.
 */
async function applyFlowFile(file: FlowFile, from = ""): Promise<void> {
  await reteHandle.clear();
  placeCount = 0;
  // Configs load before nodes: a node's own ConfigRefField (PropertyPanel.vue)
  // looks its bound wifiConfigId up in this store to render the dropdown's
  // current selection, so the store needs to already hold the file's
  // configs by the time any node using one gets constructed/selected below.
  // One WiFi config per flow (2026-09-25, wifi-status.ts's normalizeWifiConfigs()): a flow saved before
  // that may have several -- keep the one in use, drop the rest, and say which.
  const wifi = normalizeWifiConfigs(file.nodes, file.configs);
  if (wifi.dropped.length > 0) {
    file = { ...file, nodes: wifi.nodes, configs: wifi.configs };
    const name = (c: { id: string; properties: Record<string, unknown> }) =>
      typeof c.properties.credentialName === "string" && c.properties.credentialName ? `"${c.properties.credentialName}"` : `#${c.id.slice(0, 6)}`;
    const kept = wifi.configs.find((c) => c.type === WIFI_CONFIG_TYPE);
    logLine(
      `[load] one WiFi network per flow now: kept ${kept ? name(kept) : "?"}, removed ` +
        `${wifi.dropped.map(name).join(", ")}. Save to keep this.`,
      "",
    );
  }
  // Shared I2C bus config (2026-09-26, i2c-shared.ts): an older display_i2c carries its own pins; move them
  // into the flow's I2C bus config for that bus.
  const i2c = migrateI2cBusConfigs(file.nodes, file.configs, () => crypto.randomUUID());
  if (i2c.moved > 0) {
    file = { ...file, nodes: i2c.nodes, configs: i2c.configs };
    logLine(`[load] I2C pins moved to a shared "I2C bus" setting (${i2c.moved} node(s)). Save to keep this.`, "");
    for (const note of i2c.notes) logLine(`[load] ${note}`, "err");
  }
  replaceAllConfigs(file.configs.map((c) => ({ id: c.id, type: c.type, properties: c.properties })));
  setScreens(file.screens ?? {});
  // Notes: shown open when a flow has some, so someone loading an example reads what it is for.
  el<HTMLTextAreaElement>("flowNotes").value = file.notes ?? "";
  el<HTMLDetailsElement>("notesPanel").open = (file.notes ?? "").trim() !== "";
  // Credential storage (2026-09-13): resolve every WiFi/MQTT-broker
  // config's credentialName into real values before any node gets
  // constructed below -- a node's own PropertyPanel.vue block may read a
  // referenced config's properties as soon as it's selected, so the
  // resolved values need to already be in the store by then, same
  // ordering reason the configs-before-nodes comment above already gives.
  await resolveConfigCredentials();
  const skippedFileIds = new Set<string>();
  const nodeByFileId = new Map<string, AnyThingstudioNode>();

  for (const n of file.nodes) {
    // Custom node types are checked first -- a loaded custom package's
    // `type` never starts with "thingstudio/" (validateCustomNodeDescriptor
    // enforces the reserved namespace), so there's no ambiguity between
    // the two lookups. A custom type this session simply hasn't loaded
    // yet falls straight through to the existing built-in lookup below,
    // which correctly reports it as unknown (custom-node-authoring-
    // scoping.md's Decision 4: session-scoped loading, no auto-restore).
    const customPkg = getCustomNodePackage(n.type);
    let node: AnyThingstudioNode;
    if (customPkg) {
      node = new CustomNode(customPkg.descriptor);
    } else {
      const kind = n.type.replace(/^thingstudio\//, "") as NodeKind;
      const factory = NODE_FACTORIES[kind];
      if (!factory) {
        skippedFileIds.add(n.id);
        logLine(`[load: skipped node ${n.id}: ${missingNodeTypeMessage(n.type, true)}${from ? ` (${from})` : ""}]`, "err");
        continue;
      }
      node = factory();
    }
    // Adopt the saved id instead of the fresh crypto.randomUUID() the
    // constructor just assigned -- stable node IDs (decisions.md's
    // "Stable node IDs" entry, 2026-09-04) means a loaded node keeps the
    // exact identity it was saved under, not a new one every time the
    // flow file is opened. Must happen before reteHandle.addNode() below,
    // which registers the node into the editor (and calls area.translate())
    // keyed by whatever node.id already holds at that point.
    node.id = n.id;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    Object.assign(node.properties as any, n.properties);
    // An output whose type follows a property (inject/startup's payloadType) was built from the defaults; re-resolve
    // it from the saved properties, or an inject saved as "number" reloads as bool and its wire into a number input
    // is refused below (found 2026-11-03 by the CLI, which builds nodes the same way).
    node.retypeOutputs();
    // Rebuild a loaded dynamic-output node's real output ports to match its saved count (the function
    // node's `outputCount`: multi-output-port support, outstanding-items/connection-state-gate-router-
    // nodes.md, 2026-09-12) -- the factory() call above just built a fresh node with the DEFAULT count
    // (1), before the Object.assign above overwrote `properties.outputCount` with whatever the file
    // actually says; `node.outputs` itself (the real Rete port record) isn't touched by that assignment
    // at all, so without this a flow saved with 3 outputs would load back with
    // `properties.outputCount === 3` but only ONE real output port -- any edge targeting slot 1 or 2
    // would then silently fail to resolve in the edge-restoring loop below
    // (`Object.keys(originNode.outputs)[originSlot]` undefined). Runs before reteHandle.addNode() so
    // there's no already-rendered canvas state to force a re-render of -- the node is constructed
    // correctly from the start instead. Uses the descriptor's own `dynamicOutputs` spec for the same
    // clamping a garbage/out-of-range saved value gets anywhere else, rather than a second copy here.
    const dyn = node.descriptor.dynamicOutputs;
    if (dyn) {
      const wanted = resolveOutputCount(dyn, node.properties);
      const current = Object.keys(node.outputs).length;
      for (let i = current; i < wanted; i++) node.addDynamicOutputAt(i);
      for (let i = wanted; i < current; i++) node.removeDynamicOutputAt(i);
      node.properties[dyn.property] = wanted;
      node.setDynamicOutputHeight(wanted);
    }
    const layoutEntry = file.layout[n.id];
    const position = layoutEntry ? { x: layoutEntry.pos[0], y: layoutEntry.pos[1] } : { x: 0, y: 0 };
    await reteHandle.addNode(node, position);
    nodeByFileId.set(n.id, node);
  }

  for (const [originId, originSlot, targetId, targetSlot] of file.edges) {
    if (skippedFileIds.has(originId) || skippedFileIds.has(targetId)) continue; // already reported above
    const originNode = nodeByFileId.get(originId);
    const targetNode = nodeByFileId.get(targetId);
    if (!originNode || !targetNode) {
      logLine(`[load: skipped edge from missing node ${!originNode ? originId : targetId}]`, "err");
      continue;
    }
    const sourceKey = Object.keys(originNode.outputs)[originSlot];
    const targetKey = Object.keys(targetNode.inputs)[targetSlot];
    if (sourceKey === undefined || targetKey === undefined || !(await reteHandle.connectNodes(originNode, sourceKey, targetNode, targetKey))) {
      logLine(`[load: failed to connect node ${originId} slot ${originSlot} -> node ${targetId} slot ${targetSlot}]`, "err");
    }
  }

  // Multiple panes (2026-09-13) -- after nodes exist (a node's saved pane
  // assignment doesn't affect construction/placement above, so ordering
  // relative to that loop doesn't matter, but this reads nodeByFileId's
  // final key set, so it has to come after that loop finishes). Only real
  // constructed nodes get a pane entry -- a skipped (unknown-type) node
  // was never added to the canvas at all, so it has nothing to track.
  replacePanesFromFlowFile(file.panes, file.paneOf, [...nodeByFileId.keys()]);

  placeCount = file.nodes.length;
}

// Save / Save As / Open / Open Recent (Mike, 2026-10-17; before that, Save always asked where). The OS's
// own file dialog still does the choosing (flow-file/file-io.ts; decisions/backend.md 2026-09-08, "just like
// saving a file from any other editing program"), but the flow now remembers the file it came from or was
// last saved to, so Save writes straight back to it, like any desktop editor. Recent files are file handles
// kept in this browser's IndexedDB (flow-file/recent-files.ts), never on the backend. Safari and Firefox have
// no file handles: Save downloads, and there is no recent list.

let currentFile: FlowFileRef | null = null;
let recentFiles: RecentFile[] = [];

function currentFlowText(): string {
  const { nodes, edges } = extractCanvasSnapshot();
  return serializeFlowFileText(buildFlowFile(nodes, edges, extractConfigsSnapshot(), currentFlowNameInput(), panesStore.value, screensStore.value, el<HTMLTextAreaElement>("flowNotes").value));
}

function suggestedFileName(): string {
  return `${slugifyFlowName(currentFlowNameInput())}.flow.json`;
}

/** The file name next to the flow name: where Save will write. Hidden for a flow with no file yet. */
function showCurrentFile(): void {
  const label = el("flowFileName");
  label.hidden = currentFile === null;
  label.textContent = currentFile ? currentFile.handle.name : "";
  label.title = currentFile ? `Save writes to ${currentFile.handle.name}. File → Save As… saves somewhere else.` : "";
}

/** Makes `ref` the flow's file and puts it at the top of the recent files. The list update runs on its own: an
 * open or save never waits for it, so a browser that is slow (or stuck) checking old entries can't hold up the
 * flow (Chrome 158, 2026-11-29: a stored handle that never answered stopped Open finishing and the list updating). */
async function rememberFile(ref: FlowFileRef): Promise<void> {
  currentFile = ref;
  showCurrentFile();
  const entry: RecentFile = { handle: ref.handle, name: ref.handle.name, flowName: currentFlowNameInput(), at: Date.now() };
  void (async () => {
    recentFiles = await addRecent(recentFiles, entry);
    renderRecentFiles();
    if (!(await storeRecents(recentFiles))) logLine("[recent files] this browser didn't save the recent list; it lasts until the page reloads", "");
  })().catch((err: unknown) => logLine(`[recent files] couldn't update the list: ${err instanceof Error ? err.message : String(err)}`, "err"));
}

function renderRecentFiles(): void {
  const list = el("fileMenuList");
  for (const old of Array.from(list.querySelectorAll(".recent-item"))) old.remove();
  const clear = el<HTMLButtonElement>("btnClearRecent");
  const supported = !__DEMO__ && supportsFileHandles();
  el("recentSep").hidden = !supported;
  el("recentHeading").hidden = !supported;
  el("recentHeading").textContent = recentFiles.length > 0 ? "Open recent" : "No recent files";
  clear.hidden = !supported || recentFiles.length === 0;
  if (!supported) return;
  for (const r of recentFiles) {
    const b = document.createElement("button");
    b.className = "recent-item";
    b.setAttribute("role", "menuitem");
    b.title = `${r.flowName}, last opened or saved ${new Date(r.at).toLocaleString()}`;
    const name = document.createElement("span");
    name.textContent = r.name;
    b.append(name);
    if (r.flowName && r.flowName !== DEFAULT_FLOW_NAME) {
      const flow = document.createElement("span");
      flow.className = "recent-flow";
      flow.textContent = r.flowName;
      b.append(flow);
    }
    b.addEventListener("click", () => void openRecentFile(r));
    list.insertBefore(b, clear);
  }
}

/** One console line for a file operation that failed, naming the file and what to do. */
function fileErrorText(err: unknown, fileName: string | null): string {
  const where = fileName ?? "the file";
  if (err instanceof FilePermissionError) return `${err.message}. Allow it when the browser asks, or use Save As.`;
  if (err instanceof FlowFileError) return `invalid flow file: ${err.message}`;
  if (err instanceof Error && err.name === "NotFoundError") return `${where} has moved or been deleted. Use Save As.`;
  if (err instanceof Error && err.name === "NotAllowedError") return `no permission to use ${where}. Allow it when the browser asks, or use Save As.`;
  return err instanceof Error ? err.message : String(err);
}

async function saveFlowAs(): Promise<void> {
  try {
    const result = await saveFlowFileAs(currentFlowText(), suggestedFileName(), { picker: !__DEMO__ });
    if (result === null) return; // cancelled
    if (result === "downloaded") {
      logLine("[flow saved -- downloaded]", "ok");
      return;
    }
    await rememberFile(result);
    logLine(`[flow saved to ${result.handle.name}]`, "ok");
  } catch (err) {
    logLine(`[save failed] ${fileErrorText(err, null)}`, "err");
  }
}

async function saveFlow(): Promise<void> {
  if (!currentFile) return saveFlowAs();
  const file = currentFile;
  try {
    // Something else (a git checkout, another editor) changed the file since we last read or wrote it.
    const onDisk = await currentLastModified(file.handle);
    if (onDisk !== null && onDisk !== file.lastModified && !window.confirm(`${file.handle.name} has changed on disk since you opened or last saved it. Overwrite it?`)) {
      logLine(`[save cancelled] ${file.handle.name} was left as it is on disk. Use Save As to keep both.`, "");
      return;
    }
    await rememberFile(await writeFlowFile(file.handle, currentFlowText()));
    logLine(`[flow saved to ${file.handle.name}]`, "ok");
  } catch (err) {
    logLine(`[save failed] ${fileErrorText(err, file.handle.name)}`, "err");
  }
}

/** Loads a flow file's text onto the canvas; `ref` (when the browser gave a handle) becomes the flow's file. `from`
 * says where a flow with no file came from, for messages about its nodes. */
async function loadFlowText(text: string, ref: FlowFileRef | null, from = ""): Promise<void> {
  const file = parseFlowFile(text); // before touching the canvas, so an invalid file changes nothing
  await applyFlowFile(file, from);
  // Mirrors the file's own saved name into the input -- shows "" (the
  // placeholder) rather than literally re-typing DEFAULT_FLOW_NAME for
  // an older file that never had one, same reasoning clear-canvas's own
  // reset uses.
  el<HTMLInputElement>("flowNameInput").value = file.flowName === DEFAULT_FLOW_NAME ? "" : file.flowName;
  currentFile = null;
  if (ref) await rememberFile(ref);
  else showCurrentFile();
  logLine(`[flow loaded -- ${file.nodes.length} node(s)${ref ? ` from ${ref.handle.name}` : ""}]`, "ok");
  void refreshPreview();
}

async function openFlow(): Promise<void> {
  try {
    const opened = await openFlowFileFromDisk({ picker: !__DEMO__ });
    if (opened === null) return; // user cancelled the picker
    await loadFlowText(opened.text, opened.ref);
  } catch (err) {
    logLine(`[load failed] ${fileErrorText(err, null)}`, "err");
  }
}

async function openRecentFile(r: RecentFile): Promise<void> {
  try {
    const { text, ref } = await readFlowFile(r.handle);
    await loadFlowText(text, ref);
  } catch (err) {
    if (err instanceof Error && (err.name === "NotFoundError" || err.name === "StaleHandleError")) {
      recentFiles = await removeRecent(recentFiles, r.handle);
      await storeRecents(recentFiles);
      renderRecentFiles();
      const why = err.name === "NotFoundError" ? "has moved or been deleted" : "can't be opened from the list any more (the browser stopped answering for it)";
      logLine(`[load failed] ${r.name} ${why}, so it's off the recent list. Use Open… to find it.`, "err");
      return;
    }
    logLine(`[load failed] ${fileErrorText(err, r.name)}`, "err");
  }
}

/** File → Examples: each installed add-on's example flows under its name. */
function renderExamples(addOns: readonly LoadedAddOn[]): void {
  const withExamples = addOns.filter((a) => a.examples.length > 0);
  const button = el<HTMLButtonElement>("btnExamples");
  const list = el("addOnExamples");
  button.hidden = withExamples.length === 0;
  if (button.hidden) {
    list.hidden = true;
    button.setAttribute("aria-expanded", "false");
  }
  list.replaceChildren();
  for (const addOn of withExamples) {
    const heading = document.createElement("div");
    heading.className = "menu-row";
    heading.textContent = addOn.name;
    heading.title = addOn.label;
    list.append(heading);
    for (const name of addOn.examples) {
      const item = document.createElement("button");
      item.setAttribute("role", "menuitem");
      item.textContent = name;
      item.addEventListener("click", () => void openExample(addOn, name));
      list.append(item);
    }
  }
}

/** Opens a copy: the flow has no file, so Save asks for one and the add-on's own is never written. */
async function openExample(addOn: LoadedAddOn, name: string): Promise<void> {
  const from = `example ${name} from ${addOn.label}`;
  try {
    await loadFlowText(await readExample(currentBackendWsUrl(), addOn, name), null, from);
    await reteHandle.fitView();
  } catch (err) {
    logLine(`[load failed] ${from}: ${err instanceof Error ? err.message : String(err)}`, "err");
  }
}

el("btnSaveFlow").addEventListener("click", () => void saveFlow());
el("btnSaveFlowAs").addEventListener("click", () => void saveFlowAs());
el("btnOpenFlow").addEventListener("click", () => void openFlow());
el("btnClearRecent").addEventListener("click", async () => {
  recentFiles = [];
  await storeRecents(recentFiles);
  renderRecentFiles();
});

// ⌘S / Ctrl-S saves, with Shift saves as, ⌘O / Ctrl-O opens -- even from a text field, as in any editor
// (a property typed into a field is already in the flow: the panel writes on every keystroke).
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform);
for (const k of Array.from(document.querySelectorAll<HTMLElement>(".menu-key"))) {
  const key = k.dataset.key ?? "";
  k.textContent = IS_MAC ? `${k.dataset.shift ? "⇧" : ""}⌘${key}` : `Ctrl+${k.dataset.shift ? "Shift+" : ""}${key}`;
}
document.addEventListener("keydown", (e) => {
  if (!(IS_MAC ? e.metaKey : e.ctrlKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === "s") {
    e.preventDefault();
    void (e.shiftKey ? saveFlowAs() : saveFlow());
  } else if (key === "o" && !e.shiftKey) {
    e.preventDefault();
    void openFlow();
  }
});

showCurrentFile();
renderRecentFiles();
if (!__DEMO__) {
  void loadRecents().then((list) => {
    recentFiles = list;
    renderRecentFiles();
  });
}

// ---------------------------------------------------------------------
// Console
// ---------------------------------------------------------------------
const consoleEl = el("console");
// `nodeId` (added 2026-09-04, phase 2 of decisions.md's "Stable node IDs"
// entry -- the actual console click-to-navigate ask this whole change
// started from): when a log line names a real node, the message span
// becomes clickable, wired to locateNode() below. Every call site below
// that knows a node id passes it through; every other call (most of
// them) simply omits it and gets the old plain, unclickable line.
// Console level (console-filter.ts): Normal by default, remembered per browser.
let consoleLevelChoice: ConsoleLevel = "normal";
try {
  consoleLevelChoice = savedConsoleLevel(localStorage.getItem("thingstudio.consoleLevel"), localStorage.getItem("thingstudio.consoleVerbose"));
} catch {
  // storage unavailable -- normal
}

function logLine(text: string, cls?: "ok" | "err" | "", nodeId?: string): void {
  const row = document.createElement("div");
  const level = consoleLevel(text, cls);
  row.dataset.level = level;
  row.hidden = !shownAt(level, consoleLevelChoice);
  const now = new Date();
  const ts = now.toLocaleTimeString(undefined, { hour12: false }) + "." + String(now.getMilliseconds()).padStart(3, "0");
  row.innerHTML = `<span class="t">[${ts}] </span><span class="${cls ?? ""}"></span>`;
  const msgSpan = row.querySelector("span:last-child")!;
  msgSpan.textContent = text;
  if (nodeId !== undefined) {
    msgSpan.classList.add("node-link");
    msgSpan.setAttribute("title", "click to locate this node on the canvas");
    msgSpan.addEventListener("click", () => locateNode(nodeId));
  }
  // Follow new lines only while the reader is at the bottom: scrolled up to read or copy, the console holds still
  // (2026-11-04: a busy BLE scan flow left unplugging the board as the only way to stop it scrolling).
  const following = consoleEl.scrollHeight - consoleEl.scrollTop - consoleEl.clientHeight < 24;
  consoleEl.appendChild(row);
  if (following) consoleEl.scrollTop = consoleEl.scrollHeight;
}

/** The public docs site, which the demo links to: it has no backend serving a local copy. */
const PUBLIC_DOCS_URL = "https://docs.thingstudio.net/";

/** URL of a docs page on the backend's locally served copy (docs_site.py) -- works offline. Falls
 * back to the site root on a malformed backend URL rather than throwing out of an error path. */
function docUrl(doc: DocLink): string {
  if (__DEMO__) return `${PUBLIC_DOCS_URL}${doc.path}`;
  let base: string;
  try {
    base = backendHttpBaseUrl(currentBackendWsUrl());
  } catch {
    base = backendHttpBaseUrl(DEFAULT_BACKEND_WS_URL);
  }
  return localDocUrl(base, doc);
}

/** logLine() for board-diagnosis.ts advice: the text, then a clickable link to the docs page it
 * refers to, opened in a new tab. */
/** A first-ten-minutes failure (connect, no reply, Install runtime): the console line stays, and a dismissable
 * dialog says it where the console's other chatter can't bury it (decisions/first-ten-minutes-boards.md,
 * 2026-12-08). Same dialog on both transports. The raw error stays in the console only. */
function showFailure(title: string, advice: Advice): void {
  const dialog = el<HTMLDialogElement>("failDialog");
  el("failDialogTitle").textContent = title;
  el("failDialogText").textContent = advice.text;
  const docLine = el("failDialogDoc");
  docLine.hidden = !advice.doc;
  if (advice.doc) {
    const a = document.createElement("a");
    a.href = docUrl(advice.doc);
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = advice.doc.label;
    docLine.replaceChildren("Help: ", a);
  }
  if (!dialog.open) dialog.showModal();
}

function logAdvice(prefix: string, advice: Advice, cls: "ok" | "err" | ""): void {
  logLine(`${prefix} ${advice.text}${advice.raw ? ` (${advice.raw})` : ""}`, cls);
  if (!advice.doc) return;
  const msgSpan = consoleEl.lastElementChild?.querySelector("span:last-child");
  if (!msgSpan) return;
  const a = document.createElement("a");
  a.href = docUrl(advice.doc);
  a.target = "_blank";
  a.rel = "noopener";
  a.textContent = advice.doc.label;
  msgSpan.append(" Help: ", a);
}

/**
 * Console click-to-navigate (phase 2, 2026-09-04 -- Mike's original ask:
 * "make messages clickable and highlight/focus on the transmitting
 * node"). Selects the node (drives PropertyPanel.vue the same way
 * clicking it directly on the canvas does, editor-setup.ts's own
 * `nodepicked` pipe) and pans/zooms it into view (editor-setup.ts's new
 * `focusNode()`, scoped AreaExtensions.zoomAt()) -- deliberately does NOT
 * also force the red `highlighted` flag on: that's reserved for a real
 * NODE_ERROR/compile error (highlightNode() above), and reusing it here
 * would make an ordinary DEBUG-line click look like an error report.
 * Same untrusted-input handling as highlightNode(): an id that doesn't
 * resolve to a live node (removed since, or from a different flow) is
 * reported, not thrown.
 */
function locateNode(nodeId: string): void {
  const node = reteEditor.getNode(nodeId) as AnyThingstudioNode | undefined;
  if (!node) {
    logLine(`[locate: node ${nodeId} not found on the canvas -- removed since, or from a different flow]`, "err");
    return;
  }
  // Multiple panes (2026-09-13): the console can report a node from ANY
  // pane -- the device runs the whole compiled flow, not just whichever
  // pane happens to be open (panes-store.ts's own header) -- so a click
  // has to switch panes first when the node isn't in the one currently
  // showing, or it'd try to focus a node the user can't see yet
  // (ThingstudioNode.vue's `visibility:hidden`) without ever revealing it.
  // setActivePane() itself no-ops if this is already the active pane, so
  // no separate "did it change" check is needed here.
  setActivePane(paneOfNode(nodeId));
  // nextTick before select/focus, not strictly required by the geometry
  // itself -- ThingstudioNode.vue hides a node with `visibility:hidden`,
  // which (unlike `display:none`) keeps normal, correct measurements at
  // all times regardless of paint state, so focusNode()'s
  // AreaExtensions.zoomAt() would read valid numbers either way. Kept
  // anyway as a small safety margin between the pane-switch's reactive
  // update and reading anything DOM-derived, at effectively zero cost
  // (one microtask; a no-op setActivePane() call still resolves on the
  // very next microtask same as a real one).
  void nextTick().then(() => {
    // selectNode() drives both the property panel (selectedNode) and
    // Rete's own visual "selected" highlight (editor-setup.ts's new
    // selectNode(), 2026-09-04 fix -- a plain `selectedNode.value = node`
    // here opened the property panel but never touched the canvas's own
    // node.selected flag, so the node itself never visually highlighted;
    // Mike caught this on the first real click-through).
    void reteHandle.selectNode(node);
    void reteHandle.focusNode(node);
  });
}
el("btnClear").addEventListener("click", () => (consoleEl.innerHTML = ""));

// ---------------------------------------------------------------------
// mpy-cross WASM (vendored -- see editor/public/vendor/mpy-cross, copied
// byte-for-byte from mpy-cross-wasm/, hashes verified at copy time).
//
// NOT imported from this source file -- a first attempt at a dynamic
// `import()` of the public-dir URL hit Vite's own guard against exactly
// that ("This file is in /public ... should not be imported from source
// code. It can only be referenced via HTML tags."). So instead,
// index.html loads a tiny bridge script
// (public/vendor/mpy-cross/load.mjs) via a real HTML `<script
// type="module">` tag -- outside Vite's module graph entirely, the same
// unbundled way pocs/poc-d/app.js loaded this exact file -- which
// imports the real mpy-cross.mjs and publishes its factory on
// `window.__thingstudioCreateMpyCross`. This file just waits for that
// global to show up.
// ---------------------------------------------------------------------
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let MpyModule: any = null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type CreateMpyCross = (opts: { print: (t: string) => void; printErr: (t: string) => void }) => Promise<any>;

async function waitForMpyCrossFactory(timeoutMs: number): Promise<CreateMpyCross> {
  const w = window as unknown as { __thingstudioCreateMpyCross?: CreateMpyCross };
  const deadline = Date.now() + timeoutMs;
  while (!w.__thingstudioCreateMpyCross) {
    if (Date.now() > deadline) {
      throw new Error("mpy-cross loader (public/vendor/mpy-cross/load.mjs) never populated window.__thingstudioCreateMpyCross -- check the browser console for a script-load error");
    }
    await new Promise((r) => setTimeout(r, 20));
  }
  return w.__thingstudioCreateMpyCross;
}

// Captured alongside the printErr logging below so a failed compile can be
// parsed for a "line N" attribution (see highlightNodeFromMpyError) without
// re-running mpy-cross or scraping the console DOM -- reset per compile
// attempt in compileToMpy, read back in the Deploy handler's catch block.
let mpyStderrLines: string[] = [];

// mpy-cross's native-code emitter (what actually compiles a
// `@micropython.viper`/`@micropython.native`-decorated function to real
// machine code, as opposed to portable bytecode) needs an explicit
// `-march=<arch>` target -- omitted entirely until 2026-09-18, then
// hardcoded to one global "xtensawin" constant, then made board-aware
// 2026-09-22 (MVP item 3, mvp-kickoff-brief.md): the single-constant
// version was itself wrong for ESP32-C3 (a RISC-V core, not Xtensa,
// despite the family name) and had no way to target RP2040/RP2350 at
// all. See native-arch.ts's own header for the full reasoning, the real
// arch list read out of the vendored mpy-cross.wasm, and which mappings
// are confirmed vs. a best-effort guess pending real-hardware
// verification. inferNativeArch() there is this function's replacement;
// currentNativeArch() below adds the manual-override layer on top of it.

const mpyReadyPromise: Promise<void> = (async () => {
  const createMpyCross = await waitForMpyCrossFactory(10000);
  MpyModule = await createMpyCross({
    print: (t: string) => logLine("[mpy-cross] " + t, ""),
    printErr: (t: string) => {
      mpyStderrLines.push(t);
      logLine("[mpy-cross] " + t, "err");
    },
  });
  logLine("[mpy-cross WASM ready]", "ok");
})().catch((err) => {
  logLine(`[mpy-cross load error] ${err instanceof Error ? err.message : String(err)}`, "err");
});

/** `march` null: plain bytecode with no -march, loadable on any chip (used for the runtime's own files,
 * which have no native code -- precompileRuntime()). */
function compileToMpy(source: string, march: string | null): Uint8Array {
  if (!MpyModule) throw new Error("mpy-cross not ready yet");
  mpyStderrLines = [];
  MpyModule.FS.writeFile("/in.py", source);
  try {
    MpyModule.FS.unlink("/out.mpy");
  } catch {
    // no previous output to remove -- fine
  }
  const exitCode = MpyModule.callMain([...(march ? ["-march=" + march] : []), "-o", "/out.mpy", "/in.py"]);
  if (exitCode !== 0) {
    throw new Error(`mpy-cross exited ${exitCode} (see console log above for stderr)`);
  }
  return MpyModule.FS.readFile("/out.mpy") as Uint8Array;
}

// ---------------------------------------------------------------------
// Compile (source preview -- runs the real compiler, no device needed)
// ---------------------------------------------------------------------
// Base registry, built once -- every compile merges the loaded custom
// node definitions (rete/custom-nodes-store.ts) on top of this fresh
// (custom-node.ts's mergeCustomNodeRegistry(), see currentSource() below),
// since which custom types are loaded can change mid-session. Renamed
// from the old bare `registry` (docs/working-notes/custom-node-
// authoring-scoping.md, 2026-08-20) so it's unambiguous this is the
// built-in-only base, not the registry actually passed to compile().
const builtInRegistry = buildRegistry();

// Package compile hooks run in a browser Worker (compile-hook/runner.ts); the worker is created lazily on
// the first hooked package, so flows without one never load the interpreter. A hook that exceeds its
// wall-clock budget has its worker terminated and replaced.
const compileHookWasmUrl = new URL("vendor/micropython-wasi/micropython-wasi.wasm", document.baseURI).href;
const compileHookRunner = createWorkerHookRunner({ createWorker: browserHookWorkerFactory(), wasmUrl: compileHookWasmUrl });

// Node-ID line ranges from the most recent successful compile -- stashed
// here rather than threaded through refreshPreview()'s return value so the
// Deploy handler's mpy-cross error path (which runs after Deploy's own
// re-compile, see currentSource()'s call sites) can look a line number up
// without re-plumbing it through another layer.
let lastNodeLineRanges: NodeLineRange[] = [];

// wifi_provision.py's own boot-time marker (wifi-provisioning-captive-portal.md, 2026-09-14) --
// stashed here the same way lastNodeLineRanges is just above (not threaded through
// refreshPreview()'s own return value), computed once per compile and read back by the Deploy
// handler's transport.send({type: "DEPLOY", ...}) call further down this file. null for every flow
// that doesn't reference an "unmanaged" WiFi config -- see computeWifiProvisionMarker's own doc
// comment (wifi-status.ts) for why this is computed here, alongside compile(), rather than inside
// compile.ts itself.
let lastWifiProvision: { selfProvision: boolean; allowReprovision: boolean } | null = null;

// Non-fatal pin warnings from the most recent successful compile (definitions/pin-check.ts) --
// stashed the same way as lastNodeLineRanges, shown in the preview and logged on Deploy.
let lastCompileWarnings: string[] = [];

// The flow's GUI layouts (gui/screens.ts), carried from load to save and into every compile. Until the GUI
// view exists (phase 6 of gui-layout-widget-system-scoping.md) they're edited in the flow file itself.
setGuiNodeLister(() =>
  reteEditor.getNodes().flatMap((n) => {
    const t = (n as unknown as { nodeType?: string }).nodeType ?? "";
    if (!t.startsWith("thingstudio/gui_")) return [];
    const pr = (n as unknown as { properties?: { name?: unknown; label?: unknown } }).properties;
    const name = typeof pr?.label === "string" && pr.label.trim() ? pr.label : pr?.name;
    return [{ id: n.id, type: t, name: typeof name === "string" && name.trim() ? name.trim() : `${t.replace("thingstudio/", "")} ${n.id.slice(0, 6)}` }];
  }),
);

async function currentSource(): Promise<string> {
  // LoRa radios take their channel and, set to the board's own radio, the board's pins (lora-shared.ts).
  const graphData = resolveLoraConfigs({ ...toGraphData(reteEditor, [...configsStore.value.values()]), screens: screensStore.value }, activeTarget.value);
  // mergeCustomNodeRegistry throws (CustomNodeDescriptorError) if two
  // loaded custom packages collide on the same type id -- allowed to
  // propagate out to refreshPreview()'s existing catch below, which
  // already turns any thrown Error from this function into a visible
  // "COMPILE ERROR: ..." in the source preview panel; no special-casing
  // needed here for that to be comprehensible.
  const registry = mergeCustomNodeRegistry(builtInRegistry, listCustomNodeDefinitions());
  // A node whose type isn't loaded (its package failed, or went away on a reload): say why, naming the
  // file, rather than compile.ts's bare "unknown node type".
  for (const n of graphData.nodes) {
    if (!registry.has(n.type)) throw new Error(`${missingNodeTypeMessage(n.type)} (node ${n.id})`);
  }
  const hooks = await runCompileHooks(graphData, registry, compileHookRunner, {
    target: activeTarget.value,
    redactConfig: (c) => visibleConfigProperties(c.type, c.properties),
  });
  const { source, nodeLineRanges, warnings } = compile(graphData, registry, {
    target: activeTarget.value,
    hookResults: hooks.results,
    hookWarnings: hooks.warnings,
  });
  lastNodeLineRanges = nodeLineRanges;
  lastCompileWarnings = warnings;
  lastWifiProvision = computeWifiProvisionMarker(graphData);
  return source;
}

type PreviewResult = { source: string } | { error: string };

// Compiles run one at a time, and only the newest queued preview runs (reviews 2026-10-19 findings 7/8). Deploy
// uses now(), which waits its turn but is never coalesced away.
const previewQueue = createPreviewQueue<PreviewResult>(() => refreshPreviewImpl());

function refreshPreview(): Promise<PreviewResult> {
  return previewQueue.latest();
}

/** Deploy's compile: serialised with previews, never coalesced away. */
function refreshPreviewNow(): Promise<PreviewResult> {
  return previewQueue.now();
}

async function refreshPreviewImpl(): Promise<PreviewResult> {
  try {
    const source = await currentSource();
    // Warnings go after the source, as comments, so line numbers in the preview still match
    // the compiled source's own.
    el("source-preview").textContent =
      lastCompileWarnings.length === 0 ? source : `${source}\n\n${lastCompileWarnings.map((w) => `# WARNING: ${w}`).join("\n")}\n`;
    return { source };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    el("source-preview").textContent = "COMPILE ERROR: " + message;
    return { error: message };
  }
}

// ---------------------------------------------------------------------
// Error node attribution -- two distinct error sources, both flagging the
// same way (the node goes red on the canvas):
//
//  1. Compile-time: mpy-cross's SyntaxError only carries a raw line number
//     in the generated source; map it back to whichever node's generated
//     function that line falls inside via lastNodeLineRanges (computed by
//     compile.ts from the exact same text it emits, not re-derived here).
//     Only meaningful for function-node syntax errors in practice -- every
//     other node type's generated body is fixed, known-good text.
//  2. Runtime: a real §13 NODE_ERROR from the device (design doc §5's
//     fault isolation) -- this one's easier, the device already tells us
//     the exact node ID directly, no line-number math needed at all. The
//     msg22/NameError case that motivated adding this: syntactically
//     valid Python, so mpy-cross never rejects it -- it only fails once
//     actually executed on-device, which is exactly case 2, not case 1.
//     A custom node's own NameError (e.g. its `.node.py` doesn't actually
//     define `run`/`emit`, custom-node.ts's own header) is exactly this
//     case too -- syntactically valid Python, fails only once imported.
//
// Both cases' own logic is unchanged from the Litegraph version (Phase 3
// item 12) -- only the mechanism that turns a node red changed, from
// node.color/node.bgcolor mutation + canvas.setDirty(true, true) to
// reactive component state (nodes.ts's `highlighted` field, mutated here
// and pushed to the DOM via area.update("node", id) since Rete nodes
// aren't Vue-reactive on their own).
// ---------------------------------------------------------------------
function clearNodeHighlights(): void {
  for (const node of reteEditor.getNodes() as AnyThingstudioNode[]) {
    if (node.highlighted) {
      node.highlighted = false;
      void reteArea.update("node", node.id);
    }
  }
}

// Clears every node's status back to "never heard from" (nodes.ts's own
// comment on `status`'s null default) -- Mike's "clear all statuses on
// every redeploy" design call. A stale "connected" left over from the
// previous flow would otherwise keep showing on a node that the new flow
// doesn't even wire up to WiFi/MQTT the same way, or that isn't even the
// same node any more (edited between deploys but reusing an id) -- same
// staleness risk clearNodeHighlights() above already exists to avoid, one
// state field over.
function clearNodeStatuses(): void {
  for (const node of reteEditor.getNodes() as AnyThingstudioNode[]) {
    if (node.status !== null || node.statusText !== null) {
      node.status = null;
      node.statusText = null;
      void reteArea.update("node", node.id);
    }
  }
}

function highlightNode(nodeId: string): AnyThingstudioNode | null {
  // nodeId IS the Rete node's own id now (decisions.md's "Stable node
  // IDs" entry, 2026-09-04) -- no lookup table needed, and no more "which
  // compile's mapping is this from" staleness risk the old per-compile
  // remap carried (an edit made after a deploy but before a device
  // response arrived could previously point this at the wrong live
  // node). Still returns null rather than throwing for an unknown id (a
  // since-removed node, or the device reporting an id from a flow that's
  // since been edited) -- untrusted input either way, not a reason to
  // crash the console (CLAUDE.md's fault-handling priority).
  const node = reteEditor.getNode(nodeId) as AnyThingstudioNode | undefined;
  if (!node) return null;
  node.highlighted = true;
  void reteArea.update("node", node.id);
  return node;
}

function highlightNodeFromMpyError(stderrText: string): void {
  const match = stderrText.match(/line (\d+)/);
  if (!match) return; // not every mpy-cross failure names a line (e.g. a generic exit code) -- nothing to attribute
  const lineNo = Number(match[1]);
  const range = lastNodeLineRanges.find((r) => lineNo >= r.startLine && lineNo <= r.endLine);
  if (!range) return; // line falls outside any single node's function (compiler scaffolding) -- can't attribute more precisely than "somewhere in the flow"
  const node = highlightNode(range.nodeId);
  if (!node) return;
  // node.nodeType (nodes.ts) rather than node.kind here -- kind is just
  // "custom" for every loaded custom node type, nodeType is the real,
  // specific type id regardless of first-party or custom (docs/working-
  // notes/custom-node-authoring-scoping.md, 2026-08-20).
  logLine(`[compile error attributed to node ${range.nodeId} (${node.nodeType}), source line ${lineNo}]`, "err", range.nodeId);
}

function highlightNodeFromNodeError(nodeId: string): void {
  // §13's NODE_ERROR.nodeId is a string on the wire (messages.ts's own
  // "verbose over terse" convention) and now IS the compiler-facing node
  // id directly (decisions.md's "Stable node IDs" entry, 2026-09-04) --
  // no numeric coercion needed any more. Still untrusted input either way
  // (CLAUDE.md's fault-handling priority): highlightNode() itself returns
  // null rather than throwing for an id that doesn't resolve to a real
  // node, so a garbled/unknown id from the device is silently dropped
  // here, not trusted blindly.
  const node = highlightNode(nodeId);
  if (!node) return;
  logLine(`[runtime error attributed to node ${nodeId} (${node.nodeType})]`, "err", nodeId);
}

// NODE_STATUS handler (connection-status-indicator feature,
// outstanding-items/node-status-indicators.md) -- deliberately NOT
// built on highlightNode(): that function's whole contract is "flag this
// node red," which a routine status push (most commonly "still
// connected," wifi_status's own emit-on-change design already limits
// these to real state transitions, not a poll-rate flood) has no
// business doing. Same untrusted-input handling as every other §13
// nodeId-bearing message, though: reteEditor.getNode() returns undefined
// for an id that doesn't resolve (a since-removed node, or a stale id
// from a flow the editor has since redeployed over), silently dropped
// here rather than crashing the console.
function handleNodeStatus(nodeId: string, state: NodeStatusMessage["state"], text: string | undefined): void {
  const node = reteEditor.getNode(nodeId) as AnyThingstudioNode | undefined;
  if (!node) return;
  node.status = state;
  node.statusText = text ?? null;
  void reteArea.update("node", node.id);
}

// Rete's editor.addPipe sees every graph mutation (nodes/connections
// added, removed, or cleared) -- replaces the 1s poll this section used to
// need for Litegraph, whose own "no reliable 'graph changed' callback"
// gap (this file's previous header comment) doesn't exist here. Property-
// only edits (PropertyPanel.vue's v-model bindings) don't go through an
// editor pipe at all -- they mutate `node.properties` directly, the same
// off-Vue-reactivity mutation store.ts's `propertyVersion` bump exists to
// signal -- so this also re-runs on every propertyVersion bump, which
// PropertyPanel.vue's `touch()` already fires on every field edit. Between
// the two, every user action that could change the compiled source
// triggers a refresh; as before, Deploy always re-compiles from the live
// graph right before sending regardless of when this last ran, so nothing
// here is ever the source of truth for what gets deployed.
// Deploy-button "clean" state (Mike's ask, 2026-09-09): the Compile ->
// Deploy button should stay disabled right after a successful deploy --
// signals "what's running on the device already matches what's open" --
// and re-enable the moment the flow actually changes again, rather than
// (the old behavior) re-enabling unconditionally the instant the deploy
// attempt finishes, success or not. Piggybacks on the exact same two
// change-signals refreshPreview() already listens to below (this file's
// own comment there: "every user action that could change the compiled
// source" triggers one of these) -- anything that marks the preview
// stale marks the deploy button re-deployable too, so there's no second,
// independently-maintained notion of "did the flow change" to drift out
// of sync with the first. Starts false (nothing deployed yet this
// session, and setConnectedUi resets it on every fresh connect too --
// see that function) so Deploy is always available the moment you can
// reach a device.
let deployedClean = false;
/** True between "Stop flow & open prompt" and "Restart Thingstudio" (or a disconnect) -- see the
 * command-box section at the end of this file. Declared up here because updateDeployButtonEnabled()
 * reads it and can run during startup. */
let boardAtPrompt = false;
// Set from Tools → Restart/Reset until the board's boot HELLO arrives (2026-10-07, CYD): a Deploy sent
// while the board was still booting got lost, and the boot HELLO was then misread as a crash mid-deploy.
let boardRestarting = false;
// HELLO_REQUESTs sent and not yet answered. A HELLO that may be such a reply isn't taken as a restart.
let helloRequestsPending = 0;
// A HELLO_REQUEST sent only for its figures -- the deploy path learning the board's libraries, or the Board
// memory panel's Refresh: its HELLO updates state (and the panel) silently.
let quietHelloPending = 0;
let quietHelloSource: "connect" | "refresh" = "connect";
// True from a Deploy click until it settles: the memory panel's Refresh waits, so its HELLO_REQUEST can't land
// in the middle of a transfer.
let deployRunning = false;

function updateDeployButtonEnabled(): void {
  el<HTMLButtonElement>("btnDeploy").disabled = !transport.isConnected || deployedClean || boardAtPrompt || boardRestarting;
}

reteEditor.addPipe((context) => {
  if (context.type === "nodecreated" || context.type === "noderemoved" || context.type === "connectioncreated" || context.type === "connectionremoved" || context.type === "cleared") {
    deployedClean = false;
    updateDeployButtonEnabled();
    void refreshPreview();
  }
  return context;
});
watch(propertyVersion, () => {
  deployedClean = false;
  updateDeployButtonEnabled();
  void refreshPreview();
});
// A config changed (picked, created, or its credential swapped): fetch any newly chosen credential's
// values, then recompile the preview. updateConfig() bumps configsVersion again, but the second pass
// finds nothing changed, so this settles.
watch(configsVersion, async () => {
  await resolveConfigCredentials(true);
  deployedClean = false;
  updateDeployButtonEnabled();
  void refreshPreview();
});
void refreshPreview();

// ---------------------------------------------------------------------
// WebSerial connect / deploy -- real §13 protocol via transport.ts, no
// hand-rolled framing here (that's exactly what transport.ts exists to
// own). HELLO/version-gate check (version.ts) wired in below.
//
// Real constraint this wiring has to live with, not a hypothetical:
// device-runtime/src/listener.py sends HELLO exactly once, from a task
// spawned in main() at listener *boot* -- there's no periodic resend and
// nothing re-triggers it on a new client connection, because opening a
// WebSerial port is silent to the device (no DTR-style reset the way
// esptool's own best-effort reset trick, already used elsewhere in this
// app, exploits when it works at all). So a device that was already
// running before Connect was clicked -- the normal case, since a
// deployed flow persists across power cycles per §5 -- has no fresh
// HELLO for this connection to see; only a physical reset (the console
// already hints at this today) produces one. Blocking Deploy outright
// whenever no HELLO has arrived would make Deploy unusable in that
// ordinary case, so the gate is soft on absence and hard on mismatch:
// no HELLO yet -> allow Deploy with a visible "unverified" warning, a
// real HELLO reporting an incompatible major version -> block, per §5's
// "a version-checked editor refusing to send a DEPLOY the device can't
// parse prevents this specific trigger before it starts." Fixing the
// underlying gap for real (an explicit HELLO_REQUEST the editor can send
// on connect instead of waiting on a maybe-reset) is a device-runtime
// protocol change, out of scope here -- flagged, not silently worked
// around forever.
// ---------------------------------------------------------------------
let waiters: {
  match: (m: Message) => boolean;
  resolve: (m: Message) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}[] = [];

function waitForMessage(match: (m: Message) => boolean, timeoutMs: number): Promise<Message> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiters = waiters.filter((w) => w.timer !== timer);
      reject(new Error("timeout waiting for device response"));
    }, timeoutMs);
    waiters.push({ match, resolve, reject, timer });
  });
}

/** Fails every pending wait at once (2026-10-07): after a disconnect nothing will answer them, and a
 * wait left running reported a stale "didn't confirm" timeout in the middle of the next deploy. */
function cancelAllWaits(reason: string): void {
  const pending = waiters;
  waiters = [];
  for (const w of pending) {
    clearTimeout(w.timer);
    w.reject(new Error(reason));
  }
}

// The runtime version this editor's compiler/codegen currently targets
// (version.ts's `editorTarget`). Has to be mirrored by hand against
// device-runtime/src/listener.py's `_RUNTIME_VERSION` -- no shared
// config file between the two projects/languages, same "has to be
// mirrored, flagged rather than silently duplicated" reasoning
// messages.ts's own header already applies to the MessageType table.
// Bumped 2026-09-10 (major: 0 -> 1): wifi-status.ts's/mqtt-shared.ts's
// codegen now calls runtime.report_status (NODE_STATUS,
// outstanding-items/node-status-indicators.md) -- a function that
// doesn't exist on any pre-2026-09-10 device-runtime/src/listener.py.
// decideDeploy() only blocks on a major mismatch (CLAUDE.md's version-
// bump-discipline rule), so this is the level that actually stops an
// unsafe DEPLOY rather than letting it crash on the device.
// 2.0.0 (2026-09-23): EXEC, STOP_TO_PROMPT, safe mode. Must match listener.py's _RUNTIME_VERSION.
const EDITOR_TARGET_VERSION: ProtocolVersion = { major: 16, minor: 0, patch: 0 }; // 16.0.0 2026-11-29: the Home Assistant nodes are built in and ts_ha is a flow dependency, matching runtime 16.0.0 (codegen-visible, so major). 15.3.0 2026-11-29: HELLO and DEPLOY_ACK carry largestRamBlockBytes (shown in the Board memory panel), matching runtime 15.3.0. Minor: an optional field, no codegen change. 15.2.1 2026-11-29: the runtime drops the old flow module before its deploy-time gc.collect(), matching runtime 15.2.1. Patch: no codegen change. 15.2.0 2026-11-25: HELLO's optional chipId (the board's factory id), matching runtime 15.2.0. Minor: no codegen change. 15.1.0 2026-11-09: the runtime leaves GPIO 10 alone unless the HIL rig marks the board (Discussions #19). Minor: no codegen change. 15.0.0 2026-11-03: flow libraries may be packages (board file names in folders, aioble/core.mpy), matching runtime 15.0.0; a 14.x board would refuse them as BadName mid-deploy. 14.1.0 2026-10-25: installing the runtime on a custom image (recognised by its frozen inventory module, deps_frozen) writes only /main.py -- pushing the core over the frozen copy would undo the image's memory saving; /main.py is now the same boot script for every install. Minor: no codegen change. 14.0.1 2026-10-24: the chip badge fix (library-only; no codegen change). 14.0.0 2026-10-24: GUI widget styles add arguments to the generated tsgui_* calls (chip, segments, switch/filled, caption, pill dot), so a styled flow needs the matching GUI libraries: codegen-visible -> major, matching runtime 14.0.0. Unstyled flows generate the old calls. 13.1.0 2026-10-24: piece transfers follow SPEC §7 (resend-safe pieces, offset 0 starts over, commit checks before replacing the saved flow); the editor's deploy and library sending moved to protocol/transfer.ts. Minor: no codegen change. 13.0.0 2026-10-23: the GUI draws by theme role, so a flow passes theme={...} to the GUI library instead of a four-colour tuple (codegen-visible -> major, matching runtime 13.0.0). 12.0.0 2026-10-22: deploy pieces are 5 KB (a 1 KB piece made deploys slow; a board that cannot take 5 KB is worth seeing, not hiding) and the editor no longer runs a recovery chain when a deploy doesn't fit -- the board's DEPLOY_ERROR is reported once with advice. Major: an 11.3 board may refuse a 5 KB piece, so decideDeploy must refuse up front instead of failing mid-transfer. 11.3.0 2026-10-22: chunked deploy (FLOW_PUT/FLOW_COMMIT) when the board has it -- a whole DEPLOY needs one contiguous block a split heap may not have; 11.2.0 2026-10-22: the board stopped a running flow it could not receive a DEPLOY over and the editor retried once (removed again in 12.0.0); 11.1.1 2026-10-22: frozen libraries stay in the board's index (remove_unused) -- patch, no codegen change; 11.1.0 2026-10-22: /lib ahead of frozen modules on sys.path (pushed library still overrides a custom image) -- minor, no codegen change; 11.0.0 2026-10-17: runtime.settings (device_settings.py), codegen-visible -> major; 10.1.0 2026-10-14: persisted paths follow the board's filesystem root (stm32/pyboard /flash) -- minor, no codegen change. 10.0.0 2026-10-11: new adc/encoder/neopixel nodes (vendored AADC/Encoder flow deps), codegen-visible -> major. 9.2.0 2026-10-08: DEPLOY_ERROR when the board has no room to receive a flow (minor, no codegen change); 9.1.0 2026-10-08: WiFi watcher leaves WiFi off unless wanted (minor, no codegen change); 9.0.0 2026-10-07: DEP_ACK per piece, so a USB-UART board isn't overrun; 8.0.0 2026-10-07: libraries sent in 1 KB pieces + DEP_COMMIT (a whole-library DEP_PUT hit MemoryError on a fragmented ESP32 heap); 7.0.0 2026-10-07: flow dependencies (DEP_PUT, DEPLOY.dependencies; libraries in /lib, installed per flow); 6.0.0 2026-09-26: bme280 driver on the board; 5.1.0 2026-09-25: startup reason (getattr, so 5.0.0 still runs it), ESP-IDF heap fields; 5.0.0 2026-09-25: mqtt_as active(True) guard; 4.0.0 2026-09-25: mqtt_as guard, ESP32 MQTT joins WiFi first; 3.0.0 2026-09-24: WiFi transport, SET_BOARD_SETTINGS

// This editor's own device-runtime/src git SHA, injected at build/dev-
// server-start time by vite.config.ts's `define` (see that file,
// vite-env.d.ts's ambient declaration, and version.ts's
// checkRuntimeBuild). null if git wasn't available when this editor was
// built/started -- checkRuntimeBuild treats that as "can't compare",
// not as a mismatch.
const EDITOR_RUNTIME_BUILD: string | null = __RUNTIME_BUILD_SHA__;

// The editor's own build, shown so a stale build is easy to spot (Mike, 2026-10-07).
const EDITOR_VERSION_LINE = `${editorVersionLine(__EDITOR_BUILD__)}; expects board runtime ${EDITOR_TARGET_VERSION.major}.x`;
{
  const label = el("editor-version");
  label.textContent = editorVersionLabel(__EDITOR_BUILD__);
  label.title = EDITOR_VERSION_LINE;
  console.info(`[thingstudio] ${EDITOR_VERSION_LINE}`);
}

const HELLO_WAIT_MS = 3000; // generous over a real boot's timing; only gates the "unverified" warning below, never blocks Connect itself
/** A board seen booting the runtime (LISTENER_* lines) when the first wait ends gets this much longer before "no
 * HELLO": opening the port resets some boards (a CH340 on macOS), and the listener's 3 s Ctrl-C window alone outlasts
 * HELLO_WAIT_MS, so the board answered 0.8 s after the editor had already said it hadn't (2026-12-09, ESP32-C5). */
const HELLO_BOOT_WAIT_MS = 8000;

// Set from the most recent HELLO this connection has seen; null means
// "no HELLO yet this connection" (either still waiting, or the device
// was already running and none is coming -- see the constraint above).
// Reset on every fresh Connect and on disconnect so a stale version from
// a previous device never silently carries over to a new one.
let lastHelloVersion: ProtocolVersion | null = null;

// Same lifecycle as lastHelloVersion (set/reset at the same three call
// sites, deliberately not merged into one object -- they're read by
// unrelated code paths and this keeps each independently greppable).
// Feeds native-arch.ts's inferNativeArch() for the Deploy handler's
// board-aware mpy-cross -march choice (currentNativeArch(), below).
let lastHelloChipType: string | null = null;
// The whole last HELLO (WiFi transport, 2026-09-24): Board settings… reads the hostname and whether a
// password is set from it. Cleared on disconnect.
let lastHello: HelloMessage | null = null;
// Addresses typed into "WiFi address…", kept in the port menu across "⟳ ports" refreshes.
const manualNetworkTargets = new Map<string, string>(); // option value -> label
// What the last "⟳ ports" probe said about each WiFi board, by option value. Used to explain a failed
// connect ("no password set") -- never to block one, since it may be stale by the time Connect is clicked.
const discoveredBoards = new Map<string, NetworkBoardInfo>();
// Plain text lines the board has printed since the last HELLO_REQUEST (Connect or Check status) --
// board-diagnosis.ts's classifyDebugLines() input when no HELLO comes back. Capped: only the first
// few lines after a request say anything about what's on the board.
let debugLinesSinceRequest: string[] = [];
const DEBUG_LINES_KEPT = 50;

// Transport-agnostic event handling (design doc §4, editor-backend-wiring
// 2026-09-07: "explicit user choice between 'direct' (WebSerial,
// local-only) and 'via backend' connection modes"). Everything below
// reacts to §13 Message events the same way regardless of whether they
// arrived over a real WebSerial port or relayed through the backend's
// WebSocket -- only *how a connection is opened* differs (see the Connect
// handler further down), which is why this object is shared between both
// WebSerialTransport and BackendTransport rather than duplicated per mode.
const transportEvents: TransportEvents = {
  onMessage(message) {
    // Not every message type carries a nodeId (HELLO doesn't) -- `in`
    // narrows this safely per the real discriminated union either way.
    const nodeId = "nodeId" in message ? message.nodeId : undefined;
    logLine(`[${message.type}] ${JSON.stringify(message, (_k, v) => (v instanceof Uint8Array ? `<${v.length} bytes>` : v))}`, "ok", nodeId);
    if (message.type === "NODE_ERROR") {
      highlightNodeFromNodeError(message.nodeId);
      const advice = explainNodeError(message.exceptionMessage);
      if (advice) logAdvice("[mqtt]", advice, "err");
    }
    if (message.type === "NODE_STATUS") handleNodeStatus(message.nodeId, message.state, message.text);
    if (message.type === "HELLO" && quietHelloPending > 0) {
      // The HELLO_REQUEST installFlowDependencies sends only to learn the board's libraries: state only, none of the connect-time
      // lines, which would otherwise repeat on every Deploy.
      lastHelloVersion = message.runtimeVersion;
      lastHelloChipType = message.chipType;
      lastHello = message;
      boardDependencies = message.dependencies ? { ...message.dependencies } : null;
      showMemoryPanel(message, quietHelloSource);
    } else if (message.type === "HELLO") {
      if (message.safeMode) {
        logAdvice(
          "[safe mode]",
          {
            text:
              "Saved flow kept crashing the board, so it wasn't started. Fix and deploy, or Tools → Remove flow…",
            doc: DOC_BOARD_STUCK,
          },
          "err",
        );
      }
      lastHelloVersion = message.runtimeVersion;
      lastHelloChipType = message.chipType;
      const boardSelect = el<HTMLSelectElement>("boardSelect");
      const after = choiceForConnectedBoard(definitions, boardSelect.value || "auto", message.chipType);
      if (after.note) {
        boardSelect.value = after.choice;
        logLine(`[board] ${after.note}`, "");
      }
      const resolved = updateActiveTarget();
      logTargetResolution(resolved);
      logLedPins(resolved);
      const decision = decideDeploy(message.runtimeVersion, EDITOR_TARGET_VERSION, __DEMO__ ? "online" : "installed");
      logLine(`[version check] ${decision.reason}`, decision.allowed ? "ok" : "err");
      // Belt-and-braces companion check, non-blocking -- see
      // checkRuntimeBuild's own header for why this exists alongside
      // decideDeploy rather than replacing it.
      const buildCheck = checkRuntimeBuild(message.runtimeBuild, EDITOR_RUNTIME_BUILD);
      logLine(`[runtime build check] ${buildCheck.reason}`, buildCheck.status === "mismatch" ? "err" : "ok");
      // Flow identity (2026-09-05, "flow identity" -- decisions.md):
      // purely informational, same non-blocking spirit as the build
      // check just above -- lets a human confirm "is the flow on this
      // board the one I have open" without matching a deployId against
      // flow files on disk (Mike's own reasoning for why flowName, not
      // deployId, is the field meant to be eyeballed here).
      if (message.currentFlowName !== null) {
        logLine(`[flow status] running: "${message.currentFlowName}" (deploy ${message.currentFlowDeployId ?? "unknown"})`, "");
      } else {
        logLine("[flow status] no flow currently running on this board", "");
      }
      lastHello = message;
      boardDependencies = message.dependencies ? { ...message.dependencies } : null;
      logLine(formatMemoryLine(message), "");
      showMemoryPanel(message, "connect");
      logWifiStatus(message);
    }
    transferSession.receive(message);
    waiters = waiters.filter((w) => {
      if (w.match(message)) {
        clearTimeout(w.timer);
        w.resolve(message);
        return false;
      }
      return true;
    });
  },
  onProtocolError(error) {
    logLine(`[protocol error] ${String(error)}`, "err");
  },
  onDebugLine(line) {
    // debug.ts's codegen emits `DEBUG node=<id> payload=...` -- DEBUG
    // output is raw print() text over the wire, not its own structured
    // §13 message type (Tier 2's still-unbuilt VALUE_STREAM is the
    // eventual structured replacement, debug.ts's own header), so this is
    // a text parse, same pattern highlightNodeFromMpyError() already uses
    // for a raw mpy-cross line number. Backend-relayed debug lines
    // (BackendTransport's onDebugLine -- the device's own print() output
    // forwarded via the backend's "debug" control message, or a
    // "[backend] ..."-prefixed line reporting a relay-side problem) land
    // here too, same handling either way.
    const match = line.match(/^DEBUG node=(\S+) /);
    logLine(line, "", match ? match[1] : undefined);
    if (!line.startsWith("[backend]") && debugLinesSinceRequest.length < DEBUG_LINES_KEPT) {
      debugLinesSinceRequest.push(line);
    }
  },
  onDisconnect(reason) {
    logLine(`[disconnected] ${reason ? String(reason) : "(clean)"}`, "");
    cancelAllWaits("the board disconnected");
    transferSession.connectionLost("the board disconnected");
    lastHello = null;
    boardDependencies = null;
    lastHelloVersion = null;
    lastHelloChipType = null;
    updateActiveTarget();
    setConnectedUi(false);
  },
};

// The live connection, if any -- a WebSerialTransport (direct) or a
// BackendTransport (relayed through the backend's WebSocket), chosen by
// connModeSelect at Connect time (see below). Typed against the minimal
// DeviceTransport contract both implement (transport.ts), so everything
// past this point -- Deploy, Check status, Disconnect, inject
// click-to-fire -- is written once against that contract rather than
// duplicated per mode. Reassigned to a freshly-constructed instance of the
// right kind each time Connect succeeds; never mutated in place.
// The demo has no transport at all: a stand-in that is never connected, so the code below that asks
// `transport.isConnected` still works and nothing in the bundle can open a port or a socket.
const NO_TRANSPORT: DeviceTransport = {
  isConnected: false,
  disconnect: async () => {},
  send: async () => {
    throw new Error("the demo has no board");
  },
};
let transport: DeviceTransport = __DEMO__ ? NO_TRANSPORT : new WebSerialTransport(transportEvents);


// --- Inject click-only live-fire (2026-09-02) ---------------------------
// A click sends a real §13 TRIGGER naming the clicked node's own id
// directly (decisions.md's "Stable node IDs" entry, 2026-09-04) -- no
// reverse lookup needed any more (there used to be a
// findNodeIdForReteId()/lastReteIdByNodeId indirection here, the same
// per-compile remap highlightNodeFromNodeError() used to need in the
// opposite direction; both went away together in the same change). A
// click naming an id the device never actually deployed (the flow was
// edited after the last Deploy, or the device was reset/power-cycled and
// has no flow running at all -- see outstanding-items/inject-click-fire-
// missing.md's hardware notes) just gets silently ignored on the device
// side (runtime.py's fire_trigger) -- the same "untrusted/possibly-stale
// wire input degrades gracefully" contract every other §13 message
// already follows, not a new failure mode this feature introduces.
// 2026-09-13: reworked from an onNodeClicked veto (which made the whole
// inject node body either fire or select, with no way to open a live
// inject node's property panel) to a dedicated fire action wired through
// store.ts's fireInjectNode -- ThingstudioNode.vue calls this only from
// the node's own "▶" icon, stopping that click from ever reaching the
// canvas's normal node-select handling. No return value needed any more:
// firing and selecting are now two entirely separate click targets, not
// one click racing to decide which it was.
fireInjectNode.value = (node) => {
  if (!transport.isConnected) {
    logLine(__DEMO__ && !CAN_REACH_BOARD ? "[demo] ▶ fires an inject on a connected board. This browser can't reach one: use Chrome, Edge or Firefox on a desktop." : "[inject: connect to a device first -- clicking only fires while live]", "");
    return;
  }
  logLine(`[inject: firing node ${node.id}]`, "");
  transport.send({ type: "TRIGGER", nodeId: node.id }).catch((err) => {
    logLine(`[inject: trigger send failed] ${err instanceof Error ? err.message : String(err)}`, "err");
  });
};

function setConnectedUi(connected: boolean): void {
  // Only the applicable one is shown (2026-09-23 top-bar tidy-up) -- two buttons with one always
  // greyed out was just clutter. `disabled` kept in step too, belt and braces. 2026-09-30: the separate
  // "connected" pill is gone; the Disconnect button itself shows the state ("● Connected · Disconnect"),
  // and ⟳ (look for boards again) hides while connected, since the port can't change then.
  el<HTMLButtonElement>("btnConnect").disabled = connected;
  el<HTMLButtonElement>("btnConnect").hidden = connected;
  el<HTMLButtonElement>("btnDisconnect").disabled = !connected;
  el<HTMLButtonElement>("btnDisconnect").hidden = !connected;
  el<HTMLButtonElement>("btnCheckStatus").disabled = !connected;
  el<HTMLButtonElement>("btnCheckStatus").hidden = !connected;
  el("btnRefreshPorts").hidden = connected || currentConnMode() !== "backend";
  el("btnDisconnect").title = connectionDescription();
  if (!connected) {
    boardAtPrompt = false;
    lastHello = null;
    clearMemoryPanel();
  }
  updateBoardSettingsButton();
  updateBoardToolsUi();
  // A fresh connection always starts deployable, regardless of whatever
  // deployedClean was left at from a previous connection (a different
  // board very likely doesn't already have this exact flow running, and
  // even the same board could have been redeployed to, reset, or power-
  // cycled since -- HELLO's own currentFlowName/currentFlowDeployId is
  // the real source of truth for that, not this button's own state).
  if (connected) deployedClean = false;
  updateDeployButtonEnabled();
}

/** The sidebar's Board memory panel (memory-panel.ts decides the rows): the latest HELLO or DEPLOY_ACK figures,
 * so free memory and largest block don't get lost in the console (Mike, 2026-11-29). */
function showMemoryPanel(m: MemoryFigures, source: "connect" | "deploy" | "refresh"): void {
  const table = el("memoryTable");
  table.replaceChildren();
  for (const row of memoryRows(m)) {
    const tr = document.createElement("tr");
    if (row.low) tr.className = "low";
    tr.title = row.title;
    const label = document.createElement("td");
    label.textContent = row.label;
    const value = document.createElement("td");
    value.className = "value";
    value.textContent = row.value;
    tr.append(label, value);
    table.append(tr);
  }
  el("memoryStamp").textContent = memoryStamp(source, new Date());
}

function clearMemoryPanel(): void {
  el("memoryTable").replaceChildren();
  el("memoryStamp").textContent = "Not connected";
}

function updateMemoryRefreshButton(): void {
  el<HTMLButtonElement>("btnRefreshMemory").disabled = !transport.isConnected || deployRunning || boardAtPrompt;
}

/** For the Disconnect button's tooltip: how this editor is connected. */
function connectionDescription(): string {
  const net = backendTransportOrNull();
  if (net?.connectedOverNetwork) return `Connected over WiFi to ${net.connectedHostname ?? "the board"}. Click to disconnect.`;
  const port = el<HTMLSelectElement>("backendPortSelect").value;
  return `Connected over USB${port ? ` (${port})` : ""}. Click to disconnect.`;
}

// DEFAULT_BACKEND_WS_URL now lives in admin-api-client.ts (imported above)
// -- the WS transport and the admin-API client share one backend location,
// so the fallback default only needs to exist in one place.

function currentConnMode(): "direct" | "backend" {
  return el<HTMLSelectElement>("connModeSelect").value === "direct" ? "direct" : "backend";
}

/** The one backend URL this editor talks to, for both the device
 * transport (when connModeSelect is "backend") and all storage (always,
 * per this file's 2026-09-08 header addendum) -- a small helper so every
 * call site (Connect, refreshBackendPorts, Save/Open/Delete flow, and the
 * store.ts mirror PaletteSidebar.vue reads) reads backendUrlInput the same
 * way rather than repeating the trim-or-default inline. */
function currentBackendWsUrl(): string {
  return el<HTMLInputElement>("backendUrlInput").value.trim() || DEFAULT_BACKEND_WS_URL;
}

/** Resolves the mpy-cross `-march` to compile with -- MVP item 3
 * (mvp-kickoff-brief.md), reads nativeArchSelect (index.html): "auto"
 * (the default) infers from the connected board's HELLO via
 * native-arch.ts's inferNativeArch(), any other value is the user's own
 * explicit override and always reported `confirmed: true` -- a person who
 * picked a specific arch by hand isn't being "guessed at" the way Auto's
 * fallback is. Auto with no HELLO seen yet this connection (lastHelloChipType
 * still null -- Deploy is allowed to proceed without one, see the version-
 * check comment above) infers from "", which native-arch.ts's fallback
 * resolves the same unconfirmed way as any other unrecognized board. */
function currentNativeArch(): { arch: string; confirmed: boolean; manual: boolean } {
  const selected = el<HTMLSelectElement>("nativeArchSelect").value;
  if (selected === "auto") {
    // The target's processor definition (MVP item 4) when there is one; otherwise native-arch.ts's
    // own chipType heuristic, which also knows chips no definition covers yet (ESP32-C6).
    const processor = activeTarget.value?.processor;
    if (processor) return { arch: processor.nativeArch, confirmed: processor.nativeArchConfirmed, manual: false };
    const guess = inferNativeArch(lastHelloChipType ?? "");
    return { ...guess, manual: false };
  }
  return { arch: selected, confirmed: true, manual: true };
}

// Populates nativeArchSelect's real options from NATIVE_ARCH_OPTIONS
// (native-arch.ts) once, at startup -- index.html only hardcodes the
// static "Auto" option itself, so this list has exactly one source of
// truth rather than drifting between the .ts file and the markup the way
// CORE_FILES/VENDOR_FILES used to (runtime_manifest.py's own header).
for (const opt of NATIVE_ARCH_OPTIONS) {
  const optionEl = document.createElement("option");
  optionEl.value = opt.value;
  optionEl.textContent = opt.label;
  el("nativeArchSelect").appendChild(optionEl);
}

// ---------------------------------------------------------------------
// Processor and board definitions (MVP item 4, docs/working-notes/decisions/chip-board-definitions.md)
// ---------------------------------------------------------------------
// Built-ins ship with the editor; the user's own ~/.thingstudio/processors/ and boards/ files and the
// installed add-ons' come from the backend and are merged by id (buildDefinitionSet). Every invalid file is logged, never skipped quietly.
// The Board menu picks the target by hand; "Auto" follows the connected board's HELLO.

let definitions: DefinitionSet = buildDefinitionSet(BUILTIN_DEFINITION_FILES, []);

function populateBoardSelect(): void {
  const select = el<HTMLSelectElement>("boardSelect");
  const previous = select.value || "auto";
  select.replaceChildren();
  const add = (parent: HTMLElement, value: string, text: string, disabled = false): void => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = text;
    o.disabled = disabled;
    parent.appendChild(o);
  };
  add(select, "auto", "Board: Auto");
  const byName = <T extends { name: string }>(a: T, b: T): number => a.name.localeCompare(b.name);
  // Processors first (Mike, 2026-11-18): the processor decides what a flow can do; a board adds its pin names,
  // the pin cheat sheet, on top.
  const processors = document.createElement("optgroup");
  processors.label = "Processors";
  for (const p of [...definitions.processors.values()].sort(byName)) add(processors, `processor:${p.id}`, `${p.name} (any board)${originSuffix(definitions, "processor", p.id)}`);
  const boards = document.createElement("optgroup");
  boards.label = "Boards (adds pin names)";
  for (const b of [...definitions.boards.values()].sort(byName)) add(boards, `board:${b.id}`, `${b.name}${originSuffix(definitions, "board", b.id)}`);
  select.append(processors, boards);
  if (definitions.problems.length > 0) {
    const bad = document.createElement("optgroup");
    bad.label = "Invalid files (see console)";
    for (const p of definitions.problems) add(bad, "", `${p.source}`, true);
    select.appendChild(bad);
  }
  // Keep the user's pick across a reload; a pick that vanished is kept as a value resolveTarget()
  // reports on, rather than silently snapping back to Auto.
  select.value = previous;
  if (select.value !== previous) add(select, previous, `${previous} (no longer defined)`);
  select.value = previous;
}

/** Recomputes the target from the Board menu and the last HELLO, publishes it for PropertyPanel,
 * and recompiles the preview against it. */
function updateActiveTarget(): TargetResolution {
  const select = el<HTMLSelectElement>("boardSelect");
  const choice = select.value || "auto";
  const resolution = resolveTarget(definitions, choice, lastHelloChipType);
  activeTarget.value = resolution.target;
  // Show what Auto found in the menu itself (Mike, 2026-09-24) by relabelling the Auto option, not by
  // selecting the board: a real selection would become a manual pick and stop following the next board.
  const autoOption = select.querySelector<HTMLOptionElement>('option[value="auto"]');
  if (autoOption) {
    autoOption.textContent =
      choice !== "auto"
        ? "Board: Auto"
        : resolution.target
          ? `Auto: ${resolution.target.board?.name ?? `${resolution.target.processor.name} (any board)`}`
          : lastHelloChipType
            ? "Auto: unknown board"
            : "Board: Auto";
  }
  select.title = resolution.note;
  const pinsButton = el<HTMLButtonElement>("btnBoardPins");
  // Enabled for a connected board Thingstudio doesn't know too: the page then says what to add.
  pinsButton.disabled = !resolution.target && !lastHelloChipType;
  pinsButton.title = resolution.target
    ? `Show ${resolution.target.label}'s pins: which are free, reserved or wired to something, and why. Opens in a new tab.`
    : lastHelloChipType
      ? "ThingStudio doesn't know this board. Shows what it reports and what to add."
      : "Pick a board in the Board menu, or connect one, to see its pins.";
  updateNativeArchLabel();
  void refreshPreview();
  return resolution;
}

/** Same idea for the Native arch menu: its Auto option shows the arch Auto would use ("Arch: xtensawin"). */
function updateNativeArchLabel(): void {
  const select = el<HTMLSelectElement>("nativeArchSelect");
  const autoOption = select.querySelector<HTMLOptionElement>('option[value="auto"]');
  if (!autoOption) return;
  if (select.value !== "auto") {
    autoOption.textContent = "Arch: Auto";
    return;
  }
  const arch = currentNativeArch();
  const known = activeTarget.value !== null || lastHelloChipType !== null;
  autoOption.textContent = known ? `Arch: ${arch.arch}${arch.confirmed ? "" : " (unverified)"}` : "Arch: Auto";
}
el("nativeArchSelect").addEventListener("change", updateNativeArchLabel);

// Right-hand column (notes, compiled source, console): drag its left edge to resize (Mike, 2026-10-12).
// The width is kept per browser; double-click goes back to the default (630px, in index.html's CSS).
const SIDEBAR_MIN_WIDTH = 300;
function clampSidebarWidth(px: number): number {
  return Math.round(Math.max(SIDEBAR_MIN_WIDTH, Math.min(px, window.innerWidth - 400)));
}
function setSidebarWidth(px: number | null): void {
  const sidebar = el<HTMLDivElement>("sidebar");
  if (px === null) sidebar.style.removeProperty("--sidebar-width");
  else sidebar.style.setProperty("--sidebar-width", `${clampSidebarWidth(px)}px`);
}
{
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("thingstudio.sidebarWidth");
  } catch {
    // storage blocked: use the default
  }
  if (saved !== null && Number.isFinite(Number(saved))) setSidebarWidth(Number(saved));
  const handle = el<HTMLDivElement>("sidebar-resizer");
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add("dragging");
    const startX = e.clientX;
    const startWidth = el<HTMLDivElement>("sidebar").getBoundingClientRect().width;
    const move = (ev: PointerEvent): void => setSidebarWidth(startWidth + (startX - ev.clientX));
    const up = (): void => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", up);
      handle.removeEventListener("pointercancel", up);
      handle.classList.remove("dragging");
      try {
        localStorage.setItem("thingstudio.sidebarWidth", String(Math.round(el<HTMLDivElement>("sidebar").getBoundingClientRect().width)));
      } catch {
        // storage blocked: the width just isn't remembered
      }
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", up);
    handle.addEventListener("pointercancel", up);
  });
  handle.addEventListener("dblclick", () => {
    setSidebarWidth(null);
    try {
      localStorage.removeItem("thingstudio.sidebarWidth");
    } catch {
      // nothing to forget
    }
  });
}

// "Pins…" (Mike, 2026-09-30): the current target's definitions as a readable page, in a tab of its own so
// it can sit beside the editor. The definition files are read again first, so an edit made in a text
// editor shows at once -- click again to refresh the same tab. Built from activeTarget, the same object the
// pin checks use. The tab is opened before the (async) reload, while the click still counts as the user's:
// Safari blocks window.open after an await. The blob URL isn't revoked, so reloading that tab keeps
// working; each page is a few kilobytes.
el("btnBoardPins").addEventListener("click", async () => {
  const win = window.open("", "thingstudio-pins");
  if (!win) {
    logLine("[board] The browser blocked the pins page from opening. Allow pop-ups for this page, then try again.", "err");
    return;
  }
  if (!__DEMO__) await loadUserDefinitions(); // re-reads ~/.thingstudio's files and re-resolves the target
  const resolution = resolveTarget(definitions, el<HTMLSelectElement>("boardSelect").value || "auto", lastHelloChipType);
  const opts = {
    generated: __DEMO__ ? `ThingStudio's built-in definition, ${new Date().toLocaleString()}.` : `Read from the files ${new Date().toLocaleString()}. Click Pins… again after changing them.`,
    docsUrl: __DEMO__ ? `${PUBLIC_DOCS_URL}boards/` : `${backendHttpBaseUrl(currentBackendWsUrl())}/docs/boards/`,
    // Auto found the processor but not the board: the page says the board's own pins are missing.
    definitions,
    unlistedBoard: resolution.how === "detected" && !resolution.target?.board ? lastHelloChipType : null,
  };
  let html: string;
  if (resolution.target) {
    html = renderDefinitionPage(resolution.target, opts);
  } else if (lastHelloChipType) {
    html = renderUnknownBoardPage(lastHelloChipType, opts);
  } else {
    win.close();
    logLine("[board] Pick a board in the Board menu, or connect one, to see its pins.", "");
    return;
  }
  win.location.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
  win.focus();
});

function logTargetResolution(resolution: TargetResolution): void {
  logLine(`[board] ${resolution.note}`, resolution.target ? "ok" : "");
  if (resolution.mismatch) logLine(`[board] ${resolution.mismatch}`, "err");
}

// The board's LED pins, said once per board (on connect and when the Board menu changes), not on every deploy.
let lastLedLine: string | null = null;
function logLedPins(resolution: TargetResolution): void {
  const line = ledPinsLine(resolution.target);
  if (line && line !== lastLedLine) logLine(`[board] ${line}`, "");
  lastLedLine = line;
}

// What the last load reported, so reloading on every Connect/Deploy only logs what changed.
let lastDefinitionsReport = "";
let lastDefinitionsListing = "";

/** `ifChanged`: leave the Board menu and the target alone when no file changed (the window regaining focus). */
async function loadUserDefinitions(ifChanged = false): Promise<void> {
  let listing;
  try {
    listing = await listDefinitions(currentBackendWsUrl());
  } catch (err) {
    const line = `[definitions] using built-in boards only -- ${err instanceof Error ? err.message : String(err)}`;
    if (line !== lastDefinitionsReport) logLine(line, "");
    lastDefinitionsReport = line;
    lastDefinitionsListing = "";
    return;
  }
  const listingText = JSON.stringify(listing);
  if (ifChanged && listingText === lastDefinitionsListing) return;
  lastDefinitionsListing = listingText;
  definitions = buildDefinitionSet(BUILTIN_DEFINITION_FILES, installedDefinitionFiles(listing));
  const lines = [
    ...definitions.overrides.map((o) => ({ text: overrideLine(o), cls: "" as const })),
    ...definitions.problems.map((p) => ({ text: `[definitions] ${p.source} is not loaded: ${p.message}`, cls: "err" as const })),
  ];
  const report = JSON.stringify(lines);
  if (report !== lastDefinitionsReport) for (const l of lines) logLine(l.text, l.cls);
  lastDefinitionsReport = report;
  populateBoardSelect();
  updateActiveTarget();
}

// Custom nodes (2026-09-30, Mike: load them automatically -- decisions/node-authoring.md). Every package
// the backend has is loaded on start, when the backend comes back, when this window regains focus (so an
// edit in a text editor shows up), and on "Reload custom nodes". A broken package is skipped with one
// console line naming its file; the rest load. Like loadUserDefinitions(), only changes are logged,
// except on an explicit reload, which always reports.
let lastCustomNodesReport = "";
let customNodesLoading = false;
/** Asked for while a load was running, whose listing may be from before the change: load again after it. */
let customNodesAgain: { explicit: boolean } | null = null;

let customNodesRun: Promise<void> = Promise.resolve();
/** Resolves once what is on disk now is loaded, also when a load was already running. */
function loadCustomNodes(explicit = false): Promise<void> {
  if (customNodesLoading) customNodesAgain = { explicit: explicit || (customNodesAgain?.explicit ?? false) };
  else customNodesRun = runCustomNodesLoad(explicit);
  return customNodesRun;
}

async function runCustomNodesLoad(explicit: boolean): Promise<void> {
  customNodesLoading = true;
  try {
    const wsUrl = currentBackendWsUrl();
    let result;
    try {
      result = await loadAllCustomNodes({ list: () => listCustomNodePackages(wsUrl), read: (name) => readCustomNode(wsUrl, name) });
    } catch (err) {
      // No backend (the Vite dev server alone, say). Keep what's loaded.
      const line = `[custom nodes] not loaded -- ${err instanceof Error ? err.message : String(err)}`;
      if (explicit || line !== lastCustomNodesReport) logLine(line, "err");
      lastCustomNodesReport = line;
      return;
    }
    replaceAllCustomNodePackages(result.loaded, result.problems);
    const lines = [
      {
        text:
          result.loaded.length > 0
            ? `[custom nodes] loaded ${result.loaded.map((p) => p.descriptor.type).join(", ")}`
            : "[custom nodes] none found in ~/.thingstudio/custom-nodes/",
        cls: result.loaded.length > 0 ? ("ok" as const) : ("" as const),
      },
      ...result.problems.map((p) => ({ text: p.line ?? `[custom nodes] ${p.file} is not loaded: ${p.message}`, cls: "err" as const })),
    ];
    // What was loaded is part of the report, so an edited .node.json or .node.py counts as a change too.
    const report = JSON.stringify([lines, result.loaded.map((p) => [p.descriptor, p.pythonSource, p.compileHook ?? null])]);
    const quiet = !explicit && lastCustomNodesReport === "" && result.loaded.length === 0 && result.problems.length === 0;
    if ((explicit || report !== lastCustomNodesReport) && !quiet) for (const l of lines) logLine(l.text, l.cls);
    const previous = lastCustomNodesReport;
    lastCustomNodesReport = report;
    if (report !== previous) {
      // A package changed, so the compiled flow may have too: recompile the preview, and let Deploy send
      // it again. Not on the first load, when nothing has been deployed from this page yet.
      if (previous !== "") {
        deployedClean = false;
        updateDeployButtonEnabled();
      }
      void refreshPreview();
    }
  } finally {
    customNodesLoading = false;
  }
  if (customNodesAgain) {
    const again = customNodesAgain;
    customNodesAgain = null;
    await runCustomNodesLoad(again.explicit);
  }
}

let lastAddOnsReport = "";
async function loadAddOns(): Promise<void> {
  let loaded;
  try {
    loaded = await listLoadedAddOns(currentBackendWsUrl());
  } catch (err) {
    const line = `[add-ons] ${err instanceof Error ? err.message : String(err)}`;
    if (line !== lastAddOnsReport) logLine(line, "err");
    lastAddOnsReport = line;
    return; // the menu keeps what it had
  }
  const report = JSON.stringify(loaded);
  if (report === lastAddOnsReport) return;
  lastAddOnsReport = report;
  for (const m of loaded.messages) logLine(`[add-ons] ${m}`, "");
  loadedAddOns.value = loaded.addOns;
  renderExamples(loaded.addOns);
}

/** Everything read from the ThingStudio folder: the user's files and the add-ons'. What an install or a removal calls
 * (package-index SPEC §7.5), as well as start, the backend coming back and the window regaining focus. */
async function reloadInstalled(explicit = false): Promise<void> {
  await Promise.all([loadUserDefinitions(true), loadCustomNodes(explicit), loadAddOns()]);
}

// Tools → Add-ons… (AddOnsWindow.vue). ThingStudio Web has no backend to install into: its menu item is greyed.
if (!__DEMO__) {
  const addOnsWindow = createApp(AddOnsWindow, {
    list: () => listAddOns(currentBackendWsUrl()),
    install: (index: string, id: string, version: string) => installAddOn(currentBackendWsUrl(), index, id, version),
    remove: (index: string, id: string) => removeAddOn(currentBackendWsUrl(), index, id),
    reload: () => reloadInstalled(true),
    usedBy: (label: string): AddOnUse => ({
      nodes: (reteEditor.getNodes() as AnyThingstudioNode[]).filter((n) => getCustomNodePackage(n.nodeType)?.addOn === label).map((n) => n.label),
      // The Board menu's own pick only: Auto finds another definition by itself.
      board: el<HTMLSelectElement>("boardSelect").value === "auto" ? null : boardFromAddOn(definitions, activeTarget.value, label),
    }),
    log: (text: string, bad: boolean) => logLine(`[add-ons] ${text}`, bad ? "err" : "ok"),
  }).mount(el("add-ons-mount")) as unknown as { open(): void };
  el("btnAddOns").addEventListener("click", () => addOnsWindow.open());
}

populateBoardSelect();
el("boardSelect").addEventListener("change", () => {
  const resolved = updateActiveTarget();
  logTargetResolution(resolved);
  logLedPins(resolved);
  deployedClean = false;
  updateDeployButtonEnabled();
});

/** Shows/hides the "via backend" controls (URL, port picker, refresh) --
 * a UI convenience only. The actual explicit choice design doc §4 asks for
 * is connModeSelect's own value; nothing here infers or defaults the mode
 * from the environment (e.g. whether a backend happens to be reachable). */
function updateConnModeUi(): void {
  const backend = currentConnMode() === "backend";
  // Only the Vite dev server needs a settable backend URL; when the backend serves the page, the
  // URL is the page's own origin (initialBackendWsUrl, below). 2026-09-23 top-bar tidy-up.
  el("backendUrlInput").hidden = !backend || !import.meta.env.DEV;
  el("backendPortSelect").hidden = !backend;
  el("btnRefreshPorts").hidden = !backend;
  // Online (no backend) both run in the browser: Install runtime over Web Serial, Install firmware on the install page.
  el("btnInstallRuntime").hidden = !backend && !__DEMO__;
  el("btnInstallFirmware").hidden = !backend && !__DEMO__;
}
if (__DEMO__ && CAN_REACH_BOARD) {
  // The online editor reaches a board one way: the browser's own serial port (Web Serial).
  el<HTMLSelectElement>("connModeSelect").value = "direct";
  document.body.classList.add("board");
  updateConnModeUi();
}
if (!__DEMO__) {
  el("connModeSelect").addEventListener("change", updateConnModeUi);
  updateConnModeUi();
}

// Start from wherever this page was served (the backend, normally) -- see initialBackendWsUrl().
if (!__DEMO__) {
  el<HTMLInputElement>("backendUrlInput").value = initialBackendWsUrl(import.meta.env.DEV, window.location);
}

// Mirrors backendUrlInput into store.ts's backendWsUrl (2026-09-08) --
// the credential and preset fields (ConfigRefField.vue and friends) talk to the admin
// API directly and has no DOM reference to this input (main.ts owns all
// direct element access, per this file's own established convention), so
// it reads this reactive ref instead. Initialized once here, then kept in
// sync on every edit; not read reactively anywhere else in this file
// (every other call site here already calls currentBackendWsUrl() fresh).
if (!__DEMO__) {
  backendWsUrl.value = currentBackendWsUrl();
  el("backendUrlInput").addEventListener("input", () => {
    backendWsUrl.value = currentBackendWsUrl();
  });
}

// The user's own files and the add-ons'. Read again when the window regains focus (boards also on Connect and on
// Deploy), so an edit made in a text editor takes effect without reloading the page.
if (!__DEMO__) {
  void reloadInstalled();
  window.addEventListener("focus", () => void reloadInstalled());
}

/** Populates backendPortSelect from the backend's own list_ports control
 * message. Uses a short-lived BackendTransport just for this one
 * request/response, torn down immediately after -- deliberately not the
 * same instance the Connect handler below opens for the real session, so
 * listing ports never requires already being (or staying) connected to a
 * device.
 *
 * Also runs once on page load (2026-09-23, Mike's call). It used to be
 * click-only because the page could load before any backend was running;
 * now the backend serves the page, so it's there. Under the Vite dev server
 * it may not be -- then the list says so and one console line says what to
 * do, rather than an error. USB devices are listed first, and a lone USB
 * device is pre-selected (port-choice.ts). */
async function refreshBackendPorts(onLoad = false): Promise<void> {
  const select = el<HTMLSelectElement>("backendPortSelect");
  const previous = select.value;
  const wsUrl = currentBackendWsUrl();
  select.innerHTML = '<option value="">(loading…)</option>';
  const probe = new BackendTransport({ onDebugLine: (line) => logLine(`[backend] ${line}`, "") });
  try {
    await probe.open(wsUrl);
    const ports: SerialPortInfo[] = await probe.listPorts();
    const choice = choosePort(ports, previous);
    select.innerHTML = "";
    // The placeholder's text depends on what WiFi discovery finds, which comes later: it says
    // "looking" until then, and is rewritten once the WiFi boards are in (2026-09-25 -- it used to be
    // fixed before discovery, so two boards found on WiFi still showed "no board found").
    const hasUsb = choice.ordered.some(isUsbPort);
    let prompt: HTMLOptionElement | null = null;
    if (!choice.selected) {
      prompt = document.createElement("option");
      prompt.value = "";
      prompt.textContent = hasUsb ? "(choose your board)" : "(looking for boards on WiFi…)";
      select.appendChild(prompt);
    }
    if (choice.ordered.length > 0) {
      for (const p of choice.ordered) {
        const opt = document.createElement("option");
        opt.value = p.device;
        opt.textContent = p.description ? `${p.device} -- ${p.description}` : p.device;
        select.appendChild(opt);
      }
      select.value = choice.selected;
    }
    // WiFi transport (2026-09-24): boards on the network go in their own group, filled in when the
    // probe answers (about 1.5 s) so the serial ports show straight away.
    const wifiGroup = document.createElement("optgroup");
    wifiGroup.label = "WiFi";
    for (const [value, label] of manualNetworkTargets) addOption(wifiGroup, value, label);
    addOption(wifiGroup, MANUAL_NETWORK_VALUE, "WiFi address…");
    select.appendChild(wifiGroup);
    if (manualNetworkTargets.has(previous)) select.value = previous;
    if (choice.selected && choice.selected !== previous) {
      logLine(`[ports] found a board on ${choice.selected} -- click "Connect"`, "");
    } else if (!choice.ordered.some(isUsbPort)) {
      logLine('[ports] no USB board found. Plug one in, then click ⟳ next to the port list.', "");
    }
    let boards: NetworkBoardInfo[] = [];
    try {
      const scan = await probe.discoverBoards();
      boards = scan.boards;
      if (scan.problem) logLine(`[ports] WiFi scan didn't run: ${scan.problem}`, "err");
    } catch {
      boards = []; // an older backend without discovery, or it went away: just no WiFi list
    }
    const manualOption = wifiGroup.lastElementChild;
    discoveredBoards.clear();
    for (const b of boards) discoveredBoards.set(networkOptionValue(b), b);
    for (const b of boards) {
      const value = networkOptionValue(b);
      if (manualNetworkTargets.has(value)) continue;
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = networkOptionLabel(b);
      wifiGroup.insertBefore(opt, manualOption);
    }
    if (boards.some((b) => networkOptionValue(b) === previous)) select.value = previous;
    const ready = boards.filter((b) => b.wifiTransport && !b.busy);
    if (boards.length > 0) {
      logLine(`[ports] ${boards.length} board${boards.length === 1 ? "" : "s"} found on WiFi: ${boards.map((b) => b.hostname).join(", ")}`, "");
    }
    if (!select.value && ready.length === 1) {
      select.value = networkOptionValue(ready[0]!);
      logLine(`[ports] no USB board, so ${ready[0]!.hostname} on WiFi is selected -- click "Connect"`, "");
    }
    if (prompt && !hasUsb) {
      prompt.textContent =
        boards.length > 0 ? "(choose your board)" : "(no board found -- plug one in, or check its WiFi)";
    }
  } catch (err) {
    select.innerHTML = '<option value="">(backend not running)</option>';
    const detail = err instanceof Error ? err.message : String(err);
    if (onLoad) {
      logLine(`[ports] no backend at ${wsUrl} -- start it with "thingstudio-backend", then click ⟳ next to the port list.`, "err");
    } else {
      logLine(`[list ports failed] ${detail}`, "err");
    }
  } finally {
    await probe.disconnect();
  }
}
if (!__DEMO__) {
  el("btnRefreshPorts").addEventListener("click", () => void refreshBackendPorts());
}

function addOption(parent: HTMLElement, value: string, label: string): void {
  const opt = document.createElement("option");
  opt.value = value;
  opt.textContent = label;
  parent.appendChild(opt);
}

// --- WiFi transport (MVP item 6, 2026-09-24) -------------------------------------------------
// docs/working-notes/wifi-transport-scoping.md. The backend does the network work (tcp_relay.py);
// this is the UI: WiFi boards in the port menu, a typed address, the board password when the backend
// has none saved, and Board settings… (hostname and password, over USB only).

let portSelectPrevious = "";
if (!__DEMO__) {
  el("backendPortSelect").addEventListener("focus", () => {
    portSelectPrevious = el<HTMLSelectElement>("backendPortSelect").value;
  });
  el("backendPortSelect").addEventListener("change", async () => {
    const select = el<HTMLSelectElement>("backendPortSelect");
    if (select.value !== MANUAL_NETWORK_VALUE) {
      portSelectPrevious = select.value;
      const board = discoveredBoards.get(select.value);
      if (board && !board.wifiTransport) logLine(noPasswordHelp(board.hostname), "err");
      return;
    }
    const target = await askNetworkAddress();
    if (!target) {
      select.value = portSelectPrevious;
      return;
    }
    const value = `net:${target.host}:${target.tcpPort}`;
    const label = `${target.host}${target.tcpPort === 7462 ? "" : `:${target.tcpPort}`} -- WiFi`;
    if (!manualNetworkTargets.has(value)) {
      manualNetworkTargets.set(value, label);
      const manual = select.querySelector(`option[value="${MANUAL_NETWORK_VALUE}"]`);
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      manual?.parentElement?.insertBefore(opt, manual);
    }
    select.value = value;
    portSelectPrevious = value;
  });
}

/** Resolves with the dialog's return value once it closes ("" when dismissed with Escape). */
function dialogResult(dialog: HTMLDialogElement): Promise<string> {
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
  });
}

async function askNetworkAddress(): Promise<{ host: string; tcpPort: number } | null> {
  const dialog = el<HTMLDialogElement>("netAddressDialog");
  const input = el<HTMLInputElement>("netAddressInput");
  const error = el("netAddressError");
  input.value = "";
  error.textContent = "";
  const check = (e: Event) => {
    if (!parseNetworkAddress(input.value)) {
      e.preventDefault();
      error.textContent = "That isn't a network name or IP address.";
    }
  };
  el("netAddressOk").addEventListener("click", check);
  dialog.returnValue = "";
  dialog.showModal();
  const result = await dialogResult(dialog);
  el("netAddressOk").removeEventListener("click", check);
  return result === "ok" ? parseNetworkAddress(input.value) : null;
}

async function askBoardPassword(hostname: string, retry: boolean): Promise<{ password: string; remember: boolean } | null> {
  const dialog = el<HTMLDialogElement>("netPasswordDialog");
  el("netPasswordTitle").textContent = `Password for ${hostname}`;
  el("netPasswordText").textContent = retry
    ? `That password was wrong. Enter the password set for ${hostname} in Board settings.`
    : `This computer has no saved password for ${hostname}. Enter the one set in Board settings.`;
  const input = el<HTMLInputElement>("netPasswordInput");
  input.value = "";
  dialog.returnValue = "";
  dialog.showModal();
  const result = await dialogResult(dialog);
  if (result !== "ok" || !input.value) return null;
  return { password: input.value, remember: el<HTMLInputElement>("netPasswordRemember").checked };
}

function noPasswordHelp(hostname: string): string {
  return (
    `${hostname} has no WiFi password set, so it won't accept a WiFi connection. Connect it over USB, ` +
    'choose "Tools → Board settings…" to set a password, then click ⟳ next to the port list.'
  );
}

/** Explains a failed network connect in terms of what to do next (road-to-mvp.md: no silent failure).
 * `board` is what the last probe said about the target, when it was picked from the list. */
function explainNetworkConnectError(err: NetworkConnectError, host: string, board?: NetworkBoardInfo): string {
  switch (err.code) {
    case "busy":
      return `${err.message}. Only one editor can connect over WiFi at a time.`;
    case "board_no_password":
      return noPasswordHelp(err.hostname ?? board?.hostname ?? "The board");
    case "refused":
      // The board only opens its WiFi port once a password is set, so a refusal almost always means none is.
      if (board && !board.wifiTransport) return noPasswordHelp(board.hostname);
      return (
        `Connection refused by ${board?.hostname ?? host}. ` +
        'The board is on the network but not accepting WiFi connections. Has a WiFi password been set? ' +
        'Connect it over USB and use "Tools → Board settings…".'
      );
    case "timeout":
      return (
        `${err.message}. Check the board is powered, its flow uses WiFi and has joined a network, ` +
        "and this computer is on the same network. If a .local name doesn't work, try the board's IP address."
      );
    default:
      if (err.message.includes(" -- ")) return err.message; // the backend already said what to do
      return (
        `${err.message}. If the board was reset or its flow was redeployed without WiFi, it may be ` +
        "off the network -- connect over USB to check."
      );
  }
}

/** Connects `t` to a board over WiFi, asking for its password when the backend has none saved (or a
 * saved one is wrong), and saving a typed one if the user asked. Returns false after logging why. */
async function connectOverNetwork(t: BackendTransport, host: string, tcpPort: number): Promise<boolean> {
  let password: string | undefined;
  let remember = false;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      await t.connectNetwork(host, tcpPort, password);
    } catch (err) {
      if (err instanceof NetworkConnectError && (err.code === "no_password" || err.code === "auth_failed") && err.hostname) {
        const answer = await askBoardPassword(err.hostname, err.code === "auth_failed");
        if (!answer) {
          logLine("[connect cancelled] no password entered", "");
          return false;
        }
        password = answer.password;
        remember = answer.remember;
        continue;
      }
      const board = discoveredBoards.get(networkOptionValue({ address: host, port: tcpPort }));
      logLine(`[connect failed] ${err instanceof NetworkConnectError ? explainNetworkConnectError(err, host, board) : err instanceof Error ? err.message : String(err)}`, "err");
      return false;
    }
    if (password !== undefined && remember) {
      const hostname = t.connectedHostname;
      if (hostname) await rememberBoardPassword(hostname, password);
    }
    return true;
  }
  logLine("[connect failed] too many wrong passwords", "err");
  return false;
}

async function rememberBoardPassword(hostname: string, password: string): Promise<void> {
  // The board password is for the installed editor's WiFi link; the online editor has neither, so keeps none.
  if (__DEMO__) return;
  try {
    await putCredential(currentBackendWsUrl(), "board", hostname, { password });
  } catch (err) {
    logLine(`[board password] not saved on this computer: ${err instanceof Error ? err.message : String(err)}`, "err");
  }
}

function logWifiStatus(hello: HelloMessage): void {
  const readiness = wifiReadiness(hello, activeTarget.value?.board?.wifi ?? null);
  if (readiness === "ready") {
    logLine(wifiReadyLine(hello.hostname ?? "", hello.networkAddress), "");
  } else if (readiness === "no_password" && !backendTransportOrNull()?.connectedOverNetwork) {
    logLine(`[wifi] ${hello.hostname} only accepts USB until it has a password. Set one in "Tools → Board settings…".`, "");
  }
  updateBoardSettingsButton();
}

function updateBoardSettingsButton(): void {
  const btn = el<HTMLButtonElement>("btnBoardSettings");
  const hello = lastHello;
  const readiness = hello ? wifiReadiness(hello, activeTarget.value?.board?.wifi ?? null) : null;
  const show = transport.isConnected && (readiness === "ready" || readiness === "no_password");
  const overNetwork = backendTransportOrNull()?.connectedOverNetwork ?? false;
  btn.hidden = !show;
  btn.disabled = !show || overNetwork || boardAtPrompt;
  btn.title = overNetwork
    ? "Board settings can only be changed over USB."
    : "The board's network name and WiFi password. Changes are made over USB.";
}

if (CAN_REACH_BOARD) {
  el("btnBoardSettings").addEventListener("click", () => {
    const hello = lastHello;
    if (!hello || !hello.hostname) return;
    // Says which board is about to change: with two boards on the bench it's easy to rename the wrong one
    // (2026-09-25 -- the ESP32-C3 was renamed "picow-1").
    el("bsBoard").textContent = boardSettingsTarget(hello, el<HTMLSelectElement>("backendPortSelect").value);
    el<HTMLInputElement>("bsHostname").value = hello.hostname;
    el<HTMLInputElement>("bsPassword").value = "";
    el<HTMLInputElement>("bsConfirm").value = "";
    el<HTMLInputElement>("bsClearPassword").checked = false;
    el<HTMLInputElement>("bsClearPassword").disabled = !hello.authRequired;
    el("bsError").textContent = "";
    const dialog = el<HTMLDialogElement>("boardSettingsDialog");
    dialog.returnValue = "";
    dialog.showModal();
  });
}

function boardSettingsTarget(hello: HelloMessage, portValue: string): string {
  const selection = parsePortSelection(portValue);
  const port = selection.kind === "serial" ? ` on ${selection.port}` : "";
  const flow = hello.currentFlowName ? `, running "${hello.currentFlowName}"` : "";
  return `Changing the ${hello.chipType} board${port}, currently named ${hello.hostname}${flow}.`;
}

if (CAN_REACH_BOARD) {
  el("bsSave").addEventListener("click", (e) => {
    // Validate and save before the dialog closes, so a problem is shown in it rather than lost.
    e.preventDefault();
    void saveBoardSettings();
  });
}

async function saveBoardSettings(): Promise<void> {
  const hello = lastHello;
  const error = el("bsError");
  if (!hello || !hello.hostname) {
    error.textContent = "The board isn't connected any more.";
    return;
  }
  const hostname = el<HTMLInputElement>("bsHostname").value.trim().toLowerCase();
  const password = el<HTMLInputElement>("bsPassword").value;
  const confirm = el<HTMLInputElement>("bsConfirm").value;
  const clear = el<HTMLInputElement>("bsClearPassword").checked;
  const problem = hostnameProblem(hostname) ?? (!clear && (password || confirm) ? passwordProblem(password, confirm) : null);
  if (problem) {
    error.textContent = problem;
    return;
  }
  const newHostname = hostname !== hello.hostname ? hostname : null;
  const newPassword = !clear && password ? password : null;
  if (newHostname === null && newPassword === null && !clear) {
    el<HTMLDialogElement>("boardSettingsDialog").close("cancel");
    return;
  }
  error.textContent = "Saving…";
  const resultP = waitForMessage((m) => m.type === "BOARD_SETTINGS_RESULT", 10_000);
  try {
    await transport.send({ type: "SET_BOARD_SETTINGS", hostname: newHostname, password: newPassword, clearPassword: clear });
    const result = (await resultP) as BoardSettingsResultMessage;
    if (!result.ok) {
      error.textContent = result.error ?? "The board refused the change.";
      return;
    }
  } catch (err) {
    resultP.catch(() => undefined);
    error.textContent = `No answer from the board (${err instanceof Error ? err.message : String(err)}). Is it still connected?`;
    return;
  }
  // Keep this computer's copy of the password under the board's (possibly new) name.
  if (newPassword !== null) {
    await rememberBoardPassword(hostname, newPassword);
  } else if (!__DEMO__ && newHostname !== null && hello.authRequired && !clear) {
    try {
      const saved = await getCredential(currentBackendWsUrl(), "board", hello.hostname);
      if (typeof saved.password === "string") await rememberBoardPassword(hostname, saved.password);
    } catch {
      // No saved password under the old name -- nothing to carry over.
    }
  }
  logLine(
    `[board settings] saved on the ${hello.chipType} board: name ${hostname}` +
      (clear ? ", password removed (USB only now)" : newPassword ? ", new password set" : "") +
      (newHostname ? ". New name applies on the next WiFi join (reset to apply now)." : ""),
    "ok",
  );
  el<HTMLDialogElement>("boardSettingsDialog").close("save");
}
if (!__DEMO__) {
  void refreshBackendPorts(true);
}

// Backend restarts (2026-09-25, Mike: "lots of dead tabs"). This tab checks the backend is there -- every
// 5 s while it is, every second while it isn't -- and picks it back up when it returns, so restarting the
// backend doesn't leave a dead tab. The backend opens a new tab only if none checks in within a couple of
// seconds of starting (backend __main__.py). No automatic reload: the flow isn't saved anywhere else, so a
// reload would lose unsaved work.
let backendAlive = true;
async function watchBackend(): Promise<void> {
  let ok = false;
  try {
    const res = await fetch(`${backendHttpBaseUrl(currentBackendWsUrl())}/api/alive`, { cache: "no-store" });
    ok = res.ok;
  } catch {
    ok = false;
  }
  if (!ok && backendAlive) {
    logLine("[backend] stopped -- this tab reconnects by itself when it's back", "err");
  } else if (ok && !backendAlive) {
    logLine("[backend] back. If you rebuilt the editor, save your flow and reload this page to use the new build.", "ok");
    void reloadInstalled();
    if (!transport.isConnected) void refreshBackendPorts();
  }
  backendAlive = ok;
  setTimeout(() => void watchBackend(), ok ? 5000 : 1000);
}
if (!__DEMO__) {
  setTimeout(() => void watchBackend(), 5000);
}

{
  const picker = el<HTMLSelectElement>("consoleLevel");
  picker.value = consoleLevelChoice;
  picker.addEventListener("change", () => {
    const v = picker.value as ConsoleLevel;
    consoleLevelChoice = CONSOLE_LEVELS.includes(v) ? v : "normal";
    try {
      localStorage.setItem("thingstudio.consoleLevel", consoleLevelChoice);
    } catch {
      // not remembered -- still applies to this page
    }
    consoleEl.querySelectorAll<HTMLElement>("[data-level]").forEach((row) => {
      row.hidden = !shownAt(row.dataset.level as ConsoleLevel, consoleLevelChoice);
    });
    consoleEl.scrollTop = consoleEl.scrollHeight;
  });
}

el("btnDocs").addEventListener("click", () => {
  window.open(docUrl({ label: "Docs", path: "" }), "_blank", "noopener");
});
el("btnDocsGettingStarted").addEventListener("click", () => {
  window.open(docUrl({ label: "Getting started", path: "getting-started/" }), "_blank", "noopener");
});

// Help -> About (2026-09-30): the versions to quote in a problem report. Thingstudio's own comes from the
// backend (/api/alive); the board's runtime from the last HELLO.
el("btnAbout").addEventListener("click", async () => {
  const lines: string[] = [];
  if (__DEMO__) lines.push(CAN_REACH_BOARD ? "ThingStudio Web: boards over USB (Web Serial), no backend" : "ThingStudio Web: no board in this browser, no backend");
  else try {
    const res = await fetch(`${backendHttpBaseUrl(currentBackendWsUrl())}/api/alive`, { cache: "no-store" });
    const body = (await res.json()) as { version?: string };
    lines.push(`ThingStudio ${body.version ?? "(version not reported)"}`);
  } catch {
    lines.push("ThingStudio (version unknown: can't reach its backend)");
  }
  lines.push(editorVersionLine(__EDITOR_BUILD__));
  const v = EDITOR_TARGET_VERSION;
  lines.push(`Editor expects board runtime ${v.major}.x (built for ${v.major}.${v.minor}.${v.patch})`);
  if (lastHello) {
    const r = lastHello.runtimeVersion;
    lines.push(
      `Connected board: ${lastHello.chipType}, runtime ${r.major}.${r.minor}.${r.patch}` +
        (lastHello.runtimeBuild ? ` (build ${lastHello.runtimeBuild.slice(0, 7)})` : "") +
        (lastHello.chipId ? `, chip id ${lastHello.chipId}` : ""),
    );
  } else {
    lines.push("No board connected");
  }
  lines.push(`Browser: ${navigator.userAgent}`);
  const p = el("aboutVersions");
  p.replaceChildren(...lines.flatMap((l, i) => (i ? [document.createElement("br"), document.createTextNode(l)] : [document.createTextNode(l)])));
  el<HTMLDialogElement>("aboutDialog").showModal();
});

// Install runtime and Remove flow each open the serial port themselves on the backend, so two at once
// fight over the board (2026-09-24, real Pico: four clicks while the first install waited for a reset
// left four installs failing against each other). One at a time; both buttons are disabled while one
// runs. The backend refuses a second job on a busy port too (ws_relay.py's _BUSY_PORTS).
let boardJobRunning = false;

function exclusiveBoardJob(job: () => Promise<void>): () => Promise<void> {
  return async () => {
    if (boardJobRunning) {
      logLine("[busy] an install or Remove flow is still running -- wait for it to finish", "");
      return;
    }
    boardJobRunning = true;
    el<HTMLButtonElement>("btnInstallRuntime").disabled = true;
    el<HTMLButtonElement>("btnRemoveFlow").disabled = true;
    try {
      await job();
    } finally {
      boardJobRunning = false;
      el<HTMLButtonElement>("btnInstallRuntime").disabled = false;
      el<HTMLButtonElement>("btnRemoveFlow").disabled = false;
    }
  };
}

/** Pushes a fresh device-runtime onto the selected port via the backend's
 * raw-REPL bootstrap (backend/src/thingstudio_backend/raw_repl.py +
 * runtime_installer.py, 2026-09-22) -- MVP item 1 (outstanding-items/
 * deploy-runtime-from-editor.md), for a bare board with no listener.py
 * running at all yet, so there's nothing on the other end to answer a
 * framed §13 message and no existing "connect" session to reuse. Backend-
 * relay only, same as the rest of this file's backend-mode controls --
 * updateConnModeUi() hides this button entirely in "direct" mode.
 *
 * NOT yet verified against real hardware -- see raw_repl.py's own header;
 * this session had no board available to confirm the reset/re-enumeration
 * behavior described below actually happens as expected.
 *
 * Uses its own short-lived BackendTransport (same shape as
 * refreshBackendPorts()'s probe), not the shared `transport` -- installing
 * doesn't require an existing connectPort() session (the backend closes
 * whatever it already has open on this WS connection before installing;
 * see BackendTransport.installRuntime()'s own header). If the *editor's*
 * live session happens to already hold this same port open, that's a
 * separate WS connection from the backend's point of view and its serial
 * port claim would conflict with this one -- disconnected first below, and
 * not silently: told to the user, since Deploy/Check status/Disconnect all
 * go stale for that dropped session either way. */
/** Compiles the runtime's .py files to .mpy with the same mpy-cross as flows, so the board loads bytecode
 * instead of compiling source (2026-09-25: on an ESP32-C3, compiling mqtt_as at import grew the heap into
 * memory the WiFi driver needed, and joins failed with "authentication failed"). Plain bytecode, no
 * -march: the runtime has no native code, so one set of files suits every chip. Any failure -- no backend
 * endpoint, mpy-cross not loaded, a file that won't compile -- returns undefined and the install goes
 * ahead from source, as before, with a console line saying so. */
async function precompileRuntime(): Promise<Record<string, string> | undefined> {
  try {
    await mpyReadyPromise;
    const res = await fetch(`${backendHttpBaseUrl(currentBackendWsUrl())}/api/runtime-sources`, { cache: "no-store" });
    if (!res.ok) throw new Error(`backend answered ${res.status}`);
    const body = (await res.json()) as { files?: { name: string; source: string }[] };
    const out: Record<string, string> = {};
    let bytes = 0;
    for (const f of body.files ?? []) {
      const mpy = compileToMpy(f.source, null);
      bytes += mpy.length;
      let bin = "";
      for (let i = 0; i < mpy.length; i++) bin += String.fromCharCode(mpy[i]!);
      out[f.name.replace(/\.py$/, ".mpy")] = btoa(bin);
    }
    logLine(`[install runtime] precompiled ${Object.keys(out).length} runtime files (${Math.round(bytes / 1024)} KB of bytecode)`, "");
    return out;
  } catch (err) {
    logLine(
      `[install runtime] precompile failed, installing from source (${err instanceof Error ? err.message : String(err)})`,
      "err",
    );
    return undefined;
  }
}

// -- Install firmware… -------------------------------------------------------------------------------
// decisions/firmware-catalogue.md (2026-10-25): the shape is Thonny's -- the chip family owns the knowledge
// (tool, chip id, address), a build is a variant inside a family, a board only points at one. The backend
// lists the catalogue and targets and runs the tool; this file owns the dialog.

let fwCatalogue: FirmwareCatalogue | null = null;
let fwFile: FirmwareFile | null = null;
let fwUploaded: { name: string; path: string; family: string | null } | null = null;
let fwFlashing = false;
let fwLogLines = 0;

function fwTransport(): "serial" | "volume" {
  const checked = document.querySelector<HTMLInputElement>('input[name="fwTransport"]:checked');
  return checked?.value === "volume" ? "volume" : "serial";
}

/** The transport a family's tool writes over: esptool a serial port, uf2 a mounted drive. */
function familyTransport(family: FirmwareFamily): "serial" | "volume" {
  return family.tool === "uf2" ? "volume" : "serial";
}

function fwFamilyId(): string {
  return el<HTMLSelectElement>("fwFamily").value;
}

/** Who made the firmware: the Firmware list's words for a catalogue `supplier`. */
const FW_SUPPLIER_LABELS: Record<string, string> = {
  micropython: "Official MicroPython (micropython.org)",
  thingstudio: "ThingStudio custom image",
};

function fwSupplierLabel(supplier: string): string {
  return FW_SUPPLIER_LABELS[supplier] ?? supplier;
}

function fwSelectedBuild(): FirmwareBuild | undefined {
  const id = el<HTMLSelectElement>("fwBuild").value;
  return fwCatalogue?.builds.find((build) => build.id === id);
}

function fwSelectedVersion(): FirmwareVersion | undefined {
  const id = el<HTMLSelectElement>("fwVersion").value;
  return fwSelectedBuild()?.versions.find((version) => version.version === id);
}

/** The target the user chose: a typed path wins, because that is the only way to reach a port or drive the list
 * did not find. Picking from the list clears the typed path, so the two never disagree about which was meant. */
function fwTarget(): string {
  return el<HTMLInputElement>("fwTargetPath").value.trim() || el<HTMLSelectElement>("fwTargets").value;
}

/** An address typed as 0x1000 or 4096, or null for "the family's own". A malformed one is refused rather than
 * silently ignored: the whole point of the field is that the address matters. */
function fwAddress(): number | null {
  const text = el<HTMLInputElement>("fwAddress").value.trim();
  if (!text) return null;
  const value = /^0x[0-9a-f]+$/i.test(text) ? Number.parseInt(text.slice(2), 16) : Number(text);
  if (!Number.isInteger(value) || value < 0) throw new Error(`"${text}" is not an address — use 0x1000 or 4096`);
  return value;
}

function familyLabel(id: string): string {
  return fwCatalogue?.families.find((family) => family.id === id)?.label ?? id;
}

function renderFwFamilies(): void {
  const select = el<HTMLSelectElement>("fwFamily");
  const previous = select.value;
  select.innerHTML = "";
  const families = (fwCatalogue?.families ?? []).filter((family) => familyTransport(family) === fwTransport());
  for (const family of families) select.add(new Option(family.label, family.id));
  if (previous && families.some((family) => family.id === previous)) select.value = previous;
  renderFwSuppliers();
}

/** The firmware makers this family has builds from, MicroPython first. Only a classic ESP32 has a Thingstudio
 * image today, so for the other families the list has one entry. */
function renderFwSuppliers(): void {
  const select = el<HTMLSelectElement>("fwSupplier");
  const previous = select.value;
  select.innerHTML = "";
  const family = fwFamilyId();
  const suppliers = [...new Set((fwCatalogue?.builds ?? []).filter((build) => build.family === family).map((build) => build.supplier))];
  suppliers.sort((a, b) => Number(a === "thingstudio") - Number(b === "thingstudio"));
  if (!suppliers.length) select.add(new Option("(none listed)", ""));
  for (const supplier of suppliers) select.add(new Option(fwSupplierLabel(supplier), supplier));
  if (previous && suppliers.includes(previous)) select.value = previous;
  renderFwBuilds();
}

function renderFwBuilds(): void {
  const select = el<HTMLSelectElement>("fwBuild");
  const previous = select.value;
  select.innerHTML = "";
  const family = fwFamilyId();
  const supplier = el<HTMLSelectElement>("fwSupplier").value;
  const builds = (fwCatalogue?.builds ?? []).filter((build) => build.family === family && build.supplier === supplier);
  if (!builds.length) select.add(new Option("(no build for this chip — choose a file)", ""));
  for (const build of builds) select.add(new Option(build.label, build.id));
  if (previous && builds.some((build) => build.id === previous)) select.value = previous;
  renderFwVersions();
}

function renderFwVersions(): void {
  const select = el<HTMLSelectElement>("fwVersion");
  const previous = select.value;
  select.innerHTML = "";
  const build = fwSelectedBuild();
  for (const version of build?.versions ?? []) {
    const when = version.date ? ` (${version.date})` : "";
    const cached = version.cached ? " — downloaded" : "";
    select.add(new Option(`${version.version}${when}${cached}`, version.version));
  }
  if (previous && build?.versions.some((version) => version.version === previous)) select.value = previous;
  renderFwFileNote();
}

function renderFwFileNote(): void {
  const note = el("fwFileNote");
  const build = fwSelectedBuild();
  if (fwUploaded) {
    note.textContent = fwUploaded.family
      ? `${fwUploaded.name} will be used: esptool reads it as ${familyLabel(fwUploaded.family)}.`
      : `${fwUploaded.name} will be used, at the address under Install options.`;
  } else if (build) {
    const version = fwSelectedVersion();
    const name = build.supplier === "thingstudio" ? "ThingStudio custom image" : build.label;
    const where = version?.cached
      ? `${name} ${version.version} is already downloaded.`
      : `${name} ${version?.version ?? ""} will be downloaded and checked.`;
    note.textContent = build.note ? `${where} ${build.note}` : where;
  } else {
    note.textContent = "No build chosen: pick the file MicroPython publishes for your chip.";
  }
}

/** The family's own address is the placeholder, so the user can see what will happen without typing anything. */
function renderFwAdvanced(): void {
  const family = fwCatalogue?.families.find((item) => item.id === fwFamilyId());
  const build = fwSelectedBuild();
  const effective = build?.address ?? family?.address;
  const address = el<HTMLInputElement>("fwAddress");
  address.placeholder = effective !== undefined ? `0x${effective.toString(16)}` : "family default";
  el("fwAdvanced").hidden = fwTransport() !== "serial";
}

/** Preselect the build the connected (or manually chosen) board names, so a board we know is one click. */
function fwPreselectFromBoard(): void {
  const variant = activeTarget.value?.board?.variant;
  const build = variant ? fwCatalogue?.builds.find((item) => item.id === variant) : undefined;
  if (!build) return;
  const family = fwCatalogue?.families.find((item) => item.id === build.family);
  if (!family || familyTransport(family) !== fwTransport()) return;
  el<HTMLSelectElement>("fwFamily").value = family.id;
  renderFwSuppliers();
  el<HTMLSelectElement>("fwSupplier").value = build.supplier;
  renderFwBuilds();
  el<HTMLSelectElement>("fwBuild").value = build.id;
  renderFwVersions();
}

async function refreshFirmwareTargets(): Promise<void> {
  const transport = fwTransport();
  const select = el<HTMLSelectElement>("fwTargets");
  const note = el("fwTargetsNote");
  const error = el("fwError");
  const word = transport === "serial" ? "port" : "drive";
  el<HTMLInputElement>("fwTargetPath").placeholder = transport === "serial" ? "/dev/ttyUSB0" : "/Volumes/RPI-RP2";
  error.textContent = "";
  note.textContent = "";
  select.innerHTML = "";
  try {
    const targets = await listFirmwareTargets(currentBackendWsUrl(), transport);
    for (const target of targets) {
      const label = target.model ? `${target.label} -- ${target.model}` : target.label;
      select.add(new Option(label, target.value));
    }
    if (targets.length) {
      // A ⟳ that finds the same list changes nothing visible, so say what it found: otherwise a refresh looks
      // like a dead button (2026-10-25).
      note.textContent = `${targets.length} ${word}${targets.length === 1 ? "" : "s"} found.`;
      return;
    }
    select.add(new Option(transport === "serial" ? "(no serial ports found)" : "(no mounted drives found)", ""));
    note.textContent =
      transport === "serial"
        ? "None found: hold BOOT and tap RESET, then ⟳."
        : "None found: hold BOOTSEL while plugging the board in, then ⟳.";
  } catch (err) {
    select.add(new Option("(could not list targets)", ""));
    error.textContent = err instanceof Error ? err.message : String(err);
  }
}

if (__DEMO__ && CAN_REACH_BOARD) {
  // Online, flashing is the job of Set up a board (setup.html, served as /setup): one flasher, used from the page and from here.
  el("btnInstallFirmware").addEventListener("click", () => window.open("/setup", "_blank", "noopener"));
}

// --- Install firmware: the simple dialog (2026-12-09, Mike: the install page's flasher is clear, the App's much less so)
// The install page's steps, over the backend: pick the port, Connect (esptool reads the chip), pick an image for that
// chip, confirm the erase, write with a percentage, then Install runtime. Every build, version, file and option stays
// in the advanced dialog, one button away.

let flKind: "esp" | "uf2" | "other" = "esp";
let flDetected: { port: string; family: string; psramMB: number | null } | null = null;
let flBusy = false;
let flDonePort = "";
/** Drive path -> its Board-ID and the bootloader's name for the board, from the last drive list. */
const flDriveModels = new Map<string, string>();
const flDriveNames = new Map<string, string>();

function flStatus(text: string, cls: "" | "ok" | "err" = ""): void {
  const line = el("flStatus");
  line.className = cls === "ok" ? "dialog-ok" : cls === "err" ? "dialog-error" : "dialog-note";
  line.textContent = text;
}

function flSetProgress(value: number): void {
  el<HTMLProgressElement>("flProgress").value = value;
  el("flPct").textContent = `${value}%`;
}

/** A .uf2 the user picked in the simple dialog, which replaces the listed image. */
function flUf2File(): File | null {
  return el<HTMLInputElement>("flUf2File").files?.[0] ?? null;
}

function flImages(kind: "esp" | "uf2"): ImageChoice[] {
  const builds = fwCatalogue?.builds ?? [];
  if (kind === "esp") return flDetected ? imageChoices(builds, flDetected.family, flDetected.psramMB) : [];
  // Only the images for the chip whose definition claims this drive; none for a drive no definition claims.
  const family = uf2FamilyForBoard(fwCatalogue?.families ?? [], flDriveModels.get(el<HTMLSelectElement>("flDrive").value));
  return family ? imageChoices(builds, family) : [];
}

function flUpdateWrite(): void {
  const write = el<HTMLButtonElement>("flWrite");
  write.disabled =
    flBusy ||
    (flKind === "esp"
      ? !flDetected || !el<HTMLSelectElement>("flImage").value || !el<HTMLInputElement>("flConfirm").checked
      : !el<HTMLSelectElement>("flDrive").value ||
        !(el<HTMLSelectElement>("flUf2Image").value || flUf2File()) ||
        !el<HTMLInputElement>("flUf2Confirm").checked);
  el<HTMLButtonElement>("flConnect").disabled = flBusy;
}

async function flFillTargets(selectId: string, transport: "serial" | "volume"): Promise<void> {
  const select = el<HTMLSelectElement>(selectId);
  select.innerHTML = "";
  try {
    // Drives: only a board's bootloader drive (one with a UF2 model), never the computer's own disks (2026-12-09:
    // the list's first entry was a Time Machine backup). Advanced… still lists every volume.
    const all = await listFirmwareTargets(currentBackendWsUrl(), transport);
    const targets = transport === "volume" ? all.filter((target) => target.model) : all;
    if (transport === "volume") {
      flDriveModels.clear();
      flDriveNames.clear();
      for (const target of targets) {
        flDriveModels.set(target.value, target.model ?? "");
        if (target.boardName) flDriveNames.set(target.value, target.boardName);
      }
    }
    for (const target of targets) {
      const name = target.boardName ?? target.model;
      select.add(new Option(name && name !== target.label ? `${target.label} -- ${name}` : target.label, target.value));
    }
    if (!targets.length) {
      select.add(new Option(transport === "serial" ? "(no serial ports found: plug the board in, then ⟳)" : "(no drives found: hold BOOTSEL while plugging in, then ⟳)", ""));
    } else if (transport === "serial") {
      // The board's port, not the computer's own or a Bluetooth one (2026-12-08: three ports listed, one the board).
      const usb = targets.find((target) => /usb|acm|com\d/i.test(target.value + target.label));
      if (usb) select.value = usb.value;
    }
  } catch (err) {
    select.add(new Option("(could not list them)", ""));
    flStatus(err instanceof Error ? err.message : String(err), "err");
  }
  if (transport === "volume") flFillUf2Images();
  flUpdateWrite();
}

/** The images for the chosen drive's chip only (all UF2 images when the drive's chip isn't one we know). */
function flFillUf2Images(): void {
  const select = el<HTMLSelectElement>("flUf2Image");
  select.innerHTML = "";
  const images = flImages("uf2");
  for (const image of images) select.add(new Option(image.label, image.value));
  const drive = el<HTMLSelectElement>("flDrive").value;
  if (drive && images.length === 0) {
    // A UF2 board this install has no image for (a SAMD Feather, a TinyUF2 ESP32...). Most such boards run
    // MicroPython fine; it just isn't in our list. Name the board and say where its image is (AGENTS.md,
    // "Unsupported boards: expect them anyway"; Mike, 2026-12-09).
    select.add(new Option("(none listed for this board: pick your own .uf2 below)", ""));
    el<HTMLDetailsElement>("flUf2Own").open = true;
    const name = flDriveNames.get(drive) ?? flDriveModels.get(drive) ?? "this board";
    flStatus(`${name}: get MicroPython for it from micropython.org/download, then pick that .uf2 below and Write it.`);
  } else if (flKind === "uf2") {
    flStatus("");
  }
}

function flChoose(kind: "esp" | "uf2" | "other"): void {
  flKind = kind;
  el("flEsp").hidden = kind !== "esp";
  el("flUf2").hidden = kind !== "uf2";
  // Anything else that runs MicroPython: this dialog can't write it, so it says where to get MicroPython and to come
  // back for the runtime (Mike, 2026-12-09).
  el("flOther").hidden = kind !== "other";
  el<HTMLButtonElement>("flWrite").hidden = kind === "other";
  el("flKindEsp").classList.toggle("chosen", kind === "esp");
  el("flKindUf2").classList.toggle("chosen", kind === "uf2");
  el("flKindOther").classList.toggle("chosen", kind === "other");
  flStatus("");
  if (kind === "other") {
    // nothing to list
  } else if (kind === "uf2") {
    void flFillTargets("flDrive", "volume");
  } else {
    void flFillTargets("flPort", "serial");
  }
  flUpdateWrite();
}

function openFlashDialog(): void {
  flDetected = null;
  flBusy = false;
  flDonePort = "";
  el("flChosen").hidden = true;
  el("flBar").hidden = true;
  el<HTMLInputElement>("flConfirm").checked = false;
  el<HTMLInputElement>("flUf2Confirm").checked = false;
  el<HTMLInputElement>("flUf2File").value = "";
  el<HTMLDetailsElement>("flUf2Own").open = false;
  el<HTMLButtonElement>("flWrite").hidden = false;
  el<HTMLButtonElement>("flRuntime").hidden = true;
  el("flClose").textContent = "Cancel";
  const dialog = el<HTMLDialogElement>("flashDialog");
  dialog.returnValue = "";
  dialog.showModal();
  void (async () => {
    try {
      fwCatalogue = await listFirmwareCatalogue(currentBackendWsUrl());
    } catch (err) {
      fwCatalogue = null;
      flStatus(err instanceof Error ? err.message : String(err), "err");
    }
    flChoose(flKind);
  })();
}

/** Writing needs the port to itself: an editor session on it goes first, said in the console. */
async function flReleasePort(): Promise<void> {
  if (!transport.isConnected) return;
  logLine("[firmware] disconnecting first -- writing needs the port to itself", "");
  await transport.disconnect();
  setConnectedUi(false);
}

async function flConnect(): Promise<void> {
  const port = el<HTMLSelectElement>("flPort").value;
  if (!port) {
    flStatus("No port chosen: plug the board in, click ⟳ and pick its port.", "err");
    return;
  }
  flBusy = true;
  flDetected = null;
  el("flChosen").hidden = true;
  flUpdateWrite();
  try {
    await flReleasePort();
    flStatus("Talking to the chip's bootloader…");
    const found = await detectFirmwareChip(currentBackendWsUrl(), port);
    if (!found.family) {
      flStatus(`Found ${found.description}. This install has no image for that chip: get one from micropython.org/download and write it with Advanced…`, "err");
      return;
    }
    flDetected = { port, family: found.family, psramMB: embeddedPsramMB(found.features) };
    const select = el<HTMLSelectElement>("flImage");
    select.innerHTML = "";
    const images = flImages("esp");
    for (const image of images) select.add(new Option(image.label, image.value));
    el("flChip").textContent = `Found ${found.description}.`;
    el("flNote").textContent = images[0]?.build.note ?? "";
    el<HTMLInputElement>("flConfirm").checked = false;
    el("flChosen").hidden = false;
    flStatus(images.length ? "Pick an image, tick the box, then Write it." : "No image for this chip in the catalogue: use Advanced… to write your own file.");
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    flStatus(text, "err");
    logLine(`[firmware] ${text}`, "err");
    showFailure("No bootloader", { text, doc: DOC_INSTALL_MICROPYTHON });
  } finally {
    flBusy = false;
    flUpdateWrite();
  }
}

async function flWrite(): Promise<void> {
  if (flKind === "other") return;
  const esp = flKind === "esp";
  const ownFile = esp ? null : flUf2File();
  const listed = flImages(flKind).find((item) => item.value === el<HTMLSelectElement>(esp ? "flImage" : "flUf2Image").value);
  const target = esp ? flDetected?.port ?? "" : el<HTMLSelectElement>("flDrive").value;
  if ((!listed && !ownFile) || !target) return;
  const image = { label: ownFile ? ownFile.name : listed!.label };
  const wsUrl = currentBackendWsUrl();
  flBusy = true;
  fwFlashing = true;
  flUpdateWrite();
  el("flBar").hidden = false;
  flSetProgress(0);
  try {
    await flReleasePort();
    // A UF2 board comes back as a serial port; note the ones there now, so the new one can be found after.
    const portsBefore = esp ? new Set<string>() : new Set((await listFirmwareTargets(wsUrl, "serial")).map((target) => target.value));
    await flashBoard(
      {
        transport: esp ? "serial" : "volume",
        target,
        family: ownFile ? "" : listed!.build.family,
        build: ownFile ? "" : listed!.build.id,
        version: ownFile ? "" : listed!.version,
        file: ownFile ? { name: ownFile.name, body: ownFile } : null,
        address: null,
        baud: null,
        noStub: false,
        erase: true,
      },
      {
        uploadImage: (name, body) => uploadFirmwareImage(wsUrl, name, body),
        startFlash: (request) => startFirmwareFlash(wsUrl, request),
        getJob: (id) => getFirmwareJob(wsUrl, id),
        onStatus: () => flStatus(`Downloading and checking ${image.label}…`),
        onProgress: (job) => {
          flSetProgress(job.progress);
          flStatus(job.step === "download" ? `Downloading and checking ${image.label}…` : `Erasing and writing ${image.label}. Don't unplug the board.`);
        },
      },
    );
    flSetProgress(100);
    // A file of the user's own is MicroPython from micropython.org, which needs the runtime.
    const needsRuntime = ownFile ? true : needsRuntimeInstall(listed!.build);
    const written = `Written: ${image.label}.`;
    let newPort = "";
    if (!esp) {
      // The board restarts as a serial port: find it, so Install runtime needs no rescan (Mike, 2026-12-09).
      flStatus(`${written} Waiting for the board to come back as a serial port…`);
      newPort = await flWaitForNewPort(wsUrl, portsBefore);
    }
    const next = !esp
      ? newPort
        ? ` The board is back on ${newPort}. Click Install runtime.`
        : " The board restarts by itself as a serial port, but none appeared in 20 s. Unplug it and plug it back in, click ⟳ by the port list, then Tools → Install runtime…."
      : needsRuntime
        ? " ThingStudio also needs its runtime on the board: click Install runtime."
        : " Click Connect to start using the board.";
    flStatus(written + next, "ok");
    logLine(`[firmware] ${written}${next}`, "ok");
    el<HTMLButtonElement>("flWrite").hidden = true;
    el("flClose").textContent = "Close";
    flDonePort = esp ? target : newPort;
    el<HTMLButtonElement>("flRuntime").hidden = !(needsRuntime && flDonePort);
  } catch (err) {
    const text = err instanceof Error ? err.message : String(err);
    flStatus(text, "err");
    logLine(`[firmware] ${text}`, "err");
    showFailure("Write failed", { text });
  } finally {
    flBusy = false;
    fwFlashing = false;
    flUpdateWrite();
  }
}

/** A serial port that wasn't in `before`, polled for up to 20 s; "" if none came. */
async function flWaitForNewPort(wsUrl: string, before: ReadonlySet<string>): Promise<string> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1000));
    try {
      const found = (await listFirmwareTargets(wsUrl, "serial")).find((target) => !before.has(target.value));
      if (found) return found.value;
    } catch {
      // the backend's list failed once; the next pass asks again
    }
  }
  return "";
}

if (!__DEMO__) {
  el("flKindEsp").addEventListener("click", () => flChoose("esp"));
  el("flKindUf2").addEventListener("click", () => flChoose("uf2"));
  el("flKindOther").addEventListener("click", () => flChoose("other"));
  el("flRefresh").addEventListener("click", () => void flFillTargets("flPort", "serial"));
  el("flRefreshDrives").addEventListener("click", () => void flFillTargets("flDrive", "volume"));
  el("flPort").addEventListener("change", () => {
    flDetected = null;
    el("flChosen").hidden = true;
    flUpdateWrite();
  });
  el("flConnect").addEventListener("click", () => void flConnect());
  el("flDrive").addEventListener("change", flFillUf2Images);
  el("flUf2File").addEventListener("change", flUpdateWrite);
  for (const id of ["flImage", "flConfirm", "flDrive", "flUf2Image", "flUf2Confirm"]) el(id).addEventListener("change", flUpdateWrite);
  el("flImage").addEventListener("change", () => {
    el("flNote").textContent = flImages("esp").find((item) => item.value === el<HTMLSelectElement>("flImage").value)?.build.note ?? "";
  });
  el("flWrite").addEventListener("click", () => void flWrite());
  // A write in flight keeps the dialog open: closing it would leave the job running with nothing saying so.
  el<HTMLDialogElement>("flashDialog").addEventListener("cancel", (event) => {
    if (flBusy) event.preventDefault();
  });
  el("flAdvanced").addEventListener("click", () => {
    if (flBusy) return;
    el<HTMLDialogElement>("flashDialog").close();
    openAdvancedFirmwareDialog();
  });
  el("flRuntime").addEventListener("click", async () => {
    el<HTMLDialogElement>("flashDialog").close();
    await refreshBackendPorts();
    const select = el<HTMLSelectElement>("backendPortSelect");
    if (Array.from(select.options).some((option) => option.value === flDonePort)) select.value = flDonePort;
    el<HTMLButtonElement>("btnInstallRuntime").click();
  });
}

if (!__DEMO__) {
  el("btnInstallFirmware").addEventListener("click", () => openFlashDialog());
}

function openAdvancedFirmwareDialog(): void {
  fwFile = null;
  fwUploaded = null;
  fwLogLines = 0;
  el<HTMLInputElement>("fwFile").value = "";
  el<HTMLInputElement>("fwTargetPath").value = "";
  el<HTMLInputElement>("fwAddress").value = "";
  el<HTMLSelectElement>("fwBaud").value = "";
  el<HTMLInputElement>("fwNoStub").checked = false;
  el<HTMLInputElement>("fwErase").checked = true;
  // A finished flash offers one thing to do next: close. Flash comes back only if the user changes something.
  el("fwClose").textContent = "Cancel";
  el<HTMLButtonElement>("fwFlash").hidden = false;
  el("fwLog").hidden = true;
  el("fwLog").textContent = "";
  el("fwError").textContent = "";
  el("fwProgress").textContent = "";
  el("fwTargets").innerHTML = "";
  const dialog = el<HTMLDialogElement>("firmwareDialog");
  dialog.returnValue = "";
  dialog.showModal();
  void (async () => {
    try {
      fwCatalogue = await listFirmwareCatalogue(currentBackendWsUrl());
      el("fwCatalogueNote").textContent = catalogueLine(fwCatalogue.catalogue);
    } catch (err) {
      fwCatalogue = null;
      el("fwCatalogueNote").textContent = "";
      el("fwError").textContent = err instanceof Error ? err.message : String(err);
    }
    renderFwFamilies();
    fwPreselectFromBoard();
    renderFwAdvanced();
    await refreshFirmwareTargets();
  })();
}

if (!__DEMO__) {

  for (const radio of Array.from(document.querySelectorAll<HTMLInputElement>('input[name="fwTransport"]'))) {
    radio.addEventListener("change", () => {
      renderFwFamilies();
      renderFwAdvanced();
      void refreshFirmwareTargets();
    });
  }

  el("fwRefreshTargets").addEventListener("click", () => void refreshFirmwareTargets());
  el("fwTargets").addEventListener("change", () => {
    el<HTMLInputElement>("fwTargetPath").value = "";
    fwButtonsForNewChoice();
  });
  el("fwFamily").addEventListener("change", () => {
    fwButtonsForNewChoice();
    renderFwSuppliers();
    renderFwAdvanced();
  });
  el("fwSupplier").addEventListener("change", () => {
    fwButtonsForNewChoice();
    fwFile = null;
    fwUploaded = null;
    el<HTMLInputElement>("fwFile").value = "";
    renderFwBuilds();
    renderFwAdvanced();
  });
  el("fwBuild").addEventListener("change", () => {
    fwButtonsForNewChoice();
    renderFwAdvanced();
    // Picking a catalogue build drops a file the user had chosen: one answer to "what goes on the board".
    fwFile = null;
    fwUploaded = null;
    el<HTMLInputElement>("fwFile").value = "";
    renderFwVersions();
    renderFwFileNote();
  });
  el("fwVersion").addEventListener("change", () => {
    fwButtonsForNewChoice();
    renderFwFileNote();
  });
}

// A file is uploaded as soon as it is picked, because the image's own header says which chip it is for -- the
// family comes from the file, not from the user guessing.
if (!__DEMO__) {
  el<HTMLInputElement>("fwFile").addEventListener("change", (event) => {
    const input = event.target as HTMLInputElement;
    const picked = input.files?.[0];
    fwFile = null;
    fwUploaded = null;
    if (!picked) {
      renderFwFileNote();
      return;
    }
    fwButtonsForNewChoice();
    void (async () => {
      el("fwProgress").textContent = `uploading ${picked.name}`;
      try {
        const saved = await uploadFirmwareImage(currentBackendWsUrl(), picked.name, picked);
        fwUploaded = { name: saved.name, path: saved.path, family: saved.family };
        if (saved.family) {
          const family = fwCatalogue?.families.find((item) => item.id === saved.family);
          if (family && familyTransport(family) === fwTransport()) el<HTMLSelectElement>("fwFamily").value = family.id;
        }
        renderFwSuppliers();
        renderFwVersions();
        el("fwProgress").textContent = "";
        renderFwFileNote();
      } catch (err) {
        el("fwProgress").textContent = "";
        el("fwError").textContent = err instanceof Error ? err.message : String(err);
      }
    })();
  });
}

// A flash in flight keeps the dialog open: closing it would leave the job running with nothing saying so.
if (!__DEMO__) {
  el<HTMLDialogElement>("firmwareDialog").addEventListener("cancel", (event) => {
    if (fwFlashing) event.preventDefault();
  });

  el("fwFlash").addEventListener("click", (event) => {
    // Flash before the dialog closes, so a refusal is shown in it rather than lost.
    event.preventDefault();
    void runFirmwareFlash();
  });
}

/** Changing any choice after a finished flash means there is something new to flash, so the buttons go back. */
function fwButtonsForNewChoice(): void {
  if (el("fwClose").textContent !== "Close") return;
  el("fwClose").textContent = "Cancel";
  el<HTMLButtonElement>("fwFlash").hidden = false;
  el("fwProgress").className = "dialog-note";
  el("fwProgress").textContent = "";
}

function appendFwLog(job: FirmwareJobState): void {
  const log = el("fwLog");
  const lines = job.log ?? [];
  if (lines.length <= fwLogLines) return;
  log.hidden = false;
  log.textContent += lines.slice(fwLogLines).join("\n") + "\n";
  fwLogLines = lines.length;
  log.scrollTop = log.scrollHeight;
}

async function runFirmwareFlash(): Promise<void> {
  if (fwFlashing) return;
  let address: number | null = null;
  try {
    address = fwAddress();
  } catch (err) {
    el("fwError").textContent = err instanceof Error ? err.message : String(err);
    return;
  }
  const baudText = el<HTMLSelectElement>("fwBaud").value;
  // One answer to "what goes on the board": a file the user picked, or the catalogue build. The backend refuses
  // both, so the choice never carries both.
  const hasFile = Boolean(fwFile || fwUploaded);
  const choice: FirmwareChoice = {
    transport: fwTransport(),
    target: fwTarget(),
    family: fwFamilyId(),
    build: hasFile ? "" : el<HTMLSelectElement>("fwBuild").value,
    version: hasFile ? "" : el<HTMLSelectElement>("fwVersion").value,
    file: fwFile,
    imagePath: fwUploaded?.path,
    address,
    baud: baudText ? Number(baudText) : null,
    noStub: el<HTMLInputElement>("fwNoStub").checked,
    erase: el<HTMLInputElement>("fwErase").checked,
  };
  const problem = choiceProblem(choice, fwCatalogue?.families ?? [], fwCatalogue?.builds ?? []);
  if (problem) {
    el("fwError").textContent = problem;
    return;
  }
  const wsUrl = currentBackendWsUrl();
  fwFlashing = true;
  el<HTMLButtonElement>("fwFlash").disabled = true;
  el("fwError").textContent = "";
  el("fwProgress").className = "dialog-note";
  el("fwProgress").textContent = "";
  try {
    await flashBoard(choice, {
      uploadImage: (name, body) => uploadFirmwareImage(wsUrl, name, body),
      startFlash: (request) => startFirmwareFlash(wsUrl, request),
      getJob: (id) => getFirmwareJob(wsUrl, id),
      onStatus: (line) => {
        el("fwProgress").className = "dialog-note";
        el("fwProgress").textContent = line;
      },
      onProgress: (job) => {
        el("fwProgress").className = "dialog-note";
        el("fwProgress").textContent = jobLine(job);
        appendFwLog(job);
      },
    });
    const flashedBuild = hasFile ? undefined : fwSelectedBuild();
    const flashedName = fwFile?.name ?? fwUploaded?.name;
    const summary = doneLine(flashedBuild, flashedName);
    // Green and bold: "Flashed." in the same dim grey as the progress percentages read as one more status line
    // and got missed (Mike, 2026-10-25).
    el("fwProgress").className = "dialog-ok";
    el("fwProgress").textContent = summary;
    // Nothing left to flash: one button, and it says what it does (2026-10-25, Mike: "Cancel ... still says
    // Flash" is confusing once the job is done).
    el("fwClose").textContent = "Close";
    el<HTMLButtonElement>("fwFlash").hidden = true;
    logLine(`[firmware] ${summary}`, "ok");
    if (needsRuntimeInstall(flashedBuild, flashedName)) {
      el("installRuntimeNextText").textContent = summary;
      el<HTMLDialogElement>("installRuntimeNextDialog").showModal();
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    el("fwError").textContent = message;
    logLine(`[firmware] ${message}`, "err");
  } finally {
    fwFlashing = false;
    el<HTMLButtonElement>("fwFlash").disabled = false;
  }
}

/** Install runtime in the online editor: the same raw-REPL install as the install page (install/runtime.ts), on the
 * connected board's port or one the user picks. */
async function installRuntimeInBrowser(): Promise<void> {
  let port = transport instanceof WebSerialTransport ? transport.port : null;
  if (!port) {
    try {
      port = await (navigator as unknown as { serial: { requestPort(): Promise<WebSerialPort> } }).serial.requestPort();
    } catch {
      logLine("[install runtime] no port chosen", "");
      return;
    }
  } else {
    if (!boardAtPrompt && lastHelloVersion !== null) {
      // A running listener ignores Ctrl-C: ask it to stop at the prompt first (2026-09-24).
      await transport.send({ type: "STOP_TO_PROMPT" }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 300));
    }
    logLine("[install runtime] disconnecting first -- installing needs the port to itself", "");
    await transport.disconnect();
    setConnectedUi(false);
  }
  logLine("[install runtime] checking the board, then installing the runtime -- this resets the board", "");
  const result = await installRuntimeOn(port, (text) => logLine(`[install runtime] ${text}`, ""), () => undefined);
  if (!result.ok) {
    const advice = result.advice ?? { text: "unknown failure" };
    logAdvice("[install runtime failed]", advice, "err");
    showFailure("Install runtime failed", advice);
    return;
  }
  logLine(`[install runtime OK] on ${result.machine ?? "the board"}. Done: it restarts by itself. Click "Connect" and pick its port.`, "ok");
}

if (CAN_REACH_BOARD) {
  el("btnInstallRuntime").addEventListener("click", exclusiveBoardJob(async () => {
    if (__DEMO__) {
      await installRuntimeInBrowser();
      return;
    }
    const wsUrl = currentBackendWsUrl();
    const portName = el<HTMLSelectElement>("backendPortSelect").value;
    if (!portName) {
      logLine('[install runtime failed] choose a serial port from the list first (⟳ next to it looks for boards again)', "err");
      return;
    }
    if (parsePortSelection(portName).kind !== "serial") {
      logLine("[install runtime failed] installing the runtime needs the board on USB -- choose its serial port", "err");
      return;
    }
    if (transport.isConnected) {
      // The running listener ignores Ctrl-C, and a Pico doesn't reset when the port opens, so ask a
      // board that's still answering to stop at the prompt first -- same as "Remove flow" (2026-09-24).
      // Otherwise the backend keeps trying and asks for a reset or replug.
      if (!boardAtPrompt && lastHelloVersion !== null) {
        try {
          await transport.send({ type: "STOP_TO_PROMPT" });
          await new Promise((r) => setTimeout(r, 300));
        } catch {
          // The backend's own wait-for-a-prompt covers this.
        }
      }
      logLine("[install runtime] disconnecting the current session first -- installing needs exclusive use of the port", "");
      await transport.disconnect();
      setConnectedUi(false);
    }
    const compiled = await precompileRuntime();
    logLine(`[install runtime] checking the board on ${portName}, then installing the runtime -- this resets the board`, "");
    const installer = new BackendTransport({ onDebugLine: (line) => logLine(`[backend] ${line}`, "") });
    try {
      await installer.open(wsUrl);
      await installer.installRuntime(
        portName,
        undefined,
        (p) => logLine(`[install runtime] ${p.index}/${p.total} ${p.file}`, ""),
        undefined,
        (text) => logLine(`[install runtime] ${text}`, ""),
        compiled,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const diagnosis = err instanceof InstallRuntimeError ? err.diagnosis : null;
      const advice = explainInstallFailure(message, diagnosis);
      logAdvice("[install runtime failed]", advice, "err");
      showFailure("Install runtime failed", advice);
      return;
    } finally {
      await installer.disconnect();
    }
    // installRuntime() resolving means the backend pushed every file and
    // hard-reset the board (raw_repl.py's install_runtime()) -- the backend
    // deliberately does not auto-reconnect afterward (USB re-enumeration
    // timing after a reset isn't something to chase per board, per CLAUDE.md's
    // "make the failure legible instead" corollary), so this editor doesn't
    // either. The board is rebooting into the newly-installed listener as
    // this line prints; "⟳ ports" may need a moment before the port
    // reappears if the OS re-enumerates the device.
    logLine('[install runtime OK] Done: the board restarts by itself. Click "Connect" (⟳ the port list if it\'s missing).', "ok");
  }));

  el("btnConnect").addEventListener("click", async () => {
    lastHelloVersion = null;
    lastHelloChipType = null;
    if (!__DEMO__) void loadUserDefinitions();
    const mode = currentConnMode();

    if (__DEMO__ || mode === "direct") {
      // Frozen fallback per design doc §4's 2026-08-16 addendum: local-only,
      // no remote access, no auth story -- kept alongside the backend path
      // rather than retired. Genuinely still useful, not just legacy: it
      // needs no backend process installed or running at all (lowest-
      // friction path for a quick one-off session), and it stays usable as
      // an independent fallback if the backend itself is ever the thing
      // that's broken. All new investment still goes into the backend path
      // per that same addendum -- this mode is deliberately not being
      // extended further here.
      const nav = navigator as unknown as { serial?: { requestPort(): Promise<WebSerialPort> } };
      if (!nav.serial) {
        logLine('[Web Serial API not available -- use Chrome, Edge or Firefox, served over http(s)://, or switch to "Via backend"]', "err");
        return;
      }
      const t = new WebSerialTransport(transportEvents);
      let port: WebSerialPort;
      try {
        port = await nav.serial.requestPort();
      } catch (err) {
        // Nothing picked (or the picker closed when the window lost focus) is a cancel, not a failure.
        if (err instanceof Error && err.name === "NotFoundError") {
          logLine("[connect] no port chosen", "");
          return;
        }
        const text = `The browser didn't open the port list (${err instanceof Error ? err.message : String(err)}). Allow this site to use serial ports (the icon left of the address), then click Connect again.`;
        logLine(`[connect failed] ${text}`, "err");
        showFailure("Couldn't open the port list", { text });
        return;
      }
      try {
        await t.connect(port, undefined, signalsAfterOpen(port.getInfo?.() ?? {}));
      } catch (err) {
        const text = err instanceof Error ? err.message : String(err);
        logLine(`[connect failed] ${text}`, "err");
        showFailure("Connect failed", { text, doc: DOC_BOARD_WONT_CONNECT });
        return;
      }
      transport = t;
      setConnectedUi(true);
      logLine("[connected @ 115200 baud, direct WebSerial]", "");
    } else if (!__DEMO__) {
      const wsUrl = currentBackendWsUrl();
      const portName = el<HTMLSelectElement>("backendPortSelect").value;
      const selection = parsePortSelection(portName);
      if (selection.kind === "none" || selection.kind === "manual") {
        logLine('[connect failed] choose a serial port or a WiFi board from the list first (⟳ next to it looks for boards again)', "err");
        return;
      }
      if (selection.kind === "network") {
        const t = new BackendTransport(transportEvents);
        try {
          await t.open(wsUrl);
        } catch (err) {
          logLine(`[connect failed] ${err instanceof Error ? err.message : String(err)}`, "err");
          return;
        }
        if (!(await connectOverNetwork(t, selection.host, selection.tcpPort))) {
          await t.disconnect().catch(() => undefined);
          return;
        }
        transport = t;
        setConnectedUi(true);
        logLine(`[connected over WiFi via backend -- ${selection.host}]`, "");
        await requestHelloOrExplain();
        return;
      }
      const t = new BackendTransport(transportEvents);
      try {
        await t.open(wsUrl);
        await t.connectPort(portName);
      } catch (err) {
        // connectPort() rejections carry the backend's own NODE_ERROR text
        // (serial_relay.py's SerialRelayError) verbatim; open() rejections
        // (backend unreachable) don't and shouldn't be pattern-matched
        // against connect-failure causes they were never meant to describe.
        const message = err instanceof Error ? err.message : String(err);
        const explained = message.startsWith("NODE_ERROR:") ? explainBackendConnectError(message) : message;
        logLine(`[connect failed] ${explained}`, "err");
        showFailure("Connect failed", { text: explained, doc: DOC_BOARD_WONT_CONNECT });
        try {
          await t.disconnect();
        } catch {
          // best-effort cleanup of a half-open socket -- not worth its own error path
        }
        return;
      }
      transport = t;
      setConnectedUi(true);
      logLine(`[connected @ 115200 baud via backend -- ${wsUrl}, port ${portName}]`, "");
    }

    // Same for both connection modes -- transport.send() doesn't care which one is live.
    await requestHelloOrExplain();
  });
}

/** Sends HELLO_REQUEST and waits up to HELLO_WAIT_MS for a HELLO. On timeout, says what the board
 * did print instead and what to do next (board-diagnosis.ts) -- road-to-mvp.md's "no silent
 * failure". Used by both Connect and Check status.
 *
 * Why actively ask rather than wait (2026-09-05, real RP2040 hardware -- no reset button on the
 * Pico W): listener.py's _send_hello() only runs once, at boot, so a board that's been running a
 * while already sent its one HELLO long before this connection existed. HELLO_REQUEST
 * (messages.ts) gets a fresh one with no side effects. The wait starts before sending, so a fast
 * reply can't race past it.
 *
 * Why the timeout message classifies instead of guessing (2026-09-23, real ESP32-S2 with no
 * MicroPython): the old fixed text sent the user to a terminal script that no longer applies and
 * never considered that MicroPython itself might be missing. A board with MicroPython but no
 * runtime echoes the framed request back as a SyntaxError (learnings/hardware-bringup-hil-rig.md,
 * 2026-09-18); a board with no MicroPython prints nothing. */
async function requestHelloOrExplain(): Promise<void> {
  debugLinesSinceRequest = [];
  const helloP = waitForMessage((m) => m.type === "HELLO", HELLO_WAIT_MS);
  helloRequestsPending += 1;
  try {
    try {
      await transport.send({ type: "HELLO_REQUEST" });
    } catch (err) {
      // send() failing means the wait below times out the normal way -- the send error itself is
      // still worth showing.
      logLine(`[check status failed] ${err instanceof Error ? err.message : String(err)}`, "err");
    }
    try {
      await helloP;
    } catch {
      if (!transport.isConnected) return; // disconnected meanwhile: the disconnect is already reported
      let reply = classifyDebugLines(debugLinesSinceRequest);
      if (reply === "runtime") {
        // Booting: one longer wait, asked again so a request lost during boot doesn't matter. Then the answer.
        const bootP = waitForMessage((m) => m.type === "HELLO", HELLO_BOOT_WAIT_MS);
        await transport.send({ type: "HELLO_REQUEST" }).catch(() => undefined);
        try {
          await bootP;
          return;
        } catch {
          if (!transport.isConnected) return;
          reply = classifyDebugLines(debugLinesSinceRequest);
        }
      }
      const advice = explainNoHello(reply);
      logAdvice("[no HELLO]", advice, "err");
      if (reply !== "runtime") showFailure("No reply from the board", advice);
    }
  } finally {
    helloRequestsPending -= 1;
  }
}

if (CAN_REACH_BOARD) {
  el("btnCheckStatus").addEventListener("click", async () => {
    // Same HELLO_REQUEST as the Connect handler above, available any time
    // while connected -- no reset, no redeploy, just "tell me what you are
    // right now." transport.onMessage already logs the resulting HELLO (and
    // re-runs both version checks) the same way any other HELLO does.
    await requestHelloOrExplain();
  });

  el("btnDisconnect").addEventListener("click", async () => {
    await transport.disconnect();
    setConnectedUi(false);
  });
}

// --- Flow dependencies (2026-10-07, docs/working-notes/flow-dependencies-scoping.md) ----------------
// A board holds only the libraries its flow imports, in /lib. Before DEPLOY, the editor works out which
// libraries the compiled flow imports (flow-dependencies.ts), compiles them to .mpy, sends the ones the
// board doesn't already have (DEP_PUT, one per library), then names the full set in DEPLOY so the board
// can refuse cleanly if one is missing and remove the ones no longer used.

// What the connected board holds in /lib, {name: hash}: from HELLO, then kept up to date by this
// editor's own DEP_PUTs and deploys. null = unknown (no HELLO yet, or a refused deploy said it was
// wrong), in which case every needed library is sent.
let boardDependencies: Record<string, string> | null = null;
// Module names of every library in the last fetched library list -- lets a deploy's ImportError tell
// "Thingstudio's library" from "a firmware module this board lacks" (import-error-help.ts).
let libraryModules = new Set<string>();

/** Installs the libraries `source` imports on the board. Returns {name: hash} for DEPLOY, or null
 * after logging why the deploy can't go ahead. */
async function installFlowDependencies(source: string): Promise<Record<string, string> | null> {
  const modules = findImportedModules(source);
  let list: DependencyInfo[];
  try {
    if (__DEMO__) {
      // The online build carries the list, read at build time by the backend's own dependencies.py
      // (vite.config.ts's flowDependencies()), loaded only when a deploy needs it.
      list = (await import("virtual:flow-dependencies")).dependencies;
    } else {
      const res = await fetch(`${backendHttpBaseUrl(currentBackendWsUrl())}/api/dependencies`, { cache: "no-store" });
      const body = (await res.json()) as { dependencies?: DependencyInfo[]; error?: string };
      if (!res.ok || !body.dependencies) throw new Error(body.error ?? `backend answered ${res.status}`);
      list = body.dependencies;
    }
    libraryModules = new Set(list.flatMap((d) => d.files.map((f) => topModuleOfBoardFile(f.name))));
  } catch (err) {
    logLine(
      `[deploy blocked] no library list from the backend, is it running? (${err instanceof Error ? err.message : String(err)})`,
      "err",
    );
    return null;
  }

  const netWarning = networkWarningBeforeDeploy(modules, lastHello ? lastHello.hasWifi : null);
  if (netWarning) logLine(`[deploy warning] ${netWarning}`, "err");
  const usesNetworking = ["network", "socket", "usocket", "mqtt_as"].some((m) => modules.has(m));
  const memWarning = lowMemoryWarningBeforeDeploy(lastHello, usesNetworking);
  if (memWarning) logLine(`[deploy warning] ${memWarning}`, "err");

  let needed: DependencyInfo[];
  try {
    needed = resolveDependencies(modules, list);
  } catch (err) {
    logLine(`[deploy blocked] ${err instanceof Error ? err.message : String(err)}`, "err");
    return null;
  }
  if (needed.length === 0) {
    logLine("[libraries] none needed", "");
    return {};
  }

  // Compile each library to bytecode (no -march: vendored libraries have no native code).
  const compiled = new Map<string, { files: Record<string, Uint8Array>; hash: string; bytes: number }>();
  for (const dep of needed) {
    const files: Record<string, Uint8Array> = {};
    let bytes = 0;
    for (const f of dep.files) {
      let mpy: Uint8Array;
      try {
        mpy = compileToMpy(f.source, null);
      } catch (err) {
        logLine(`[deploy blocked] library ${dep.name}${dep.origin ? ` (${dep.origin})` : ""}: ${f.name} didn't compile (${err instanceof Error ? err.message : String(err)})`, "err");
        return null;
      }
      files[f.name.replace(/\.py$/, ".mpy")] = mpy;
      bytes += mpy.length;
    }
    compiled.set(dep.name, { files, hash: await dependencyHash(files), bytes });
  }
  const required: Record<string, string> = {};
  for (const [name, c] of compiled) required[name] = c.hash;

  // Without a known inventory, ask the board (2026-11-29). Unknown after every deploy and every failed library
  // install: only the board knows what it kept, because it keeps frozen libraries (runtime 11.1.1) and the
  // editor can't tell those apart from /lib copies. Guessing ("only the last flow's libraries") made the editor
  // re-send a custom image's frozen libraries on every flow change -- received while the old flow still held the
  // heap (a classic-ESP32 MemoryError) and, once in /lib, loaded into RAM instead of run from flash.
  if (boardDependencies === null) {
    try {
      const helloP = waitForMessage((m) => m.type === "HELLO", 3000);
      helloRequestsPending += 1;
      quietHelloPending += 1;
      try {
        await transport.send({ type: "HELLO_REQUEST" });
        await helloP; // the HELLO handler sets boardDependencies
      } finally {
        helloRequestsPending -= 1;
        quietHelloPending -= 1;
      }
    } catch {
      // No answer: send everything below.
    }
  }

  const toSend = librariesToSend(required, boardDependencies);
  const already = Object.keys(required).filter((n) => !toSend.includes(n));
  logLine(
    `[libraries] this flow uses ${Object.keys(required).sort().join(", ")}` +
      (already.length > 0 ? ` -- already on the board: ${already.sort().join(", ")}` : ""),
    "",
  );
  for (const name of toSend) {
    const c = compiled.get(name)!;
    logLine(`[libraries] sending ${name} (${Math.max(1, Math.round(c.bytes / 1024))} KB)`, "");
    // Small pieces, then a commit the board always answers (libraryMessages' own comment says why).
    const { pieces, commit } = libraryMessages(name, c.hash, c.files);
    // One piece at a time, each answered, then a commit the board always answers (SPEC §7, protocol/transfer.ts).
    // A board behind a USB-UART bridge (CYD) has no flow control: pieces sent back to back overran its input
    // (2026-10-07), and a piece can still arrive garbled, which the transfer resends (any piece may be resent).
    let outcome;
    try {
      outcome = await transferSession.install(pieces, commit);
    } catch (err) {
      const text = `The board stopped answering while it received library ${name}. The flow wasn't changed. Check the cable, Connect again, and deploy again.`;
      logLine(`[deploy failed] board stopped answering during library ${name} (${err instanceof Error ? err.message : String(err)}), flow unchanged`, "err");
      showFailure("Deploy failed", { text, doc: DOC_BOARD_WONT_CONNECT });
      boardDependencies = null;
      return null;
    }
    if (outcome.kind !== "installed") {
      const why =
        outcome.kind === "pieces-failed"
          ? outcome.failure.code === "Timeout"
            ? `no reply to library ${name} (${outcome.failure.message})`
            : `library ${name} not accepted: ${outcome.failure.message}`
          : outcome.kind === "refused"
            ? `library ${name} not installed: ${outcome.message}`
            : outcome.kind === "restarted"
              ? `the board restarted during library ${name}`
              : outcome.kind === "no-answer"
                ? `library ${name} not confirmed in ${outcome.timeoutMs / 1000}s`
                : `library ${name}: unexpected answer`;
      logLine(`[deploy failed] ${why}, flow unchanged`, "err");
      const text = outcome.kind === "pieces-failed" ? outcome.failure.message : outcome.kind === "refused" ? outcome.message : null;
      if (looksLikeOutOfMemory(text)) {
        logAdvice("[deploy failed]", memoryAdvice(), "err");
        showPowerCycleDialog();
      } else {
        showFailure("Deploy failed", { text: `${why[0]!.toUpperCase()}${why.slice(1)}. The flow wasn't changed.` });
      }
      boardDependencies = null;
      return null;
    }
    if (boardDependencies !== null) boardDependencies[name] = c.hash;
  }
  return required;
}

/** The deploy-path memory advice, with its docs link, for the paths that only have an error string to go on
 * (a library install, or a flow start). DEPLOY_MEMORY_HINT is the single sentence they all show. */
function memoryAdvice(): Advice {
  return { text: `board out of memory. ${DEPLOY_MEMORY_HINT}`, doc: DEPLOY_MEMORY_DOC };
}

/** The power-cycle popup that goes with every deploy-path memory failure (memory-advice.ts). One at a time: a
 * failed deploy can report more than one DEPLOY_ERROR. */
function showPowerCycleDialog(): void {
  const dialog = el<HTMLDialogElement>("powerCycleDialog");
  if (dialog.open) return;
  el("powerCycleText").textContent = POWER_CYCLE_DIALOG_TEXT;
  dialog.showModal();
}

/** Sends flows and libraries (protocol/transfer.ts, the `editor.transfer` machine in interfaces/protocol/states.json).
 * One per page: every message from the board goes through it (onMessage), so an answer nothing is waiting for is
 * reported as illegal rather than dropped. A HELLO means the board restarted unless a HELLO_REQUEST is unanswered,
 * when it is probably that request's reply. */
const transferSession = new TransferSession(
  { send: (message) => transport.send(message) },
  {
    timing: DEFAULT_TIMING,
    isRestartHello: () => helloRequestsPending === 0,
    onEvent: (event: TransferEvent) => {
      if (event.kind === "illegal") {
        const m = event.move;
        logLine(`[protocol] illegal: ${m.event} while ${m.state} (${m.detail})`, "err");
        return;
      }
      const line = event.line;
      const what = line.type === "FLOW_PUT" || line.type === "FLOW_COMMIT" ? "deploy" : "libraries";
      const name =
        line.type === "FLOW_PUT" ? `flow byte ${line.offset}`
          : line.type === "DEP_PUT" ? `${line.file} byte ${line.offset}`
            : "the commit";
      const why = event.reason === "garbled" ? `board couldn't read ${name}${event.detail ? ` (${event.detail})` : ""}` : `no reply to ${name}`;
      logLine(`[${what}] ${why}, resending (${event.attempt}/${DEFAULT_TIMING.pieceRetries})`, "err");
    },
  },
);

/** The board restarted while a deploy was under way; `hello` is its boot HELLO. */
function reportRestartDuringDeploy(hello: HelloMessage, deployId: string): boolean {
  const running = hello.currentFlowDeployId === deployId;
  logAdvice(
    "[deploy: board restarted]",
    {
      text: running
        ? "Board restarted starting the flow, probable crash, maybe low memory. Flow running now. If it repeats, " +
          "try Tools → Reset board (hard) before deploying."
        : "Board restarted during the deploy, probable crash, maybe low memory. New flow NOT running. " +
          "Try Tools → Reset board (hard), then deploy again.",
      doc: DOC_BOARD_STUCK,
    },
    running ? "" : "err",
  );
  if (!running) {
    showFailure("Deploy failed", {
      text: "The board restarted during the deploy, probably a crash, maybe low memory. The new flow isn't running. Try Tools → Reset board (hard), then deploy again.",
      doc: DOC_BOARD_STUCK,
    });
  }
  return running;
}

/** A transfer that stopped at a piece. */
function reportPiecesFailed(failure: TransferFailure): void {
  logLine(`[deploy failed] ${failure.code}: ${failure.message}`, "err");
  const memory = deployMemoryAdvice(failure.code, failure.message);
  if (memory) {
    logAdvice("[deploy failed]", { text: memory, doc: DEPLOY_MEMORY_DOC }, "err");
    showPowerCycleDialog();
  } else {
    showFailure("Deploy failed", { text: `${failure.message} (${failure.code}). The new flow isn't running: deploy again.` });
  }
}

if (CAN_REACH_BOARD) {
  el("btnDeploy").addEventListener("click", async () => {
    const btn = el<HTMLButtonElement>("btnDeploy");
    btn.disabled = true;
    deployRunning = true;
    updateMemoryRefreshButton();
    clearNodeHighlights(); // stale red from a previous failed attempt shouldn't linger past a new one
    clearNodeStatuses(); // Mike's "clear all statuses on every redeploy" call -- same staleness reasoning, one state field over
    try {
      // Gate the attempt itself, before any compile work -- §5's own
      // framing for why this check exists. Soft on absence (no HELLO seen
      // this connection -- proceed, warned), hard on a real mismatch (a
      // HELLO reporting an incompatible major version -- refuse outright).
      // See the "WebSerial connect / deploy" section header for why
      // absence is common and not itself a red flag.
      if (lastHelloVersion) {
        const decision = decideDeploy(lastHelloVersion, EDITOR_TARGET_VERSION, __DEMO__ ? "online" : "installed");
        if (!decision.allowed) {
          logLine(`[deploy blocked -- version mismatch] ${decision.reason}`, "err");
          return;
        }
      } else {
        logLine("[deploying without a version check -- no HELLO received this connection]", "");
      }

      if (!__DEMO__) await loadUserDefinitions();
      await resolveConfigCredentials();
      logTargetResolution(updateActiveTarget());
      const preview = await refreshPreviewNow();
      if ("error" in preview) {
        logLine(`[compile error] ${preview.error}`, "err");
        return;
      }
      for (const w of lastCompileWarnings) logLine(`[compile warning] ${w}`, "");

      await mpyReadyPromise;

      // Board-aware -march (MVP item 3) -- see currentNativeArch()'s own
      // header for the auto/manual split. Logged unconditionally, not just
      // on a problem, so which arch a given Deploy actually used is always
      // visible in the console, not just inferable after the fact.
      const nativeArch = currentNativeArch();
      const usesNativeCode = /@micropython\.(viper|native)\b/.test(preview.source);
      logLine(
        `[compile] targeting mpy-cross -march=${nativeArch.arch}` +
          (nativeArch.manual
            ? " (manual override)"
            : activeTarget.value
              ? ` (auto, from the ${activeTarget.value.processor.name} definition)`
              : lastHelloChipType
                ? nativeArch.confirmed
                  ? ` (auto, from "${lastHelloChipType}")`
                  : ` (a guess: no processor definition or known chip matches "${lastHelloChipType}")`
                : " (auto, no board chipType known yet)"),
        "",
      );
      if (!nativeArch.confirmed && usesNativeCode) {
        // Only a real risk when the compiled flow actually emits native
        // code -- see native-arch.ts's header: a wrong -march is byte-
        // identical-harmless for plain bytecode, but MicroPython's .mpy
        // loader checks a native module's required arch against the
        // running device's own at import time, so a wrong guess here fails
        // on-device at Deploy/import time, not silently. Surfaced loud
        // (err-styled) specifically because this is the one case that can
        // actually bite, not just a generic "unconfirmed" footnote.
        logLine(
          `[compile] viper/native code, -march=${nativeArch.arch} is a guess for this board. ` +
            "If Deploy fails with an arch error, set native arch and redeploy",
          "err",
        );
      }

      let mpyBytes: Uint8Array;
      try {
        mpyBytes = compileToMpy(preview.source, nativeArch.arch);
      } catch (err) {
        logLine(`[mpy-cross error] ${err instanceof Error ? err.message : String(err)}`, "err");
        highlightNodeFromMpyError(mpyStderrLines.join("\n"));
        return;
      }
      logLine(`[compiled -- ${mpyBytes.length} bytes of bytecode]`, "");
      // Small board, big flow: say so once and carry on (see lowFlowMemoryWarning's own note -- a nudge from a
      // figure that predicts badly, never a gate).
      const flowMemoryWarning = lowFlowMemoryWarning(lastHello, mpyBytes.length);
      if (flowMemoryWarning) logLine(`[deploy] ${flowMemoryWarning}`, "");

      // Libraries the flow imports go onto the board first (flow dependencies, 2026-10-07). A failure
      // here is logged and leaves the board's current flow untouched.
      const dependencies = await installFlowDependencies(preview.source);
      if (dependencies === null) return;

      // Flow identity (2026-09-05, "flow identity" -- decisions.md): a
      // fresh id every single Deploy click, deliberately not reused even
      // for a redeploy of the identical unchanged flow -- this identifies
      // *this deploy action*, not the flow itself (flowName, read from the
      // input, is the stable half). See messages.ts's DeployMessage doc
      // comment for the full reasoning.
      const deployId = crypto.randomUUID();
      const flowName = currentFlowNameInput();
      logLine(`[deploying "${flowName}" as ${deployId}]`, "");
      // The pieces, then FLOW_COMMIT, then its one answer: SPEC §7.3/§7.4, protocol/transfer.ts. Always in pieces: a
      // whole DEPLOY needs one contiguous block the size of the message, which a split heap on a classic ESP32 may not
      // have even with 100 KB free (2026-10-22), so there is no whole-DEPLOY fallback. Older boards are refused up
      // front by the version gate above, when a HELLO was seen.
      //
      // A HELLO in place of an answer means the board restarted (2026-10-07, CYD: an ESP32 abort() while the new flow
      // started); it says what's running, so it answers the deploy as well as an ack does.
      //
      // There is deliberately no recovery sequence here (Mike, 2026-10-22): no retry after a MemoryError, no
      // stopping the flow for the user, no escalating free-then-restart. A deploy that does not fit says so once,
      // with the board's own figures and what the user can do (memory-advice.ts); the next move is theirs. The only
      // repeats are a piece's bounded resends, which SPEC §7.2 makes safe.
      try {
        // lastWifiProvision was computed alongside this same compile, by the currentSource() call
        // refreshPreview() (above) just made -- see that field's own doc comment.
        const outcome = await transferSession.deploy(mpyBytes, {
          flowName,
          deployId,
          wifiProvision: lastWifiProvision,
          dependencies,
          staticData: new Uint8Array(0),
        });
        if (outcome.kind === "restarted") {
          // boardDependencies already came from this HELLO: the board may not have removed unused
          // libraries before restarting, so its own report beats what this deploy asked for.
          if (reportRestartDuringDeploy(outcome.hello, deployId)) deployedClean = true;
        } else if (outcome.kind === "pieces-failed") {
          reportPiecesFailed(outcome.failure);
        } else if (outcome.kind === "refused") {
          logLine(`[deploy failed] ${outcome.code}: ${outcome.message}`, "err");
          const importAdvice = outcome.code === "ImportError" ? explainDeployImportError(outcome.message, libraryModules) : null;
          if (importAdvice) logAdvice("[deploy failed]", importAdvice, "err");
          const deployMemory = deployMemoryAdvice(outcome.code, outcome.message);
          if (deployMemory) {
            logAdvice("[deploy failed]", { text: deployMemory, doc: DEPLOY_MEMORY_DOC }, "err");
            showPowerCycleDialog();
          } else {
            showFailure("Deploy failed", importAdvice ?? { text: `The board refused the flow: ${outcome.message} (${outcome.code}).` });
          }
          if (outcome.code === "MissingDependency") {
            // This editor's idea of the board's libraries was wrong (changed by another editor, or a
            // failed write). Forget it, so the next Deploy sends every library the flow needs.
            boardDependencies = null;
            logLine("[deploy failed] the flow wasn't changed. Deploy again to send the missing libraries.", "err");
          }
        } else if (outcome.kind === "no-answer") {
          logLine(`[deploy timeout] no DEPLOY_ACK/DEPLOY_ERROR within ${outcome.timeoutMs}ms`, "err");
          showFailure("Deploy failed", {
            text: `No answer from the board within ${outcome.timeoutMs / 1000} s. The new flow may not be running. Tools → Check status says what the board runs.`,
            doc: DOC_BOARD_WONT_CONNECT,
          });
        } else if (outcome.kind === "deployed") {
          // The board removes the /lib libraries the new flow doesn't use, but keeps frozen ones; only it knows
          // which are which, so the next Deploy asks (installFlowDependencies sends HELLO_REQUEST) instead of guessing.
          boardDependencies = null;
          logLine("[deploy OK -- flow is running on the device]", "ok");
          logLine(formatMemoryLine(outcome.ack), "");
          showMemoryPanel(outcome.ack, "deploy");
          // Only the real success path marks the button clean (Mike's ask,
          // 2026-09-09) -- a DEPLOY_ERROR or a timeout both mean the
          // device does NOT have this flow running, so the button must stay
          // available to retry, not go stale-disabled on a failed attempt.
          deployedClean = true;
        }
      } catch (err) {
        const text = `${err instanceof Error ? err.message : String(err)} before confirming the deploy. Connect again and check its status.`;
        logLine(`[deploy failed] ${text}`, "err");
        showFailure("Deploy failed", { text, doc: DOC_BOARD_WONT_CONNECT });
      }
    } finally {
      deployRunning = false;
      updateMemoryRefreshButton();
      updateDeployButtonEnabled();
    }
  });

  // Board memory panel: fresh figures without console lines (a quiet HELLO_REQUEST; no protocol change).
  el("btnRefreshMemory").addEventListener("click", async () => {
    if (!transport.isConnected || deployRunning || boardAtPrompt) return;
    el<HTMLButtonElement>("btnRefreshMemory").disabled = true;
    const helloP = waitForMessage((m) => m.type === "HELLO", 3000);
    helloRequestsPending += 1;
    quietHelloPending += 1;
    quietHelloSource = "refresh";
    try {
      await transport.send({ type: "HELLO_REQUEST" });
      await helloP; // the HELLO handler fills the panel
    } catch {
      el("memoryStamp").textContent = "No answer from the board. Check its status, or reconnect.";
    } finally {
      helloRequestsPending -= 1;
      quietHelloPending -= 1;
      quietHelloSource = "connect";
      updateMemoryRefreshButton();
    }
  });

  if (!("serial" in navigator)) {
    // Only "Direct" mode needs navigator.serial -- "Via backend" (the
    // default per Mike's 2026-09-07 call) works in any browser that can
    // open a WebSocket, so Connect itself stays enabled; only the Direct
    // option is disabled, and the mode select is forced off it if it
    // somehow started there (e.g. a saved/bookmarked page state).
    const directOption = el<HTMLOptionElement>("connModeOptionDirect");
    directOption.disabled = true;
    directOption.textContent += " (unavailable in this browser)";
    if (currentConnMode() === "direct") {
      el<HTMLSelectElement>("connModeSelect").value = "backend";
      updateConnModeUi();
    }
    logLine('[Web Serial API not available in this browser -- "Direct" mode is disabled; use "Via backend" instead]', "");
  }
}


// --- Command box, stop to prompt, remove flow (2026-09-23) -----------------------------------------
//
// Mike: "a text box to send basic commands to the board, and outputs sent to the console", plus a way
// to reach the Python prompt without rebooting, and a way out of a flow that boot-loops the board.
// While a flow runs, commands go to the listener as EXEC (listener.py's _handle_exec prints the
// result). After "Stop flow & open prompt" (STOP_TO_PROMPT) the listener has exited, so commands go
// to MicroPython's own ">>>" prompt as raw text (ws_relay.py's raw_write), and "Restart Thingstudio"
// sends Ctrl-D. Deploy is disabled while at the prompt: nothing is listening for a DEPLOY frame.

const commandHistory: string[] = [];
let historyIndex = 0;
const RESTART_WAIT_MS = 3500; // listener.py's 3s boot window, plus a little
const RESTART_BACK_MS = 20000; // a restart's boot HELLO: boot, the 3 s window, then resuming the saved flow

function updateBoardToolsUi(): void {
  const connected = transport.isConnected;
  updateMemoryRefreshButton();
  el<HTMLInputElement>("cmdInput").disabled = !connected;
  el<HTMLButtonElement>("btnSendCmd").disabled = !connected;
  el<HTMLButtonElement>("btnStopToPrompt").disabled = !connected;
  el<HTMLButtonElement>("btnRestartSoft").disabled = !connected || boardRestarting;
  el<HTMLButtonElement>("btnRestartHard").disabled = !connected || boardAtPrompt || boardRestarting;
  el<HTMLButtonElement>("btnClearSettings").disabled = !connected || boardAtPrompt;
  el<HTMLButtonElement>("btnStopToPrompt").hidden = boardAtPrompt;
  el<HTMLButtonElement>("btnResume").hidden = !boardAtPrompt;
  el<HTMLInputElement>("cmdInput").placeholder = boardAtPrompt
    ? "MicroPython prompt: type a line and press Enter"
    : "Python command, e.g. gc.mem_free()";
  updateDeployButtonEnabled();
  updateBoardSettingsButton();
}
updateBoardToolsUi();

/** Remove flow in the online editor: wait for a prompt (pressing reset if the flow won't let go), delete the saved
 * flow, reset. The browser's version of board_recovery.py's remove_flow(). */
async function removeFlowInBrowser(): Promise<void> {
  if (!window.confirm("Remove the saved flow from the board? The flow on your canvas isn't affected.")) return;
  let port = transport instanceof WebSerialTransport ? transport.port : null;
  if (!port) {
    try {
      port = await (navigator as unknown as { serial: { requestPort(): Promise<WebSerialPort> } }).serial.requestPort();
    } catch {
      logLine("[remove flow] no port chosen", "");
      return;
    }
  } else {
    if (!boardAtPrompt && lastHelloVersion !== null) {
      await transport.send({ type: "STOP_TO_PROMPT" }).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 300));
    }
    await transport.disconnect();
    setConnectedUi(false);
  }
  const chosen = port;
  logLine("[remove flow] stopping the board…", "");
  try {
    const link = await catchPrompt(() => openSerialLink(chosen, undefined, signalsAfterOpen(chosen.getInfo?.() ?? {})), Date.now() + 60_000, (text) => logLine(`[remove flow] ${text}`, ""));
    try {
      logLine("[remove flow] Board stopped. Removing the saved flow…", "");
      await removeFlowOverRepl(link);
    } finally {
      await link.close().catch(() => undefined);
    }
  } catch (err) {
    logAdvice("[remove flow failed]", { text: err instanceof Error ? err.message : String(err), doc: DOC_BOARD_STUCK }, "err");
    return;
  }
  logLine('[remove flow OK] The saved flow is gone and the board has restarted without it. Click "Connect".', "ok");
}

/** Writes text as-is to the board at MicroPython's prompt, over whichever link is open. */
async function writeRaw(text: string): Promise<void> {
  if (transport instanceof WebSerialTransport) {
    await transport.rawWrite(text);
    return;
  }
  const bt = backendTransportOrNull();
  if (!bt) throw new Error("the prompt needs a connected board");
  bt.rawWrite(text);
}

function backendTransportOrNull(): BackendTransport | null {
  return !__DEMO__ && transport instanceof BackendTransport ? transport : null;
}

async function sendCommand(): Promise<void> {
  const input = el<HTMLInputElement>("cmdInput");
  const code = input.value;
  if (!code.trim()) return;
  input.value = "";
  commandHistory.push(code);
  historyIndex = commandHistory.length;
  logLine(`» ${code}`, "");
  try {
    if (boardAtPrompt) {
      await writeRaw(code + "\r");
    } else {
      await transport.send({ type: "EXEC", code });
    }
  } catch (err) {
    logLine(`[command failed] ${err instanceof Error ? err.message : String(err)}`, "err");
  }
}

if (CAN_REACH_BOARD) {
  el("btnSendCmd").addEventListener("click", () => void sendCommand());
  el<HTMLInputElement>("cmdInput").addEventListener("keydown", (ev) => {
    const input = ev.target as HTMLInputElement;
    if (ev.key === "Enter") {
      ev.preventDefault();
      void sendCommand();
    } else if (ev.key === "ArrowUp" && historyIndex > 0) {
      ev.preventDefault();
      historyIndex -= 1;
      input.value = commandHistory[historyIndex] ?? "";
    } else if (ev.key === "ArrowDown" && historyIndex < commandHistory.length) {
      ev.preventDefault();
      historyIndex += 1;
      input.value = commandHistory[historyIndex] ?? "";
    }
  });

  el("btnStopToPrompt").addEventListener("click", async () => {
    try {
      await transport.send({ type: "STOP_TO_PROMPT" });
    } catch (err) {
      logLine(`[stop failed] ${err instanceof Error ? err.message : String(err)}`, "err");
      return;
    }
    boardAtPrompt = true;
    lastHelloVersion = null;
    updateBoardToolsUi();
    logAdvice(
      "[prompt]",
      {
        text:
          "Flow stopped; commands go to MicroPython's prompt. Deploy is off until \"Restart ThingStudio\".",
        doc: DOC_COMMANDS,
      },
      "",
    );
  });
}

// Tools → Restart board (soft) / Reset board (hard) (Mike, 2026-10-07). Suggested by the console when
// memory is the likely problem (memory-advice.ts). At the ">>>" prompt there's no listener to ask, so a
// soft restart there is the same Ctrl-D as "Restart Thingstudio".
/** After Tools → Restart/Reset: Deploy is off until the board's boot HELLO arrives. Booting can take a
 * while -- the 3 s listener window, then resuming the saved flow (a display flow draws its first screen
 * first) -- so this waits for the board rather than asking on a fixed timer (2026-10-07, CYD: a HELLO
 * asked for 3.5 s after a soft reset timed out, a false "no reply", while the board was still booting). */
async function waitForBoardBack(): Promise<void> {
  boardRestarting = true;
  updateBoardToolsUi();
  try {
    await waitForMessage((m) => m.type === "HELLO", RESTART_BACK_MS);
    logLine("[restart] the board is back", "ok");
  } catch {
    // No boot HELLO: a native-USB board disconnected (reported already), or nothing came. Ask once,
    // with the usual explanation if that fails too.
    if (transport.isConnected) await requestHelloOrExplain();
  } finally {
    boardRestarting = false;
    updateBoardToolsUi();
  }
}

if (CAN_REACH_BOARD) {
  el("btnRestartSoft").addEventListener("click", async () => {
    if (boardAtPrompt) {
      el<HTMLButtonElement>("btnResume").click();
      return;
    }
    try {
      await transport.send({ type: "RESTART", hard: false });
    } catch (err) {
      logLine(`[restart failed] ${err instanceof Error ? err.message : String(err)}`, "err");
      return;
    }
    logLine("[restart] soft reset, Deploy off until the board is back…", "");
    await waitForBoardBack();
  });

  el("btnRestartHard").addEventListener("click", async () => {
    try {
      await transport.send({ type: "RESTART", hard: true });
    } catch (err) {
      logLine(`[reset failed] ${err instanceof Error ? err.message : String(err)}`, "err");
      return;
    }
    logLine(
      "[reset] hard reset, Deploy off until the board is back. Native-USB boards disconnect: click Connect.",
      "",
    );
    await waitForBoardBack();
  });

  el("btnResume").addEventListener("click", async () => {
    if (!transport.isConnected) return;
    try {
      await writeRaw("\x04"); // Ctrl-D: MicroPython soft reset -> main.py -> listener + saved flow
    } catch (err) {
      logLine(`[restart failed] ${err instanceof Error ? err.message : String(err)}`, "err");
      return;
    }
    boardAtPrompt = false;
    updateBoardToolsUi();
    logLine("[restart] restarting Thingstudio on the board (about 3 seconds)…", "");
    await new Promise((r) => setTimeout(r, RESTART_WAIT_MS));
    if (transport.isConnected) await requestHelloOrExplain();
  });

  el("btnRemoveFlow").addEventListener("click", exclusiveBoardJob(async () => {
    if (__DEMO__) {
      await removeFlowInBrowser();
      return;
    }
    const portName = el<HTMLSelectElement>("backendPortSelect").value;
    if (!portName) {
      logLine('[remove flow failed] choose the board\'s port first (⟳ next to it looks for boards again)', "err");
      return;
    }
    if (parsePortSelection(portName).kind !== "serial") {
      logLine("[remove flow failed] removing a flow needs the board on USB -- choose its serial port", "err");
      return;
    }
    if (!window.confirm("Remove the saved flow from the board? The flow on your canvas isn't affected.")) return;
    if (transport.isConnected) {
      // A board that's still answering can stop at the prompt by itself, so no reset is needed.
      if (!boardAtPrompt && lastHelloVersion !== null) {
        try {
          await transport.send({ type: "STOP_TO_PROMPT" });
          await new Promise((r) => setTimeout(r, 300));
        } catch {
          // Falls through to the reset path below -- the backend keeps trying either way.
        }
      }
      await transport.disconnect();
      setConnectedUi(false);
    }
    logLine(`[remove flow] stopping the board on ${portName}…`, "");
    const remover = new BackendTransport({ onDebugLine: (line) => logLine(`[backend] ${line}`, "") });
    try {
      await remover.open(currentBackendWsUrl());
      await remover.removeFlow(portName, (text) => logLine(`[remove flow] ${text}`, ""));
    } catch (err) {
      logAdvice(
        "[remove flow failed]",
        { text: err instanceof Error ? err.message : String(err), doc: DOC_BOARD_STUCK },
        "err",
      );
      return;
    } finally {
      await remover.disconnect();
    }
    logLine('[remove flow OK] The saved flow is gone and the board has restarted without it. Click "Connect".', "ok");
  }));

  el("btnClearSettings").addEventListener("click", () => {
    const dialog = el<HTMLDialogElement>("clearSettingsDialog");
    const flowName = lastHello?.currentFlowName ?? null;
    el("clearSettingsText").textContent = flowName
      ? `The board is running "${flowName}". Clear that flow's values, or every flow's?`
      : "No flow is running. Only clearing every flow's values is available.";
    el<HTMLButtonElement>("clearSettingsFlow").disabled = !flowName;
    dialog.returnValue = "";
    dialog.showModal();
  });

  el("clearSettingsDialog").addEventListener("close", () => {
    const choice = el<HTMLDialogElement>("clearSettingsDialog").returnValue;
    if (choice !== "flow" && choice !== "all") return;
    // The listener preloads the store as `settings` (listener.py's _exec_globals). EXEC has no
    // reply, so the command prints a marker that shows in the console.
    const code =
      choice === "flow"
        ? "settings.clear(); print('SETTINGS_CLEARED current flow')"
        : "settings.clear_all(); print('SETTINGS_CLEARED all flows')";
    void transport.send({ type: "EXEC", code }).then(
      () => logLine(`[clear settings] requested: ${choice === "flow" ? "this flow" : "all flows"}`, ""),
      (err) => logLine(`[clear settings failed] ${err instanceof Error ? err.message : String(err)}`, "err"),
    );
  });
}

// --- Download the generated Python (2026-11-08) ------------------------------------------------------
// The preview's "Download .py": the flow compiled now (not the possibly older preview text), saved as
// <flow name>.py. The same file a Deploy sends to the board, before mpy-cross turns it into bytecode.
async function downloadPython(): Promise<void> {
  const result = await refreshPreviewNow();
  if ("error" in result) {
    logLine(`[download] The flow doesn't compile, so there's no Python yet. ${result.error}`, "err");
    return;
  }
  const fileName = `${slugifyFlowName(currentFlowNameInput())}.py`;
  downloadTextFile(result.source, fileName, "text/x-python");
  logLine(`[download] ${fileName}`, "ok");
}
el("btnDownloadPython").addEventListener("click", () => void downloadPython());

// --- The online demo (__DEMO__, docs/working-notes/online-editor-demo-scoping.md) ---------------------
// No board and no backend: Compile runs the same compile and mpy-cross pass as Deploy, then stops. Everything
// else that needs a board is gated out above (`if (!__DEMO__)`) and hidden by index.html's CSS.
async function demoCompile(): Promise<void> {
  clearNodeHighlights();
  await resolveConfigCredentials(); // as Deploy does: values typed into a credential since it was picked
  const preview = await refreshPreviewNow();
  if ("error" in preview) {
    logLine(`[compile error] ${preview.error}`, "err");
    return;
  }
  for (const w of lastCompileWarnings) logLine(`[compile warning] ${w}`, "");
  await mpyReadyPromise;
  const nativeArch = currentNativeArch();
  let mpyBytes: Uint8Array;
  try {
    mpyBytes = compileToMpy(preview.source, nativeArch.arch);
  } catch (err) {
    logLine(`[mpy-cross error] ${err instanceof Error ? err.message : String(err)}`, "err");
    highlightNodeFromMpyError(mpyStderrLines.join("\n"));
    return;
  }
  const lines = preview.source.split("\n").length;
  logLine(`[compiled] ${lines} lines of Python, ${mpyBytes.length} bytes of bytecode for ${nativeArch.arch}. The Python is under Compiled source.`, "ok");
}

if (__DEMO__) {
  el("btnForgetSaved").addEventListener("click", () => {
    const count = forgetSavedValues();
    logLine(count ? `[saved details] forgot ${count} saved WiFi/broker detail(s) in this tab` : "[saved details] nothing saved in this tab", "ok");
  });
  void startDemo({
    openFlowText: async (text) => {
      await loadFlowText(text, null);
      await reteHandle.fitView(); // an example opens whole, whatever the window size
      // Chrome sometimes paints the wires as two thin outlines after the first zoom-to-fit, until anything redraws
      // them (Mike, 2026-11-18, on page load; zooming or dragging a node put it right). Fit again on the next frame.
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
      await reteHandle.fitView();
    },
    chooseBoard: (choice) => {
      el<HTMLSelectElement>("boardSelect").value = choice;
      logTargetResolution(updateActiveTarget());
    },
    compile: demoCompile,
    log: logLine,
    versionLabel: editorVersionLabel(__EDITOR_BUILD__),
    canReachBoard: CAN_REACH_BOARD,
  });
}
