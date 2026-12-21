# Package index: installed add-ons load (briefing)

Status: written 2026-12-21, not started. Step 4 of `package-index-scoping.md`, after the installer (step 3, done). In
`~/Src/ThingStudio`, backend and editor. The Add-ons window is step 5.

## Goal

What an installed add-on carries is there in the App: its boards and processors, custom nodes, libraries, presets and
example flows, in SPEC §12's order. Built-in boards and processors load from the install instead of being copied into
the user's folder.

## Read first

1. `interfaces/package-index/SPEC.md` §7.6, §7.7 and §12. Approved: don't change it without Mike's permission.
2. `interfaces/node-descriptor/SPEC.md` §3 and `interfaces/library-format/SPEC.md` §4: the clash rules, unchanged.
3. `docs/user-guide/boards.md` and `thingstudio-folder.md`: what users are told today.
4. `package-index-installer-briefing.md`, "What was built".

## Settle with Mike first

Found while building the installer. The spec wasn't changed. 1 to 4 need his yes; 5 is wording.

1. **Redirects.** The installer follows them to HTTPS only; the spec doesn't say so and Extras has asked the guide to.
   Proposed, for SPEC §7.1 step 2 and §3.4, and *Publishing add-ons*, "What you publish": "The App follows redirects,
   to HTTPS addresses only, when it fetches the index, its signature or a zip."
2. **Two vectors have gone stale.** `spec-minor-newer` and `older-version-for-older-app` need an App at node-descriptor
   2.0, and `versions.json` is at 2.1 now. The backend test fixes §4.2's table (`package_vectors.py`, `SPEC_TABLE`) so
   they still test what they say. Proposed: give both cases `appSpecs: {"node-descriptor": "2.0"}` in
   `make_vectors.py`, then drop the fixed table.
3. **One newer version can hide an add-on.** §8 and §9 refuse the whole add-on for an unknown kind or spec in any listed
   version. So when 2.0.0 adds a kind an older App doesn't know, that App loses 1.0.0 too, against §4.3's purpose.
   Built as written. Proposed: make both codes per version, as `spec-too-new` is. Cheapest before the first publish.
4. **Three failures have no code of their own in §8.** A zip that can't be downloaded uses `fetch-failed` (listed for
   the index only); a zip that can't be read uses `layout`; a disk that can't be written has `code: null`. Proposed:
   add the first two to those rows, and a new `write-failed`.
5. SPEC's status line and `vectors/README.md` still say nothing implements it.

## What to do

1. **Built-ins load from the install.** Stop `builtin_reference.copy_builtins()` copying them into `boards/` and
   `processors/`, and do §12's one-off migration on the first start: remove files there named like a built-in. Decide
   how "first start" is recorded, or a user's later `boards/cyd.json` override is deleted on every start.
2. **Boards and processors**: `/api/definitions` lists the user's files, then each usable add-on's, with its origin.
   `definitions.ts` `buildDefinitionSet()` takes (built-in, user) today: it needs the order built-in, Extras, user, and
   a report of each replacement.
3. **Custom nodes**: add each add-on's `custom-nodes/` to `PersistedStore.custom_node_dirs`, after the user's. It is
   set once in `__init__`, so it must follow installs and removals.
4. **Libraries**: each add-on's `libraries/` joins `library_sources()`. No override, as `library-format` §4 says.
5. **Presets**: per file, the user's first. Saving and deleting only ever touch the user's folder.
6. **Examples**: a new route listing them by add-on, and File → Examples in the App (today only ThingStudio Web has an
   Examples menu, from bundled flows). An unknown node type error names the example and its add-on (SPEC §4.2).
7. **Say where things came from**: §12's `[add-ons]` console lines; the Board menu and palette name the add-on.
8. **`thingstudio-compile`** reads only `~/.thingstudio/custom-nodes/`. Decide whether it loads add-ons too, or a flow
   that works in the App fails its check.
9. **Docs in the same change**: `boards.md` and `thingstudio-folder.md` both say built-ins are copied in at every start
   and that a user can't override one by name. Both stop being true.

Use `PackageManager.installed(index_id)`: it reads each `package.json`, and `problem` is set for an add-on this App
can't use. Skip those, with the line it gives.

## Traps, checked against the code

- **Flashing reads processors from the user's folder.** `firmware_flash.families()` calls
  `store.list_definitions("processors")`, which works only because the built-ins are copied there. Do item 1 without
  it and Install firmware offers no chips.
- **A bundle in both places loses its library.** Library origins are `bundle:<name>`, by name alone, and
  `library_catalog()` drops the libraries of any broken bundle by that origin. Tried with the real vl53l0x add-on and
  the same bundle copied by hand into `custom-nodes/`, which is how Extras are installed today: the user's bundle
  loads, the add-on's is skipped, as they should be, but **the user's `vl53l0x` library goes too, with no message**.
  Deploy would send a flow without it. Make the origin say which folder, and test this case.
- **The editor caches.** Custom nodes reload when the window regains focus and on Reload custom nodes; definitions on
  start, on connect and on deploy. After an install, both must reload (SPEC §7.5).
- **Removing an add-on a flow uses**: its nodes become unknown types. Check the message says which add-on to install.

## Environment

- Backend tests: copy the repo out of the mount (`git ls-files | tar`, to `/tmp`; `$HOME` in the VM was full), and
  include `test/` and `editor/public/vendor/` or `test_hil_deploy_dependencies.py` fails. `uv venv --python 3.12`, then
  `uv pip install --require-hashes -r backend/requirements.txt` and `--no-deps --no-build-isolation -e backend`. Run
  `python -m pytest -q --basetemp=/tmp/<folder>`: with the temp folder under `$HOME`, one admin API test fails.
- Editor tests: `npm ci --ignore-scripts` in a copy, never in the mount (CLAUDE.md).
- The real release is `~/Src/ThingStudioExtras-release`. Until it is published, pass `PackageManager` a fetcher that
  reads it by file name.
- Hand Mike the git commands, starting with `rm -f .git/index.lock`.

## Done when

- With the three real add-ons installed: their nodes are in the palette, their libraries deploy, their examples open.
- Tests cover each row of §12's table, both orders, and the hand-copied bundle above.
- A user's own `boards/cyd.json` survives a restart and replaces the built-in, and the console says so.
- Install firmware still lists every chip.
- `package-index-scoping.md` and `BACKLOG.md` say step 4 is done, and the step 5 briefing is written (the Add-ons
  window, `add-ons.md`, FAQ).
