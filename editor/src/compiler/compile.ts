// SPDX-License-Identifier: Apache-2.0
// editor/src/compiler/compile.ts
//
// The general graph -> Python compiler (design doc §6), replacing
// pocs/poc-d/compiler.js, which only knew exactly one hardcoded 3-node shape
// (`inject -> function -> gpio_out`, checked for by literally counting
// each type). This walks an arbitrary graph via a per-node-type codegen
// registry instead -- the contract in node-definition.ts, made real from
// docs/working-notes/node-definition-model.md's sketch.
//
// A real DAG, matching Node-RED's own basic wiring model, not just a
// straight-line chain per source: a node's output can fan out to more
// than one downstream input (each branch beyond the first gets its own
// shallow copy of `msg`, the same reason Node-RED clones outgoing
// messages -- so one branch mutating its `msg` can't leak into a
// sibling), and a node's input can be fed by more than one upstream
// output (fan-in needs no synchronization: whichever message arrives
// just triggers the node, so a node reachable from two different
// branches/sources simply gets called once per path that reaches it,
// with its Python function generated exactly once and reused). Cycles
// are still rejected -- a DAG, not a general graph -- via cycle detection
// that now has to be real (see walkForCycles below) rather than a
// side effect of "each node has at most one incoming link," which is
// what made a reachable cycle structurally impossible before fan-in was
// allowed. Unknown node types and nodes unreachable from any source are
// still rejected too. Multiple independent sources (multiple
// inject/timer-style chains in one flow) ARE supported -- each becomes
// its own spawned coroutine, matching §5's "each independently-triggered
// subgraph is a coroutine."
//
// Transform/sink functions compile to `async def`, called with `await`
// (added for the network node batch -- see docs/working-notes/
// mvp-validation-plan.md's Tier 1 network-nodes entry for the full
// reasoning). Source coroutines were already `async def` from day one, so
// this makes the whole generated call graph uniformly async rather than a
// synchronous island inside an async flow. This is purely mechanical for
// every node type that never awaits anything internally (all 12 existing
// node types, plus wifi_status) -- their functionBody text is unchanged,
// they just now run inside an `async def` instead of a `def`. It's load-
// bearing for http_request and mqtt_publish specifically, which need to
// `await` real non-blocking I/O without stalling every other node sharing
// the flow's single event loop (design doc §5/§6's "single global event
// loop" fact, not a per-flow one).
//
// Config nodes (config-node-and-palette-implementation-briefing.md):
// GraphData.configs (graph.ts) is resolved into a configsById map below,
// fed to codegen hooks via CodegenContext.resolveConfig(id) -- but a
// config is NEVER registered into nodesById/childrenOf/sources/reachable.
// This is deliberate, not an oversight: a config has no ports, is never
// wired, and produces no codegen output of its own, so the DAG walk
// (reachability, cycle detection, source/sink rules) below never needs to
// know configs exist at all. Node codegen hooks that reference a config
// (e.g. wifi-status.ts's wifiConfigId) call ctx.resolveConfig() themselves
// and validate the shape they get back -- this file's only job is handing
// back the right bucket of properties for a given ID.

import { CompileError } from "./errors.js";
import type { GraphConfigNode, GraphData, GraphLink, GraphNode } from "./graph.js";
import type { CodegenContext, CompileHookResult, NodeDefinition, SinkCodegenResult, TransformCodegenResult } from "./node-definition.js";
import { resolveOutputCount } from "./node-descriptor.js";
import { checkCapabilities } from "../definitions/capability-check.js";
import type { Target } from "../definitions/target.js";

/** One node's generated function occupies this 1-indexed, inclusive line
 * range in `CompileResult.source` -- lets the caller map a line number
 * from an external tool's error (mpy-cross's `SyntaxError`) back to the
 * node that produced that line, for attribution in the UI. Only
 * transform/sink nodes get an entry (they're the ones with a real
 * generated function body); source nodes' `buildMsg` is inlined directly
 * into their coroutine, not emitted as a separate function. */
export interface NodeLineRange {
  nodeId: string;
  startLine: number;
  endLine: number;
}

export interface CompileResult {
  source: string;
  nodeLineRanges: NodeLineRange[];
  /** Non-fatal problems nodes reported via ctx.warn (deduplicated). */
  warnings: string[];
}

