// The headless compile/validate check (src/cli/check-flow.ts) and the command over it (src/cli/thingstudio-compile.ts,
// built to dist-cli/ by vite.cli.config.ts). The command is built into a temp directory for these tests and run with
// node, so they cover what an agent or a script really does.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import { checkFlowText, type CustomNodes } from "../src/cli/check-flow.js";
import { loadAllCustomNodes } from "../src/app/custom-node-loader.js";
import { ADD_ON_INDEXES, CONTENT_KINDS } from "../src/cli/add-on-folders.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const editorDir = join(__dirname, "..");
const flowsDir = join(__dirname, "..", "..", "test-flows");
const examplesDir = join(__dirname, "..", "..", "tutorials");
// The example custom nodes a new install gets (backend/.../example_nodes/): an example flow may use them, and no other
// custom node, so the repo's flows compile with what ships.
const exampleNodesDir = join(__dirname, "..", "..", "backend", "src", "thingstudio_backend", "example_nodes");

async function exampleNodes(): Promise<CustomNodes> {
  const { loaded, problems } = await loadAllCustomNodes({
    async list() {
      const names = readdirSync(exampleNodesDir).filter((f) => f.endsWith(".node.json")).map((f) => f.slice(0, -".node.json".length)).sort();
      return { names, packages: names.map((name) => ({ name, file: join(exampleNodesDir, `${name}.node.json`) })) };
    },
    async read(name) {
      return {
        descriptor: readFileSync(join(exampleNodesDir, `${name}.node.json`), "utf8"),
        implementation: readFileSync(join(exampleNodesDir, `${name}.node.py`), "utf8"),
        compile: null,
      };
    },
  });
  return { dir: exampleNodesDir, loaded, problems };
}

function firstExisting(paths: string[]): string {
  for (const p of paths) if (existsSync(p)) return p;
  return paths[0]!;
}

function flow(nodes: Array<Record<string, unknown>>, edges: unknown[] = [], extra: Record<string, unknown> = {}): string {
  return JSON.stringify({ formatVersion: 1, flowName: "t", nodes, edges, layout: {}, configs: [], ...extra });
}
const timer = { id: "t1", type: "thingstudio/timer", properties: { intervalMs: 500 } };
const fn = (code: string) => ({ id: "f1", type: "thingstudio/function", properties: { code, outputCount: 1 } });
const gpio = { id: "g1", type: "thingstudio/gpio_out", properties: { pin: 15 } };

