# Package index: installed add-ons load (briefing)

Status: **done 2026-12-21**; what was built is at the end. Step 4 of `package-index-scoping.md`, after the installer
(step 3, done). In `~/Src/ThingStudio`, backend and editor. The Add-ons window is step 5.

## Goal

What an installed add-on carries is there in the App: its boards and processors, custom nodes, libraries, presets and
example flows, in SPEC §12's order. Built-in boards and processors load from the install instead of being copied into
the user's folder.

## Read first

1. `interfaces/package-index/SPEC.md` §7.6, §7.7 and §12. Approved: don't change it without Mike's permission.
2. `interfaces/node-descriptor/SPEC.md` §3 and `interfaces/library-format/SPEC.md` §4: the clash rules, unchanged.
3. `docs/user-guide/boards.md` and `thingstudio-folder.md`: what users are told today.
4. `package-index-installer-briefing.md`, "What was built".

## Settled with Mike (2026-12-21)

The five points the installer raised are approved and done, in the spec, vectors, code and publisher guide: redirects
to HTTPS only; an unknown kind or spec rules out that version, not the whole add-on; `fetch-failed` and `layout` cover
a zip that can't be downloaded or read, and `write-failed` is new; two vectors pin the App to node-descriptor 2.0. No
spec point is waiting.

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

## What was built (2026-12-21)

- `PackageManager.usable()` gives the add-ons to load, in §12's order, as `AddOn` (`addon.py`), and one line for each
  that can't be used. `PersistedStore.add_ons` asks it on every read, so nothing is cached in the backend.
- **Definitions**: `/api/definitions` entries carry `file` and `addOn`. `buildDefinitionSet()` merges and reports each
  replacement (`overrides`, `overrideLine()`); `DefinitionSet.files` says where each one in use came from.
- **Built-ins** load from the install; the old copies are removed once (`decisions/chip-board-definitions.md`,
  2026-12-21). Install firmware reads the merged processors.
- **The library trap**: a bundle's origin now names its add-on (`bundle:vl53l0x from Extras vl53l0x 0.1.0`), so a
  hand-copied bundle keeps its library. Two more like it, found and fixed: a bundle skipped for a refused library freed
  its node names, and the add-on's bundle of the same name then loaded without its library (`library_catalog()` repeats
  until nothing new is refused); and the editor matched failed bundles by name alone.
- **Presets** per file, the user's first; only the user's folder is written.
- **Examples**: `GET /api/packages/loaded` lists them by add-on, with the `[add-ons]` lines for unusable add-ons and
  replaced presets. It asks no index, so it works offline. File → Examples opens one as a new flow.
- **Reloading**: `reloadInstalled()` in `main.ts` reads everything again. It runs on start, on focus, when the backend
  comes back, and on Reload custom nodes. A load asked for while one is running runs again after it.
- **A removed add-on**: the editor remembers in the browser which add-on each node type came with, so the message
  names it. A type this browser never loaded gets the general message.
- **`thingstudio-compile` loads add-ons** (decided here): otherwise a flow that works in the App fails its check.
  `--custom-nodes <dir>` still loads that folder alone, which is what Extras' release tests need. It doesn't know
  add-on boards for `--board`, as it doesn't know the user's own.

A second index would need: its entry in `CONFIGURED_INDEXES` and in the CLI's `add-on-folders.ts` (a test compares
them), and its keys file.

Not tested: a deploy to a real board, Windows, and the live index, which isn't published.
