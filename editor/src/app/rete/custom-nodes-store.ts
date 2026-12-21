// SPDX-License-Identifier: Apache-2.0
// editor/src/app/rete/custom-nodes-store.ts
//
// Custom node authoring (docs/working-notes/custom-node-authoring-
// scoping.md, 2026-08-20) -- session-scoped store of loaded custom node
// packages, parallel to store.ts's `configs` store: a plain reactive Map
// plus a version counter bumped on every mutation (Rete nodes/this store
// aren't deeply Vue-reactive on their own, same reasoning store.ts's own
// header gives for `propertyVersion`/`configsVersion`).
//
// 2026-09-30: no longer session-scoped. Every package the backend has is loaded when the editor starts,
// when the backend comes back, when the window regains focus, and on "Reload custom nodes"
// (custom-node-loader.ts, main.ts's loadCustomNodes()), via replaceAllCustomNodePackages() below. The
// rest of this header predates that.
//
// Deliberately NOT cleared by main.ts's "clear canvas" handler the way
// `configs` is -- configs are flow-scoped (config-node-and-palette-
// implementation-briefing.md), but a loaded custom node *type* is a
// session-scoped fact about what the palette currently offers, same
// lifetime as the running editor tab, independent of which flow happens
// to be open (scoping note, Decision 4: no persistence across a reload,
// but also no reason to forget a loaded type just because the canvas was
// cleared).

import { ref } from "vue";
import { buildCustomNodeDefinition, CustomNodeDescriptorError, type CustomNodeDescriptor } from "../../node-library/custom-node.js";
import type { NodeDefinition } from "../../compiler/node-definition.js";

export interface CustomNodePackage {
  descriptor: CustomNodeDescriptor;
  pythonSource: string;
  /** Optional compile-time hook source (<name>.compile.py). */
  compileHook?: string;
  /** The add-on it came with ("Extras vl53l0x 1.0.0"); absent for the user's own. */
  addOn?: string;
}

export const customNodePackages = ref<Map<string, CustomNodePackage>>(new Map());
export const customNodesVersion = ref(0);
function bumpCustomNodesVersion(): void {
  customNodesVersion.value++;
}

/** Registers a validated descriptor + its `.node.py` source under the
 * descriptor's own `type`. Throws CustomNodeDescriptorError on a
 * collision with an already-loaded custom type -- re-loading the exact
 * same package (e.g. after editing it) is a deliberate replace, done via
 * replaceCustomNodePackage() below, not silently allowed here; a
 * different package claiming an already-used type id is far more likely
 * a mistake (two packages, same type by accident) than an intentional
 * replace, so this stays strict by default. */
export function registerCustomNodePackage(descriptor: CustomNodeDescriptor, pythonSource: string, compileHook?: string): void {
  if (customNodePackages.value.has(descriptor.type)) {
    throw new CustomNodeDescriptorError(`a custom node type "${descriptor.type}" is already loaded this session -- reload it via replaceCustomNodePackage if you meant to update it`);
  }
  customNodePackages.value.set(descriptor.type, { descriptor, pythonSource, ...(compileHook ? { compileHook } : {}) });
  bumpCustomNodesVersion();
}

/** Loads (first time) or replaces (already loaded -- e.g. re-picking the
 * same package after editing its .node.py) a custom node type in one
 * step. This is what the old "Load custom node..." UI action called (gone 2026-09-30;
 * replaceAllCustomNodePackages() replaced it)
 * -- registerCustomNodePackage()'s stricter collision check exists for
 * callers that specifically want to guarantee they're not clobbering an
 * existing type. */
export function loadOrReplaceCustomNodePackage(descriptor: CustomNodeDescriptor, pythonSource: string, compileHook?: string): void {
  customNodePackages.value.set(descriptor.type, { descriptor, pythonSource, ...(compileHook ? { compileHook } : {}) });
  bumpCustomNodesVersion();
}

/** Replaces every loaded package with `packages` in one step -- what custom-node-loader.ts's load of
 * the whole folder produces (2026-09-30). A type no longer present is gone from the palette; a node of
 * that type already on the canvas stays there and fails to compile, naming the type. `problems` are
 * kept by claimed type so opening a flow that uses one can say which file failed (main.ts). */
