// SPDX-License-Identifier: Apache-2.0
// editor/src/app/add-ons.ts
//
// The decisions behind Tools → Add-ons… (interfaces/package-index/SPEC.md §3.4, §4.3, §5.3, §8): which button an
// add-on gets, which lines are shown about it, and what a removal would break. No DOM here: AddOnsWindow.vue draws
// it and makes the backend calls, so this half can be tested without a browser.
//
// The backend decides what may be installed and writes every refusal's message (SPEC §8); those are shown as they
// come. This module never works out for itself that a version is usable.

import { shallowRef } from "vue";
import type { AddOnIndex, AddOnPackage, InstalledAddOn, LoadedAddOn } from "../flow-file/admin-api-client.js";
import type { DefinitionSet } from "../definitions/definitions.js";

/** The add-ons in use, as the last reload found them (main.ts sets it). Their labels are how nodes, boards and
 * problems name an add-on. */
export const loadedAddOns = shallowRef<readonly LoadedAddOn[]>([]);

export function addOnLabel(loaded: readonly LoadedAddOn[], indexId: string, packageId: string): string | null {
  return loaded.find((a) => a.index === indexId && a.id === packageId)?.label ?? null;
}

/** SPEC §4.1: X.Y.Z compared as numbers. */
export function compareVersions(a: string, b: string): number {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** The versions the user may choose, newest first: every listed one this App can use. */
export function usableVersions(pkg: AddOnPackage): string[] {
  return pkg.versions.filter((v) => v.problem === null).map((v) => v.version).sort((a, b) => compareVersions(b, a));
}

/** The version chosen until the user picks another: the newest, or the installed one when that is as new. */
export function defaultVersion(pkg: AddOnPackage): string | null {
  const has = pkg.installed?.version;
  if (has && !pkg.updateAvailable && usableVersions(pkg).includes(has)) return has;
  return pkg.offered;
}

export interface AddOnAction {
  readonly label: string;
  readonly version: string;
  /** SPEC §5.3: this puts Python where there was none, so say so and ask first. */
  readonly warnCode: boolean;
}

/** What the button does with the chosen version, or null when there is nothing to do. */
export function actionFor(pkg: AddOnPackage, version: string | null): AddOnAction | null {
  const chosen = pkg.versions.find((v) => v.version === version && v.problem === null);
  if (!chosen) return null;
  const has = pkg.installed;
  const warnCode = chosen.hasCode && has?.hasCode !== true;
  const make = (label: string): AddOnAction => ({ label, version: chosen.version, warnCode });
  if (!has) return make("Install");
  if (has.version === null) return make("Install again");
  const d = compareVersions(chosen.version, has.version);
  if (d > 0) return make("Update");
  if (d < 0) return make(`Go back to ${chosen.version}`);
  return has.problem ? make("Install again") : null;
}

export interface AddOnLine {
  readonly text: string;
  readonly bad: boolean;
}

/** Everything there is to say about an add-on besides its name and summary. `notLoaded` is why its nodes aren't in
 * use though it is installed (addOnProblems(), custom-nodes-store.ts). */
export function addOnLines(pkg: AddOnPackage, notLoaded: readonly string[]): AddOnLine[] {
  const lines: AddOnLine[] = [];
  const add = (text: string, bad = false): void => {
    if (!lines.some((l) => l.text === text)) lines.push({ text, bad });
  };
  const has = pkg.installed;
  if (has?.problem) add(has.problem.message, true);
  if (pkg.problem) add(pkg.problem.message, true);
  if (pkg.standing === "unlisted") add("No longer listed. It stays installed and gets no updates.");
  else if (pkg.standing === "listed" && has?.version && !pkg.versions.some((v) => v.version === has.version)) {
    add(`Version ${has.version} is no longer listed. It stays installed.`);
  }
  if (pkg.offered !== null) {
    for (const v of pkg.versions) if (v.problem && compareVersions(v.version, pkg.offered) > 0) add(v.problem.message);
  }
  for (const why of new Set(notLoaded)) add(`Installed, but its nodes aren't loaded: ${why}.${ownCopyAdvice(why)}`, true);
  return lines;
}

/** A bundle copied into custom-nodes/ by hand beats the add-on's (SPEC §12), which looks like a failed install. */
function ownCopyAdvice(why: string): string {
  const other = /already (?:loaded from|used by) (.+)/.exec(why)?.[1];
  return other && !/[\\/]packages[\\/]/.test(other) ? " Delete that copy to use the add-on's." : "";
}

/** The line under an index's name: where the list came from (SPEC §3.4), and what to do when there isn't one. */
export function indexLine(index: AddOnIndex): AddOnLine {
  if (index.refusal === null) return { text: `The list is up to date (serial ${index.serial}).`, bad: false };
  const code = index.refusal.code;
  const next =
    code === "fetch-failed" ? " Check your internet connection, or try again later."
    : code === "no-keys" ? ""
    : code === "format-major" ? " Update ThingStudio."
    : " Try again later. If it goes on, use Help → Report a problem.";
  return { text: index.refusal.message + next, bad: code !== "no-keys" };
}

/** Whether asking again could change anything: a fetched list is current, and missing keys stay missing. */
export function canRetry(index: AddOnIndex): boolean {
  return index.refusal !== null && index.refusal.code !== "no-keys";
}

/** Entries refused on their own (SPEC §8's add-on scope), without the ones shown on an installed add-on's row. */
export function refusedLines(index: AddOnIndex): string[] {
  const shown = new Set(index.packages.map((p) => p.problem?.message));
  return [...new Set(index.refused.map((r) => r.message))].filter((m) => !shown.has(m));
}

export interface AddOnUse {
  /** Labels of the open flow's nodes that came with the add-on, one per node. */
  readonly nodes: readonly string[];
  /** The board or processor picked for the flow, when it came with the add-on. */
  readonly board: string | null;
}

/** The picked board's name if this add-on defines it, or defines its processor. `choice` is the Board menu's value. */
export function boardFromAddOn(definitions: DefinitionSet, target: { board?: { id: string; name: string } | null; processor: { id: string; name: string } } | null, label: string): string | null {
  if (!target) return null;
  const from = (key: string): boolean => definitions.files.get(key)?.addOn?.label === label;
  if (target.board && from(`board:${target.board.id}`)) return target.board.name;
  return from(`processor:${target.processor.id}`) ? target.processor.name : null;
}

/** What to say before removing, or null to go straight ahead: the open flow uses it, or it can't be put back. */
export function removalWarning(index: AddOnIndex, pkg: AddOnPackage, use: AddOnUse): string | null {
  const parts: string[] = [];
  if (use.nodes.length > 0) {
    const counts = new Map<string, number>();
    for (const n of use.nodes) counts.set(n, (counts.get(n) ?? 0) + 1);
    const names = [...counts].map(([name, n]) => (n > 1 ? `${name} (${n})` : name)).join(", ");
    parts.push(`The open flow uses its nodes: ${names}. It won't compile without them.`);
  }
  if (use.board !== null) parts.push(`The open flow is for its board, ${use.board}. Pick another after removing it.`);
  if (index.source === null || usableVersions(pkg).length === 0) parts.push("It isn't on the list now, so you may not be able to install it again.");
  return parts.length > 0 ? parts.join(" ") : null;
}

const WHERE: readonly (readonly [string, string])[] = [
  ["custom-nodes", "its nodes are in the palette"],
  ["boards", "its boards are in the Board menu"],
  ["processors", "its processors are in the Board menu"],
  ["examples", "its examples are in File → Examples"],
];

/** The line after an install: what the user can look at next. */
export function installedLine(pkg: AddOnPackage, notLoaded: readonly string[]): string {
  const has = pkg.installed;
  const done = `Installed ${pkg.name} ${has?.version ?? ""}`.trim();
  const where = WHERE.filter(([kind]) => has?.contains.includes(kind) && !(kind === "custom-nodes" && notLoaded.length > 0)).map(([, text]) => text);
  if (where.length === 0) return `${done}.`;
  const last = where.pop()!;
  return `${done}: ${where.length > 0 ? `${where.join(", ")} and ${last}` : last}.`;
}

/** The listing after a change, without asking the index again: with no network that is 15 s for the same answer. */
export function withInstalled(indexes: readonly AddOnIndex[], indexId: string, packageId: string, installed: InstalledAddOn | null): AddOnIndex[] {
  return indexes.map((index) => {
    if (index.id !== indexId) return index;
    const packages = index.packages.flatMap((p) => {
      if (p.id !== packageId) return [p];
      if (installed === null && p.standing !== "listed") return []; // it was only here because it was installed
      const has = installed?.version ?? null;
      return [{ ...p, installed, updateAvailable: has !== null && p.offered !== null && compareVersions(p.offered, has) > 0 }];
    });
    return { ...index, packages };
  });
}
