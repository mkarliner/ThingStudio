// SPDX-License-Identifier: Apache-2.0
// editor/test/cli-spec-versions.test.ts
//
// `thingstudio-compile --spec-versions` (src/cli/spec-versions.ts) prints exactly interfaces/versions.json's table,
// the one a package's `requires` is checked against (interfaces/package-index/SPEC.md §4.2).

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderSpecVersions, specVersions } from "../src/cli/spec-versions.js";

const onDisk = JSON.parse(readFileSync(new URL("../../interfaces/versions.json", import.meta.url), "utf8")) as {
  specs: Record<string, string>;
};

describe("--spec-versions", () => {
  it("is interfaces/versions.json's table, without its comment", () => {
    expect(specVersions()).toEqual({ specs: onDisk.specs });
    expect(JSON.parse(JSON.stringify(specVersions(), null, 2))).toEqual({ specs: onDisk.specs });
  });

  it("prints one line per spec, in the file's order, versions lined up", () => {
    const lines = renderSpecVersions().split("\n");
    expect(lines.map((l) => l.split(/\s+/))).toEqual(Object.entries(onDisk.specs));
    expect(new Set(lines.map((l) => l.search(/\d+\.\d+$/))).size).toBe(1);
  });
});
