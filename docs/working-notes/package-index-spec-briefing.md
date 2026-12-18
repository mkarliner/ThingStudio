# Package index spec — briefing

Status: written 2026-12-18, not started. One session, spec only: no backend, editor or Extras code. For a Claude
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
