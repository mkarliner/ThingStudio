// SPDX-License-Identifier: Apache-2.0
// editor/src/cli/thingstudio-compile.ts
//
// The command line over check-flow.ts: compile and validate a flow file without a browser.
//
//   node dist-cli/thingstudio-compile.mjs [options] <flow.json> [more.json ...]
//
// Exit codes: 0 every flow is valid, 1 a flow has errors (or warnings with --strict), 2 bad usage or a file that
// could not be read. Build it with `npm run build:cli` in editor/.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { boardChoices, boardInfo, checkFlowText, nativeArchFor, relayoutFlowText, type CheckResult, type CustomNodes } from "./check-flow.js";
import { loadAllCustomNodes, type CustomNodeListing, type CustomNodeProblem, type CustomNodeSource } from "../app/custom-node-loader.js";
import { addOnFolders } from "./add-on-folders.js";
import { buildCatalog, findNode, renderMarkdown, renderNode } from "./describe.js";
import { renderSpecVersions, specVersions } from "./spec-versions.js";

const USAGE = `thingstudio-compile: compile and check a Thingstudio flow file without the editor.

Usage: node dist-cli/thingstudio-compile.mjs [options] <flow.json> [more.json ...]

Options:
  --board <choice>   Check pins against a board or processor, e.g. board:freenove-s3-4in (see --list-boards)
  --out <file.py>    Write the generated MicroPython here (one flow only)
  --json             Print the result as JSON (one object per flow, in an array) instead of text
  --strict           Warnings fail the check too
  --layout           Also check the layout: left to right, tight, nothing overlapping (problems are warnings)
  --relayout         Rewrite each file's node positions to follow the layout rules, then check it
  --custom-nodes <dir>  Load custom node packages from this folder only (default: ~/.thingstudio/custom-nodes/ and
                     the installed add-ons)
  --no-custom-nodes  Load no custom node packages
  --no-syntax        Skip the MicroPython syntax check of the generated code (mpy-cross)
  --arch <march>     mpy-cross -march for that check (default: the --board's processor, else xtensawin)
  --list-boards      Print the values --board takes
  --board-info <choice>  Print a board's labelled pins, usable pins and the ones to avoid, as JSON
  --describe <node>  Print a node's type, ports and properties with their defaults ("timer" or "thingstudio/timer")
  --describe-all     Print every node and config node (with --json for JSON, --markdown for the catalog page)
  --spec-versions    Print the interface spec versions this build implements, for an add-on's requires (with --json for JSON)
  --help             This text

Checks: the file parses, every node type exists, every wire is one the editor would accept, the flow compiles
(pins, properties, GUI layouts), and the generated code is valid MicroPython. With --layout, also that the canvas
reads left to right and is kept tight. Custom node packages load the way the editor loads them, so a broken
.node.json is reported by file. It cannot check WiFi or MQTT credentials (the secrets live in the backend), or
what a custom node's Python does on the board.`;

interface Args {
  files: string[];
  board?: string;
  out?: string;
  json: boolean;
  strict: boolean;
  syntax: boolean;
  describe?: string;
  boardInfo?: string;
  describeAll: boolean;
  markdown: boolean;
  arch?: string;
  layout: boolean;
  relayout: boolean;
  customNodesDir?: string;
  noCustomNodes: boolean;
  specVersions: boolean;
}

function parseArgs(argv: string[]): Args | string {
  const a: Args = { files: [], json: false, strict: false, syntax: true, describeAll: false, markdown: false, layout: false, relayout: false, noCustomNodes: false, specVersions: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    const value = (): string | undefined => {
      const v = argv[++i];
      return v === undefined || v.startsWith("--") ? undefined : v;
    };
    switch (arg) {
      case "--help": case "-h": return "help";
      case "--list-boards": return "boards";
      case "--json": a.json = true; break;
      case "--strict": a.strict = true; break;
      case "--layout": a.layout = true; break;
      case "--relayout": a.relayout = true; a.layout = true; break;
      case "--describe-all": a.describeAll = true; break;
      case "--spec-versions": a.specVersions = true; break;
      case "--board-info": { const v = value(); if (!v) return "--board-info needs a value (see --list-boards)"; a.boardInfo = v; break; }
      case "--markdown": a.markdown = true; break;
      case "--describe": { const v = value(); if (!v) return "--describe needs a node name, e.g. timer"; a.describe = v; break; }
      case "--no-syntax": a.syntax = false; break;
      case "--custom-nodes": { const v = value(); if (!v) return "--custom-nodes needs a folder"; a.customNodesDir = v; break; }
      case "--no-custom-nodes": a.noCustomNodes = true; break;
      case "--board": { const v = value(); if (!v) return "--board needs a value (see --list-boards)"; a.board = v; break; }
      case "--out": { const v = value(); if (!v) return "--out needs a file name"; a.out = v; break; }
      case "--arch": { const v = value(); if (!v) return "--arch needs a value, e.g. xtensawin"; a.arch = v; break; }
      default:
        if (arg.startsWith("--")) return `unknown option ${arg}`;
        a.files.push(arg);
    }
  }
  if (a.describe || a.describeAll || a.boardInfo || a.specVersions) return a;
  if (a.files.length === 0) return "no flow file given";
  if (a.out && a.files.length > 1) return "--out takes one flow file";
  return a;
}

