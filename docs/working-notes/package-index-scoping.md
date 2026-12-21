# Package index: install Extras from inside the App (scoping)

**Status: scoped, 2026-12-18; spec written and approved by Mike the same day** (`../../interfaces/package-index/SPEC.md`). Mike's
decisions are below. Step 1b (publisher docs) written 2026-12-18. Step 2 (Extras) done 2026-12-21: serial 0 built, signed
and verified, not published. Step 3 (the installer in the backend) done 2026-12-21. Step 4 (the
loaders) and step 5 (the Add-ons window) done 2026-12-21. **The package index is done** in the App; Extras
published its index the same day, on GitHub Pages, and Mike installed from it.

Goal: ThingStudio App lists the ThingStudioExtras sets and installs, updates and removes them on request: board
definitions, custom-node bundles (with their libraries), presets and example flows. Today a user copies a set's
folder into `~/.thingstudio/custom-nodes/` by hand.

The model is Arduino's Boards Manager ("Additional Boards Manager URLs"): an index file at a URL lists installable
packages, and the app installs from it. Board and project makers publishing their own index is the eventual use, but
not this one.

## Decided (Mike, 2026-12-18)

1. **Extras only for now.** One index, ours. Makers' indexes wait until makers ask for them.
2. **Don't paint ourselves into a corner.** Nothing in the format, the install layout or the trust model may assume
   there is only one index. The "Left open" section lists what that costs now.
3. **Precedence: the user's own files, then Extras, then the built-ins** (Mike: "the likely order of
   correctness"). An Extras package comes before a built-in, so a fix shipped in Extras replaces the core copy
   without a full reinstall. The user's own hand-made files keep today's documented power to override. Packages from
   other indexes, when they come, rank after the built-ins, for security: they can't replace Extras or the built-ins.
4. **Example flows are a content kind in v1,** shown under File → Examples in a group per add-on.
5. **A full release workflow in Extras, now.** Some of what's in core now will move to Extras, and Extras is
   expected to grow quickly.
6. **The UI name is "Add-ons"** for the moment (the menu item, the docs page). "Package" stays the word in the spec
   and the code.

## Decided (Mike, 2026-12-21)

- **LoRa belongs in Extras, not in core.** Where the other pieces go is on hold until add-ons can be installed from
  the App, which comes first.
- The App fetches the Extras index from `https://mkarliner.github.io/ThingStudioExtras/index.json`.
- LoRa can't move yet: an add-on can't carry its config nodes, its credential type or its board settings
  (`node-parity-remaining.md`, items 1 and 14 to 16).
