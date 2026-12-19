// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/core-packages/uart-out.ts
//
// uart_out (2026-12-18; uart-shared.ts). Writes each message's payload to a UART. Not a reader, so it can share a
// UART with a uart_in (one node reads, any number write).

import type { NodeDescriptor } from "../../compiler/node-descriptor.js";
import { UART_CONFIG_TYPE, UART_SETUP_PY } from "../uart-shared.js";

export const descriptor: NodeDescriptor = {
  type: "thingstudio/uart_out",
  kind: "sink",
  paletteId: "uart_out",
  label: "uart out",
  group: "hardware",
  priority: 47,
  color: "#2e6a8a",
  bgcolor: "#1f3a4a",
  icon: "↦",
  width: 84,
  description: "Writes each message's payload to the board's UART: text as UTF-8, bytes as they are, with an optional line ending.",
  ports: {
    inputs: [{ name: "msg", type: "any" }],
  },
  resources: [{ kind: "uart", config: "uartConfigId" }],
  properties: [
    { name: "uartConfigId", label: "UART", kind: "configRef", configType: UART_CONFIG_TYPE, default: "" },
    {
      name: "ending",
      label: "end with",
      kind: "select",
      default: "lf",
      options: [
        { value: "none", label: "nothing" },
        { value: "lf", label: "\\n (newline)" },
        { value: "crlf", label: "\\r\\n (most modems and AT commands)" },
        { value: "cr", label: "\\r" },
      ],
      help: "Added to text only. Bytes are sent as they are.",
    },
    { name: "nodeId", label: "node id", kind: "nodeId", default: "" },
  ],
};

export const python = `import machine

${UART_SETUP_PY}
_node_id = properties['nodeId']
_ending = {'none': b'', 'lf': b'\\n', 'crlf': b'\\r\\n', 'cr': b'\\r'}[properties['ending']]
_num, _uart = _ts_uart(properties['uartConfigId'], 'uart out')
_writer = asyncio.StreamWriter(_uart, {})


async def run(msg, properties):
    p = msg.get('payload')
    if isinstance(p, (bytes, bytearray)):
        data = bytes(p)
    else:
        data = str(p).encode() + _ending
    _writer.write(data)
    await _writer.drain()
`;
