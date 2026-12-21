// Custom nodes load automatically (2026-09-30, decisions/node-authoring.md): src/app/custom-node-loader.ts
// against a fake backend, the store's messages for a flow using a type that didn't load, and the example
// packages the backend copies into ~/.thingstudio/custom-nodes/ on first run.

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { loadAllCustomNodes, type CustomNodeListing, type CustomNodeSource } from "../src/app/custom-node-loader.js";
import {
  customNodePackages,
  getCustomNodePackage,
  addOnProblems,
  missingNodeTypeMessage,
  replaceAllCustomNodePackages,
} from "../src/app/rete/custom-nodes-store.js";
import { compile } from "../src/compiler/compile.js";
import type { GraphData } from "../src/compiler/graph.js";
import { buildCustomNodeDefinition, mergeCustomNodeRegistry } from "../src/node-library/custom-node.js";
import { buildRegistry } from "../src/node-library/registry.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const EXAMPLES_DIR = join(__dirname, "..", "..", "backend", "src", "thingstudio_backend", "example_nodes");

const DIR = "~/.thingstudio/custom-nodes";
const RUN = "async def run(msg, properties):\n    return msg\n";

function transform(type: string): string {
  return JSON.stringify({
    type,
    kind: "transform",
    label: type.split("/")[1],
    ports: { inputs: [{ name: "msg", type: "any" }], outputs: [{ name: "msg", type: "any" }] },
  });
}

/** A fake backend holding `files`: package name -> descriptor text and implementation. */
function fakeBackend(
  files: Record<string, { descriptor: string; implementation?: string; compile?: string } | Error>,
  extraPackages: CustomNodeListing["packages"] = [],
): CustomNodeSource {
  const names = Object.keys(files);
  return {
    list: async () => ({ names, packages: [...names.map((name) => ({ name, file: `${DIR}/${name}.node.json` })), ...extraPackages] }),
    read: async (name) => {
      const f = files[name];
      if (f === undefined) throw new Error(`no package named ${name}`);
      if (f instanceof Error) throw f;
      return { descriptor: f.descriptor, implementation: f.implementation ?? RUN, compile: f.compile };
    },
  };
}

describe("loadAllCustomNodes", () => {
  it("carries a package's optional compile hook through to the loaded definition", async () => {
    const hook = "def compile(ctx, properties):\n    return {'properties': {}}\n";
    const result = await loadAllCustomNodes(fakeBackend({ hooked: { descriptor: transform("my/hooked"), compile: hook } }));
    expect(result.loaded.map((p) => p.compileHook)).toEqual([hook]);
    replaceAllCustomNodePackages(result.loaded, []);
    const def = getCustomNodePackage("my/hooked");
    expect(def?.compileHook).toBe(hook);
    const registry = mergeCustomNodeRegistry(buildRegistry(), [
      { ...buildCustomNodeDefinition(def!.descriptor, def!.pythonSource), compileHook: def!.compileHook },
    ]);
    expect(registry.get("my/hooked")?.compileHook).toBe(hook);
  });

  it("loads every good package and skips each bad one, naming its file", async () => {
    const result = await loadAllCustomNodes(
      fakeBackend({
        alpha: { descriptor: transform("my/alpha") },
        broken_json: { descriptor: "{ not json" },
        bad_kind: { descriptor: JSON.stringify({ type: "my/bad_kind", kind: "sometimes", label: "x" }) },
        unreadable: new Error("load custom node \"unreadable\" failed: incomplete package"),
        omega: { descriptor: transform("my/omega") },
      }),
    );
    expect(result.loaded.map((p) => p.descriptor.type)).toEqual(["my/alpha", "my/omega"]);
    expect(result.loaded[0]?.file).toBe(`${DIR}/alpha.node.json`);
    expect(result.problems.map((p) => p.file)).toEqual([`${DIR}/broken_json.node.json`, `${DIR}/bad_kind.node.json`, `${DIR}/unreadable.node.json`]);
    expect(result.problems[0]?.message).toMatch(/^not valid JSON/);
    // The type a broken descriptor claims is kept, so a flow using it can be told which file failed.
    expect(result.problems[1]?.type).toBe("my/bad_kind");
    expect(result.problems[0]?.type).toBeUndefined();
    expect(result.problems[2]?.message).toContain("incomplete package");
  });

  it("keeps the first package when two claim the same type, and reports the second", async () => {
    const result = await loadAllCustomNodes(
      fakeBackend({
        first: { descriptor: transform("my/same"), implementation: "# first\n" + RUN },
        second: { descriptor: transform("my/same"), implementation: "# second\n" + RUN },
      }),
    );
    expect(result.loaded).toHaveLength(1);
    expect(result.loaded[0]?.pythonSource).toContain("# first");
    expect(result.problems).toEqual([
      { file: `${DIR}/second.node.json`, message: `type "my/same" is already used by ${DIR}/first.node.json, which is loaded instead` },
    ]);
  });

  it("reports a package shadowed by a same-named package in an earlier folder", async () => {
    const result = await loadAllCustomNodes(
      fakeBackend({ blink: { descriptor: transform("my/blink") } }, [
        { name: "blink", file: "/elsewhere/blink.node.json", shadowedBy: `${DIR}/blink.node.json` },
      ]),
    );
    expect(result.loaded.map((p) => p.descriptor.type)).toEqual(["my/blink"]);
    expect(result.problems).toEqual([{ file: "/elsewhere/blink.node.json", message: `${DIR}/blink.node.json has the same name and is used instead` }]);
  });

  it("rejects a package claiming a built-in type, like any other invalid descriptor", async () => {
    const result = await loadAllCustomNodes(fakeBackend({ sneaky: { descriptor: transform("thingstudio/timer") } }));
    expect(result.loaded).toEqual([]);
    expect(result.problems[0]?.message).toContain("reserved");
  });

  it("throws only when the listing itself fails", async () => {
    const source: CustomNodeSource = {
      list: async () => {
        throw new Error("backend not reachable");
      },
      read: async () => ({ descriptor: "", implementation: "" }),
    };
    await expect(loadAllCustomNodes(source)).rejects.toThrow("backend not reachable");
  });

  it("an empty folder loads nothing and reports nothing", async () => {
    expect(await loadAllCustomNodes(fakeBackend({}))).toEqual({ loaded: [], problems: [] });
  });
});