export function replaceAllCustomNodePackages(
  packages: { descriptor: CustomNodeDescriptor; pythonSource: string; compileHook?: string; file: string; addOn?: string }[],
  problems: { file: string; type?: string; message: string; addOn?: string }[],
): void {
  customNodePackages.value = new Map(
    packages.map((p) => [p.descriptor.type, { descriptor: p.descriptor, pythonSource: p.pythonSource, ...(p.compileHook ? { compileHook: p.compileHook } : {}), ...(p.addOn ? { addOn: p.addOn } : {}) }]),
  );
  customNodeFiles.clear();
  for (const p of packages) customNodeFiles.set(p.descriptor.type, p.file);
  rememberAddOns(packages);
  failedCustomNodeTypes.clear();
  problemsOfAddOn.clear();
  for (const p of problems) if (p.addOn) problemsOfAddOn.set(p.addOn, [...(problemsOfAddOn.get(p.addOn) ?? []), p.message]);
  for (const p of problems) if (p.type) failedCustomNodeTypes.set(p.type, { file: p.file, message: p.message });
  bumpCustomNodesVersion();
}

/** Which file each loaded type came from, and which claimed types failed to load and why. */
export const customNodeFiles = new Map<string, string>();
export const failedCustomNodeTypes = new Map<string, { file: string; message: string }>();

const problemsOfAddOn = new Map<string, string[]>();
/** Why an installed add-on's nodes aren't loaded, by its label ("Extras vl53l0x 1.0.0"); empty when they are. Reads
 * customNodesVersion, so a component using it follows a reload. */
export function addOnProblems(label: string | null): readonly string[] {
  void customNodesVersion.value;
  return (label !== null && problemsOfAddOn.get(label)) || [];
}

/** The add-on each node type last came with, kept in this browser: once an add-on is removed nothing else says which
 * one a flow's node needs. A type this browser never had loaded isn't here, and the message then says less. */
const ADD_ON_TYPES_KEY = "thingstudio.addOnNodeTypes";
let addOnOfType: Record<string, string> | null = null;
function addOnTypes(): Record<string, string> {
  if (addOnOfType === null) {
    addOnOfType = {};
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(ADD_ON_TYPES_KEY) ?? "{}");
      if (saved !== null && typeof saved === "object") {
        for (const [type, label] of Object.entries(saved)) if (typeof label === "string") addOnOfType[type] = label;
      }
    } catch {
      // storage blocked or damaged: remembered for this session only
    }
  }
  return addOnOfType;
}
function rememberAddOns(packages: { descriptor: CustomNodeDescriptor; addOn?: string }[]): void {
  const known = addOnTypes();
  let changed = false;
  for (const { descriptor, addOn } of packages) {
    if (known[descriptor.type] === addOn) continue;
    if (addOn) known[descriptor.type] = addOn;
    else delete known[descriptor.type]; // the user's own now
    changed = true;
  }
  if (!changed) return;
  try {
    localStorage.setItem(ADD_ON_TYPES_KEY, JSON.stringify(known));
  } catch {
    // as above
  }
}

export function listCustomNodePackages(): CustomNodePackage[] {
  return [...customNodePackages.value.values()];
}

export function getCustomNodePackage(type: string): CustomNodePackage | undefined {
  return customNodePackages.value.get(type);
}

/** Every loaded custom package, compiled to an ordinary NodeDefinition
 * (custom-node.ts's buildCustomNodeDefinition) -- recomputed on each call
 * rather than cached, since it's cheap (string templating, no I/O) and
 * this way there's no separate cache to keep in sync with the store. What
 * main.ts's currentSource() merges into the built-in registry
 * (registry.ts's buildRegistry()) for every compile. */
export function listCustomNodeDefinitions(): NodeDefinition[] {
  return listCustomNodePackages().map((pkg) => {
    const def = buildCustomNodeDefinition(pkg.descriptor, pkg.pythonSource);
    if (pkg.compileHook !== undefined) def.compileHook = pkg.compileHook;
    return def;
  });
}

/** Why a node type isn't available, for a flow that uses it: a custom type whose package failed to load names the
 * file and the problem; any other unknown custom type says where to get it. `opening`: the node was left out of the
 * flow being opened, so installing alone doesn't bring it back. */
export function missingNodeTypeMessage(type: string, opening = false): string {
  const failed = failedCustomNodeTypes.get(type);
  if (failed) return `custom node type "${type}" didn't load -- ${failed.file}: ${failed.message}`;
  if (type.startsWith("thingstudio/")) return `unknown node type "${type}"`;
  if (__DEMO__) return `node type "${type}" is a custom node -- open this flow in ThingStudio App`;
  const again = opening ? ", then open this flow again" : "";
  const addOn = addOnTypes()[type];
  if (addOn) return `node type "${type}" came with the add-on ${addOn}, which isn't loaded -- install it from Tools → Add-ons…${again}`;
  return `no custom node defines type "${type}" -- look for it in Tools → Add-ons…, or add its files to ~/.thingstudio/custom-nodes/${again}`;
}
