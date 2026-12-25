# Package index — v1 specification

Status: **v1.0, approved by Mike 2026-12-18** (the seven decisions, and the five changes made while writing it), and
amended with his approval 2026-12-21, before anything was published, so still 1.0: redirects (§3.4, §7.1), an unknown
kind or spec rules out a version rather than the add-on (§4.2, §9), and codes for three more failures (§8). The App's
installer and loaders implement it (2026-12-21). The points marked
*decided* were settled with Mike before it was written (`../../docs/working-notes/package-index-spec-briefing.md`,
"Decided in review"); the rest follows from them.

This is the format ThingStudio App installs add-ons from: an **index** (`index.json`) listing installable packages,
its detached **signature** (`index.json.sig`), and each package's **zip**, which carries a manifest
(`package.json`) and files in formats that have specs of their own. The model is Arduino's Boards Manager. The
design and its reasons are in `../../docs/working-notes/package-index-scoping.md`.

The prose here is authoritative. The machine-readable contract is `index.schema.json` and `package.schema.json`
(JSON Schema draft 2020-12), and `../versions.json` for spec versions. Conformance cases are in `vectors/`
(§11). In the UI these are **add-ons**; in this spec and in code they are **packages**.

Who implements it:

| Side | What | Where (order of work in the scoping) |
|---|---|---|
| Publisher | Writes and signs the index, builds the zips | ThingStudioExtras release script (step 2) |
| Installer | Fetches, verifies, installs, updates and removes | ThingStudio App backend (step 3) |
| Loaders | Read installed packages' files | App backend and editor (step 4) |

ThingStudio Web doesn't install packages (scoping, "Left open").

## 1. Overview

An App has a **list of configured indexes**, each a URL and the index id expected there. Today the list has one
entry, built in: `thingstudio-extras`. Nothing in this spec assumes there is only one (*decided*).

Opening the Add-ons dialog, for each configured index the App:

1. fetches `index.json` and `index.json.sig` from the URL (HTTPS only, at most 1 MB each), unless it ships no keys
   for that index id (§3.4);
2. checks the signature against that index's own keys, the serial against the highest it has accepted, the id
   against the configured one, `formatVersion`, and the top level against the schema. Any failure refuses the
   whole index, once, with a reason (§8), and the dialog shows the last accepted copy instead;
3. checks each package entry on its own: a bad entry refuses that add-on, by name, and the rest are listed;
4. for each listed add-on, picks the newest version this App can use (§4.3).

Installing one version downloads its zip, checks it (§7) and unpacks it to
`~/.thingstudio/packages/<index id>/<package id>/`. Removing it deletes that folder. What is installed is exactly
what is in those folders (§7.7). No automatic updates, no background fetches.

## 2. Ids (*decided*)

| Id | Rule | Unique within |
|---|---|---|
| Index id | `^[a-z0-9]([a-z0-9-]*[a-z0-9])?$`, at most 64 characters | the App's configured indexes |
| Package id | the same rule | its index |

Lowercase letters, digits and `-`, not starting or ending with `-`. Lowercase only because ids are folder names
and macOS's filesystem ignores case; no `_`, so a name has one spelling (`wake-on-lan`, never `wake_on_lan`).

- An install is keyed by **(index id, package id)**: two indexes may each have a `vl53l0x`. Precedence (§12)
  decides which one's files load.
- Adding an index whose id is already configured is refused, whatever its URL.
- A package's id names three things that must agree: its index entry, the zip's one top-level folder, and the
  `id` in its `package.json`.
- There are no reserved ids. Built-ins aren't packages, so they can't clash with one. Folder names the App uses
  inside `packages/<index id>/` start with `.` (§7.5), which no package id can.

## 3. `index.json` and its signature

`index.json` is one UTF-8 JSON object. The App validates its top level against `index.schema.json`, then each
entry of `packages` separately against `index.schema.json#/$defs/package`.

### 3.1 Top level

