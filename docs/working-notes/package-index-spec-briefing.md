# Package index spec — briefing

Status: written 2026-12-18; the seven points decided with Mike the same day (below); **spec written the same day,
pending Mike's approval** (`interfaces/package-index/`). Two changes made while writing it are listed under
"Written" at the end, for that review. One session, spec only: no backend, editor or Extras code. For a Claude
Code session in `~/Src/ThingStudio`. The result goes to Mike for approval before anything implements it.

## Goal

Write `interfaces/package-index/`: the format of the add-on index ThingStudio App installs from, and of an
add-on's archive, as step 1 of `package-index-scoping.md` ("Order of work"). Extras is the only index for now, but
the spec must not assume there is only one (Mike, 2026-12-18).

## Read first

1. `docs/working-notes/package-index-scoping.md`: the whole design and Mike's six decisions. Don't reopen them.
2. `interfaces/README.md` and `interfaces/AGENTS.md`: house style, how specs and vectors are laid out. Model the
   prose on `interfaces/protocol/SPEC.md`; model the layout on `interfaces/board-descriptor/` (a `SPEC.md`, JSON
   schemas) and `interfaces/library-format/` (`vectors/` with a `README.md`).
3. `docs/working-notes/decisions/firmware-catalogue.md`, in particular "Superseded 2026-11-06" (signed, fetched,
   rollback refused) and "Future: manufacturer-supplied catalogue repositories" (the apt shape, foreseen).