export interface CompileOptions {
  /** Processor/board to check pins against (definitions/target.ts). Absent = none known. */
  target?: Target | null;
  /** Validated package compile-hook results, keyed by node id -- produced by the async pre-pass
   * (node-library/compile-hooks.ts) before the synchronous compile. */
  hookResults?: ReadonlyMap<string, CompileHookResult>;
  /** Warnings from that pre-pass, already attributed to their nodes. */
  hookWarnings?: readonly string[];
}

export function compile(graphData: GraphData, registry: Map<string, NodeDefinition>, options: CompileOptions = {}): CompileResult {
  const nodesById = new Map<string, GraphNode>();
  for (const n of graphData.nodes) {
    if (nodesById.has(n.id)) throw new CompileError(`duplicate node id ${n.id}`);
    nodesById.set(n.id, n);
  }

  for (const n of graphData.nodes) {
    if (!registry.has(n.type)) throw new CompileError(`unknown node type "${n.type}" (node ${n.id})`);
  }

  // Canvas-only nodes (a comment) are left out entirely: nothing below sees them, and the board gets nothing.
  // They have no ports, so a link to one is a damaged flow file, said as such.
  const canvasOnly = new Set(graphData.nodes.filter((n) => registry.get(n.type)!.canvasOnly).map((n) => n.id));
  if (canvasOnly.size > 0) {
    for (const link of graphData.links) {
      const id = canvasOnly.has(link[1]) ? link[1] : canvasOnly.has(link[3]) ? link[3] : null;
      if (id) throw new CompileError(`node ${id} (${nodesById.get(id)!.type}) is canvas-only and takes no wires, but the flow file wires it`);
    }
    graphData = { ...graphData, nodes: graphData.nodes.filter((n) => !canvasOnly.has(n.id)) };
    for (const id of canvasOnly) nodesById.delete(id);
  }

  // Config nodes: kept in a separate map, deliberately never folded into
  // nodesById above -- see this file's header comment. A duplicate config
  // ID is still rejected up front, same reasoning as the duplicate node-id
  // check just above (a silently-shadowed config would resolve to
  // "whichever one was registered last," a quiet-wrong-answer case worth
  // catching at compile time rather than left to surprise someone later).
  const configsById = new Map<string, GraphConfigNode>();
  for (const c of graphData.configs ?? []) {
    if (configsById.has(c.id)) throw new CompileError(`duplicate config id "${c.id}"`);
    configsById.set(c.id, c);
  }

  // childrenOf: originId -> its outgoing links, in link order. Any number
  // of links per origin (fan-out) and any number of links per target
  // (fan-in, tracked implicitly -- nothing needs an explicit "incoming"
  // list beyond the counts/checks below).
  const childrenOf = new Map<string, GraphLink[]>();
  const incomingCount = new Map<string, number>();
  for (const link of graphData.links) {
    const [, originId, , targetId] = link;
    if (!nodesById.has(originId)) throw new CompileError(`link references unknown origin node ${originId}`);
    if (!nodesById.has(targetId)) throw new CompileError(`link references unknown target node ${targetId}`);
    if (!childrenOf.has(originId)) childrenOf.set(originId, []);
    childrenOf.get(originId)!.push(link);
    incomingCount.set(targetId, (incomingCount.get(targetId) ?? 0) + 1);
  }

  // Per-(node, output-slot) view of childrenOf, for multi-output routing
  // (docs/working-notes/outstanding-items/connection-state-gate-router-nodes.md,
  // 2026-09-12) -- childrenOf itself stays slot-blind (every outgoing link
  // regardless of which output it's attached to), since reachability and
  // cycle detection below don't care which output a link came from, only
  // that it exists.
  function childrenOfSlot(nodeId: string, slot: number): GraphLink[] {
    return (childrenOf.get(nodeId) ?? []).filter((link) => link[2] === slot);
  }

  // How many outputs THIS node instance actually has -- ports.outputs's
  // length for every ordinary (fixed-output-count) node type, or the
  // descriptor's own `dynamicOutputs` spec resolved against properties
  // when output count varies per instance (today: only `function`,
  // node-descriptor.ts's own doc comment on DynamicOutputs has the full
  // reasoning).
  function outputCountOf(node: GraphNode): number {
    const def = registry.get(node.type)!;
    return def.dynamicOutputs ? resolveOutputCount(def.dynamicOutputs, node.properties) : def.ports?.outputs?.length ?? 1;
  }

  const sources = graphData.nodes.filter((n) => registry.get(n.type)!.kind === "source");
  for (const s of sources) {
    if (incomingCount.has(s.id)) {
      throw new CompileError(`source node ${s.id} (${s.type}) has an incoming connection -- sources take no input`);
    }
  }

  // Two-faced nodes: a sink that also defines codegenEventSource has an input face (the sink call, reached from
  // upstream) and an output face (its own event-source coroutine, which sends on the node's output wires). The
  // output face is a root like any source. Only sinks may be two-faced: a transform's output wire already means
  // "what the transform returned", so a second source of messages on it would be ambiguous.
  function isTwoFaced(n: GraphNode): boolean {
    const def = registry.get(n.type)!;
    return def.kind !== "source" && def.codegenEventSource !== undefined;
  }
  for (const n of graphData.nodes) {
    if (isTwoFaced(n) && registry.get(n.type)!.kind !== "sink") {
      throw new CompileError(`node ${n.id} (${n.type}) defines codegenEventSource but is not a sink -- only sinks can also be event sources`);
    }
  }
  // Roots: one spawned coroutine each, in graph order.
  const roots = graphData.nodes.filter((n) => registry.get(n.type)!.kind === "source" || isTwoFaced(n));
  if (roots.length === 0) {
    throw new CompileError("graph has no source node (e.g. inject) to drive any flow");
  }

  // Sinks are terminal from anywhere in the graph, fan-in or not -- a
  // sink with any outgoing link at all is rejected up front, rather than
  // relying on the codegen walk to notice.
  for (const n of graphData.nodes) {
    if (registry.get(n.type)!.kind === "sink" && !isTwoFaced(n) && (childrenOf.get(n.id)?.length ?? 0) > 0) {
      throw new CompileError(`node ${n.id} (${n.type}) is a sink but has an outgoing connection -- sinks must be terminal`);
    }
  }

  // Cycle detection + reachability in one pass: DFS from every source,
  // 3-color (white implicit / gray = on the current recursion stack /
  // black = fully processed). Hitting a GRAY node is a real back edge --
  // a cycle, reachable from a real source, which fan-in now makes
  // actually constructible (previously "at most one incoming link"
  // structurally ruled this out; see compiler.adversarial.test.ts). A
  // node already BLACK is a legitimate reconvergence -- a diamond within
  // one source's own tree, or a node shared between two different
  // sources -- not a cycle; stop descending (its subtree's already been
  // validated) but it's still reachable.
  const color = new Map<string, "gray" | "black">();
  const reachable = new Set<string>();
  function walkForCycles(sourceId: string, nodeId: string, isRoot = false): void {
    // A two-faced node reached from upstream is terminal: its input face is a plain sink call, and its output
    // face runs in its own coroutine. So a loop through its two faces (button out -> ... -> same button in) is
    // two coroutines meeting at the widget's state, not a cycle.
    if (!isRoot && isTwoFaced(nodesById.get(nodeId)!)) {
      reachable.add(nodeId);
      return;
    }
    const existing = color.get(nodeId);
    if (existing === "black") return;
    if (existing === "gray") {
      throw new CompileError(`cycle detected in the flow starting at node ${sourceId} (revisits node ${nodeId})`);
    }
    color.set(nodeId, "gray");
    reachable.add(nodeId);
    for (const link of childrenOf.get(nodeId) ?? []) {
      walkForCycles(sourceId, link[3]);
    }
    color.set(nodeId, "black");
  }
  for (const r of roots) walkForCycles(r.id, r.id, true);

  for (const n of graphData.nodes) {
    if (!reachable.has(n.id) && !registry.get(n.type)!.allowUnwired) {
      throw new CompileError(`node ${n.id} (${n.type}) is disconnected from any source`);
    }
  }

  // --- codegen ---

  const usedNames = new Set<string>();
  const warnings = new Set<string>(options.hookWarnings ?? []);
  const claims = new Map<string, { use: string; who: string }>(); // hardware resource -> first claim (hardware-shared.ts)
  const exclusiveClaims = new Map<string, string>();
  const ctx: CodegenContext = {
    target: options.target ?? null,
    hookResult(nodeId: string): CompileHookResult | undefined {
      return options.hookResults?.get(nodeId);
    },
    warn(message: string): void {
      warnings.add(message);
    },
    uniqueName(hint: string): string {
      let candidate = `_${hint}`;
      let i = 1;
      while (usedNames.has(candidate)) candidate = `_${hint}_${i++}`;
      usedNames.add(candidate);
      return candidate;
    },
    resolveConfig(id: string): Record<string, unknown> {
      const cfg = configsById.get(id);
      if (!cfg) throw new CompileError(`referenced config "${id}" not found`);
      return cfg.properties;
    },
    // node-definition.ts's own doc comment covers why this exists (single-
    // wifi-node-owns-WiFi-credentials fix, 2026-09-04). A plain filter
    // over the same graphData.nodes array already walked above -- graph
    // order, no special-casing, since this file's job is just "hand back
    // the right nodes," same framing resolveConfig's own doc comment
    // gives for config lookups.
    findNodesOfType(type: string): GraphNode[] {
      return graphData.nodes.filter((n) => n.type === type);
    },
    findConfigsOfType(type: string): { id: string; properties: Record<string, unknown> }[] {
      return [...configsById.values()].filter((c) => c.type === type);
    },
    flowNodes(): GraphNode[] {
      return graphData.nodes;
    },
    screens: graphData.screens,
    isInputWired: (nodeId: string): boolean => (incomingCount.get(nodeId) ?? 0) > 0,
    findWiredTargets: (nodeId: string): GraphNode[] => (childrenOf.get(nodeId) ?? []).map((l) => nodesById.get(l[3])!),
    isOutputWired: (nodeId: string): boolean => (childrenOf.get(nodeId)?.length ?? 0) > 0,
    claimResource(resource: string, use: string, who: string): void {
      const prev = claims.get(resource);
      if (!prev) claims.set(resource, { use, who });
      else if (prev.use !== use) {
        throw new CompileError(
          `${resource}: ${who} sets it up as ${use}, but ${prev.who} already has it as ${prev.use}. ` +
            "Set both up the same way, or use another pin.",
        );
      }
    },
    claimExclusive(resource: string, who: string, reason: string): void {
      const prev = exclusiveClaims.get(resource);
      if (!prev) exclusiveClaims.set(resource, who);
      else if (prev !== who) {
        throw new CompileError(`${resource}: only one node can have it, and ${prev} and ${who} both do. ${reason}`);
      }
    },
  };

  // Node -> board capability checks (definitions/capability-check.ts): central, so every node type is
  // covered, including a custom node whose Python can't call this. Runs once ctx exists so the
  // no-target case can warn.
  for (const n of graphData.nodes) checkCapabilities(ctx, n, registry.get(n.type)!.requires);

  const imports = new Set<string>(["import runtime"]);
  const setupStatements = new Map<string, string>(); // key -> code, dedup'd (e.g. two nodes claiming the same pin)
  // Each entry's `text` includes a leading `# node:<id>` marker comment --
  // purely human-readable documentation in the "Compiled source" preview
  // panel, NOT what nodeLineRanges below is computed from (that's derived
  // directly from the actual assembled line count, immune to whatever a
  // function node's own verbatim user code happens to contain).
  const functionDefs: { nodeId: string; text: string }[] = [];
  const coroutines: string[] = [];
  const spawnCalls: string[] = [];

  // Memoized per-node codegen for transform/sink nodes: generated exactly
  // once regardless of how many places in the DAG reach it (fan-in from
  // multiple sources, or a diamond within one source's own tree), so a
  // shared downstream node's Python function is defined once and simply
  // called from every place that reaches it -- matching Node-RED's own
  // fan-in semantics (no synchronization/merge, the node just fires once
  // per incoming message, however many times that ends up being per run).
  const transformCodegen = new Map<string, TransformCodegenResult>();
  const sinkCodegen = new Map<string, SinkCodegenResult>();

  function getTransform(node: GraphNode): TransformCodegenResult {
    let t = transformCodegen.get(node.id);
    if (!t) {
      const def = registry.get(node.type)!;
      if (!def.codegenTransform) throw new CompileError(`node type "${node.type}" declares kind "transform" but has no codegenTransform`);
      t = def.codegenTransform(node, ctx);
      mergeSetup(t, imports, setupStatements);
      functionDefs.push({ nodeId: node.id, text: `# node:${node.id}\nasync def ${t.functionName}(msg):\n${indent(t.functionBody, 4)}` });
      transformCodegen.set(node.id, t);
    }
    return t;
  }

  function getSink(node: GraphNode): SinkCodegenResult {
    let s = sinkCodegen.get(node.id);
    if (!s) {
      const def = registry.get(node.type)!;
      if (!def.codegenSink) throw new CompileError(`node type "${node.type}" declares kind "sink" but has no codegenSink`);
      s = def.codegenSink(node, ctx);
      mergeSetup(s, imports, setupStatements);
      functionDefs.push({ nodeId: node.id, text: `# node:${node.id}\nasync def ${s.functionName}(msg):\n${indent(s.functionBody, 4)}` });
      sinkCodegen.set(node.id, s);
    }
    return s;
  }

  /**
   * Emits code for everything downstream of `nodeId`, reading/writing
   * whichever msg dict is currently bound to `msgVar`. Returns "" if
   * there's nothing downstream (a transform with no outgoing wire just
   * drops the message, matching Node-RED -- not an error). NOT indented;
   * callers indent the whole result as one block.
   */
  function emit(nodeId: string, msgVar: string): string {
    const node = nodesById.get(nodeId)!;
    const kind = registry.get(node.type)!.kind;

    if (kind === "sink") {
      const s = getSink(node);
      return nodeCallWithFaultBoundary(node.id, `await ${s.functionName}(${msgVar})`);
    }
    if (kind !== "transform") {
      // Defensive, not reachable in practice: a "source"-kind node
      // showing up as someone else's downstream target is already
      // rejected above (the "source node has an incoming connection"
      // check runs before any codegen walk starts) -- kept as an
      // invariant, same reasoning as the cycle-detection comment above.
      throw new CompileError(`node ${node.id} (${node.type}) of kind "${kind}" cannot appear downstream of another node (only "transform" and "sink" can)`);
    }

    const t = getTransform(node);
    const outputCount = outputCountOf(node);

    if (outputCount <= 1) {
      // Original, single-output contract -- byte-for-byte unchanged from
      // before multi-output existed, so every node type that never
      // declares more than one output (the overwhelming majority) compiles
      // to exactly the same Python it always has.
      const callLine = nodeCallWithFaultBoundary(node.id, `${msgVar} = await ${t.functionName}(${msgVar})`);

      const children = childrenOf.get(nodeId) ?? [];
      const branchesBody = emitChildren(children, msgVar);
      if (!branchesBody) return callLine;

      // The sleep/yield the caller appends after the whole per-source body
      // must sit outside this `if`, at the same nesting level as buildMsg --
      // assembled by the caller, same hazard §5/POC-D's hardware bugs warn
      // about (a short-circuited/None chain must still yield every
      // iteration, not busy-loop the event loop).
      return `${callLine}\nif ${msgVar} is not None:\n${indent(branchesBody, 4)}`;
    }

    // Multi-output (docs/working-notes/outstanding-items/connection-state-
    // gate-router-nodes.md, 2026-09-12): node-definition.ts's
    // TransformCodegenResult.functionBody doc comment has the full
    // contract (Node-RED's own array-return convention, loose tolerance on
    // a malformed shape). Only outputs that actually have a wire attached
    // generate any code at all -- an unwired output produces nothing,
    // regardless of what the function returns for it, same "no downstream,
    // nothing to emit" reasoning the single-output path already applies
    // via emitChildren's own empty-array check.
    const outputsVar = ctx.uniqueName("outputs");
    const lines = [
      nodeCallWithFaultBoundary(node.id, `${outputsVar} = await ${t.functionName}(${msgVar})`),
      `if not isinstance(${outputsVar}, list):`,
      `    ${outputsVar} = [${outputsVar}]`,
    ];
    for (let i = 0; i < outputCount; i++) {
      const slotChildren = childrenOfSlot(nodeId, i);
      if (slotChildren.length === 0) continue;
      const slotVar = ctx.uniqueName(`out${i}`);
      const perMsgVar = ctx.uniqueName("msg_out");
      const outMsgsVar = ctx.uniqueName("out_msgs");
      const branchesBody = emitChildren(slotChildren, perMsgVar) || "pass";
      lines.push(`${slotVar} = ${outputsVar}[${i}] if len(${outputsVar}) > ${i} else None`);
      lines.push(`if ${slotVar} is not None:`);
      lines.push(
        indent(
          [
            `if isinstance(${slotVar}, list):`,
            `    ${outMsgsVar} = ${slotVar}`,
            `else:`,
            `    ${outMsgsVar} = [${slotVar}]`,
            `for ${perMsgVar} in ${outMsgsVar}:`,
            indent(branchesBody, 4),
          ].join("\n"),
          4,
        ),
      );
    }
    return lines.join("\n");
  }

  /**
   * Fan-out: the first branch reuses msgVar directly (no clone -- matches
   * Node-RED's own "first wire gets the original object" behavior);
   * every branch after that gets its own shallow copy. Critically, EVERY
   * clone is taken up front, before any branch actually runs -- matching
   * Node-RED's own send-time cloning, where all of a node's outgoing
   * copies are made before any downstream node gets to process (and
   * potentially mutate) one of them. Interleaving "clone, then run that
   * branch, then clone the next" instead would let an earlier branch's
   * in-place mutation of msgVar (a function node doing `msg['x'] = ...`
   * and returning the same dict) leak into a later branch's "clone,"
   * since that later clone would be copying already-mutated state.
   */
  function emitChildren(children: GraphLink[], msgVar: string): string {
    if (children.length === 0) return "";
    const cloneStmts: string[] = [];
    const branchVars = children.map((_link, i) => {
      if (i === 0) return msgVar;
      const v = ctx.uniqueName("msg_branch");
      cloneStmts.push(`${v} = dict(${msgVar})`);
      return v;
    });
    const branchCodes = children.map((link, i) => emit(link[3], branchVars[i]!)).filter((code) => code.length > 0);
    return [...cloneStmts, ...branchCodes].join("\n");
  }

  roots.forEach((source, chainIndex) => {
    const sourceDef = registry.get(source.type)!;
    const chainBody = emitChildren(childrenOf.get(source.id) ?? [], "msg");
    // The generic source topic (node-descriptor.ts's SOURCE_TOPIC_FIELD): set, it overrides whatever topic the
    // package put on the message, right after the message is built and before anything downstream sees it.
    const topic = sourceDef.stampsTopic ? String(source.properties?.topic ?? "").trim() : "";
    const stampTopic = topic ? `if msg is not None:\n    msg['topic'] = ${JSON.stringify(topic)}` : "";

    let loopBody: string;
    if (sourceDef.codegenEventSource) {
      // (Also the output face of a two-faced sink: same coroutine shape, its output wires are its children.)
      // Event-driven source (node-definition.ts's EventSourceCodegenResult):
      // wait-on-event, not poll-or-sleep, so this always loops forever --
      // there's no repeatMs-style "run once" case, the wait itself is the
      // only suspension point. buildMsg may `continue` (e.g. interrupt's
      // debounce cooldown) to skip chainBody for this wake and go straight
      // back to waitStatement -- valid here because this whole block sits
      // directly inside the coroutine's own while loop, not a nested function.
      const src = sourceDef.codegenEventSource(source, ctx);
      mergeSetup(src, imports, setupStatements);
      const bodyLines = [src.waitStatement, src.buildMsg];
      if (stampTopic) bodyLines.push(stampTopic);
      // An event source's emit may return None to skip downstream for this wake (adc does after a read error),
      // matching the polled source's own guard below.
      if (chainBody) bodyLines.push(`if msg is not None:\n${indent(chainBody, 4)}`);
      loopBody = `while True:\n${indent(bodyLines.join("\n"), 4)}`;
    } else if (sourceDef.codegenSource) {
      const src = sourceDef.codegenSource(source, ctx);
      mergeSetup(src, imports, setupStatements);
      const bodyLines = [src.buildMsg];
      if (stampTopic) bodyLines.push(stampTopic);
      // Guarded the same way a transform's None return already stops
      // further downstream propagation (this function's own "if msgVar is
      // not None" above) -- a poll-based source's own buildMsg can set
      // `msg = None` to skip this cycle entirely (e.g. wifi_status's
      // emit-only-on-change behavior) without skipping the sleep below:
      // that sleep/yield must run every iteration regardless, same
      // §5/POC-D non-yielding-event-loop hazard the transform-side comment
      // already documents. Harmless no-op for every source whose buildMsg
      // always assigns a real dict (the overwhelming majority) -- `msg` is
      // never None there, so this `if` always passes through.
      if (chainBody) bodyLines.push(`if msg is not None:\n${indent(chainBody, 4)}`);
      if (src.repeatMs > 0) bodyLines.push(`await asyncio.sleep_ms(${src.repeatMs})`);
      loopBody = src.repeatMs > 0 ? `while True:\n${indent(bodyLines.join("\n"), 4)}` : bodyLines.join("\n");
    } else {
      throw new CompileError(`node type "${source.type}" declares kind "source" but has no codegenSource or codegenEventSource`);
    }

    const coroName = ctx.uniqueName(`flow_${chainIndex}`);
    coroutines.push(`async def ${coroName}():\n${indent(loopBody, 4)}`);
    // Second arg is the fallback node ID design doc §5's per-task boundary
    // (device-runtime/src/runtime.py) attributes an exception to when it
    // happens outside any node's own try/except below -- e.g. a bug in
    // buildMsg itself, before any node-specific call runs.
    spawnCalls.push(`runtime.spawn(${coroName}(), "${source.id}")`);
  });

  // Built as a sequential push() rather than one big array literal so
  // nodeLineRanges can never drift from the actual emitted text -- both
  // come out of the exact same code path instead of a separately
  // hand-counted approximation.
  const outputLines: string[] = [];
  let lineCursor = 0; // count of lines already emitted (0-indexed running total)
  function push(text: string): void {
    outputLines.push(text);
    lineCursor += text.split("\n").length;
  }

  push(`# --- generated by the Thingstudio compiler (${new Date().toISOString()}) ---`);
  push(`# See design doc §6 for the graph/compiler model this implements.`);
  for (const imp of imports) push(imp);
  push("asyncio = runtime.asyncio");
  push("");
  for (const stmt of setupStatements.values()) push(stmt);
  push("");
  const nodeLineRanges: NodeLineRange[] = [];
  for (const entry of functionDefs) {
    const startLine = lineCursor + 1; // 1-indexed, matches mpy-cross's own line numbers
    push(entry.text);
    nodeLineRanges.push({ nodeId: entry.nodeId, startLine, endLine: lineCursor });
  }
  push("");
  for (const c of coroutines) push(c);
  push("");
  for (const s of spawnCalls) push(s);
  push("");

  return { source: outputLines.join("\n"), nodeLineRanges, warnings: [...warnings] };
}