interface MpyModule {
  FS: { writeFile(p: string, d: string): void; unlink(p: string): void };
  callMain(args: string[]): number;
}

/** The mpy-cross check: the same WASM the editor deploys with, found beside the built CLI. Null when unavailable. */
async function loadMpyCross(): Promise<((source: string, arch: string) => string | null) | { unavailable: string }> {
  const here = dirname(fileURLToPath(import.meta.url));
  const fromEnv = process.env.THINGSTUDIO_MPY_CROSS_DIR;
  // Beside the CLI in a packaged copy (the AI-authoring skill, scripts/vendor/), then the editor's own layouts.
  const candidates = [
    ...(fromEnv ? [join(fromEnv, "mpy-cross.mjs")] : []),
    join(here, "vendor", "mpy-cross", "mpy-cross.mjs"),
    join(here, "..", "public", "vendor", "mpy-cross", "mpy-cross.mjs"),
    join(here, "..", "..", "public", "vendor", "mpy-cross", "mpy-cross.mjs"),
  ];
  const path = candidates.find((p) => existsSync(p));
  if (!path) return { unavailable: "mpy-cross was not found next to the CLI (editor/public/vendor/mpy-cross), so the MicroPython syntax check was skipped." };
  try {
    const mod = (await import(pathToFileURL(path).href)) as { default: (o: object) => Promise<MpyModule> };
    const lines: string[] = [];
    const wasmBinary = readFileSync(join(dirname(path), "mpy-cross.wasm"));
    const m = await mod.default({ wasmBinary, print: () => {}, printErr: (t: string) => lines.push(t) });
    return (source, arch) => {
      lines.length = 0;
      m.FS.writeFile("/in.py", source);
      try { m.FS.unlink("/out.mpy"); } catch { /* no earlier output */ }
      const code = m.callMain(["-march=" + arch, "-o", "/out.mpy", "/in.py"]);
      return code === 0 ? null : lines.join("\n") || `mpy-cross exited ${code}`;
    };
  } catch (err) {
    return { unavailable: `mpy-cross could not be loaded (${err instanceof Error ? err.message : String(err)}), so the MicroPython syntax check was skipped.` };
  }
}

function printText(file: string, r: CheckResult): void {
  if (r.ok) {
    const s = r.stats!;
    console.log(`OK  ${file}: ${s.nodes} nodes, ${s.wires} wires, ${s.configs} configs, ${s.bytes} bytes of MicroPython, ${r.warnings.length} warning${r.warnings.length === 1 ? "" : "s"}`);
  } else {
    console.log(`FAIL  ${file}: ${r.errors.length} error${r.errors.length === 1 ? "" : "s"}`);
  }
  for (const e of r.errors) console.log(`  error: ${e.message}`);
  for (const w of r.warnings) console.log(`  warning: ${w}`);
  for (const n of r.notes) console.log(`  note: ${n}`);
}

/** custom-node-loader.ts's source, over folders on disk: `<name>.node.json` + `<name>.node.py` (+ `<name>.compile.py`),
 * then the folder's bundles (node-descriptor SPEC §3.1), folder by folder, with the backend's structural checks: a bad
 * folder name, a missing `.node.py`, a package name already loaded. A bundle's `lib/` isn't read here: the CLI checks
 * flows, it doesn't deploy them, so library refusals (library-format SPEC §4) are only reported by the editor for now. */
