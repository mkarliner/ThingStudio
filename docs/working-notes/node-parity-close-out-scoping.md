# Node parity close-out (scoping)

**What is left is listed in `node-parity-remaining.md` (measured 2026-12-21), which replaces the G3 table below.**

**Status: provisional, 2026-11-29.** Mike: "I'm still puzzled why we don't have full parity between builtin and
'custom' nodes. This was supposed to have happened a long time ago." This note says what was done, what wasn't
and why, and proposes how to finish. Interface changes in it need Mike's explicit permission (§6).

The goal, unchanged since 2026-10-15 (`decisions/node-authoring.md`, "End state"): the Node-RED model. A node is one
package (descriptor + device Python + optional compile hook); core nodes ship in a folder ahead of the user's, same
format, copyable and editable. The test: "could a built-in be rewritten as a package with no loss". The one
divergence by design: the editor never executes package code (Decision 5).

## 1. What was done (2026-10-15 to 10-21, then 11-24)

- **One compile path.** Every built-in except the named residue is a core package built through
  `buildCoreNodeDefinition`, the same generic code that builds a user's package. No built-in keeps a TypeScript
  codegen hook. Residue, decided 2026-10-16: `function` (verbatim user code), the nine `gui_*` nodes (the screens
  model); `comment` (canvas-only, 2026-11-18) is built-in too.
- **Context and capabilities for packages:** `configRef` with singletons, event sources, two-faced nodes,
  `runOnce`, data-form property-dependent port types, `visibleWhen`, compile hooks in the WASI sandbox with
  `ctx.nodesOfType`, wired-ness and target, shared device libraries (`ts_wifi`, `ts_mqtt`, `ts_http_server`,
  `ts_ble`), and (0.14.0) bundles with their own `lib/`.

## 2. What wasn't, and why

**G1. Built-ins aren't files.** Phase 4 ("location parity") was decided 2026-10-15: one load path, a core packages
folder ahead of the user's (`builtins-as-packages-scoping.md`). The same day's refinement (§10 there) made core
packages **TS modules with the Python in strings**, so the headless CLI and the browser get them with no backend or
filesystem, and said a core folder would "later" hold an inspection-only copy. That copy was never built. So a user
can't open, copy or edit a built-in as files, and core and user packages still load by different routes
(`buildRegistry()` imports vs `custom-node-loader.ts`). Today's HA question is a symptom: with built-ins as folders,
"HA into core" would be "add a folder".

**G2. Core hooks share code that package hooks can't.** 19 core packages' hooks are composed by TS string
interpolation of shared Python (`WIFI_DERIVATION`, `MQTT_DERIVATION` in `compile-hooks.ts`; the BLE derivations in
`ble-shared.ts`). A package hook can `import` only the sandbox's built-ins (`json`, `math`, `re`, `binascii`, `sys`;
node-compile-context SPEC); "importing a package's other files" is excluded. So a user's bundle can't share hook
code, and the HA bundle needed its own generator (`tools/build-hooks.py`, `#@include` directives, generated
`*.compile.py` committed) to do what core does with template strings. Core packages also export TS constants that
other code reads (`FILTER_MAX_TOPICS`, `JOURNAL_MAX_ROWS`, `DEFAULT_PALETTE_GS`, `NTP_HELPERS`, `ENCODING_OPTIONS`).

**G3. Core-only vocabulary.** Each was added "core-only for now", since widening the custom schema is an interface
change, and none came back. `custom-node.schema.json` vs `NodeDescriptor`, 2026-11-29:

| Field | What it does | Proposal |
|---|---|---|
| `resources` | data-form pin/bus claims, checked at compile time | **widen**: the data form of the hook's `claims`; hardware-singleton rule applies to custom nodes too |
| `lessThan` (property) | cross-field numeric check | **widen**: data beats a hook for this |
| `allowUnwired` | no "disconnected" error | **widen**: trivial |
| `width` | canvas pill width | **widen**: trivial |
| `dynamicOutputs` | per-instance output count | **widen** with the canvas work that builds dynamic ports for a custom node (blocked on that since 2026-10-15) |
| `canvasText` | property text shown on the canvas | widen, low priority |
| `credential` field kind | a secret by name | **widen** if a custom node needs a secret outside a config; otherwise record why not |
| `retype` (property) | re-resolve ports when a field changes | **remove**: implied by a data-form port type naming the property |
| `paletteId` | short palette key | **remove**: derive from the type id for every node (custom ones are `"custom"` today) |
| `canvasOnly` | no code, no ports (`comment`) | keep core-only: comment is residue |
| `palette`, `colour` field kinds | GUI theme | keep core-only: GUI residue |

