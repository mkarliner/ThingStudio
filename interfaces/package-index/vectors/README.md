# Package-index conformance vectors

The executable half of `../SPEC.md`; the prose is the contract. All of this folder is written by
`make_vectors.py` (run it after changing a case; it is deterministic), so every signature is a real Ed25519
signature over the exact bytes beside it.

Two kinds of check use these files:

- **Schema** (`editor/test/package-index-schema.test.ts`, runs now): each `index.json`'s top level against
  `../index.schema.json`, each of its package entries on its own against `#/$defs/package`, each zip case's
  `package.json` against `../package.schema.json`, and SPEC.md's worked example against the `good` vectors.
- **Behaviour** (the installer's conformance test, `backend/test/test_package_conformance.py`): signatures, keys,
  serials, versions offered, every zip check and every refusal reason. Most cases below are schema-valid on
  purpose: their refusal is the installer's, not the schema's.

## Test keys

`test-keys.json` holds the public half of two **test keys**, `main` and `spare`, in the shape of an App's
`package-index/keys/<index id>.json`. `make_vectors.py` derives their private halves (and a third, `stranger`,
that the keys file doesn't list) from seeds written in the script, so they sign nothing real. Never ship them.

## Index cases: `index/<case>/`

Each folder holds `index.json`, `index.json.sig` and `case.json`:

```json
{
  "name": "older-serial",
  "about": "Serial 7, but this App has already accepted serial 8.",
  "setup": { "configuredId": "thingstudio-extras", "keys": "test", "savedSerial": 8, "appSpecs": {}, "signedBy": "main" },
  "expect": { "index": { "outcome": "refused", "reason": "serial-older" } }
}
```

- **`setup.configuredId`**: the id the App has this index's URL configured under.
- **`setup.keys`**: `"test"`, the keys file is `test-keys.json`; `"none"`, no keys file is shipped for this index.
- **`setup.savedSerial`**: the serial of the copy the App accepted before, or `null` for none.
- **`setup.appSpecs`**: overrides of `../../versions.json` for this case; otherwise the App is
  `versions.json` as it stands. A case that needs the App to be older than some version sets it, so raising a
  spec's version doesn't break the case.
- **`setup.signedBy`**: informative; `tampered` means signed by `main`, then one byte changed.
- **`expect.index`**: `accepted`, or `refused` with a reason from SPEC.md §8. `schema` is given only where the top
  level is meant to fail the schema.
- **`expect.entries`**: by package id, or `#n` (position, from 1) for an entry without a usable id. `schema` is
  the entry's own verdict; `outcome` is `listed` or `refused` (with `reason`); `installable: false` with a reason
  for a listed add-on that this App can't install; `offered` for the version it would install.

| Case | What it is | Expected |
|---|---|---|
| `bad-signature` | index.json was changed after signing (one byte of the name). | index refused (`signature-invalid`) |
| `duplicate-package-id` | Two entries with the id vl53l0x: both refused, by name; wake-on-lan still listed. | index accepted; vl53l0x refused (`duplicate-id`) |
| `duplicate-version` | vl53l0x lists 1.0.0 twice: that add-on is refused. | index accepted; vl53l0x refused (`duplicate-version`) |
| `entry-bad-id` | An entry whose id has capitals fails the entry schema: refused (named by position), the rest listed. | index accepted; #2 refused (`entry-invalid`) |
| `entry-not-https` | A zip URL over plain http fails the entry schema. | index accepted; wake-on-lan refused (`entry-invalid`) |
| `entry-prerelease-version` | version 1.2.0-rc1: suffixes aren't allowed in an index. | index accepted; wake-on-lan refused (`entry-invalid`) |
| `entry-too-large` | A zip declared over 10 MB fails the entry schema, so it is refused before any download. | index accepted; wake-on-lan refused (`entry-invalid`) |
| `equal-serial` | The same serial as the saved copy is accepted (the firmware catalogue's rule). | index accepted |
| `format-major` | formatVersion 2.0: this App implements package-index 1.x. | index refused (`format-major`) |
| `format-minor-unknown-fields` | formatVersion 1.1 with fields this App doesn't know, at every level: all ignored. | index accepted |
| `good` | The worked example of SPEC.md §10: two packages, signed by main. | index accepted |
| `good-spare-key` | Signed by the spare key, which the keys file also lists. | index accepted |
| `id-mismatch` | Fetched from the URL configured for thingstudio-extras, but the index says another id. | index refused (`id-mismatch`) |
| `index-invalid` | serial is a string: the top level fails the schema, so the whole index is refused. | index refused (`index-invalid`) |
| `no-keys` | No keys shipped for this index: the App doesn't fetch it and says Add-ons aren't available yet. | index refused (`no-keys`) |
| `older-serial` | Serial 7, but this App has already accepted serial 8. | index refused (`serial-older`) |
| `older-version-for-older-app` | Two versions listed; this App has node-descriptor 2.0, so it offers 1.0.0, not 1.1.0. | index accepted; vl53l0x offers 1.0.0 |
| `spec-major-different` | vl53l0x needs runtime-api 2.0; this App has 1.0. | index accepted; vl53l0x listed, not installable (`spec-too-new`) |
| `spec-minor-newer` | vl53l0x needs node-descriptor 2.1; this App has 2.0. Listed greyed with the reason, not installable. | index accepted; vl53l0x listed, not installable (`spec-too-new`) |
| `unknown-contains` | wake-on-lan declares a content kind this App doesn't know: listed greyed with the reason, not installable. | index accepted; wake-on-lan listed, not installable (`unknown-contains`) |
| `unknown-in-newer-version` | vl53l0x 1.1.0 has a kind and 1.2.0 a spec this App doesn't know: it offers 1.0.0. | index accepted; vl53l0x offers 1.0.0 |
| `unknown-key` | Signed by a key id this App's keys file for the index does not list. | index refused (`unknown-key`) |
| `unknown-spec` | requires names a spec this App has never heard of: listed greyed with the reason, not installable. | index accepted; wake-on-lan listed, not installable (`unknown-spec`) |

## Zip cases: `packages.json`

Each case is one add-on to install from an index that is otherwise `index/good/`: `package` is its index entry
without `sha256` and `size`, which are the built zip's own unless `override` gives them; `zip` lists the archive's
entries; `expect` is `installed` with the files that end up in `packages/thingstudio-extras/<id>/`, or `refused`
with a reason from SPEC.md §8. `manifestSchema: "invalid"` marks the one case whose `package.json` is meant to fail
its schema.

**Building a zip from `zip`**, in list order, every entry dated 1980-01-01 00:00:00:

| Entry field | Means |
|---|---|
| `name` | The entry's name, exactly as given (including any `..`, `/`, `\` or drive letter). |
| `text` | A file with this UTF-8 content, stored (no compression). |
| `json` | A file whose content is this value as JSON with two-space indent and a final newline, stored. |
| `zeros` | A file of this many zero bytes, deflated (zlib level 6). |
| `lines` | A file of this many lines, line *i* (from 0) being *i* as eight digits, 40 spaces and `\n`; deflated (level 6). About 19:1. |
| `symlink` | A symlink to this target (Unix mode `0o120777` in the external attributes). |
| `encrypted` | With `text`: the general-purpose flag's encryption bit is set (the content is not really encrypted). |
| `repeat` | With `{n}` in `name`: this many entries, `n` from 1. |

The `good` case built this way is 2,040 bytes with sha256
`1d4a752e3c996652aaa173a478b52462bf62cb9148efce2a73476193332fc5c6`, the values in `index/good/index.json`.

| Case | What it is | Expected |
|---|---|---|
| `good` | The vl53l0x zip of the worked example: installs these files under packages/thingstudio-extras/vl53l0x/. | installed |
| `has-code-true-but-none` | hasCode true with no code inside: allowed (it only over-warns). | installed |
| `size-mismatch` | The download is not the size the index declares. | refused (`size-mismatch`) |
| `hash-mismatch` | Right size, wrong sha256. | refused (`hash-mismatch`) |
| `dotdot-path` | An entry climbs out of the package folder. | refused (`path-outside`) |
| `absolute-path` | An entry with an absolute path. | refused (`path-absolute`) |
| `backslash-path` | A Windows separator in an entry name. | refused (`path-invalid`) |
| `drive-letter` | A drive letter in an entry name. | refused (`path-invalid`) |
| `symlink` | A symlink entry, even one pointing inside the folder. | refused (`not-regular`) |
| `encrypted-entry` | An entry with the zip encryption flag set. | refused (`encrypted`) |
| `two-top-level-folders` | A second folder beside the package's. | refused (`layout`) |
| `wrong-folder-name` | The one top-level folder isn't named after the package id. | refused (`layout`) |
| `duplicate-entry` | The same name twice. | refused (`duplicate-name`) |
| `case-only-duplicate` | Two names differing only in case collide on macOS. | refused (`duplicate-name`) |
| `macos-junk` | A .DS_Store entry (a zip made in Finder; __MACOSX/ is refused the same way). | refused (`junk-entry`) |
| `pycache` | A __pycache__ folder. | refused (`junk-entry`) |
| `too-many-entries` | 2,001 entries. | refused (`too-many-entries`) |
| `unpacked-too-large` | About 3 MB that unpacks to 54 MB: eleven entries of 4.9 MB, each about 19:1, so only the total trips. | refused (`unpacked-too-large`) |
| `ratio` | One entry that expands more than 100:1. | refused (`ratio`) |
| `has-code-false-but-code` | hasCode false, but a .node.py is inside: refused, whatever folder it is in. | refused (`has-code-mismatch`) |
| `has-code-false-but-mpy` | hasCode false on a boards-only package hiding an .mpy file. | refused (`has-code-mismatch`) |
| `undeclared-folder` | A presets/ folder that contains doesn't declare. | refused (`contains-mismatch`) |
| `declared-folder-missing` | contains says examples, but there is no examples/ folder. | refused (`contains-mismatch`) |
| `unexpected-top-level-file` | A file at the top that isn't one of the allowed few. | refused (`layout`) |
| `no-manifest` | No package.json. | refused (`no-manifest`) |
| `manifest-version-differs` | package.json says 1.0.1; the index entry says 1.0.0. | refused (`manifest-mismatch`) |
| `manifest-requires-differs` | package.json's requires differs from the index entry's. | refused (`manifest-mismatch`) |
| `manifest-display-differs` | Only the summary differs: allowed, the index wins in the dialog. | installed |
| `manifest-invalid` | package.json fails its schema (hasCode is a string). | refused (`manifest-invalid`) |

