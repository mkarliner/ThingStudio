// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/modem-shared.ts
//
// The modem config (2026-12-19; config-types.ts's thingstudio/config/modem), shared by the packages that use a modem:
// sms in and sms out now, a cellular network later. On the board every one of them gets the same ts_modem.Modem,
// one per UART (device-runtime/src/vendor/thingstudio_modem/ts_modem.py).
//
// The modem owns its UART: it reads it and writes it mid-conversation, so the UART resource is claimed with
// `owner`, and a uart in or uart out on the same UART is a compile error. Its power, reset and power-key pins are
// claimed as outputs from the config (`pin` resources with `config`), so they are checked against the board and a
// gpio out on one is refused.
//
// A config's own configRef (the modem's `uartConfigId`) reaches a package's Python as a bare id, so the packages
// share a compile hook (MODEM_HOOK_PY) that finds the UART config in the flow and passes the board both resolved:
// `properties['uart']` (the UART config's properties) and `properties['modem']` (the chip and pins).

import type { ResourceSpec } from "../compiler/node-descriptor.js";
import { UART_SETUP_PY } from "./uart-shared.js";

export const MODEM_CONFIG_TYPE = "thingstudio/config/modem";

/** The property field a modem package picks its modem with. */
export const MODEM_CONFIG_FIELD = {
  name: "modemConfigId",
  label: "modem",
  kind: "configRef",
  configType: MODEM_CONFIG_TYPE,
  default: "",
} as const;

/** The resources every modem package claims: the UART, owned, and the modem's pins. */
export const MODEM_RESOURCES: readonly ResourceSpec[] = [
  { kind: "uart", config: "modemConfigId", nestedField: "uartConfigId", owner: true },
  { kind: "pin", config: "modemConfigId", property: "powerPin", direction: "output", optional: true, use: "modem power" },
  { kind: "pin", config: "modemConfigId", property: "resetPin", direction: "output", optional: true, use: "modem reset" },
  { kind: "pin", config: "modemConfigId", property: "pwrkeyPin", direction: "output", optional: true, use: "modem power key" },
];

/** Python for a modem package's compile hook: `_modem_props(ctx, properties)` resolves the modem config and its
 * UART for the board, returning `(props, None)` or `(None, error)`; `_phone_number(n)` normalises a number or returns
 * None. A package's own `compile` calls them. */
export const MODEM_HOOK_PY = `def _modem_props(ctx, properties):
    modem_id = str(properties.get('modemConfigId') or '')
    if not modem_id:
        return None, '%s has no modem. Pick one, or add one with +.' % ctx['node']['type'].split('/')[-1]
    modem = (ctx.get('referencedConfigs') or {}).get(modem_id)
    if modem is None:
        return None, 'could not resolve the modem config -- reopen the flow in the editor'
    uart_id = str(modem.get('uartConfigId') or '')
    if not uart_id:
        return None, 'the modem has no UART. Pick one, or add one with +.'
    uart = None
    for config in ctx['flow']['configs']:
        if config['id'] == uart_id:
            uart = config.get('properties') or {}
            break
    if uart is None:
        return None, "could not resolve the modem's UART -- reopen the flow in the editor"
    return {
        'uart': uart,
        'modem': {
            'chip': modem.get('chip') or 'sim800l',
            'powerPin': modem.get('powerPin'),
            'resetPin': modem.get('resetPin'),
            'pwrkeyPin': modem.get('pwrkeyPin'),
        },
    }, None


def _phone_number(n):
    n = str(n).replace(' ', '')
    digits = n[1:] if n.startswith('+') else n
    if 3 <= len(digits) <= 20 and all('0' <= c <= '9' for c in digits):
        return n
    return None
`;

/** Python every modem package starts with: `_modem`, the flow's modem, and `_modem_num`, its UART number. */
export function modemSetupPy(who: string): string {
  return `import machine
import ts_modem

${UART_SETUP_PY}
_modem_num, _modem_uart = _ts_uart(properties['uart'], '${who}')
_modem = ts_modem.modem(_modem_num, _modem_uart, properties['modem'])
`;
}
