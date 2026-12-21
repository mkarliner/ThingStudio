// SPDX-License-Identifier: Apache-2.0
// editor/src/cli/add-on-folders.ts
//
// The installed add-ons' custom node folders, for `thingstudio-compile`: a flow that uses one works in the App, so it
// has to check here too. The App's backend is what decides which add-ons load (package_manager.py's usable()); this
// asks the same questions of the same files (interfaces/package-index/SPEC.md §4.2, §7.7), and a test holds the two
// lists below to the backend's.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { specVersions } from "./spec-versions.js";

/** The indexes the App installs from, in order, with the name in front of an add-on's own. package_index.py's
 * CONFIGURED_INDEXES. */
export const ADD_ON_INDEXES: readonly { id: string; label: string }[] = [{ id: "thingstudio-extras", label: "Extras" }];
/** package_index.py's KINDS. */
export const CONTENT_KINDS: readonly string[] = ["boards", "processors", "custom-nodes", "libraries", "presets", "examples"];

export interface AddOnFolder {
  /** Its custom-nodes/ folder. */
  dir: string;
  /** "Extras vl53l0x 1.0.0". */
  label: string;
}

const PACKAGE_ID = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

/** Why this build can't use an add-on, or null. */
function problem(id: string, m: Record<string, unknown>, specs: Record<string, string>): string | null {
  if (m.id !== id || typeof m.version !== "string" || !Array.isArray(m.contains) || typeof m.requires !== "object" || m.requires === null) {
    return "its package.json isn't valid. Remove it, or install it again";
  }
  const kind = m.contains.find((k) => !CONTENT_KINDS.includes(k as string));
  if (kind !== undefined) return `it contains "${kind}", which this build doesn't know`;
  for (const [spec, needed] of Object.entries(m.requires as Record<string, unknown>)) {
    const ours = specs[spec];
    if (ours === undefined) return `it needs "${spec}", which this build doesn't have`;
    const [major, minor] = String(needed).split(".").map(Number);
    const [ourMajor, ourMinor] = ours.split(".").map(Number);
    if (major !== ourMajor || !(minor! <= ourMinor!)) return `it needs ${spec} ${needed}; this build has ${ours}`;
  }
  return null;
}

/** The usable add-ons with custom nodes, in load order, and a line for each add-on that isn't usable. */
export function addOnFolders(dataDir: string, specs = specVersions().specs): { folders: AddOnFolder[]; problems: string[] } {
  const folders: AddOnFolder[] = [];
  const problems: string[] = [];
  for (const index of ADD_ON_INDEXES) {
    const root = join(dataDir, "packages", index.id);
    if (!existsSync(root)) continue;
    const ids = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && PACKAGE_ID.test(e.name)).map((e) => e.name).sort();
    for (const id of ids) {
      let manifest: Record<string, unknown>;
      try {
        manifest = JSON.parse(readFileSync(join(root, id, "package.json"), "utf8")) as Record<string, unknown>;
      } catch {
        problems.push(`add-on ${id} is not loaded: its package.json is missing or isn't valid. Remove it, or install it again`);
        continue;
      }
      const why = problem(id, manifest ?? {}, specs);
      if (why !== null) problems.push(`add-on ${id} is not loaded: ${why}`);
      else if ((manifest.contains as string[]).includes("custom-nodes")) {
        folders.push({ dir: join(root, id, "custom-nodes"), label: `${index.label} ${id} ${manifest.version as string}` });
      }
    }
  }
  return { folders, problems };
}