| Field | Type | Required | Meaning |
|---|---|---|---|
| `formatVersion` | `"major.minor"` | yes | The version of this spec the file follows, `"1.0"` (§9). |
| `id` | index id | yes | Must equal the id the App configured this URL under. |
| `name` | string | yes | Shown in the dialog, e.g. `ThingStudio Extras`. |
| `serial` | integer ≥ 0 | yes | Raised by one with every publish (§3.4). |
| `packages` | array of package entries | yes | The add-ons. May be empty. |

### 3.2 Package entry

| Field | Type | Required | Meaning |
|---|---|---|---|
| `id` | package id | yes | Unique within the index. Two entries with one id refuse both (`duplicate-id`). |
| `name` | string | yes | Shown in the dialog. |
| `summary` | string | no | One or two sentences. |
| `docs` | HTTPS URL | no | Where to read more. |
| `versions` | array of version entries | yes, at least one | Installable versions (§4.3). Newest first by convention; the App doesn't rely on the order. A version listed twice refuses the add-on (`duplicate-version`). |

### 3.3 Version entry

| Field | Type | Required | Meaning |
|---|---|---|---|
| `version` | `X.Y.Z` | yes | This version (§4.1). |
| `requires` | {spec name: `"major.minor"`} | yes | The interface specs this version needs (§4.2). May be `{}`. |
| `contains` | array of content kinds | yes, at least one | The top-level folders of the zip (§5.1). |
| `hasCode` | boolean | yes | True when the package carries Python (§5.3). |
| `url` | HTTPS URL | yes | The zip. Any host: `sha256` pins it. |
| `sha256` | 64 lowercase hex digits | yes | The zip's exact bytes. |
| `size` | integer, 1 to 10,485,760 | yes | The zip's size in bytes, at most 10 MB. |

`contains`, `hasCode` and `requires` belong to a version, not the package, because they can change between
versions.

### 3.4 Signature, keys and serial (*decided*)

The index is signed exactly as the firmware catalogue is (`../../docs/working-notes/decisions/firmware-catalogue.md`,
"Superseded 2026-11-06"; `../../tools/catalogue_sign.py`; `../../backend/src/thingstudio_backend/catalogue_source.py`).
That scheme is the definition; in short:

- **`index.json.sig`** is a JSON object `{"keyId": …, "signature": …}`: a key id and the base64 Ed25519 signature
  of `index.json`'s **exact bytes**, as fetched. Nothing is canonicalised; re-serialising breaks the signature,
  on purpose.
- **Keys are per index.** The App ships one keys file for each index it can use, at
  `package-index/keys/<index id>.json` among its assets, in the same shape as `firmware/catalogue-keys.json`:
  `{"keys": {"<key id>": "<base64 of the 32-byte public key>"}}`. An index's signature is checked against its
  own file only: never the firmware keys, never another index's. Key ids need only be unique within one file.
  Extras has its own `main` and `spare`, made with `catalogue_sign.py keygen`, so that a leak in the Extras
  release workflow can't sign firmware.
- **No keys shipped for an index**: the App doesn't fetch it, and the dialog says "Add-ons aren't available yet"
  (`no-keys`). There is no unsigned mode and no override.
- **Serial**: the App remembers, per index id, the highest serial it has accepted. A fetched index with a lower
  one is refused (`serial-older`); an equal one is accepted, as for the firmware catalogue.
- **Saved copy**: the last accepted `index.json` and `.sig` are kept in `packages/<index id>/.index/`. When a
  fetch fails or is refused, the dialog shows the saved copy, marked "offline, as of serial N", so installed
  add-ons are still listed; installing still needs the network. Its serial is the one remembered. There is no
  bundled copy.
- **Redirects**: The App follows redirects, to HTTPS addresses only, when it fetches the
  index, its signature or a zip.
