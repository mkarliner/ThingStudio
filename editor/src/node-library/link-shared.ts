// SPDX-License-Identifier: Apache-2.0
// editor/src/node-library/link-shared.ts
//
// The link config (2026-12-19; config-types.ts's thingstudio/config/link), shared by link out and link in: this
// board's name on the link, the link's secret (a saved "link" credential, never in the flow file) and its message
// budget. On the board each link is one ts_link.Link (device-runtime/src/vendor/thingstudio_link/ts_link.py), and
// the frame is interfaces/link-frame/SPEC.md.
//
// The transport is the node's own LoRa radio field, not the link config's: a config's configRef reaches the
// resource checks only one level down, and a link is a secret and a name, which a later transport can reuse.

import { LORA_CONFIG_FIELD, LORA_HOOK_PY, LORA_RESOURCES, LORA_SETUP_PY } from "./lora-shared.js";

export const LINK_CONFIG_TYPE = "thingstudio/config/link";

/** The property field a link package picks its link with. */
export const LINK_CONFIG_FIELD = {
  name: "linkConfigId",
  label: "link",
  kind: "configRef",
  configType: LINK_CONFIG_TYPE,
  default: "",
} as const;

export { LORA_CONFIG_FIELD as LINK_RADIO_FIELD, LORA_RESOURCES as LINK_RESOURCES };

/** Python for a link package's compile hook: `_link_props(ctx, properties)` resolves the radio (LORA_HOOK_PY) and
 * the link config, and returns `(props, None)` or `(None, error)`, props holding `lora` and `link`. */
export const LINK_HOOK_PY = `${LORA_HOOK_PY}

def _link_props(ctx, properties):
    props, err = _lora_props(ctx, properties)
    if err:
        return None, err
    who = ctx['node']['type'].split('/')[-1]
    link_id = str(properties.get('linkConfigId') or '')
    if not link_id:
        return None, '%s has no link. Pick one, or add one with +.' % who
    cfg = (ctx.get('referencedConfigs') or {}).get(link_id)
    if cfg is None:
        return None, 'could not resolve the link config -- reopen the flow in the editor'
    name = str(cfg.get('name') or '').strip()
    if not name or len(name) > 16 or not all(' ' < c <= '~' for c in name):
        return None, "this board's name on the link must be 1 to 16 letters, digits or symbols, no spaces; it is %r" % name
    secret = str(cfg.get('secret') or '')
    if not secret:
        return None, 'the link has no secret. Pick a saved link secret, or make one with +'
    per = cfg.get('perMinute')
    try:
        per = int(per) if per not in (None, '') else 0
    except (TypeError, ValueError):
        return None, 'the link\\'s messages a minute must be a whole number'
    if per < 0:
        return None, 'the link\\'s messages a minute must be 0 (no limit) or more'
    props['link'] = {'id': link_id, 'name': name, 'secret': secret, 'perMinute': per}
    return props, None
`;

/** Python every link package starts with: `_lora`, the radio, and `_link`, the link. */
export const LINK_SETUP_PY = `${LORA_SETUP_PY}import ts_link

_link = ts_link.link(_lora, properties['link'])
`;