describe("custom-nodes-store after a load", () => {
  beforeEach(() => replaceAllCustomNodePackages([], []));

  it("replaces the whole set, so a package removed from the folder leaves the palette", async () => {
    const first = await loadAllCustomNodes(fakeBackend({ a: { descriptor: transform("my/a") }, b: { descriptor: transform("my/b") } }));
    replaceAllCustomNodePackages(first.loaded, first.problems);
    expect([...customNodePackages.value.keys()]).toEqual(["my/a", "my/b"]);
    const second = await loadAllCustomNodes(fakeBackend({ b: { descriptor: transform("my/b") } }));
    replaceAllCustomNodePackages(second.loaded, second.problems);
    expect([...customNodePackages.value.keys()]).toEqual(["my/b"]);
    expect(getCustomNodePackage("my/a")).toBeUndefined();
  });

  it("says which file failed for a type whose package didn't load", async () => {
    const result = await loadAllCustomNodes(
      fakeBackend({ bad_kind: { descriptor: JSON.stringify({ type: "my/bad_kind", kind: "sometimes", label: "x" }) } }),
    );
    replaceAllCustomNodePackages(result.loaded, result.problems);
    const message = missingNodeTypeMessage("my/bad_kind");
    expect(message).toContain(`${DIR}/bad_kind.node.json`);
    expect(message).toContain("didn't load");
  });

  it("says where packages go for a custom type nothing defines, and stays plain for a built-in id", () => {
    expect(missingNodeTypeMessage("my/nowhere")).toContain("~/.thingstudio/custom-nodes/");
    expect(missingNodeTypeMessage("my/nowhere")).toContain("Tools → Add-ons…");
    expect(missingNodeTypeMessage("my/nowhere")).not.toContain("open this flow again");
    expect(missingNodeTypeMessage("my/nowhere", true)).toContain("then open this flow again");
    expect(missingNodeTypeMessage("thingstudio/from_the_future")).toBe('unknown node type "thingstudio/from_the_future"');
  });
});

