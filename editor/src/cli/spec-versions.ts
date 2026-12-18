// SPDX-License-Identifier: Apache-2.0
// editor/src/cli/spec-versions.ts
//
// `thingstudio-compile --spec-versions`: the interface spec versions this build implements, from
// interfaces/versions.json, bundled into the CLI at build time. A package's `requires` is checked against this
// table (interfaces/package-index/SPEC.md §4.2), so a publisher reads it from the build their add-on is tested
// against rather than from a copy of the repository.

import versions from "../../../interfaces/versions.json";

export interface SpecVersions {
  specs: Record<string, string>;
}

/** The table, as in versions.json without its comment. */
export function specVersions(): SpecVersions {
  return { specs: { ...(versions as { specs: Record<string, string> }).specs } };
}

/** One line per spec, name then version, names padded so the versions line up. */
export function renderSpecVersions(v: SpecVersions = specVersions()): string {
  const names = Object.keys(v.specs);
  const width = Math.max(...names.map((n) => n.length));
  return names.map((n) => `${n.padEnd(width)}  ${v.specs[n]}`).join("\n");
}