function mergeSetup(
  result: { imports?: string[]; statements?: { key: string; code: string }[] },
  imports: Set<string>,
  setupStatements: Map<string, string>,
): void {
  for (const imp of result.imports ?? []) imports.add(imp);
  for (const stmt of result.statements ?? []) {
    if (!setupStatements.has(stmt.key)) setupStatements.set(stmt.key, stmt.code);
  }
}

/**
 * Wraps one node's generated call in a try/except that tags any exception
 * with this node's own ID before re-raising, via runtime.NodeError
 * (device-runtime/src/runtime.py) -- design doc §5/§11's "named per-node
 * functions/variables tied to node IDs... makes §13's NODE_ERROR reports
 * actually traceable back to the node that failed," made concrete. Without
 * this, an exception anywhere in a multi-node chain (one coroutine per
 * chain, not per node -- see the spawnCalls comment above) could only be
 * blamed on the whole chain's source node, not the specific node that
 * actually raised -- which is exactly what the validation plan's
 * fault-isolation bar checks ("confirm NODE_ERROR reports the correct
 * node ID," mvp-validation-plan.md). `call` is NOT indented; the caller
 * handles indentation for the whole multi-line result the same way it
 * already does for a single-line call.
 */
function nodeCallWithFaultBoundary(nodeId: string, call: string): string {
  return `try:\n${indent(call, 4)}\nexcept Exception as _e:\n    raise runtime.NodeError("${nodeId}", _e)`;
}

function indent(code: string, spaces: number): string {
  const pad = " ".repeat(spaces);
  return code
    .split("\n")
    .map((line) => (line.length ? pad + line : line))
    .join("\n");
}