describe("the example packages the backend ships", () => {
  const names = readdirSync(EXAMPLES_DIR)
    .filter((f) => f.endsWith(".node.json"))
    .map((f) => f.slice(0, -".node.json".length))
    .sort();

  it("are the expected ones", () => {
    expect(names).toEqual(["dht22", "doubler", "lsm6ds3", "lsm6ds3_int", "rm68090", "roster"]);
  });

  it("all load, and compile into a flow whose Python parses", async () => {
    const source: CustomNodeSource = {
      list: async () => ({ names, packages: names.map((name) => ({ name, file: `${name}.node.json` })) }),
      read: async (name) => ({
        descriptor: readFileSync(join(EXAMPLES_DIR, `${name}.node.json`), "utf8"),
        implementation: readFileSync(join(EXAMPLES_DIR, `${name}.node.py`), "utf8"),
      }),
    };
    const result = await loadAllCustomNodes(source);
    expect(result.problems).toEqual([]);
    const registry = mergeCustomNodeRegistry(
      buildRegistry(),
      result.loaded.map((p) => buildCustomNodeDefinition(p.descriptor, p.pythonSource)),
    );
    // dht22 -> doubler -> debug: one of each kind the examples cover.
    const graph: GraphData = {
      nodes: [
        { id: "1", type: "examples/dht22", properties: { pin: 4, intervalMs: 5000 } },
        { id: "2", type: "examples/doubler", properties: { factor: 2 } },
        { id: "3", type: "thingstudio/debug", properties: {} },
      ],
      links: [
        [1, "1", 0, "2", 0, "number"],
        [2, "2", 0, "3", 0, "any"],
      ],
    };
    const { source: py } = compile(graph, registry);
    expect(py).toContain("dht.DHT22");
    execFileSync("python3", ["-c", "import ast, sys; ast.parse(sys.stdin.read())"], { input: py });
  });
});