4. `backend/src/thingstudio_backend/catalogue_source.py` and `tools/catalogue_sign.py`: the signature file format
   (key id plus Ed25519 over the file's exact bytes), serials, and the "never in CI" signing rule. Reuse these
   exactly; the spec says the index is signed the same way rather than defining a second scheme.
5. The specs a package carries files for, unchanged: `interfaces/node-descriptor/`, `interfaces/library-format/`,
   `interfaces/board-descriptor/`, and `docs/user-guide/thingstudio-folder.md` (presets, examples layout).

## What to write

- `interfaces/package-index/SPEC.md`: plain language, tables for fields, a worked example (a real-looking
  `index.json`, its `.sig`, one add-on's zip listing and `package.json`, using an Extras set such as `vl53l0x`).
- `index.schema.json` and `package.schema.json` (the zip's `package.json`).
- `vectors/` with a `README.md`: each vector a case and the expected outcome (accepted, or refused with which
  reason). At least: a good index; a bad signature; an unknown key id; an older serial; a hash mismatch; an unknown
  `contains` kind; a package newer than the App; a zip with a path outside its folder (`../`), an absolute path, a
  symlink, two top-level folders; `hasCode` false but a `.node.py` inside; a duplicate package id.
- A schema test, `editor/test/package-index-schema.test.ts`, like `board-descriptor-schema.test.ts`: every vector's
  JSON against the schemas. The behavioural vectors (signature, zip contents) are for the installer's conformance
  test in step 3; say so in `vectors/README.md`.
- A row in `interfaces/README.md` ("draft, pending review").

## Points the spec has to settle (propose, mark each for Mike)

- **Ids:** index and package id character set (lowercase, digits, `-`?), and that a package id is unique within an
  index, not globally (installs are keyed by both).
- **Versions:** how `version` and `minThingStudio` compare (the release tags are `vX.Y.Z`; say what a pre-release
  does). Whether an older version may be installed on purpose (a downgrade is not a rollback of the index).
- **What the installer must check itself rather than trust the index:** `hasCode` recomputed from the zip's files;
  `contains` matched against the folders actually present; size limits (zip, unpacked, file count); no paths
  outside the add-on's folder, no absolute paths, no symlinks. A mismatch refuses the add-on, by name.
- **Signature and serial:** the same `.sig` format and rollback rule as the firmware catalogue; the Extras key is
  its own (not the firmware key) and ships in its own keys file. The `signingKey` field names which key.
- **Open lists:** `contains` and future fields: an App that meets an unknown `contains` kind refuses that add-on, not
  the index; an unknown top-level field in the index is ignored (say which, and why).
- **Precedence** (decided, write it in): the user's own file, then Extras, then the built-in, then other indexes;
  every replacement reported in the console.
- **`installed.json`**: local to one install, not exchanged. Say whether it's in the spec (informative) or left
  to the implementation.

## Decided in review (Mike, 2026-12-18, before the spec was written)

Each point above, settled one by one. The spec writes these in; don't reopen them.

1. **Ids.** Index and package ids match `^[a-z0-9]([a-z0-9-]*[a-z0-9])?$`, at most 64 characters (lowercase only:
   ids are folder names and macOS is case-insensitive; no `_`, so one spelling). A package id is unique within its
   index; installs are keyed by (index id, package id). Index ids are unique among an App's configured indexes: a
   second index with a taken id is refused. The zip's one top-level folder is named the package id and its
   `package.json` repeats it; index entry, folder and `package.json` must agree. No reserved ids.
2. **Versions: against specs, not the App.** No `minThingStudio`. An add-on depends on the formats it carries, not
   on TS internals (Mike). Each version entry has `requires`: spec name -> `"major.minor"`, e.g.
   `{"node-descriptor": "1.0", "runtime-api": "1.2"}`. Compatible when every major matches and the add-on's minor
   is not above the App's; an unknown spec name refuses that add-on, by name. The App's table is a new
   `interfaces/versions.json`, bumped with every spec change. Node descriptor, board/processor descriptor and
   library format get versions starting at `1.0` (Mike approved: in the specs and `versions.json` only, no field in
   the files). Flow file `1` -> `1.0`, compile context `1` -> `1.0`, runtime API its own major.minor. Extras'
   release script computes `requires` from `versions.json` at the set's pinned commit, for the specs its
   `contains` kinds use. Package `version` is `X.Y.Z`, numeric comparison, no `v`, no pre-release suffix. A package
   needing a newer spec than the App has is listed greyed with the reason, not hidden.
   **Gap accepted (caveat emptor):** an example flow may use a built-in node only newer TS has; not declared, the
   flow loader's "unknown node type" error names it (fail well).
   **Multi-version:** a package lists `versions` (newest first, each with its own `url`, `sha256`, `size`,
   `requires`); Extras publishes only the newest for now. An older listed version may be installed on purpose (a
   downgrade, not an index rollback). An installed version no longer listed stays, shown "no longer listed".
3. **The installer checks for itself.** Order: declared `size` vs bytes received, sha256, only then open the zip;
   unpack to a temporary folder beside the target, rename into place only when everything passed. Limits: 10 MB
   download, 1 MB index, 50 MB unpacked (counted as written, not from headers), 2,000 entries, 100:1 ratio per
   entry. Refused: anything outside the one top-level folder, `..`, absolute paths, backslashes, drive letters,
   symlinks and other non-regular entries, encrypted entries, duplicate or case-only-different names, `__MACOSX/`,
   `.DS_Store`, `__pycache__/`. `contains` kinds are exactly the top-level folders (`boards/`, `processors/`,
   `custom-nodes/`, `libraries/`, `presets/`, `examples/`); declared and present must match exactly; also allowed at
   the top: `package.json` (required), `README.md`, `LICENSE*`, `NOTICE*`, `THIRD-PARTY.md`. `hasCode` recomputed:
   true if any file ends `.py` or `.mpy`, anywhere; declared false but code found refuses; declared true with none
   is allowed. File contents are left to the loaders (per file, package named), not checked by the installer.
4. **Signature and serial.** `index.json.sig` is the firmware catalogue's envelope (`keyId`, Ed25519 over the exact
   bytes); the spec refers to that scheme rather than restating it. Keys are scoped to their index: each index has
   its own keys file, catalogue-keys shape, shipped as `package-index/keys/<index id>.json`, checked only against
   that index. Extras gets its own `main` and `spare`. **`signingKey` dropped from `index.json`** (the `.sig` names
   the key). Serial: integer >= 0, +1 per publish; highest accepted remembered per index id; older refused, equal
   accepted. The last accepted index is saved per index id and shown "offline, as of serial N" when a fetch fails
   or is refused. No bundled index. No keys shipped: "Add-ons aren't available yet", never unsigned, no override.
   HTTPS only for index and zips; zips may be on any host (pinned by sha256). Step 2 note: `catalogue_sign.py`
   hard-codes firmware paths and needs parameters or a wrapper.
5. **Open lists.** Must-understand: `contains` and `requires` (an unknown value refuses that add-on, the rest of
   the index still works). May-ignore: every other unknown field (index top level, package, version entry,
   `package.json`), because a new field may never loosen a check or change an existing one's meaning. The format
   itself is `package-index: 1.0` in `versions.json`; `index.json` and `package.json` carry
   `formatVersion: "1.0"`; other major refuses the whole index, higher minor accepted. `package.json` must match
   the index entry on `id`, `version`, `contains`, `requires` (so an installed add-on can be rechecked after an App
   upgrade without the index); display fields may differ, the index wins in the dialog. Schemas allow additional
   properties at those levels.
6. **Precedence**, as decided (user, Extras, built-in, other indexes; every replacement in the console), with:
   (a) **libraries keep library-format's no-override rule**: add-on libraries are user sources; a clash with a
   built-in, firmware module or your `libraries/` refuses both and skips the bundle whole, both named. Extras can't
   fix a built-in library, only move it out of core. (b) **`thingstudio/` node types stay core's**: an Extras node
   can't replace a built-in; moving one means removing it from core in the same release. Your `custom-nodes/`
   first, then Extras; bundle all-or-nothing applies. (c) **Built-in boards and processors must be loaded from the
   install, not copied into your `boards/`/`processors/`** (today they are, overwriting same-name files), with a
   one-off migration removing same-name old copies on first start. Step 4 work; the spec notes it. Presets per
   file, examples never clash (a group per add-on), another index's clash refused with both named.
7. **No `installed.json`.** What is installed is what is in `packages/<index id>/`, each folder described by its
   `package.json`. One record, nothing to drift. Install time, if wanted, from the folder's modification time.

## Sandbox rules (CLAUDE.md)

Don't run `npm`, `vitest`, `vite` or `make` against the shared `editor/`: copy the repo (no `node_modules`) into the
session's workspace, `npm ci` there and run the new schema test there. Hand Mike the git commands, starting with
`rm -f .git/index.lock`. Zsh, no comments in command blocks.

## Done when

- The spec, schemas, vectors and schema test exist; the schema test passes in the workspace copy.
- `package-index-scoping.md` points at the spec, and its "Order of work" step 1 is marked written, pending approval.
- A short list for Mike of every point above, each with the proposal, so he can approve or change them in one
  pass. No implementation starts until he has.
- `BRIEFINGS.md` lists this briefing under Live; `BACKLOG.md`'s Package index row says the spec is written.

## Written (2026-12-18)

`interfaces/package-index/SPEC.md`, `index.schema.json`, `package.schema.json`, `vectors/` (written by
`vectors/make_vectors.py`: 22 index cases with real test-key signatures, 29 zip cases), `interfaces/versions.json`,
a version line in the five specs it numbers, `editor/test/package-index-schema.test.ts` (58 tests, passing in a
workspace copy), a row in `interfaces/README.md`.

Changed while writing, for Mike's review:

- **`node-descriptor` is 2.0, not 1.0**: its spec already calls itself v2.
- **`runtime-api` is `api.json`'s version (1.0), not the runtime's `runtimeVersion` (16.0.0)**: the runtime's major
  moves with every codegen-visible change, which would mark every add-on incompatible each time; the board's
  runtime is still checked at deploy by the existing gate (SPEC §13).
- **`ajv` (^8.20.0) added as an editor devDependency**, for the schema test: five packages (MIT, BSD-3), no native
  code, `npm audit` clean. A new dependency is a reviewed decision (`decisions/third-party-pinning.md`).
- **Presets have no spec**, so the `presets` kind requires nothing yet.
- **Entry-level refusals**: a package entry failing its schema refuses that add-on, not the index; the index's top
  level failing refuses the index. A zip declared over 10 MB fails the entry schema.
