# Package index: publisher docs and spec versions from the CLI — briefing

Status: written 2026-12-18, not started. One session in `~/Src/ThingStudio`. Step 1b of `package-index-scoping.md`,
between the approved spec (step 1) and the Extras release side (step 2).

## Why this session exists

Step 2 is ThingStudioExtras publishing a signed index. Extras works as an outside author (its `AGENTS.md`, "We are a
ThingStudio user"): it may read only the user guide, not `interfaces/`, and its core checkout is for building, not
reading. So everything a publisher needs from `interfaces/package-index/SPEC.md` has to be in the user guide, and the
spec-version table has to come out of a built ThingStudio (Mike, 2026-12-18: option 1 of three). Core's own
`AGENTS.md` says the same from this side: a change Extras depends on isn't finished until the user guide says it.
This is also the honest test of "makers can publish their own index" later.

## Read first

1. `interfaces/package-index/SPEC.md` (approved), and `package-index-spec-briefing.md`'s "Decided in review" and
   "Written" for why. Don't reopen anything in them.
2. `interfaces/versions.json`.
3. The user-guide house rules: `AGENTS.md`'s docs sections, `tools/docs_lint.py`, `mkdocs.yml` (nav), and two
   neighbouring pages for tone: `custom-nodes.md`, `command-line.md`.
4. `editor/src/cli/thingstudio-compile.ts` (argument parsing, `--describe`) and `tools/catalogue_sign.py`.

## What to do

1. **A user-guide page for publishers**, `docs/user-guide/publishing-add-ons.md` (name it to fit the nav; in nav
   beside custom nodes). Say first, plainly, that ThingStudio App installs only from the Extras index for now: the
   format is documented so the Extras release (and later makers) can build to it. Then the publisher's half of the
   spec, as a user guide page, not a copy of the spec:
   - the zip: one folder named the package id, the kind folders (`boards/`, `processors/`, `custom-nodes/`,
     `libraries/`, `presets/`, `examples/`), the few files allowed beside them, `package.json`;
   - `hasCode`; `requires` and how to work it out from the kinds (SPEC §5.1's table) and `--spec-versions` below;
   - `index.json`: fields, ids, versions, the serial, several versions per package;
   - the limits and the things a zip must not contain (SPEC §7.2, §7.3), and that the App checks them itself;
   - signing: the `.sig` envelope (key id, Ed25519 over the exact bytes), keys, "sign on your own machine, never in
     CI", and the tool (item 3);
   - a worked example: SPEC §10's, with the test keys clearly marked as examples.
   Leave out what is only the App's business (precedence, folders under `packages/`, refusal codes): one line
   linking to the planned `add-ons.md` is enough. Run `python3 tools/docs_lint.py`.
2. **`thingstudio-compile --spec-versions`** (with `--json`): prints the spec versions of this build, read from
   `interfaces/versions.json` at build time (a JSON import into the CLI bundle), so a publisher gets the table from
   the build their add-on is tested against. Add it to the CLI's help and to `command-line.md`. A test that its
   output equals `versions.json`. This adds to the CLI's user-facing surface: say so in the commit, and check
   `command-line.md` lists every flag afterwards.
3. **Make `tools/catalogue_sign.py` sign any file**: `--file <path>` and `--keys <path>` (defaults unchanged, so the
   firmware workflow is untouched), and `keygen` writing to a named keys file. Document it on the page as the way
   to sign from a source checkout ("From source" in the guide), and say any tool producing the same envelope works.
   Run its existing tests; add one that signs and verifies `interfaces/package-index/vectors/index/good/` with the
   test keys (the vectors' seeds are in `make_vectors.py`).

Not in this session: Extras' keys (Mike makes them, step 2), the App's keys file and installer (step 3), the user's
`add-ons.md` (step 5).

## Sandbox rules (CLAUDE.md)

No `npm`, `vitest`, `vite` or `make` against the shared `editor/`: copy the repo without `node_modules` into the
session's workspace, `npm ci --ignore-scripts` and run the CLI build and tests there. Hand Mike the git commands,
starting with `rm -f .git/index.lock`. Zsh, no comments in command blocks.

## Done when

- The page is in the guide and the nav, lint passes, and someone with only the guide and a build could produce a
  zip, an index and a signature that SPEC §7 accepts.
- `--spec-versions` works and is tested; `catalogue_sign.py` signs any file and its tests pass.
- A short note at the end of this file: what landed, the commit to pin Extras sets to (the first with
  `--spec-versions`), anything the page couldn't say without the spec.
- Then the Extras step 2 briefing: written in Extras (`docs/working-notes/`), using only the guide page and the CLI.
  Every set's `THINGSTUDIO_VERSION` re-pinned to a commit with `--spec-versions` (each set's tests re-run at the new
  pin), so `requires` comes from the build each set is tested against.

## Landed (2026-12-18)

Uncommitted at the end of the session; Mike commits.

- **`docs/user-guide/publishing-add-ons.md`**, in the nav after Testing custom nodes. The publisher's half of the
  spec: ids, the zip and what it must not contain, the limits, `package.json`, `hasCode`, `requires` with the kinds
  table, `index.json`, signing, and SPEC §10 as the worked example, with the test keys marked and their seed
  derivation given so a publisher can check their own signing tool. A script in the session checked that the page's
  `index.json`, `.sig`, test keys and `package.json` blocks equal the `good` vectors byte for byte, and that the seed
  reproduces the signature. `docs_lint.py` passes (no baseline change); `mkdocs build --strict` passes.
- **`thingstudio-compile --spec-versions`** (with `--json`): new `editor/src/cli/spec-versions.ts` imports
  `interfaces/versions.json` at build time. A third allowed edge outside `editor/src` in
  `test/module-boundaries.test.ts`, on purpose. `test/cli-spec-versions.test.ts` (2 tests) checks it equals the file.
  In the CLI's help and in `check-a-flow.md`'s Options, which is where the CLI's flags are listed (the briefing said
  `command-line.md`; that page lists the backend's and `device_cli.py`'s options and links to `check-a-flow.md`).
  `check-a-flow.md` now lists every flag except `--markdown` (for regenerating the node catalog) and says
  `--help` lists them all.
- **`tools/catalogue_sign.py`**: `keygen <id> --keys <file>`, `sign --file <f> --keys <file>`, `verify --file <f>
  --keys <file>`. `--file` signs the bytes as they are (no serial raised) and writes `<file>.sig`. A named keys
  file's private keys are `<keys file name>-<id>.pem` in `~/.thingstudio-signing/`, so Extras' `main` can't collide
  with the firmware's `catalogue-main.pem`. Without the options, nothing changed (bench.py, CI and the Docs workflow
  untouched). Three new tests in `backend/test/test_catalogue_sign.py`, one signing `vectors/index/good/index.json`
  with the test key and matching its `.sig` byte for byte. `test_catalogue_sign.py` and `test_catalogue_source.py`:
  19 pass.
- Fixed in passing: `editor/test/package-index-schema.test.ts` line 113 failed `tsc --noEmit` (a possibly undefined
  regex group under `noUncheckedIndexedAccess`); `![1]!` now.
- Editor, in a workspace copy (Node 22.24.0, `npm ci --ignore-scripts`): full vitest 1630 pass, 2 skipped;
  `tsc --noEmit` clean; `npm run build:cli` and the built CLI's `--spec-versions` checked by hand.

**Commit for Extras to pin to:** the commit of this work, once pushed to `main` (the first with `--spec-versions`).
Its hash goes into Extras' brief, which has a placeholder for it.

What the page couldn't say without the spec, or chose not to:

- **The App's side doesn't exist yet** (step 3). The page states the App's checks in the present tense, as the
  style guide asks, though nothing enforces them today. Mike, 2026-12-18: publish now, in the nav; the audience is
  Extras.
- No link to `add-ons.md` (it doesn't exist; an HTML comment marks where the line goes).
- SPEC §13's step 2 note (`catalogue_sign.py` hard-codes the firmware paths) is now out of date; left alone, since
  the spec changes only with Mike's permission.
