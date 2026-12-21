// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/core-packages/link-in.ts
//
// link_in (2026-12-19; link-shared.ts, ts_link on the board). Outputs each msg another ThingStudio board sent over
// the link, once its tag has checked out against the link's secret and it isn't a replay
// (interfaces/link-frame/SPEC.md §3), with msg.from, msg.rssi and msg.snr added.

import type { NodeDescriptor } from "../../compiler/node-descriptor.js";
import { LINK_CONFIG_FIELD, LINK_HOOK_PY, LINK_RADIO_FIELD, LINK_RESOURCES, LINK_SETUP_PY } from "../link-shared.js";

export const descriptor: NodeDescriptor = {
  type: "thingstudio/link_in",
  kind: "source",
  eventSource: true,
  paletteId: "link_in",
  label: "link in",
  group: "network",
  priority: 71,
  color: "#2a6a6a",
  bgcolor: "#1a3a3a",
  icon: "≋",
  width: 84,
  hidden: true, // not in a release yet (decisions/radio-links.md, 2026-12-21)
  description:
    "Outputs a message for each LoRa packet received over the link. msg.from says which board sent it; msg.rssi and " +
    "msg.snr say how well it was heard.",
  ports: {
    outputs: [{ name: "msg", type: "any" }],
  },
  resources: LINK_RESOURCES,
  properties: [
    LINK_RADIO_FIELD,
    LINK_CONFIG_FIELD,
    {
      name: "onlyFrom",
      label: "only from",
      kind: "text",
      default: "",
      placeholder: "any board on the link",
      help: "The boards to accept, by send as or chip ID, separated by commas. Blank accepts every board on the link.",
    },
    { name: "nodeId", label: "node id", kind: "nodeId", default: "" },
  ],
};

export const compileHook = `${LINK_HOOK_PY}

def compile(ctx, properties):
    props, err = _link_props(ctx, properties)
    if err:
        return {'errors': [err]}
    only = [n.strip() for n in str(properties.get('onlyFrom') or '').split(',') if n.strip()]
    for n in only:
        if len(n) > 16:
            return {'errors': ['link in: "%s" in only from is longer than a board name can be (16)' % n]}
    props['only'] = only
    return {'properties': props}
`;

export const python = `${LINK_SETUP_PY}
_node_id = properties['nodeId']
_lora.attach(_node_id)
_box = _link.listen(_node_id, properties['only'])
_msg = None


async def wait(properties):
    nonlocal _msg
    _msg = await _box.get()


async def emit(properties):
    await asyncio.sleep_ms(0)
    return _msg
`;