// Bundles (2026-11-24, interfaces/node-descriptor/SPEC.md §3.1): all or nothing, and the backend's skipped bundles
// and refused user libraries (library-format SPEC §4) reach the console as their own lines.
describe("loadAllCustomNodes with bundles", () => {
  const BUNDLE = `${DIR}/home-assistant`;

  function bundleBackend(
    files: Record<string, { descriptor: string; bundle?: string }>,
    extra: Partial<CustomNodeListing> = {},
  ): CustomNodeSource {
    const names = Object.keys(files);
    return {
      list: async () => ({
        names,
        packages: names.map((name) => {
          const b = files[name]!.bundle;
          return { name, file: b ? `${DIR}/${b}/${name}.node.json` : `${DIR}/${name}.node.json`, ...(b ? { bundle: b } : {}) };
        }),
        ...extra,
      }),
      read: async (name) => ({ descriptor: files[name]!.descriptor, implementation: RUN }),
    };
  }

  it("loads a bundle's packages with the top-level ones", async () => {
    const result = await loadAllCustomNodes(bundleBackend({
      doubler: { descriptor: transform("my/doubler") },
      ha_device: { descriptor: transform("ha/device"), bundle: "home-assistant" },
      ha_sensor: { descriptor: transform("ha/sensor"), bundle: "home-assistant" },
    }));
    expect(result.loaded.map((p) => p.descriptor.type)).toEqual(["my/doubler", "ha/device", "ha/sensor"]);
    expect(result.problems).toEqual([]);
  });

  it("leaves out the whole bundle when one of its packages is invalid", async () => {
    const result = await loadAllCustomNodes(bundleBackend({
      doubler: { descriptor: transform("my/doubler") },
      ha_device: { descriptor: transform("ha/device"), bundle: "home-assistant" },
      ha_sensor: { descriptor: "{not json", bundle: "home-assistant" },
    }));
    expect(result.loaded.map((p) => p.descriptor.type)).toEqual(["my/doubler"]);
    expect(result.problems.map((p) => p.line ?? p.message)).toEqual([
      expect.stringMatching(/^not valid JSON/),
      `[custom nodes] bundle home-assistant is not loaded: ${BUNDLE}/ha_sensor.node.json didn't load, so the whole bundle is left out`,
    ]);
  });

  it("leaves out the whole bundle when one of its packages claims a type already loaded", async () => {
    const result = await loadAllCustomNodes(bundleBackend({
      sensor: { descriptor: transform("ha/sensor") },
      ha_device: { descriptor: transform("ha/device"), bundle: "home-assistant" },
      ha_sensor: { descriptor: transform("ha/sensor"), bundle: "home-assistant" },
    }));
    expect(result.loaded.map((p) => p.descriptor.type)).toEqual(["ha/sensor"]);
    expect(result.loaded[0]?.file).toBe(`${DIR}/sensor.node.json`);
    expect(result.problems.some((p) => p.line?.includes("bundle home-assistant is not loaded"))).toBe(true);
  });

  it("frees a failed bundle's types for packages after it", async () => {
    const result = await loadAllCustomNodes(bundleBackend({
      a: { descriptor: transform("x/clash"), bundle: "first" },
      b: { descriptor: "{not json", bundle: "first" },
      c: { descriptor: transform("x/clash"), bundle: "second" },
    }));
    expect(result.loaded.map((p) => p.file)).toEqual([`${DIR}/second/c.node.json`]);
  });

  it("reports the backend's skipped bundles and refused libraries as their own lines", async () => {
    const result = await loadAllCustomNodes(bundleBackend({}, {
      skippedBundles: [{ bundle: "broken", folder: `${DIR}/broken`, problems: ["half.node.py is missing: a package needs both files"] }],
      libraryRefusals: ["library machine (libraries) refused: its name shadows the firmware module machine"],
    }));
    expect(result.problems.map((p) => p.line)).toEqual([
      "[libraries] library machine (libraries) refused: its name shadows the firmware module machine",
      "[custom nodes] bundle broken is not loaded: half.node.py is missing: a package needs both files",
    ]);
  });

  // An add-on's bundle and the user's own copy of it, installed by hand before add-ons, have one name.
  const twins = (mine: string, theirs: string): CustomNodeSource => ({
    list: async () => ({
      names: ["a", "b"],
      packages: [
        { name: "a", file: `${DIR}/tof/a.node.json`, bundle: "tof" },
        { name: "b", file: "packages/tof/b.node.json", bundle: "tof", addOn: "Extras tof 1.0.0" },
      ],
    }),
    read: async (name) => ({ descriptor: name === "a" ? mine : theirs, implementation: RUN }),
  });

  it("a failed bundle doesn't take an add-on's bundle of the same name with it", async () => {
    const result = await loadAllCustomNodes(twins("{not json", transform("tof/b")));
    expect(result.loaded.map((p) => [p.descriptor.type, p.addOn])).toEqual([["tof/b", "Extras tof 1.0.0"]]);
  });

  it("names the add-on whose bundle gives way", async () => {
    const result = await loadAllCustomNodes(twins(transform("tof/x"), transform("tof/x")));
    expect(result.loaded.map((p) => p.file)).toEqual([`${DIR}/tof/a.node.json`]);
    expect(result.problems.at(-1)?.line).toMatch(/^\[add-ons\] tof from Extras tof 1\.0\.0 is not loaded: /);
    const skipped = await loadAllCustomNodes(bundleBackend({}, {
      skippedBundles: [{ bundle: "tof", folder: "x", problems: ["package tof is already loaded from y"], addOn: "Extras tof 1.0.0" }],
    }));
    expect(skipped.problems[0]?.line).toBe("[add-ons] tof from Extras tof 1.0.0 is not loaded: package tof is already loaded from y");
  });

  it("tells the Add-ons window why an installed add-on's nodes aren't loaded", async () => {
    const result = await loadAllCustomNodes(twins(transform("tof/x"), transform("tof/x")));
    replaceAllCustomNodePackages(result.loaded, result.problems);
    expect(addOnProblems("Extras tof 1.0.0")[0]).toContain("already used by");
    expect(addOnProblems("Extras other 1.0.0")).toEqual([]);
    expect(addOnProblems(null)).toEqual([]);
    replaceAllCustomNodePackages([], []);
    expect(addOnProblems("Extras tof 1.0.0")).toEqual([]);
  });

  it("a flow using a removed add-on's node is told which add-on to install", async () => {
    const { loaded } = await loadAllCustomNodes(twins(transform("my/a"), transform("tof/b")));
    replaceAllCustomNodePackages(loaded, []);
    expect(getCustomNodePackage("tof/b")?.addOn).toBe("Extras tof 1.0.0");
    replaceAllCustomNodePackages([], []);
    expect(missingNodeTypeMessage("tof/b")).toContain("came with the add-on Extras tof 1.0.0");
    expect(missingNodeTypeMessage("tof/b")).toContain("install it from Tools → Add-ons…");
    expect(missingNodeTypeMessage("my/a")).not.toContain("came with");
  });
});
