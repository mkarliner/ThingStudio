// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/core-packages/sms-out.ts
//
// sms_out (2026-12-19; modem-shared.ts, ts_modem on the board). Sends each message's payload as a text, to the
// node's number or msg.to. Texts cost money, so by default it sends at most one a minute: a message sooner than
// that is dropped and reported, rather than a timer wired to it by mistake sending one a second.

import type { NodeDescriptor } from "../../compiler/node-descriptor.js";
import { MODEM_CONFIG_FIELD, MODEM_HOOK_PY, MODEM_RESOURCES, modemSetupPy } from "../modem-shared.js";

export const descriptor: NodeDescriptor = {
  type: "thingstudio/sms_out",
  kind: "sink",
  paletteId: "sms_out",
  label: "sms out",
  group: "network",
  priority: 71,
  color: "#6a4a8a",
  bgcolor: "#3a2a4a",
  icon: "✉",
  width: 84,
  hidden: true, // not in a release yet (decisions/radio-links.md, 2026-12-21)
  description:
    "Sends msg.payload as a text message through the modem, to the number set here or to msg.to. Sends at most one " +
    "text a minute unless you change that.",
  ports: {
    inputs: [{ name: "msg", type: "any" }],
  },
  resources: MODEM_RESOURCES,
  properties: [
    MODEM_CONFIG_FIELD,
    {
      name: "to",
      label: "to",
      kind: "text",
      default: "",
      placeholder: "+447700900123",
      help: "The number to text, with + and the country code. msg.to, if a message has one, is used instead.",
    },
    {
      name: "minIntervalMs",
      label: "at most one text every (ms)",
      kind: "number",
      default: 60000,
      min: 0,
      help: "Texts cost money. A message that arrives sooner is dropped and reported. 0 sends every one.",
    },
    { name: "nodeId", label: "node id", kind: "nodeId", default: "" },
  ],
};

export const compileHook = `${MODEM_HOOK_PY}

def compile(ctx, properties):
    props, err = _modem_props(ctx, properties)
    if err:
        return {'errors': [err]}
    to = str(properties.get('to') or '').strip()
    if to:
        n = _phone_number(to)
        if n is None or not n.startswith('+'):
            return {'errors': ['sms out: "%s" must be a number with + and the country code, e.g. +447700900123' % to]}
        props['to'] = n
    return {'properties': props}
`;

export const python = `import time
${modemSetupPy("sms out")}
_node_id = properties['nodeId']
_to = properties['to']
_gap = int(properties['minIntervalMs'])
_last = None
_modem.attach(_node_id)


async def run(msg, properties):
    nonlocal _last
    number = msg.get('to') or _to
    if not number:
        runtime._report_error(_node_id, ValueError('sms out: no number to text. Set "to", or send msg.to'))
        return
    now = time.ticks_ms()
    if _gap and _last is not None and time.ticks_diff(now, _last) < _gap:
        runtime._report_error(_node_id, ValueError('sms out: dropped a text to %s, sent %d s after the last one (at most one every %d s)'
                                                   % (number, time.ticks_diff(now, _last) // 1000, _gap // 1000)))
        return
    _last = now
    try:
        await _modem.send_sms(number, msg.get('payload'))
    except (ValueError, ts_modem.ModemError, asyncio.TimeoutError) as e:
        runtime._report_error(_node_id, e if not isinstance(e, asyncio.TimeoutError) else ValueError('sms out: the modem took too long to send the text to %s' % number))
`;