const BUNDLE_NAME = /^[a-z0-9][a-z0-9_-]*$/;

interface SearchFolder {
  dir: string;
  /** The folder as the user would write it. */
  shown: string;
  /** The add-on it belongs to. */
  addOn?: string;
}

function foldersSource(folders: readonly SearchFolder[]): CustomNodeSource {
  const found = new Map<string, { dir: string; file: string }>();
  const stems = (d: string) => readdirSync(d).filter((f) => f.endsWith(".node.json")).map((f) => f.slice(0, -".node.json".length)).sort();
  return {
    async list() {
      const names: string[] = [];
      const packages: CustomNodeListing["packages"] = [];
      const skippedBundles: NonNullable<CustomNodeListing["skippedBundles"]> = [];
      for (const { dir, shown, addOn } of folders.filter((f) => existsSync(f.dir))) {
        const origin = addOn ? { addOn } : {};
        for (const name of stems(dir)) {
          const file = join(shown, `${name}.node.json`);
          const earlier = found.get(name);
          packages.push({ name, file, ...origin, ...(earlier ? { shadowedBy: earlier.file } : {}) });
          if (earlier) continue;
          names.push(name);
          found.set(name, { dir, file });
        }
        const bundles = readdirSync(dir, { withFileTypes: true })
          .filter((e) => e.isDirectory() && !/^[._]/.test(e.name))
          .map((e) => e.name)
          .sort();
        for (const bundle of bundles) {
          const bundleDir = join(dir, bundle);
          const bundleNames = stems(bundleDir);
          const problems: string[] = [];
          if (!BUNDLE_NAME.test(bundle)) problems.push(`folder name "${bundle}" isn't a bundle name -- use lowercase letters, digits, - and _`);
          for (const name of bundleNames) {
            if (!existsSync(join(bundleDir, `${name}.node.py`))) problems.push(`${name}.node.py is missing: a package needs both files`);
            const earlier = found.get(name);
            if (earlier) problems.push(`package ${name} is already loaded from ${earlier.file}`);
          }
          if (problems.length > 0) {
            skippedBundles.push({ bundle, folder: join(shown, bundle), problems, ...origin });
            continue;
          }
          for (const name of bundleNames) {
            const file = join(shown, bundle, `${name}.node.json`);
            names.push(name);
            packages.push({ name, file, bundle, ...origin });
            found.set(name, { dir: bundleDir, file });
          }
        }
      }
      return { names, packages, skippedBundles };
    },
    async read(name) {
      const d = found.get(name)!.dir;
      const descriptor = readFileSync(join(d, `${name}.node.json`), "utf8");
      let implementation: string;
      try {
        implementation = readFileSync(join(d, `${name}.node.py`), "utf8");
      } catch {
        throw new Error(`${name}.node.py is missing: a package needs both files`);
      }
      const hookPath = join(d, `${name}.compile.py`);
      return { descriptor, implementation, compile: existsSync(hookPath) ? readFileSync(hookPath, "utf8") : null };
    },
  };
}

/** The packages to check against: the folder given, alone, so a check doesn't depend on what this computer has
 * installed; else what the App would load, the user's own folder and then the installed add-ons. */
async function loadCustomNodes(args: Args): Promise<CustomNodes | undefined | string> {
  if (args.noCustomNodes) return undefined;
  if (args.customNodesDir) {
    const dir = resolve(args.customNodesDir);
    if (!existsSync(dir)) return `--custom-nodes: no folder ${args.customNodesDir}`;
    const { loaded, problems } = await loadAllCustomNodes(foldersSource([{ dir, shown: args.customNodesDir }]));
    return { dir: args.customNodesDir, loaded, problems };
  }
  const dataDir = join(homedir(), ".thingstudio");
  const userDir = join(dataDir, "custom-nodes");
  const addOns = addOnFolders(dataDir);
  if (!existsSync(userDir) && addOns.folders.length === 0 && addOns.problems.length === 0) return undefined;
  const { loaded, problems } = await loadAllCustomNodes(foldersSource([
    { dir: userDir, shown: "~/.thingstudio/custom-nodes" },
    ...addOns.folders.map((f) => ({ dir: f.dir, shown: join("~/.thingstudio", f.dir.slice(dataDir.length + 1)), addOn: f.label })),
  ]));
  const n = addOns.folders.length;
  return {
    dir: `~/.thingstudio/custom-nodes${n > 0 ? ` and ${n} add-on${n === 1 ? "" : "s"}` : ""}`,
    loaded,
    problems: [...addOns.problems.map((line) => ({ file: "", message: line, line })), ...problems],
  };
}

