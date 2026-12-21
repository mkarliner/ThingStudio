# Package index: the installer in the backend (briefing)

Status: **done 2026-12-21**; what was built is at the end. Step 3 of `package-index-scoping.md`. One or two sessions in
`~/Src/ThingStudio`, backend only. Steps 1, 1b and 2 are done: Extras has a real signed release, serial 0, with
esp32-cam 1.0.0, vl53l0x 0.1.0 and wake-on-lan 0.1.0.

## Goal

The backend can list the Extras add-ons and install, update and remove one. Nothing loads them yet (step 4) and
there's no window (step 5). Mike's end goal is that window: a list of installable extras in the App.

## Read first

1. `interfaces/package-index/SPEC.md`: §3.4 (signature, serial, saved copy), §4 (which version is offered), §7
   (installing), §8 (every refusal, with its code). It's approved: don't change it without Mike's permission.
2. `interfaces/package-index/vectors/README.md`.
3. `backend/src/thingstudio_backend/catalogue_source.py`: the same signature scheme, for firmware.
4. `docs/user-guide/publishing-add-ons.md`: what a publisher was promised.

## What to do

1. **Share the trust code.** Take the key loading, signature check and bounded fetch out of `catalogue_source.py` into
   one module that both use. The firmware tests must pass unchanged.
2. **Ship the keys.** `package-index/keys/thingstudio-extras.json` among the App's assets (§3.4), copied from
   `ThingStudioExtras/docs/core-requests/2026-12-21-thingstudio-extras.json`. Add it to the packaging and to the
   missing-assets check.
3. **The index.** A list of configured indexes with one entry, never a hard-coded single URL. Fetch, verify, refuse
   an older serial, save the accepted copy, fall back to it, and offer versions against `interfaces/versions.json`,
   which must ship as an asset too.
4. **Install, update, remove**, in §7's order, with its limits and renames, and the clean-up on start (§7.5).
5. **Admin API**: list (with installed and update state), install, remove. Each refusal carries its §8 code and message.
6. **The conformance test** (§11): every index and zip vector gives its expected result.

## Points to watch

- **Redirects.** A GitHub release URL answers with a 302 to another host. Follow redirects, to HTTPS only. The spec
  doesn't mention them and Extras has asked for the guide to (`2026-12-21-extras-index-location-and-keys.md`): propose
  the sentence to Mike.
- **The index URL** is `https://mkarliner.github.io/ThingStudioExtras/index.json`, with `index.json.sig` beside it (Mike,
  2026-12-21). It ships in the App.
- **No unsigned mode**, even for development. Tests pass in a fetcher, as `choose()` does today.
- Nothing is published yet, so the default URL will fail: that is the `fetch-failed` case, not a bug.

## Sandbox rules (CLAUDE.md)

Run tests in a copy in the session's own workspace, not against the shared mount. Hand Mike the git commands,
starting with `rm -f .git/index.lock`.

## Done when

- Every vector passes, and so do the existing catalogue tests.
- With a fetcher that serves Mike's `~/Src/ThingStudioExtras-release/`, the real index verifies with the shipped key
  and all three add-ons install into a temporary data folder, then remove cleanly.
- `package-index-scoping.md` and `BACKLOG.md` say step 3 is done, and the step 4 briefing is written (loaders, and
  built-in boards loading from the install, §12).

## What was built (2026-12-21)

- `signed_fetch.py`: keys, signature check and bounded fetch, shared with `catalogue_source.py`. Redirects are
  followed to HTTPS only, for the firmware catalogue too. The firmware tests pass unchanged.
- `package_index.py` (which index to believe, and what it offers), `package_zip.py` (checks and unpacks),
  `package_manager.py` (install, update, remove, clean up on start), `json_schema.py` (runs the published schemas; no
  new dependency).
- Admin API: `GET /api/packages`; `PUT /api/packages/{index}/{package}` with `{"version": "X.Y.Z"}` for install,
  update and downgrade alike; `DELETE` on the same path. A refusal is `{"error": message, "code": §8's code}`.
- The spec was amended the same day with Mike's approval (its status line lists what): redirects, unknown kinds and
  specs per version, three failure codes.
- `package-index/keys/thingstudio-extras.json`, and `tools/build_assets.py` ships it with `versions.json` and the
  schemas.
- Tests: `test_package_conformance.py` (every vector), `test_package_manager.py`, `test_signed_fetch.py` (a real
  HTTPS server on loopback). A second index would need: an entry in `CONFIGURED_INDEXES` and its keys file.
- Not tested: the live URL, which isn't published yet, and Windows.
