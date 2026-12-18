// SPDX-License-Identifier: Apache-2.0
// editor/test/package-index-schema.test.ts
//
// Runs every package-index vector's JSON against the published schemas
// (interfaces/package-index/SPEC.md §11): each index.json's top level against
// index.schema.json, each entry of its packages on its own against
// #/$defs/package, and each zip case's package.json against
// package.schema.json. Checks interfaces/versions.json's shape, and that the
// worked example in SPEC.md is byte-for-byte the "good" vector. The
// behavioural half (signatures, serials, zip contents, refusal reasons) is the
// installer's conformance test, order of work step 3.

import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import Ajv2020 from "ajv/dist/2020.js";

const ROOT = new URL("../../interfaces/package-index/", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, ROOT), "utf8");
const json = (path: string): any => JSON.parse(read(path));

const ajv = new Ajv2020({ allErrors: true, strict: true });
const ID = "https://thingstudio.net/schemas/package-index/";
ajv.addSchema(json("index.schema.json"));
ajv.addSchema(json("package.schema.json"));
const validIndex = ajv.getSchema(`${ID}index.schema.json`)!;
const validEntry = ajv.getSchema(`${ID}index.schema.json#/$defs/package`)!;
const validManifest = ajv.getSchema(`${ID}package.schema.json`)!;

const verdict = (ok: boolean | Promise<unknown>): "valid" | "invalid" => (ok ? "valid" : "invalid");

describe("interfaces/versions.json", () => {
  const versions = JSON.parse(readFileSync(new URL("../versions.json", ROOT), "utf8"));

  it("gives every spec a major.minor and includes package-index itself", () => {
    expect(versions.specs["package-index"]).toBeDefined();
    for (const [name, v] of Object.entries(versions.specs)) {
      expect(name).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/);
      expect(v).toMatch(/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/);
    }
  });

  it("covers every spec the good vector requires", () => {
    const good = json("vectors/index/good/index.json");
    for (const pkg of good.packages)
      for (const v of pkg.versions) for (const spec of Object.keys(v.requires)) expect(versions.specs).toHaveProperty(spec);
  });
});

describe("package index vectors against index.schema.json", () => {
  const cases = readdirSync(new URL("vectors/index/", ROOT)).sort();

  it("has the cases vectors/README.md lists", () => {
    const readme = read("vectors/README.md");
    for (const name of cases) expect(readme, `${name} missing from vectors/README.md`).toContain(`\`${name}\``);
  });

  for (const name of cases) {
    it(name, () => {
      const index = json(`vectors/index/${name}/index.json`);
      const { expect: want } = json(`vectors/index/${name}/case.json`);
      expect(verdict(validIndex(index)), JSON.stringify(validIndex.errors)).toBe(want.index.schema ?? "valid");
      if (!want.entries) return;
      const seen = new Set<string>();
      (index.packages as any[]).forEach((entry, i) => {
        const key = typeof entry.id === "string" && /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(entry.id) ? entry.id : `#${i + 1}`;
        expect(want.entries, `entry ${key} has no expectation`).toHaveProperty([key]);
        expect(verdict(validEntry(entry)), `${key}: ${JSON.stringify(validEntry.errors)}`).toBe(want.entries[key].schema);
        seen.add(key);
      });
      expect([...seen].sort()).toEqual(Object.keys(want.entries).sort());
    });
  }
});

describe("zip case vectors against the schemas", () => {
  const cases = json("vectors/packages.json") as any[];

  it("has the cases vectors/README.md lists", () => {
    const readme = read("vectors/README.md");
    for (const c of cases) expect(readme, `${c.name} missing from vectors/README.md`).toContain(`\`${c.name}\``);
  });

  for (const c of cases) {
    it(c.name, () => {
      // sha256 and size are the built zip's (vectors/README.md), so stand-ins here.
      const entry = structuredClone(c.package);
      for (const v of entry.versions) Object.assign(v, { sha256: "0".repeat(64), size: 1 }, c.override ?? {});
      expect(verdict(validEntry(entry)), JSON.stringify(validEntry.errors)).toBe("valid");
      const manifest = (c.zip as any[]).find((e) => /^[^/]+\/package\.json$/.test(e.name) && "json" in e);
      if (manifest)
        expect(verdict(validManifest(manifest.json)), JSON.stringify(validManifest.errors)).toBe(c.expect.manifestSchema ?? "valid");
    });
  }
});

describe("SPEC.md's worked example", () => {
  const spec = read("SPEC.md");

  for (const path of ["vectors/index/good/index.json", "vectors/index/good/index.json.sig"]) {
    it(`shows ${path} exactly`, () => {
      const marker = `<!-- vector: ${path} -->`;
      const at = spec.indexOf(marker);
      expect(at, `SPEC.md has no ${marker}`).toBeGreaterThan(-1);
      const block = /```json\n([\s\S]*?)```/.exec(spec.slice(at))![1]!;
      expect(block).toBe(read(path));
    });
  }

  it("shows the good zip's package.json exactly", () => {
    const marker = "<!-- vector: packages.json good vl53l0x/package.json -->";
    const at = spec.indexOf(marker);
    expect(at, `SPEC.md has no ${marker}`).toBeGreaterThan(-1);
    const block = /```json\n([\s\S]*?)```/.exec(spec.slice(at))![1]!;
    const good = (json("vectors/packages.json") as any[]).find((c) => c.name === "good");
    expect(JSON.parse(block)).toEqual(good.zip.find((e: any) => e.name === "vl53l0x/package.json").json);
  });
});