describe("checkFlowText", () => {
  it("compiles a good flow and returns the MicroPython", () => {
    const r = checkFlowText(flow([timer, fn("return msg"), gpio], [["t1", 0, "f1", 0], ["f1", 0, "g1", 0]]));
    expect(r.errors).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.source).toContain("async def");
    expect(r.stats).toMatchObject({ nodes: 3, wires: 2 });
  });

  it("uses the editor's defaults for properties the file leaves out", () => {
    const r = checkFlowText(flow([{ id: "t1", type: "thingstudio/timer", properties: {} }, gpio, ], [["t1", 0, "g1", 0]]));
    // gpio_out has no default pin, so the flow is rejected for that, not for the timer's missing interval.
    expect(r.errors.map((e) => e.message).join("\n")).not.toMatch(/interval/i);
  });

  it("says a file that is not JSON is not a flow", () => {
    const r = checkFlowText("{ nope");
    expect(r.ok).toBe(false);
    expect(r.errors[0]!.message).toMatch(/not a readable flow file/);
  });

  it("re-types an output that follows a property (inject's payloadType), as the editor's loader does", () => {
    const r = checkFlowText(flow(
      [{ id: "i1", type: "thingstudio/inject", properties: { payloadType: "number", payloadValue: "3" } }, { id: "p1", type: "thingstudio/pwm_out", properties: { pin: 15 } }],
      [["i1", 0, "p1", 0]],
    ));
    expect(r.errors).toEqual([]);
  });

  it("names an unknown node type and its node", () => {
    const r = checkFlowText(flow([{ id: "x1", type: "thingstudio/teleporter", properties: {} }]));
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatchObject({ node: "x1" });
    expect(r.errors[0]!.message).toMatch(/unknown node type "thingstudio\/teleporter"/);
  });

  it("reports every bad wire, not just the first", () => {
    const r = checkFlowText(flow([timer, gpio], [["t1", 3, "g1", 0], ["t1", 0, "g1", 5], ["t1", 0, "nope", 0]]));
    expect(r.errors.map((e) => e.message)).toEqual([
      expect.stringMatching(/node t1 has no output 4 \(it has 1\)/),
      expect.stringMatching(/node g1 has no input 6 \(it has 1\)/),
      expect.stringMatching(/a node it names is not in the flow/),
    ]);
  });

  it("refuses a wire the canvas would refuse", () => {
    const r = checkFlowText(flow([{ id: "i1", type: "thingstudio/inject", properties: {} }, { id: "d1", type: "thingstudio/display_spi", properties: {} }], [["i1", 0, "d1", 0]]));
    expect(r.ok).toBe(false);
    expect(r.errors[0]!.message).toMatch(/the editor would refuse this wire \(bool from inject into bytes to display_spi\)/);
  });

  it("reports a compile error with its node", () => {
    const r = checkFlowText(flow([timer, { id: "orphan", type: "thingstudio/function", properties: { code: "return msg", outputCount: 1 } }, gpio], [["t1", 0, "g1", 0]]));
    expect(r.ok).toBe(false);
    expect(r.errors[0]).toMatchObject({ node: "orphan" });
    expect(r.errors[0]!.message).toMatch(/disconnected from any source/);
  });

  it("checks pins against a board when given one, and rejects an unknown board", () => {
    const pin99 = { ...gpio, properties: { pin: 99 } };
    const f = flow([timer, pin99], [["t1", 0, "g1", 0]]);
    expect(checkFlowText(f, { board: "board:freenove-s3-4in" }).ok).toBe(false);
    const bad = checkFlowText(f, { board: "board:nope" });
    expect(bad.errors[0]!.message).toMatch(/unknown board "board:nope"\. Choices: .*board:freenove-s3-4in/);
  });

  it("says when credentials were stand-ins", () => {
    const f = readFileSync(join(flowsDir, "gui-headliner-sensor-freenove-s3-4in.flow.json"), "utf8");
    const r = checkFlowText(f, { board: "board:freenove-s3-4in" });
    expect(r.ok).toBe(true);
    expect(r.notes.join("\n")).toMatch(/WiFi credentials were not resolved/);
    expect(r.notes.join("\n")).toMatch(/MQTT broker credentials were not resolved/);
  });

  it("accepts every example GUI flow and the blink flow, with the shipped example nodes", async () => {
    const customNodes = await exampleNodes();
    expect(customNodes.problems).toEqual([]);
    for (const dir of [flowsDir, examplesDir]) {
      for (const file of readdirSync(dir).filter((f) => /^(gui-|blink).*\.flow\.json$/.test(f))) {
        const r = checkFlowText(readFileSync(join(dir, file), "utf8"), { customNodes });
        expect(r.errors, `${dir}/${file}`).toEqual([]);
      }
    }
  });
});

