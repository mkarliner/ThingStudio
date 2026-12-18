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
