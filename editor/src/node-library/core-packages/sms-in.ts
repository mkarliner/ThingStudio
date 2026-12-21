// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/core-packages/sms-in.ts
//
// sms_in (2026-12-19; modem-shared.ts, ts_modem on the board). One message per text the modem receives, including
// texts that arrived while the board was off. Each text is deleted from the SIM once it is read, so the SIM never
// fills up. Optionally only from listed numbers.

import type { NodeDescriptor } from "../../compiler/node-descriptor.js";
import { MODEM_CONFIG_FIELD, MODEM_HOOK_PY, MODEM_RESOURCES, modemSetupPy } from "../modem-shared.js";

export const descriptor: NodeDescriptor = {
  type: "thingstudio/sms_in",
  kind: "source",
  eventSource: true,
  paletteId: "sms_in",
  label: "sms in",
  group: "network",
  priority: 70,
  color: "#6a4a8a",
  bgcolor: "#3a2a4a",
  icon: "✉",
  width: 84,
  hidden: true, // not in a release yet (decisions/radio-links.md, 2026-12-21)
  description:
    "Sends a message for each text the modem receives: the text in msg.payload, the sender's number in msg.from. " +
    "Anyone who knows the SIM's number can text it: list the numbers to accept.",
  ports: {
    outputs: [{ name: "msg", type: "string" }],
  },
  resources: MODEM_RESOURCES,
  properties: [
    MODEM_CONFIG_FIELD,
    {
      name: "allowFrom",
      label: "only from",
      kind: "text",
      default: "",
      placeholder: "any number",
      help: "Numbers to accept, with + and the country code, separated by commas. Blank accepts every text.",
    },
    { name: "nodeId", label: "node id", kind: "nodeId", default: "" },
  ],
};

export const compileHook = `${MODEM_HOOK_PY}

def compile(ctx, properties):
    props, err = _modem_props(ctx, properties)
    if err:
        return {'errors': [err]}
    allow = []
    for raw in str(properties.get('allowFrom') or '').split(','):
        if not raw.strip():
            continue
        n = _phone_number(raw.strip())
        if n is None or not n.startswith('+'):
            return {'errors': ['sms in: "%s" in only from must be a number with + and the country code, e.g. +447700900123' % raw.strip()]}
        allow.append(n)
    props['allow'] = allow
    return {'properties': props}
`;

export const python = `${modemSetupPy("sms in")}
_node_id = properties['nodeId']
_allow = properties['allow']
_box = _modem.inbox(_node_id)
_msg = None


async def wait(properties):
    nonlocal _msg
    while True:
        sms = await _box.next()
        sender = sms['from'].replace(' ', '')
        if _allow and sender not in _allow:
            print('sms in: ignored a text from %s, which isn\\'t in only from' % sender)
            continue
        _msg = {'payload': sms['text'], 'topic': sender, 'from': sender, 'time': sms['time']}
        return


async def emit(properties):
    await asyncio.sleep_ms(0)
    return _msg
`;