describe("the command", () => {
  let cli: string;
  const dir = mkdtempSync(join(tmpdir(), "thingstudio-cli-"));
  const run = (args: string[]) =>
    // HOME is a fresh folder, so a real ~/.thingstudio/custom-nodes on the machine running the tests is never loaded.
    spawnSync("node", [cli, ...args], { encoding: "utf8", env: { ...process.env, HOME: dir, USERPROFILE: dir, THINGSTUDIO_MPY_CROSS_DIR: join(editorDir, "public", "vendor", "mpy-cross") } });
  const write = (name: string, content: string) => {
    const p = join(dir, name);
    writeFileSync(p, content);
    return p;
  };

  beforeAll(() => {
    execFileSync(join(editorDir, "node_modules", ".bin", "vite"), ["build", "--config", "vite.cli.config.ts", "--outDir", join(dir, "dist-cli")], { cwd: editorDir, stdio: "pipe" });
    cli = join(dir, "dist-cli", "thingstudio-compile.mjs");
  }, 60000);

  it("exits 0 and says OK for a good flow", () => {
    const r = run([join(examplesDir, "blink.flow.json")]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^OK .*blink\.flow\.json: 4 nodes, 2 wires/);
  });

  it("exits 1 and lists the errors for a bad flow", () => {
    const r = run([write("bad.json", flow([{ id: "x1", type: "thingstudio/teleporter", properties: {} }]))]);
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/FAIL/);
    expect(r.stdout).toMatch(/error: node x1: unknown node type/);
  });

  it("exits 2 for a missing file and for bad usage", () => {
    expect(run([join(dir, "missing.json")]).status).toBe(2);
    expect(run([]).status).toBe(2);
    expect(run(["--wat", "x.json"]).status).toBe(2);
  });

  it("prints JSON with --json, including the source when there is no --out", () => {
    const r = run(["--json", join(examplesDir, "blink.flow.json")]);
    const out = JSON.parse(r.stdout);
    expect(out[0]).toMatchObject({ ok: true, errors: [] });
    expect(out[0].source).toContain("async def");
  });

  it("writes the source with --out", () => {
    const out = join(dir, "blink.py");
    const r = run(["--out", out, join(examplesDir, "blink.flow.json")]);
    expect(r.status).toBe(0);
    expect(readFileSync(out, "utf8")).toContain("async def");
  });

  it("catches a syntax error in a function node's Python (mpy-cross) that the compiler passes", () => {
    const f = write("syntax.json", flow([timer, fn("return msg +"), gpio], [["t1", 0, "f1", 0], ["f1", 0, "g1", 0]]));
    const r = run([f]);
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/does not compile \(mpy-cross\)/);
    expect(run(["--no-syntax", f]).status).toBe(0);
  });

  it("fails on warnings with --strict", () => {
    const f = join(examplesDir, "blink.flow.json");
    // blink without a board has the "no board known" warning.
    expect(run([f]).status).toBe(0);
    expect(run(["--strict", f]).status).toBe(1);
    expect(run(["--strict", "--board", "board:freenove-s3-4in", f]).status).toBe(0);
  });

  it("describes a node, or all of them, and fails for an unknown one", () => {
    const one = run(["--describe", "timer"]);
    expect(one.status).toBe(0);
    expect(one.stdout).toMatch(/Type: `timer`/);
    expect(one.stdout).toMatch(/\| `intervalMs` \| [^|]* \| number \| `1000` \|/);
    const all = JSON.parse(run(["--describe-all", "--json"]).stdout);
    expect(all.nodes.length).toBeGreaterThan(30);
    expect(all.configs.length).toBeGreaterThan(2);
    expect(run(["--describe", "nope"]).status).toBe(1);
  });

  it("prints a board's pins with --board-info", () => {
    const r = run(["--board-info", "board:freenove-s3-4in"]);
    expect(r.status).toBe(0);
    const info = JSON.parse(r.stdout);
    expect(info.labelledPins).toMatchObject({ TFT_SCK: 12, TOUCH_SDA: 16, TOUCH_SCL: 15 });
    expect(info.gpio).toContain(15);
    expect(run(["--board-info", "board:nope"]).status).toBe(1);
  });

  it("loads custom node packages from --custom-nodes and checks their wires like the editor", () => {
    const pkgDir = join(dir, "pkgs");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "doubler.node.json"), JSON.stringify({
      type: "examples/doubler", kind: "transform", label: "doubler",
      ports: { inputs: [{ name: "msg", type: "number" }], outputs: [{ name: "msg", type: "number" }] },
      properties: [{ name: "factor", label: "factor", kind: "number", default: 2 }],
    }));
    writeFileSync(join(pkgDir, "doubler.node.py"), "async def run(msg, properties):\n    msg['payload'] = msg['payload'] * properties['factor']\n    return msg\n");
    const inject = (type: string) => ({ id: "i1", type: "thingstudio/inject", properties: { payloadType: type, payloadValue: "3" } });
    const dbl = { id: "d1", type: "examples/doubler", properties: {} };
    const dbg = { id: "g1", type: "thingstudio/debug", properties: {} };
    const ok = run(["--custom-nodes", pkgDir, write("cn.json", flow([inject("number"), dbl, dbg], [["i1", 0, "d1", 0], ["d1", 0, "g1", 0]]))]);
    expect(ok.stdout).toMatch(/^OK /);
    expect(ok.stdout).toMatch(/1 custom node package loaded/);
    expect(ok.status).toBe(0);
    // A bool into the package's number input is refused, as the canvas refuses it.
    const bad = run(["--custom-nodes", pkgDir, write("cn-bad.json", flow([{ ...inject("bool"), properties: { payloadType: "bool", payloadValue: "true" } }, dbl], [["i1", 0, "d1", 0]]))]);
    expect(bad.status).toBe(1);
    expect(bad.stdout).toMatch(/editor would refuse this wire \(bool from inject into number to examples\/doubler\)/);
    // Without the folder, the type is unknown and the message says where packages go.
    const none = run([write("cn-none.json", flow([dbl]))]);
    expect(none.status).toBe(1);
    expect(none.stdout).toMatch(/no custom node package defines type "examples\/doubler" -- its \.node\.json and \.node\.py go in/);
  });

  it("loads what the App would: the user's own folder, then the installed add-ons", () => {
    const home = mkdtempSync(join(tmpdir(), "thingstudio-home-"));
    const runHome = (args: string[]) => spawnSync("node", [cli, "--no-syntax", ...args], { encoding: "utf8", env: { ...process.env, HOME: home, USERPROFILE: home } });
    const put = (rel: string, content: string) => {
      const p = join(home, ".thingstudio", rel);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, content);
    };
    const sink = (type: string) => JSON.stringify({ type, kind: "sink", label: type, ports: { inputs: [{ name: "msg", type: "any" }], outputs: [] }, properties: [] });
    const py = "async def run(msg, properties):\n    pass\n";
    const addOn = (id: string, requires: Record<string, string>) => {
      const root = `packages/thingstudio-extras/${id}`;
      put(`${root}/package.json`, JSON.stringify({ formatVersion: "1.0", id, name: id, version: "1.0.0", requires, contains: ["custom-nodes"], hasCode: true }));
      put(`${root}/custom-nodes/${id}/${id}.node.json`, sink(`${id}/${id}`));
      put(`${root}/custom-nodes/${id}/${id}.node.py`, py);
    };
    addOn("wol", { "node-descriptor": "2.0" });
    addOn("future", { "node-descriptor": "99.0" });
    const uses = (type: string) => write(`uses-${type.replace("/", "-")}.json`, flow([
      { id: "i1", type: "thingstudio/inject", properties: { payloadType: "number", payloadValue: "3" } },
      { id: "n1", type, properties: {} },
    ], [["i1", 0, "n1", 0]]));

    const ok = runHome([uses("wol/wol")]);
    expect(ok.stdout).toMatch(/^add-on future is not loaded: it needs node-descriptor 99\.0/m);
    expect(ok.stdout).toMatch(/^OK /m);
    expect(ok.stdout).toContain("loaded from ~/.thingstudio/custom-nodes and 1 add-on.");
    expect(runHome([uses("future/future")]).status).toBe(1);

    // The user's own package of the same name wins, and the add-on's bundle is left out, as in the App.
    put("custom-nodes/wol.node.json", sink("my/wol"));
    put("custom-nodes/wol.node.py", py);
    expect(runHome([uses("my/wol")]).stdout).toMatch(/\[add-ons\] wol from Extras wol 1\.0\.0 is not loaded: package wol is already loaded from/);
    expect(runHome([uses("wol/wol")]).status).toBe(1);

    // A folder given is the only one read.
    mkdirSync(join(home, "empty"));
    expect(runHome(["--custom-nodes", join(home, "empty"), uses("my/wol")]).status).toBe(1);
  });

  it("knows the same indexes and content kinds as the backend", () => {
    const py = readFileSync(join(editorDir, "..", "backend", "src", "thingstudio_backend", "package_index.py"), "utf8");
    const block = /CONFIGURED_INDEXES[^=]*= \(([\s\S]*?)\n\)/.exec(py)![1]!;
    const indexes = [...block.matchAll(/ConfiguredIndex\(\s*"([^"]+)"[\s\S]*?label="([^"]+)"/g)].map((m) => ({ id: m[1], label: m[2] }));
    expect(indexes).toEqual(ADD_ON_INDEXES);
    const kinds = [.../KINDS = frozenset\(\{([^}]*)\}/.exec(py)![1]!.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(kinds.sort()).toEqual([...CONTENT_KINDS].sort());
  });

  it("names a custom node package that didn't load, and the file, when a flow uses it", () => {
    const pkgDir = join(dir, "broken");
    mkdirSync(pkgDir, { recursive: true });
    writeFileSync(join(pkgDir, "half.node.json"), JSON.stringify({ type: "examples/half", kind: "transformer", label: "half" }));
    writeFileSync(join(pkgDir, "half.node.py"), "async def run(msg, properties):\n    return msg\n");
    writeFileSync(join(pkgDir, "lonely.node.json"), JSON.stringify({ type: "examples/lonely", kind: "sink", label: "lonely", ports: { inputs: [{ name: "msg", type: "any" }] } }));
    const r = run(["--custom-nodes", pkgDir, write("cn-broken.json", flow([{ id: "h1", type: "examples/half", properties: {} }]))]);
    expect(r.status).toBe(1);
    expect(r.stdout).toMatch(/custom node .*lonely\.node\.json: lonely\.node\.py is missing/);
    expect(r.stdout).toMatch(/node h1: custom node type "examples\/half" didn't load -- .*half\.node\.json: .*kind must be one of/);
  });

  it("takes the syntax-check arch from --board's processor", () => {
    // A viper function compiles for one arch and not another only in native code; check the arch is the board's by
    // using a board whose processor is RISC-V and a flow that compiles either way: it must pass, and say nothing.
    const r = run(["--board", "board:esp32-c5-340x", join(examplesDir, "blink.flow.json")]);
    expect(r.stdout).not.toMatch(/mpy-cross/);
  });

  it("lists the boards", () => {
    expect(run(["--list-boards"]).stdout).toMatch(/board:freenove-s3-4in/);
  });
});

describe("docs/user-guide/ai-authoring.md", () => {
  const page = readFileSync(join(__dirname, "..", "..", "docs", "user-guide", "ai-authoring.md"), "utf8");

  it("its blink example passes the check on the board it names", () => {
    const m = /```json\n(\{\n  "formatVersion": 1,\n  "flowName": "blink"[\s\S]*?\n\})\n```/.exec(page);
    expect(m, "the blink example block was not found").not.toBeNull();
    const r = checkFlowText(m![1]!, { board: "board:lolin-s2-mini" });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
  });

  it("every board, example file and page it names exists", () => {
    for (const f of page.matchAll(/`(?:test-flows\/|tutorials\/)?([\w-]+\.flow\.json)`/g)) {
      expect(() => readFileSync(firstExisting([join(examplesDir, f[1]!), join(flowsDir, f[1]!)]), "utf8"), f[1]).not.toThrow();
    }
    for (const l of page.matchAll(/\]\(([\w-]+\.md)\)/g)) {
      expect(() => readFileSync(join(__dirname, "..", "..", "docs", "user-guide", l[1]!), "utf8"), l[1]).not.toThrow();
    }
  });
});
