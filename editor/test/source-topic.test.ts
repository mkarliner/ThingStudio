// The generic source topic (node-descriptor.ts's SOURCE_TOPIC_FIELD, Mike 2026-12-20): every source node,
// built-in or custom, gets an optional topic field; set, compile.ts puts it in msg['topic'] where the source's
// message is built. A source with its own `topic` property (mqtt subscribe's filter) keeps that and gets none.

import { describe, expect, it } from "vitest";
import { compile } from "../src/compiler/compile.js";
import type { GraphData } from "../src/compiler/graph.js";
import { SOURCE_TOPIC_FIELD, withSourceTopic } from "../src/compiler/node-descriptor.js";
import { buildCustomNodeDefinition, validateCustomNodeDescriptor } from "../src/node-library/custom-node.js";
import { buildRegistry } from "../src/node-library/registry.js";

const registry = buildRegistry();

function chain(sourceType: string, props: Record<string, unknown>): GraphData {
  return {
    nodes: [
      { id: "s", type: sourceType, properties: props },
      { id: "d", type: "thingstudio/debug", properties: {} },
    ],
    links: [[1, "s", 0, "d", 0, "any"]],
  };
}

describe("generic source topic", () => {
  it("is on every built-in source without its own topic property, and on nothing else", () => {
    for (const def of registry.values()) {
      const fields = def.properties ?? [];
      const generic = fields.filter((f) => f === SOURCE_TOPIC_FIELD);
      if (def.kind === "source" && def.type !== "thingstudio/mqtt_subscribe") {
        expect(generic, def.type).toHaveLength(1);
        expect(def.stampsTopic, def.type).toBe(true);
      } else {
        expect(generic, def.type).toHaveLength(0);
        expect(def.stampsTopic, def.type).toBeUndefined();
      }
    }
  });

  it("leaves mqtt subscribe's own topic (its subscription filter) alone", () => {
    const def = registry.get("thingstudio/mqtt_subscribe")!;
    expect(def.properties?.filter((f) => f.name === "topic")).toHaveLength(1);
    expect(def.stampsTopic).toBeUndefined();
  });

  it("sits before the node id field", () => {
    const names = (registry.get("thingstudio/ebutton")!.properties ?? []).map((f) => f.name);
    const nodeIdAt = names.indexOf("nodeId");
    if (nodeIdAt >= 0) expect(names.indexOf("topic")).toBe(nodeIdAt - 1);
    else expect(names[names.length - 1]).toBe("topic");
  });

  it("is added once, however often withSourceTopic runs", () => {
    const once = withSourceTopic(registry.get("thingstudio/inject")!);
    expect(withSourceTopic(once)).toBe(once);
  });

  it("sets msg['topic'] on a polled source and an event source when set", () => {
    const polled = compile(chain("thingstudio/startup", { payloadType: "bool", payloadValue: "true", topic: "footy/1" }), registry).source;
    expect(polled).toContain(`msg['topic'] = "footy/1"`);
    const event = compile(chain("thingstudio/ebutton", { pin: 5, topic: " footy/2 " }), registry).source;
    expect(event).toContain(`msg['topic'] = "footy/2"`);
  });

  it("changes nothing when blank or absent", () => {
    const blank = compile(chain("thingstudio/startup", { payloadType: "bool", payloadValue: "true", topic: "  " }), registry).source;
    const absent = compile(chain("thingstudio/startup", { payloadType: "bool", payloadValue: "true" }), registry).source;
    expect(blank).not.toContain("msg['topic'] =");
    expect(absent).not.toContain("msg['topic'] =");
  });

  it("is on a custom source package too", () => {
    const custom = validateCustomNodeDescriptor({
      type: "custom/topic_test",
      kind: "source",
      eventSource: true,
      label: "topic test",
      ports: { outputs: [{ name: "msg", type: "any" }] },
    });
    const def = buildCustomNodeDefinition(custom, "async def wait(properties):\n    pass\n\nasync def emit(properties):\n    return {}\n");
    expect(def.properties).toContain(SOURCE_TOPIC_FIELD);
    expect(def.stampsTopic).toBe(true);
  });
});