- **Settled 2026-12-21: v0.18.0 hides LoRa** (`decisions/radio-links.md`). It was open because LoRa is on `main` but in no release (latest v0.17.3), and the
  installer needs a release to reach users. Once LoRa ships in core, moving it breaks the flows that use it. Either
  leave it out of that release or hide it (the session's recommendation), or move it first.

## Spec review (Mike, 2026-12-18)

The spec's open points were decided before writing it: `package-index-spec-briefing.md`, "Decided in review". Where
they change the shape above: compatibility is `requires` (spec versions, a new `interfaces/versions.json`) instead of
`minThingStudio`; a package lists `versions`; `signingKey` is dropped (the `.sig` names its key); there is no
`installed.json` (the `packages/` folders are the record); libraries keep their no-override rule and `thingstudio/`
node types stay core's; built-in boards and processors move to loading from the install (step 4).

## What already exists (checked against the code, 2026-12-18)

- **This was foreseen.** `decisions/firmware-catalogue.md`, "Future: manufacturer-supplied catalogue repositories"
  (Mike, 2026-10-25): a list of sources, each an index with its own signature, an explicit "add this repository"
  action with a trust prompt, hashes pinned inside the source. This scoping is that, for add-ons, Extras first.

- **The firmware catalogue** (`backend/src/thingstudio_backend/catalogue_source.py`, `decisions/firmware-catalogue.md`)
  already fetches an index over HTTPS, checks a detached Ed25519 signature against keys shipped with the install
  (`firmware/catalogue-keys.json`, signed by `tools/catalogue_sign.py`), refuses rollback by serial, pins every image
  by sha256, and falls back to a saved or bundled copy. The package index reuses this pattern, not a second one.
- **Custom nodes already load from a list of folders.** `PersistedStore.custom_node_dirs` is searched in order, first
  folder wins for a package name, and writes and deletes only touch the user's own `custom-nodes/`. Adding package
  folders to that list is the loader change for custom nodes.
- **Boards, processors and presets** each load from one folder (`boards_dir`, `processors_dir`, `presets_dir`), with
  "a user file overrides a built-in" for boards (`docs/user-guide/boards.md`). They need the same list treatment.
- **Each Extras set already pins its ThingStudio** (`<set>/THINGSTUDIO_VERSION`) and has compile tests
  (`<set>/test/compile_test.py`), so a set's compatibility is already known when it's released.
- **Formats with specs:** node descriptors and bundles (`interfaces/node-descriptor/`), libraries
  (`interfaces/library-format/`), boards and processors (`interfaces/board-descriptor/`). A package carries files in
  these formats unchanged.

## Proposed shape

### 1. The index format (a new spec, `interfaces/package-index/`)

A new cross-component format, so it starts as a spec with vectors and a conformance test, approved by Mike before
code (`interfaces/AGENTS.md`). Outline:

- `index.json`: `formatVersion`, `id` (`thingstudio-extras`), `name`, `serial` (rises with each publish, for
  rollback refusal), `signingKey` (a key id), and `packages`.
- Each package: `id`, `name`, `summary`, `version`, `minThingStudio`, `contains` (any of `boards`, `processors`,
  `custom-nodes`, `libraries`, `presets`, `examples`), `hasCode` (true when it carries `.node.py`, `.compile.py` or
  `lib/`), `url` of a `.zip`, `sha256`, `size`, and a `docs` URL.
- `index.json.sig`: the detached signature, as for the firmware catalogue.
- Inside the zip: one top-level folder whose layout mirrors `~/.thingstudio/` (`boards/`, `custom-nodes/`,
  `presets/`, `examples/`, and so on), plus a `package.json` manifest repeating the index's entry (so an installed
  package says what it is without the index).

### 2. Where packages go

`~/.thingstudio/packages/<index id>/<package id>/`, even with one index. Removing a package is deleting one folder;
an update replaces that folder whole (unpack beside it, then rename); nothing is mixed with the user's own files.
An `installed.json` per index records version, sha256 and install time.

Precedence for the same name (Mike, 2026-12-18): **the user's own file, then an Extras package, then the built-in,
then a package from another index.** A later index can't replace Extras or a built-in; its clash is refused with a
console line naming both. The index list is ordered, Extras first, so packages are "first index wins", with the
built-ins placed after Extras.

Every replacement is said, never silent, and the Board menu and palette show where each item came from:
`[add-ons] board cyd from Extras 1.2.0 replaces the built-in`, and
`[add-ons] your boards/cyd.json replaces cyd from Extras 1.2.0`. The second matters most: a user's own copy keeps
winning after Extras fixes the same item, so the console line is what tells them their copy may now be the stale one.

### 3. Loaders

Each of boards, processors, presets and examples gets a folder list like `custom_node_dirs`: the user folder first,
then each installed package's matching folder. Validation, refusal messages and the Board menu's "Invalid files" are
unchanged; a refused file names its package.

### 4. Trust

- Every zip is pinned by sha256 in a signed index; HTTPS only. A hash mismatch writes nothing.
- The Extras index is signed with **its own key**, using `catalogue_sign.py` (on Mike's machine, never in CI), and
  the App ships the public key in a keys file of its own. Not the firmware key: a leak in the Extras release workflow must not be able to sign firmware.
- With no key shipped, the manager says it isn't available yet rather than installing unsigned packages (as the
  firmware catalogue does).
- The install dialog states plainly when `hasCode` is true: the package runs Python on the board, and its compile hooks
  run in the editor's sandbox. A board-only or preset-only package doesn't get that warning.

### 5. The manager (App)

An **Add-ons…** item (Tools menu, beside Install firmware…): the list, each package's summary, version, what it
contains, installed or not, update available, and Install / Update / Remove. The index is fetched when the dialog
opens (cached a few minutes, as the firmware catalogue is), never in the background. Install reloads custom nodes
and the board list, as the existing reload actions do. No automatic updates.