- **Signing never happens in CI**: on Mike's machine, after the tests, with the private key outside every
  repository (the firmware catalogue's rule).
- There is no `signingKey` field: the `.sig` already names its key (*decided*).

## 4. Versions (*decided*)

### 4.1 A package's version

`X.Y.Z`: three non-negative integers without leading zeros, compared as numbers left to right (`1.10.0` is newer
than `1.9.3`). No `v` prefix and no suffix: an index has no pre-releases.

### 4.2 Compatibility: `requires`, against spec versions

An add-on is data in formats that each have a spec here. It depends on those formats, not on the App's release
number or its internals, so compatibility is stated against **spec versions**.

`../versions.json` gives the version this tree implements of each spec, as `"major.minor"`. They started as below; read
the file for today's:

| Spec | First version | Notes |
|---|---|---|
| `package-index` | 1.0 | this spec |
| `node-descriptor` | 2.0 | the spec already calls itself v2; numbered 2026-12-18 |
| `node-compile-context` | 1.0 | was `version: 1` |
| `library-format` | 1.0 | first numbered 2026-12-18 |
| `board-descriptor` | 1.0 | boards and processors; first numbered 2026-12-18 |
| `runtime-api` | 1.0 | `runtime-api/api.json`'s `version`, not the runtime's own `runtimeVersion` (§13) |
| `flow-file` | 1.0 | example flows; was `formatVersion: 1` |

A version entry's `requires` maps spec names to the version it needs. **A version is usable when, for every entry,
the App knows the spec, the majors are equal, and the add-on's minor is no higher than the App's.** Otherwise that
version is unusable, and the add-on's other versions are unaffected: `unknown-spec` for a spec name the App doesn't
know (§9), `spec-too-new` for one it has at too low a minor or another major.

A spec's **minor** rises for an addition an older reader can safely ignore, its **major** for anything else, in the
same change as the spec, under the existing rule that a spec changes only with Mike's permission. The files those
specs define don't carry the number: it lives in the spec and in `versions.json` only.

The Extras release script **computes** `requires` (*decided*): from `versions.json` at the set's pinned commit
(`<set>/THINGSTUDIO_VERSION`), the specs used by the kinds in `contains` (§5.1). That can ask for more than a set
uses (a minor it doesn't need), which errs safe.

**Not covered** (*decided*, caveat emptor): an example flow can use a built-in node type that only a newer App has.
No spec version says so, and the package doesn't declare built-ins. The flow loader's existing "unknown node type"
error, naming the example and its add-on, is the failure.

### 4.3 Which version the App offers

The App offers the newest listed version it can use. A newer listed version it can't use is shown with the
reason: "1.1.0 needs node-descriptor 2.1, this App has 2.0". An add-on with no usable version is listed, greyed,
with that reason, and isn't installable: not hidden, so the user can see why to upgrade.

- **Downgrade on purpose**: the user may install any usable listed version older than the installed one. That is
  a package downgrade, not an index rollback: the index's serial still only rises.
- **No longer listed**: an installed version that drops out of the index stays installed, shown "no longer
  listed". Nothing is removed automatically.
- Extras publishes only each set's newest version for now; the format allows more (*decided*).

## 5. The zip

A zip holds exactly **one top-level folder, named the package id**. Inside it, the layout mirrors
`~/.thingstudio/`, so installing is unpacking that folder to `packages/<index id>/<package id>/`.

### 5.1 Content kinds

Each kind in `contains` is one top-level folder, and **the folders present must be exactly the kinds declared**
(`contains-mismatch` otherwise):

| Kind | Folder | Holds | Format | Specs the release script puts in `requires` |
|---|---|---|---|---|
| `boards` | `boards/` | `<id>.json` board definitions | `board-descriptor` | `board-descriptor` |
| `processors` | `processors/` | `<id>.json` processor definitions | `board-descriptor` | `board-descriptor` |
| `custom-nodes` | `custom-nodes/` | single packages and bundles, as in `~/.thingstudio/custom-nodes/` | `node-descriptor` §3 | `node-descriptor`, `runtime-api`; `node-compile-context` if any `.compile.py`; `library-format` if any bundle has `lib/` |
| `libraries` | `libraries/` | libraries, as in `~/.thingstudio/libraries/` | `library-format` | `library-format` |
| `presets` | `presets/` | `<node type>/<name>.json` | no spec yet (§13) | none |
| `examples` | `examples/` | `<name>.flow.json` | flow file | `flow-file` |

`contains` is an open list: a later spec version may add kinds. An App that doesn't know a kind can't use that
version; the add-on's other versions and the rest of the index are unaffected (`unknown-contains`, §9).

### 5.2 Other files at the top

Besides the kind folders, the top-level folder may hold only: `package.json` (required, §6), `README.md`, and
files named `LICENSE*`, `NOTICE*` or `THIRD-PARTY.md`. Anything else there refuses the add-on (`layout`).

### 5.3 `hasCode`

True when any file in the package, anywhere, ends in `.py` or `.mpy` (*decided*: deliberately broader than "where
code runs", so no list of code-bearing places needs keeping). In practice that's `.node.py` and `.compile.py` in
custom nodes, a bundle's `lib/`, and `libraries/`. The install dialog says plainly when it's true: the add-on runs
Python on the board, and its compile hooks run in the editor's sandbox. A boards-only or presets-only add-on gets
no such warning.

The installer **recomputes** it from the zip (§7.4). Declared `false` with code inside refuses the add-on
(`has-code-mismatch`); declared `true` with none is allowed, since it only over-warns.

## 6. `package.json`

The manifest inside the zip, and so inside the install folder: it says what an installed package is without the
index. Validated against `package.schema.json`.

| Field | Type | Required | Must equal the index's |
|---|---|---|---|
| `formatVersion` | `"major.minor"` | yes | — (§9's rule applies) |
| `id` | package id | yes | entry's `id` |
| `name` | string | yes | — (the index wins in the dialog) |
| `summary` | string | no | — |
| `docs` | HTTPS URL | no | — |
| `version` | `X.Y.Z` | yes | version entry's `version` |
| `requires` | as §3.3 | yes | version entry's `requires`, exactly |
| `contains` | as §3.3 | yes | version entry's `contains`, as a set |
| `hasCode` | boolean | yes | — (recomputed anyway, §5.3) |

A mismatch in the last column refuses the add-on (`manifest-mismatch`). `requires` is in the manifest so that an
installed add-on can be rechecked after an App upgrade without the index. The manifest has no `url`, `sha256` or
`size`: a zip can't contain its own hash.

## 7. Installing (*decided*)

The rule: **trust the signed hash for which bytes arrive, and check what is in them ourselves.** Every failure
refuses that one add-on, by name, with one line saying what to do, and leaves what was installed exactly as it was.

### 7.1 Order

1. The version must be usable (§4.2) and its entry valid.
2. Download at most `size` + 1 bytes over HTTPS, following redirects to HTTPS addresses only (`fetch-failed`).
   The byte count must equal `size` (`size-mismatch`), then the sha256 must equal `sha256`
   (`hash-mismatch`). Nothing is opened before both pass.
3. Read the zip's central directory and check every entry against §7.2 and §7.3, before writing anything.
4. Unpack into a temporary folder beside the target (§7.5), counting as it writes (§7.2).
5. Check the unpacked tree: layout (§5.1, §5.2), `hasCode` (§5.3), `package.json` (§6).
6. Rename the temporary folder into place.

### 7.2 Limits

| Limit | Value | Reason code |
|---|---|---|
| `index.json`, `index.json.sig` | 1 MB each | `index-too-large` |
| Download | 10 MB (10,485,760 bytes); also capped by the entry schema | `entry-invalid` (declared), `size-mismatch` (received) |
| Entries in the zip | 2,000 | `too-many-entries` |
| Unpacked total | 50 MB (52,428,800 bytes), **counted as written**, not from the zip's headers | `unpacked-too-large` |
| One entry's expansion | 100:1 (uncompressed over compressed, counted as written) | `ratio` |

The largest Extras set today is about 400 KB with its docs and tools, so these leave room. Raising one is a spec
change.

### 7.3 Entry names and kinds

An entry is refused (`reason` in brackets) if it:

- is not under the one top-level folder, or the zip has more than one, or that folder isn't the package id
  (`layout`);
- has a `..` segment (`path-outside`), is absolute (`path-absolute`), or holds a backslash or a drive letter
  (`path-invalid`);
- is anything but a regular file or a folder, symlinks included (`not-regular`);
- is encrypted (`encrypted`);
- repeats a name, or differs from another only in case (`duplicate-name`);
- is or is inside `__MACOSX/`, `.DS_Store` or `__pycache__/` (`junk-entry`). The release script builds the zips,
  so strictness costs nothing.

### 7.4 Contents are the loaders' business

The installer checks structure, not what files say. A board definition that fails its schema, a broken node
descriptor or a bad library is reported by its loader at load time, per file, with the package named, as today; the
rest of the package still loads (scoping, "Fault handling").

### 7.5 Folders and atomic replacement

Inside `~/.thingstudio/packages/<index id>/`:

| Path | What |
|---|---|
| `<package id>/` | An installed package: the zip's top-level folder, unpacked. |
| `.index/index.json`, `.index/index.json.sig` | The last accepted index (§3.4). |
| `.tmp-<package id>-<random>/` | An install in progress. |
| `.old-<package id>/` | The previous version, during an update. |

- **Install**: unpack into `.tmp-…`, check, rename to `<package id>/`.
- **Update or downgrade**: unpack and check into `.tmp-…`; rename `<package id>/` to `.old-<package id>/`; rename
  `.tmp-…` to `<package id>/`; delete `.old-…`.
- **Remove**: delete `<package id>/`.
- **On start**: delete any `.tmp-*`. If an `.old-<id>/` exists without `<id>/`, rename it back (an update stopped
  halfway); if both exist, delete `.old-<id>/`.

After any change the App reloads custom nodes and the board list, as the existing reload actions do.

### 7.6 What the loaders read

Each installed package's kind folders join that kind's folder list, after the user's own folder (§12). The
package's `package.json` names its origin in messages, the Board menu and the palette, e.g. `Extras vl53l0x 1.0.0`.

### 7.7 There is no `installed.json` (*decided*)

What is installed is what is in `packages/<index id>/`: each `<package id>/` folder, described by its own
`package.json`. One record, nothing to drift: a folder deleted by hand is simply not installed. Install time, if the
dialog shows one, is the folder's modification time. A folder whose `package.json` is missing or invalid is
reported and not loaded.

## 8. Refusals

One console line and one dialog line per refusal, naming the index or add-on and what to do. Every one leaves
what is installed as it was. "Index" refusals fall back to the saved copy (§3.4).

| Code | Scope | When | Example message |
|---|---|---|---|
| `no-keys` | index | No keys file shipped for this index id | `Add-ons aren't available yet.` |
| `fetch-failed` | index, install | Network or HTTP error, or not HTTPS, for the index or a zip | `ThingStudio Extras: couldn't fetch the index (timed out). Showing the copy from serial 7.` `vl53l0x 1.0.0: couldn't download it (timed out). Nothing was installed.` |
| `index-too-large` | index | Over 1 MB | `ThingStudio Extras: the index is larger than 1 MB; not used.` |
| `signature-invalid` | index | The `.sig` is unreadable or doesn't verify | `ThingStudio Extras: the index's signature doesn't match (key main); not used.` |
| `unknown-key` | index | `keyId` isn't in this index's keys file | `ThingStudio Extras: signed by key "x", which this App doesn't know; not used.` |
| `serial-older` | index | Serial lower than one accepted | `ThingStudio Extras: the index is older (serial 7) than one already seen (8); not used.` |
| `id-mismatch` | index | `id` isn't the configured one | `The index at <url> says it is "x", not "thingstudio-extras"; not used.` |
| `format-major` | index | `formatVersion` major isn't this App's | `ThingStudio Extras needs a newer ThingStudio (index format 2.0).` |
| `index-invalid` | index | Not JSON, or the top level fails the schema | `ThingStudio Extras: the index isn't valid (serial must be a number); not used.` |
| `entry-invalid` | add-on | The entry fails `#/$defs/package` | `ThingStudio Extras: entry 2 isn't valid (id); skipped.` |
| `duplicate-id` | add-on | Two entries share an id: both | `ThingStudio Extras lists vl53l0x twice; skipped.` |
| `duplicate-version` | add-on | A version listed twice | `vl53l0x lists 1.0.0 twice; skipped.` |
| `unknown-contains` | version | A kind this App doesn't know | `wake-on-lan 1.2.0 contains "firmware", which this App can't install.` |
| `unknown-spec` | version | A `requires` spec this App doesn't know | `wake-on-lan 1.2.0 needs "sound-format", which this App doesn't have.` |
| `spec-too-new` | version | A required spec too new, or another major | `vl53l0x 1.1.0 needs node-descriptor 2.1; this App has 2.0.` |
| `size-mismatch` | install | Bytes received ≠ `size` | `vl53l0x 1.0.0: the download isn't the size the index says. Nothing was installed.` |
| `hash-mismatch` | install | sha256 differs | `vl53l0x 1.0.0: the download doesn't match the index. Nothing was installed.` |
| `too-many-entries`, `unpacked-too-large`, `ratio` | install | §7.2 | `vl53l0x 1.0.0: the zip unpacks past 50 MB. Nothing was installed.` |
| `layout`, `path-outside`, `path-absolute`, `path-invalid`, `not-regular`, `encrypted`, `duplicate-name`, `junk-entry` | install | §5.2, §7.3; `layout` also for a zip that can't be read | `vl53l0x 1.0.0: the zip has a symlink (examples/link.flow.json). Nothing was installed.` |
| `contains-mismatch` | install | §5.1 | `vl53l0x 1.0.0: the zip has presets/, which contains doesn't declare. Nothing was installed.` |
| `has-code-mismatch` | install | §5.3 | `vl53l0x 1.0.0 says it has no code but carries vl53l0x.node.py. Nothing was installed.` |
| `no-manifest`, `manifest-invalid`, `manifest-mismatch` | install | §6 | `vl53l0x 1.0.0: package.json says version 1.0.1. Nothing was installed.` |
| `write-failed` | install, remove | The disk refused: full, no permission, a file in use | `vl53l0x 1.0.0: couldn't write it to disk (No space left on device). Nothing was installed.` |

The code is for logs and tests; users read the message.

## 9. Open lists and unknown fields (*decided*)

Two channels:

- **Must-understand: `contains` and `requires`.** These are the only places a new value can mean "you can't
  handle this", so an unknown kind or spec makes that version unusable (`unknown-contains`, `unknown-spec`). An older
  version without it is still offered, as §4.3 says, and the rest of the index still lists and installs.
- **May-ignore: every other field.** An unknown field at the top of the index, in a package entry, in a version
  entry or in `package.json` is ignored. A later minor can then add optional things (an icon, tags, release notes)
  without old Apps refusing the index.

What keeps the second safe: **a new field may never loosen a check, or change what an existing field means.**
Anything an older App must not miss goes through `requires` or `contains`, or is a major version. The schemas
therefore allow additional properties at every level.

`formatVersion` follows §4.2's rule for this spec: `package-index` in `versions.json`. Another major refuses the
whole index (`format-major`); a higher minor is read as this one, its unknown fields ignored.

## 10. Worked example

The Extras index at serial 7 lists two add-ons. This is `vectors/index/good/index.json`, byte for byte (the test
checks it); `wake-on-lan`'s hash is a stand-in.

<!-- vector: vectors/index/good/index.json -->
```json
{
  "formatVersion": "1.0",
  "id": "thingstudio-extras",
  "name": "ThingStudio Extras",
  "serial": 7,
  "packages": [
    {
      "id": "vl53l0x",
      "name": "VL53L0X distance sensor",
      "summary": "A node that reads distance in millimetres from a VL53L0X time-of-flight sensor over I2C.",
      "docs": "https://github.com/mkarliner/ThingStudioExtras/tree/main/vl53l0x",
      "versions": [
        {
          "version": "1.0.0",
          "requires": {
            "node-descriptor": "2.0",
            "node-compile-context": "1.0",
            "library-format": "1.0",
            "runtime-api": "1.0",
            "flow-file": "1.0"
          },
          "contains": [
            "custom-nodes",
            "examples"
          ],
          "hasCode": true,
          "url": "https://github.com/mkarliner/ThingStudioExtras/releases/download/vl53l0x-1.0.0/vl53l0x-1.0.0.zip",
          "sha256": "1d4a752e3c996652aaa173a478b52462bf62cb9148efce2a73476193332fc5c6",
          "size": 2040
        }
      ]
    },
    {
      "id": "wake-on-lan",
      "name": "Wake-on-LAN",
      "summary": "A node that sends a Wake-on-LAN magic packet to wake a computer on the board's network.",
      "docs": "https://github.com/mkarliner/ThingStudioExtras/tree/main/wake-on-lan",
      "versions": [
        {
          "version": "1.2.0",
          "requires": {
            "node-descriptor": "2.0",
            "runtime-api": "1.0",
            "flow-file": "1.0"
          },
          "contains": [
            "custom-nodes",
            "examples"
          ],
          "hasCode": true,
          "url": "https://github.com/mkarliner/ThingStudioExtras/releases/download/wake-on-lan-1.2.0/wake-on-lan-1.2.0.zip",
          "sha256": "68881e86602b9b01fb4bf607f4eb6105183f2546e6b6a50e7a6e850a55e2472a",
          "size": 9113
        }
      ]
    }
  ]
}
```

Its `index.json.sig`, signed with the vectors' **test** key `main` (the real Extras keys aren't made yet):

<!-- vector: vectors/index/good/index.json.sig -->
```json
{
  "keyId": "main",
  "signature": "4uFMAQciAWBhLcNIMySst5RLE0Q4i3dWrMrB3hsPShRZlWjiIHGXu0M/1GOkQhhsOYivO/X0hioFPnabJ6SOCA=="
}
```

An App with `versions.json` as in §4.2 and no saved copy: the signature verifies against
`package-index/keys/thingstudio-extras.json`, serial 7 is accepted and saved, both entries are valid, and both
add-ons offer their one version.

The user installs vl53l0x. The App downloads 2,040 bytes, checks the size and the sha256, and finds this in the
zip (contents shortened in the vector; the real set's files are larger):

```
vl53l0x/package.json
vl53l0x/README.md
vl53l0x/custom-nodes/vl53l0x/vl53l0x.node.json
vl53l0x/custom-nodes/vl53l0x/vl53l0x.node.py
vl53l0x/custom-nodes/vl53l0x/vl53l0x.compile.py
vl53l0x/custom-nodes/vl53l0x/lib/vl53l0x.py
vl53l0x/custom-nodes/vl53l0x/README.md
vl53l0x/custom-nodes/vl53l0x/LICENSE-vl53l0x-arduino.txt
vl53l0x/examples/distance-debug.flow.json
```

One top-level folder, named the package id. The folders are `custom-nodes/` and `examples/`, exactly `contains`.
The top also holds `package.json` and `README.md`, both allowed. There is code (`.node.py`, `.compile.py`, `lib/`),
matching `hasCode: true`, so the dialog showed the code warning before Install. `package.json`:

<!-- vector: packages.json good vl53l0x/package.json -->
```json
{
  "formatVersion": "1.0",
  "id": "vl53l0x",
  "name": "VL53L0X distance sensor",
  "summary": "A node that reads distance in millimetres from a VL53L0X time-of-flight sensor over I2C.",
  "docs": "https://github.com/mkarliner/ThingStudioExtras/tree/main/vl53l0x",
  "version": "1.0.0",
  "requires": {
    "node-descriptor": "2.0",
    "node-compile-context": "1.0",
    "library-format": "1.0",
    "runtime-api": "1.0",
    "flow-file": "1.0"
  },
  "contains": [
    "custom-nodes",
    "examples"
  ],
  "hasCode": true
}
```

It matches the entry on `id`, `version`, `contains` and `requires`. The folder is renamed into place as
`~/.thingstudio/packages/thingstudio-extras/vl53l0x/`; custom nodes reload. `custom-nodes/` there joins the
custom-node folders after the user's own, so the bundle `vl53l0x` loads with its library, and
`distance-debug.flow.json` appears under File → Examples → VL53L0X distance sensor. Had the user already had a
`custom-nodes/vl53l0x.node.json` of their own, theirs would load, the console would say so, and the Extras bundle
would be skipped whole (§12).

## 11. Conformance

`vectors/README.md` describes the cases; `vectors/make_vectors.py` writes them, with real signatures by test keys.

- **Schema**, now: `editor/test/package-index-schema.test.ts` checks every vector's JSON against the schemas,
  `../versions.json`'s shape, and that §10 is the `good` vectors exactly.
- **Behaviour**, now: `backend/test/test_package_conformance.py` runs every case (index:
  signature, keys, serial, id, format, entries, versions offered; zip: every check of §7 and its reason code),
  building each zip from its description as `vectors/README.md` says. The installer is written against this spec
  and that test, not against the firmware catalogue's code, though it shares that code for the signature.

## 12. Precedence and loading (*decided*)

When two sources offer the same item: **the user's own file, then an Extras package, then the built-in, then a
package from any other index.** The configured index list is ordered, Extras first, with the built-ins placed after
Extras. Every replacement is reported in the console, and the Board menu and palette show where each item came
from:

```
[add-ons] board cyd from Extras 1.2.0 replaces the built-in
[add-ons] your boards/cyd.json replaces cyd from Extras 1.2.0
```

The second line matters most: a user's own copy keeps winning after Extras fixes the item, so the console is what
tells them theirs may now be the stale one. An item from an index after the built-ins that clashes with anything
earlier is refused, with a line naming both: a later index can't replace Extras or a built-in.

What "the same item" means, by kind:

| Kind | Same item | Rule |
|---|---|---|
| Boards, processors | same id (file name) | the order above, whole file, no merging |
| Custom nodes | same package name or `type` | the order above, by folder: the user's `custom-nodes/`, then each package's in index order; `node-descriptor` §3's rules otherwise unchanged, so a clash skips a package's bundle **whole**, with the reason. `thingstudio/` types are core's alone: no package can replace a built-in node, so moving a node to Extras means removing it from core in the same release. |
| Libraries | same module name | **no override at all**, unchanged from `library-format` §4: a package's libraries are user sources, so a clash with a built-in library, a firmware module or a library in another user source refuses both, and skips the bundle, both named. Extras can't fix a built-in library, only move one out of core. |
| Presets | same `<node type>/<name>.json` | the order above, per file |
| Examples | — | never clash: each add-on's examples are a group of their own under File → Examples |

**Built-in boards and processors load from the install**, never from the user's folder. Until 2026-12-21 they were
written into the user's `boards/` and `processors/` at every start, overwriting same-name files, so that folder couldn't
hold an override. The first start since then does a one-off migration: files in `boards/` and `processors/` named like
a built-in are the old copies, not the user's (in-place edits never survived a start), and are removed so they don't
override every later fix. `.builtin-definitions-moved` in the ThingStudio folder records that it has run, and is written
before anything is removed, so an override the user makes later is never taken for a copy.

## 13. Notes and open ends

- **`runtime-api` version.** `requires` uses `runtime-api/api.json`'s `version` (1), the surface generated and user
  code call, not the runtime's `runtimeVersion` (16.0.0 today). The runtime's major moves with every codegen-visible
  change, which would make every add-on look incompatible after each one; and the board's runtime is checked at
  deploy by the existing gate anyway. For review.
- **Presets have no spec**, so the `presets` kind requires nothing. If preset files get a spec, it gets a line in
  `versions.json` and the release script starts requiring it.
- **Not in v1**: a settings screen for adding index URLs, recording a maker's key on first use, dependencies
  between packages, firmware images in an index, ThingStudio Web (scoping, "Left open").
- **Signing tool**: `../../tools/catalogue_sign.py` signs any file with `--file` and `--keys` (2026-12-18), as the
  user guide's *Publishing add-ons* describes for publishers.
