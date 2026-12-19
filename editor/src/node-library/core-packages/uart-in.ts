// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/core-packages/uart-in.ts
//
// uart_in (2026-12-18, for the SIM800L on the LILYGO T-Call; uart-shared.ts). What a device sends on a UART: one
// message per line, or per chunk of bytes as it arrives. It is the UART's one reader (`reader: true`), so a second
// node reading the same UART is a compile error naming both.

import type { NodeDescriptor } from "../../compiler/node-descriptor.js";
import { UART_CONFIG_TYPE, UART_SETUP_PY } from "../uart-shared.js";

export const descriptor: NodeDescriptor = {
  type: "thingstudio/uart_in",
  kind: "source",
  eventSource: true,
  paletteId: "uart_in",
  label: "uart in",
  group: "hardware",
  priority: 46,
  color: "#2e6a8a",
  bgcolor: "#1f3a4a",
  icon: "⇥",
  width: 84,
  description:
    "Sends what a device writes to the board's UART: one message per line of text, or one per chunk of bytes as they " +
    "arrive. Only one node can read a UART.",
  ports: {
    outputs: [{ name: "msg", type: { property: "mode", map: { lines: "string", bytes: "bytes" }, default: "string" } }],
  },
  resources: [{ kind: "uart", config: "uartConfigId", reader: true }],
  properties: [
    { name: "uartConfigId", label: "UART", kind: "configRef", configType: UART_CONFIG_TYPE, default: "" },
    {
      name: "mode",
      label: "send",
      kind: "select",
      default: "lines",
      retype: true,
      options: [
        { value: "lines", label: "one message per line" },
        { value: "bytes", label: "bytes as they arrive" },
      ],
    },
    {
      name: "skipBlank",
      label: "skip blank lines",
      kind: "boolean",
      default: true,
      visibleWhen: { field: "mode", equals: "lines" },
      help: "Many devices end each reply with an empty line.",
    },
    { name: "nodeId", label: "node id", kind: "nodeId", default: "" },
  ],
};

export const python = `import machine

${UART_SETUP_PY}
_node_id = properties['nodeId']
_lines = properties['mode'] != 'bytes'
_skip_blank = bool(properties['skipBlank'])
_num, _uart = _ts_uart(properties['uartConfigId'], 'uart in')
_reader = asyncio.StreamReader(_uart)
_LINE_MAX = 512
_buf = b''
_msg = None


async def wait(properties):
    nonlocal _buf, _msg
    while True:
        if not _lines:
            data = await _reader.read(256)
            if data:
                _msg = {'payload': bytes(data), 'topic': ''}
                return
            continue
        while b'\\n' not in _buf and len(_buf) <= _LINE_MAX:
            _buf += await _reader.read(128)
        if b'\\n' in _buf:
            line, _buf = _buf.split(b'\\n', 1)
            line = line.rstrip(b'\\r')
        else:  # a device that never ends its line: pass the text on rather than grow without bound
            line, _buf = _buf, b''
        if _skip_blank and not line.strip():
            continue
        try:
            text = line.decode()
        except UnicodeError:
            runtime._report_error(_node_id, ValueError('uart in: UART %d sent %d bytes that aren\\'t UTF-8 text. Check the baud rate, or send bytes.' % (_num, len(line))))
            continue
        _msg = {'payload': text, 'topic': ''}
        return


async def emit(properties):
    await asyncio.sleep_ms(0)
    return _msg
`;