/** One line for a package that didn't load. */
function problemLine(p: CustomNodeProblem): string {
  return p.line ?? `custom node ${p.file}: ${p.message}`;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  if (args === "help") { console.log(USAGE); return 0; }
  if (args === "boards") { console.log(boardChoices().join("\n")); return 0; }
  if (typeof args === "string") { console.error(`thingstudio-compile: ${args}\n\n${USAGE}`); return 2; }

  if (args.specVersions) {
    console.log(args.json ? JSON.stringify(specVersions(), null, 2) : renderSpecVersions());
    return 0;
  }
  if (args.boardInfo) {
    const info = boardInfo(args.boardInfo);
    if (!info) { console.error(`thingstudio-compile: unknown board \"${args.boardInfo}\". Choices: ${boardChoices().join(", ")}`); return 1; }
    console.log(JSON.stringify(info, null, 2));
    return 0;
  }
  if (args.describe || args.describeAll) {
    const catalog = buildCatalog();
    if (args.describe) {
      const n = findNode(catalog, args.describe);
      if (!n) { console.error(`thingstudio-compile: no node "${args.describe}". Try --describe-all.`); return 1; }
      console.log(args.json ? JSON.stringify(n, null, 2) : renderNode(n, "##"));
    } else {
      console.log(args.json ? JSON.stringify(catalog, null, 2) : renderMarkdown(catalog).trimEnd());
    }
    return 0;
  }

  const customNodes = await loadCustomNodes(args);
  if (typeof customNodes === "string") { console.error(`thingstudio-compile: ${customNodes}`); return 2; }
  // A package that didn't load is named once, up front; a flow that uses its type also fails, naming the file.
  if (customNodes && !args.json) for (const p of customNodes.problems) console.log(problemLine(p));
  const arch = args.arch ?? (args.board ? nativeArchFor(args.board) : null) ?? "xtensawin";

  const mpy = args.syntax ? await loadMpyCross() : null;
  const results: { file: string; result: CheckResult }[] = [];
  let code = 0;
  for (const file of args.files) {
    let text: string;
    try {
      text = readFileSync(resolve(file), "utf8");
    } catch (err) {
      console.error(`thingstudio-compile: cannot read ${file}: ${err instanceof Error ? err.message : String(err)}`);
      return 2;
    }
    if (args.relayout) {
      try {
        text = relayoutFlowText(text, customNodes);
        writeFileSync(resolve(file), text);
        if (!args.json) console.log(`relaid out ${file}`);
      } catch (err) {
        console.error(`thingstudio-compile: cannot relayout ${file}: ${err instanceof Error ? err.message : String(err)}`);
        return 2;
      }
    }
    const result = checkFlowText(text, { board: args.board, layout: args.layout, customNodes });
    if (customNodes && args.json) for (const p of customNodes.problems) result.notes.push(problemLine(p));
    if (customNodes && customNodes.loaded.length > 0) {
      result.notes.push(`${customNodes.loaded.length} custom node package${customNodes.loaded.length === 1 ? "" : "s"} loaded from ${customNodes.dir}.`);
    }
    if (result.ok && mpy) {
      if (typeof mpy === "function") {
        const problem = mpy(result.source!, arch);
        if (problem) {
          result.ok = false;
          result.errors.push({ message: `the generated MicroPython does not compile (mpy-cross): ${problem}` });
        }
      } else {
        result.notes.push(mpy.unavailable);
      }
    }
    if (!result.ok || (args.strict && result.warnings.length > 0)) code = 1;
    if (result.ok && args.out) writeFileSync(resolve(args.out), result.source!);
    results.push({ file, result });
  }
  if (args.json) {
    // The source is large and the agent usually wants it in a file: include it only when there is no --out.
    console.log(JSON.stringify(results.map(({ file, result }) => ({ file, ...result, source: args.out ? undefined : result.source })), null, 2));
  } else {
    for (const { file, result } of results) printText(file, result);
    if (args.out && code === 0) console.log(`wrote ${args.out}`);
  }
  return code;
}

main().then((c) => { process.exitCode = c; }, (err) => {
  console.error(`thingstudio-compile: internal error: ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exitCode = 2;
});
