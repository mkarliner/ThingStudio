// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/core-packages/link-out.ts
//
// link_out (2026-12-19; link-shared.ts, ts_link on the board). Sends each whole msg over the link to the other
// ThingStudio boards on it, signed with the link's secret (interfaces/link-frame/SPEC.md). Best effort: a lost
// packet isn't resent. A message over the link's budget or the band's airtime is dropped and reported, never queued.

import type { NodeDescriptor } from "../../compiler/node-descriptor.js";
import { LINK_CONFIG_FIELD, LINK_HOOK_PY, LINK_RADIO_FIELD, LINK_RESOURCES, LINK_SETUP_PY } from "../link-shared.js";

export const descriptor: NodeDescriptor = {
  type: "thingstudio/link_out",
  kind: "sink",
  paletteId: "link_out",
  label: "link out",
  group: "network",
  priority: 72,
  color: "#2a6a6a",
  bgcolor: "#1a3a3a",
  icon: "≋",
  width: 84,
  hidden: true, // not in a release yet (decisions/radio-links.md, 2026-12-21)
  description:
    "Sends each message over the link to the other boards on it. A message can be lost, and isn't sent again.",
  ports: {
    inputs: [{ name: "msg", type: "any" }],
  },
  resources: LINK_RESOURCES,
  properties: [
    LINK_RADIO_FIELD,
    LINK_CONFIG_FIELD,
    {
      name: "sendAs",
      label: "send as",
      kind: "text",
      default: "",
      placeholder: "the board's chip ID",
      help: "A name for the other boards to show, in msg.from. Up to 16 characters, no spaces. Blank, or the same on several boards, is fine.",
    },
    { name: "nodeId", label: "node id", kind: "nodeId", default: "" },
  ],
};

export const compileHook = `${LINK_HOOK_PY}

def compile(ctx, properties):
    props, err = _link_props(ctx, properties)
    if err:
        return {'errors': [err]}
    name = str(properties.get('sendAs') or '').strip()
    if len(name) > 16 or not all(' ' < c <= '~' for c in name):
        return {'errors': ['link out: send as must be up to 16 letters, digits or symbols, no spaces; it is %r' % name]}
    props['sendAs'] = name
    return {'properties': props}
`;

export const python = `${LINK_SETUP_PY}
_node_id = properties['nodeId']
_label = properties['sendAs']
_lora.attach(_node_id)


async def run(msg, properties):
    try:
        await _link.send(msg, _label)
    except (ts_link.LinkError, ts_lora.LoraError) as e:
        runtime._report_error(_node_id, ValueError('link out: %s' % e))
`;
