# Package index: the Add-ons window (briefing)

Status: written 2026-12-21, not started. Step 5, the last, of `package-index-scoping.md`. In `~/Src/ThingStudio`,
editor and docs; the backend is done.

## Goal

A user opens Add-ons in the App, sees what ThingStudioExtras offers, and installs, updates or removes one. It is what
Mike asked for at the start: a list of installable extras in the App.

## Read first

1. `interfaces/package-index/SPEC.md` §1, §3.4, §4.3, §5.3 and §8: what the window shows and says. Approved: don't
   change it without Mike's permission.
2. `package-index-installer-briefing.md` and `package-index-loaders-briefing.md`, "What was built" in each.
3. `docs/first-ten-minutes.md`, if the window is offered to new users.
4. `editor/src/app/firmware-dialog.ts`: the nearest existing dialog.

## What to do

1. **The window**: Tools → Add-ons… in ThingStudio App. For each index, its name and a line on where the list came
   from; for each add-on, its name, summary, docs link, installed version, and Install, Update or Remove.
2. **The code warning** (§5.3): when `hasCode`, say before installing that the add-on runs Python on the board and in
   the editor's sandbox.
3. **Versions** (§4.3): offer `offered`; show a newer one that can't be used with its `problem`; allow an older one on
   purpose; mark `standing: "unlisted"` as no longer listed. An add-on with nothing usable is listed, greyed, with why.
4. **After any change**, call `reloadInstalled(true)` in `main.ts`. It reloads boards, nodes and examples.
5. **The missing-node message** (`missingNodeTypeMessage()`) says "install it": point it at the window. It also says
   "then click Reload custom nodes", which stops being needed.
6. **ThingStudio Web**: no add-ons. Greyed out with a reason, as "Custom nodes: in ThingStudio App" is.
7. **Docs in the same change**: a new `add-ons.md` (and the `mkdocs.yml` entry), a link from the comment waiting in
   `publishing-add-ons.md`, `custom-nodes.md` (Extras is still "a folder to copy in"), `boards.md` and
   `thingstudio-folder.md` (they link to the publishing page for want of a better one), and the FAQ's "Is there a node
   for my sensor or device?".

## The API

- `GET /api/packages`: `{indexes: [{id, name, source, serial, refusal, packages, refused}]}`. `source` is `fetched`,
  `saved` or null. It waits on the network, up to about 15 s an index when the host doesn't answer, so show that it is
  loading. A fetched index is remembered for 5 minutes.
- Each package: `id`, `name`, `summary`, `docs`, `standing` (`listed`, `unlisted`, `refused`, `unknown`),
  `problem`, `offered`, `versions`, `installed` (null, or `version`, `contains`, `hasCode`, `problem`),
  `updateAvailable`.
- `PUT /api/packages/{index}/{package}` with `{"version": "X.Y.Z"}` installs, updates and downgrades. `DELETE`
  removes. A refusal is `{"error": message, "code": code}`: show the message as it is.
- `GET /api/packages/loaded` is the offline one, for File → Examples. Don't use it for the window.
- `admin-api-client.ts` has `listLoadedAddOns()` and `readExample()`; the three above aren't there yet.

## Traps

- **Nothing is published.** The index URL fails until Extras publishes, so the window's first state in real life is
  `fetch-failed` with no saved copy. Design that state first.
- **A hand-copied bundle beats the add-on.** Someone who copied `vl53l0x/` into `custom-nodes/` and then installs it
  gets their copy still, and a console line. The window should say so on that add-on, or it looks like a failed install.
- **Removing an add-on the open flow uses** stops its next compile. Say which nodes before removing.
- **Which add-on has a node type?** The index doesn't list types, so a flow from someone else gets the general message.
  Listing them would be an optional field in the index, a spec change: ask Mike if it is wanted.
- **Compile hooks from an add-on run in the CLI without a worker's timeout** (`docs/security-policy.md` §3.4, a gap that
  was there before add-ons).

## Waiting on Mike (specs, not changed)

1. `library-format` SPEC §3's `origin` row lists `"libraries"` or `"bundle:<bundle folder name>"`. An add-on's are now
   `"bundle:<name> from <add-on>"` and `"libraries from <add-on>"`. It is text for messages; the row needs the two
   added.
2. `package-index` SPEC: the status line and §12's last paragraph still say the loaders are to come.

## Environment

- Everything runs in a cloud clone of the repo. Backend: `uv venv --python 3.12`, `uv pip install --require-hashes -r
  backend/requirements.txt`, then `--no-deps --no-build-isolation -e backend`; `python -m pytest -q --basetemp=/tmp/pt
  backend/test` (about 15 s). Editor: `npm ci --ignore-scripts`, `./node_modules/.bin/tsc --noEmit`,
  `./node_modules/.bin/vitest run` (about 100 s).
- The real add-ons: `~/Src/ThingStudioExtras-release`, which a session has to ask to read. Pass `PackageManager` a
  fetcher that reads it by file name.
- To see the App with them: install into a temporary folder that way, `vite build`, then `python -m thingstudio_backend
  --no-browser --port 8799 --data-dir <folder>`, and drive it with Playwright's Chromium (in the system Python there,
  not the venv). The palette's groups start folded: type in its filter to see a node.
- Hand Mike the git commands, starting with `rm -f .git/index.lock`.

## Done when

- From the window, with the three real add-ons: install, update, remove, and each result shows without a page reload.
- Offline, refused, unlisted and unusable each show their own line.
- `add-ons.md` is written, and `package-index-scoping.md` and `BACKLOG.md` say the package index is done.