### 6. Extras side

- Each set gets a `package.json` (id, name, summary, version, `minThingStudio` from its `THINGSTUDIO_VERSION`,
  contains).
- A release workflow: run each set's compile tests, zip each set in the install layout, compute sha256, write
  `index.json` with a higher serial. **Signing happens on Mike's machine, not in CI** (the firmware catalogue's rule,
  `tools/catalogue_sign.py`: the private key never enters a repository or CI). The workflow publishes on GitHub
  Pages only an index whose signature verifies. A set whose tests fail isn't published.
- The README's "copy the folder into `custom-nodes/`" stays as the manual route.

## Left open for later (what "no corner" costs now)

| Later feature | What we do now so it's cheap |
|---|---|
| Makers' indexes | Settings hold a **list** of index URLs with one entry, not a hard-coded URL; installs keyed by index id |
| A maker's own key | The index names its key id; keys come from a keys file now, and later also from a key recorded when the URL is added (trust on first use) |
| Packages for other formats | `contains` is an open list; an App that doesn't know a kind can't use that version, and says so |
| ThingStudio Web | The format is plain HTTPS + JSON + zip; Web would need CORS on index hosts, a CSP change and a folder to install into (`web-custom-nodes-scoping.md` *(project)*) |
| Firmware images from an index | Keep the trust code shared with `catalogue_source.py`, so a package could later list firmware too |

Not now: a settings screen for adding URLs, recording makers' keys, Web, dependencies between packages, firmware.

## Fault handling

- One line per failure, naming the package and what to do: no network, a signature that doesn't verify, an older
  serial, a hash mismatch, a package newer than this App. Every one leaves what's installed as it was.
- A refused file inside an installed package is reported by the existing loader, with the package named; the rest
  of the package and the folder still load.
- No partial installs: unpack to a temporary folder, verify, then rename into place.

## Size

About **M**: the spec and vectors, the installer (fetch, verify, unpack, `installed.json`), folder lists for four
loaders, the dialog, and the Extras release workflow. Most of the trust code is already written.

## Open questions for Mike

1. **Moving core content to Extras** (Mike: later): which first (board definitions for boards we don't test ourselves look like
   the obvious start)? Each move needs the built-in removed in the same release as the Extras package lands, so no
   user loses an item.

## Order of work

1. The spec in `interfaces/package-index/`, with vectors (a good index, a bad signature, an old serial, a hash
   mismatch, an unknown content kind). Mike approves it. **Written and approved 2026-12-18:**
   `../../interfaces/package-index/SPEC.md`, schemas, `vectors/` (22 index cases, 29 zip cases), `../../interfaces/versions.json`,
   `editor/test/package-index-schema.test.ts`.
1b. **Publisher docs** (Mike, 2026-12-18): Extras may read only the user guide, so the publisher's half of the spec
   goes in the guide, the spec-version table comes from `thingstudio-compile --spec-versions`, and
   `catalogue_sign.py` signs any file. `package-index-publisher-docs-briefing.md`. Then re-pin the Extras sets. **Written 2026-12-18**
   (`docs/user-guide/publishing-add-ons.md`); Extras' brief: its `docs/working-notes/package-index-release-brief.md`.
2. The Extras side: `package.json` per set and the release script, producing a real signed index. **Done 2026-12-21**
   (Extras `docs/working-notes/briefing-2026-12-21.md`): serial 0, three add-ons, signed with `main`; not published.
3. Backend: fetch and verify (shared with `catalogue_source.py`), install, update, remove; the conformance test.
   **Done 2026-12-21** (`package-index-installer-briefing.md`, "What was built"): every vector passes, and the real
   serial 0 index verifies with the shipped key and its three add-ons install and remove.
4. Loaders: folder lists for boards, processors, presets, examples; custom nodes get the package folders added.
   **Done 2026-12-21** (`package-index-loaders-briefing.md`, "What was built"): with the three real add-ons installed,
   their nodes, libraries and examples are in the App, and built-in boards load from the install.
5. The window, **Tools → Add-ons…**, with `add-ons.md` and the FAQ. **Done 2026-12-21**
   (`package-index-window-briefing.md`, "What was built").