**G4. No custom nodes in ThingStudio Web.** Scoped separately: `web-custom-nodes-scoping.md`.

**G5. Tracking went stale.** `outstanding-items.md`'s "[P3] Custom node format parity -- in progress" still listed
`touch_i2c`, `display_spi`, `adc`, `wifi_gate` and CLI loading as open (all done by 2026-11-03), and the
2026-11-28 initiatives backlog had no parity row, so nothing pointed at G1–G3. Fixed with this note.

## 3. Proposal

**P1. A hook library for bundles (interface change: node-compile-context SPEC).** A bundle may carry
`hooks/*.py`; a hook in that bundle may `import` those modules, inside the same sandbox, with the same limits. Core
uses it for the WiFi/MQTT/BLE derivations; users get the same tool. It retires the HA bundle's generator. Rules to
settle in the SPEC: modules are pure (no I/O, nothing new to the sandbox), resolved only within the hook's own
bundle, loaded fresh per hook run, counted in the size/time limits; a module name that shadows a sandbox built-in
is refused.

**P2. Core packages as files, through the user loader.** Each core package becomes `.node.json` + `.node.py` (+
`.compile.py`) in bundle-shaped folders, e.g. `editor/src/node-library/core/network/`, `core/ble/` (with
`hooks/`), `core/gpio/`. They're bundled as text at build time (Vite's `import.meta.glob(..., { query: '?raw',
eager: true })`; the editor, the CLI build and vitest all go through Vite), so Web and the CLI still need no
backend. A bundled `CustomNodeSource` feeds the **same** `loadAllCustomNodes()` the App and CLI use, ahead of the
user's folders, so one validator, one set of console lines, one shadowing rule. Core-only fields (G3's "keep"
rows) are allowed only for the core source. TS constants other code reads (G2) move into the JSON (read from
there) or stay in a small TS module both sides import. Inside `editor/src`, so `module-boundaries.test.ts` needs no
exception. The install ships a read-only copy of the folder (`tools/make_bundle.py`), and the user guide says how
to copy a built-in into `custom-nodes/` as a starting point (the "clone a built-in" use case, 2026-10-15).

**P3. Widen the custom schema** per G3's table, in batches, each with SPEC text, schema, validator and vectors.

**P4. Web custom nodes:** `web-custom-nodes-scoping.md`. Independent of P1–P3, but P2's bundled source is the same
mechanism.

## 4. The no-loss gate

P2 must not change a single generated line. Before starting, compile every flow in `tutorials/` and `test-flows/`
(recursively) for each board its file names (or Auto) and store the generated Python; after each family moves,
compile again and require byte-identical output. The existing per-node tests stay as they are. The gate is a
temporary test, deleted when P2 is done.

## 5. Effect on Home Assistant into core

**Settled by events, 2026-11-29:** HA was built and merged first (`02d11a41`), as seven TS core packages with a
shared hook module (`core-packages/ha-shared.ts`). P2 converts them with the rest: they become
`core/home-assistant/`, their shared hook code moves to that bundle's `hooks/` (P1), and the text splitter that
lets `ha device`'s hook borrow `build_discovery` from `ts_ha.py` goes, if `ts_ha`'s discovery builder can sit in
the bundle's `hooks/` as pure code (it imports nothing the sandbox lacks: to check).

## 6. Interface changes (each needs Mike's yes)

- node-compile-context SPEC: the bundle hook library (P1).
- node-descriptor SPEC and `custom-node.schema.json`: G3's widen/remove rows (P3); §4 "Convergence" rewritten to
  say what's done and what's residue.
- None for P2 itself: core packages become users of the existing formats.

## 7. Order and size

1. Gate (§4). S.
2. P1: SPEC, sandbox import hook, vectors, `custom-nodes.md`. S–M.
3. P2, family by family (network, BLE, GPIO, I2C/display, general), gate green after each; then the bundled source
   replaces `buildRegistry()`'s imports; shipped copy; docs. M.
4. P3 in batches. S each. (HA is already in core: P2 converts its seven packages with the rest, §5.)

## 8. Questions for Mike

| | Question | Proposal |
|---|---|---|
| Q1 | HA before or after P1–P2? | **settled:** HA merged first (2026-11-29); P2 includes its seven packages |
| Q2 | The bundle hook library (P1) | yes, as specified in §3 |
| Q3 | G3's rows | as proposed; `dynamicOutputs` with its canvas work |
| Q4 | Where core packages live | `editor/src/node-library/core/<bundle>/`, shipped read-only with the install |
| Q5 | Residue | unchanged: `function`, `gui_*`, `comment` |

A second one would need: another core bundle is another folder under `core/`; another hook-library user is
another bundle's `hooks/`. Nothing names a family in the loader.
