# Publishing add-ons

How to build an add-on index: a zip for each add-on, an `index.json` that lists them, and the signature ThingStudio
App checks before it trusts the list. An add-on carries boards, processors, custom nodes, libraries, presets or
example flows, in the same formats as your own [ThingStudio folder](https://docs.thingstudio.net/thingstudio-folder/).

ThingStudio App installs add-ons from one index, [ThingStudioExtras](https://github.com/mkarliner/ThingStudioExtras),
and has no setting for another. The format is written down here so that an index can be built to it from the user
guide and a ThingStudio build alone.

<!-- When the user's page lands: "How the App installs, updates and loads add-ons is on [Add-ons](https://docs.thingstudio.net/add-ons/)." -->

## What you publish

An index is three kinds of file, all served over HTTPS:

- **a zip for each version of each add-on**, on any host: the index pins each one by its SHA-256;
- **`index.json`**, the list of add-ons and their versions;
- **`index.json.sig`**, beside it, the signature of `index.json`'s exact bytes.

The App follows redirects, to HTTPS addresses only, when it fetches the index, its signature or a zip. So a
zip can be a GitHub release asset, whose address redirects.

Each index has an **id**, and each add-on a **package id**, unique within its index. Both follow one rule: lowercase
letters, digits and `-`, not starting or ending with `-`, at most 64 characters. For example `wake-on-lan`, never
`Wake_On_LAN`.

## The zip

A zip holds one top-level folder, named the package id. Inside it are `package.json` and one folder for each kind
of content the add-on carries:

| Kind | Folder | Holds | Format |
|---|---|---|---|
| `boards` | `boards/` | `<id>.json` board definitions | [Boards and processors](https://docs.thingstudio.net/boards/) |
| `processors` | `processors/` | `<id>.json` processor definitions | [Boards and processors](https://docs.thingstudio.net/boards/) |
| `custom-nodes` | `custom-nodes/` | node packages and bundles | [Custom nodes](https://docs.thingstudio.net/custom-nodes/), [Bundles](https://docs.thingstudio.net/custom-nodes/#bundles) |
| `libraries` | `libraries/` | Python libraries | [Your own libraries](https://docs.thingstudio.net/custom-nodes/#your-own-libraries) |
| `presets` | `presets/` | `<node type>/<name>.json` | [Presets](https://docs.thingstudio.net/thingstudio-folder/#presets) |
| `examples` | `examples/` | `<name>.flow.json` | flow files |

The folders present must be exactly the kinds the add-on declares in `contains`, no more and no fewer. Besides them,
the top-level folder may hold only `package.json` (required), `README.md`, and files named `LICENSE*`, `NOTICE*` or
`THIRD-PARTY.md`.

The vl53l0x add-on, for example:

```text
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

### What a zip must not contain

The App reads the zip's list of entries before unpacking anything, and refuses the add-on if any entry:

- is outside the one top-level folder;
- has a `..` segment, is an absolute path, or holds a backslash or a drive letter;
- is a symlink, or anything else that isn't a regular file or a folder;
- is encrypted;
- repeats another entry's name, or differs from one only in case;
- is or is inside `__MACOSX/`, `.DS_Store` or `__pycache__/`.

Finder's **Compress** adds `__MACOSX/` entries. Build the zip from the command line instead:

```sh
zip -r -X vl53l0x-1.0.0.zip vl53l0x -x '*.DS_Store' '*__pycache__*'
```

### Limits

The App checks these limits itself, as it downloads and unpacks:

| Limit | Value |
|---|---|
| The zip | 10 MB (10,485,760 bytes) |
| Entries in the zip | 2,000 |
| Unpacked, in total | 50 MB (52,428,800 bytes), counted as written |
| One entry's expansion | 100 times its compressed size |
| `index.json` and `index.json.sig` | 1 MB each |

The App doesn't check what the files say. A board definition that fails its checks, or a node descriptor with a
mistake, is reported when it loads, as your own files are, and the rest of the add-on still loads. Test each kind
the way the page on its format says.

## How the App loads it

Each kind loads as the user's own files of that kind do, after them. When something else has the same item:

| Kind | The same item is | What happens |
|---|---|---|
| Boards, processors | the same file name | The user's file is used, then an Extras add-on's, then the built-in. An add-on from any other index can't replace one. |
| Custom nodes | the same package name or `type` | The one loaded first stays: the user's, then each add-on's by package id. A clash leaves the later bundle out whole. No add-on can replace a built-in node. |
| Libraries | the same module name | Both are refused, and a bundle that carries one is left out whole. |
| Presets | the same node type and file name | The user's file is used, then an Extras add-on's. |
| Examples | never the same | Each add-on's are listed under its `name` in **File → Examples**. |

The console, the Board menu and the node palette name an add-on by its index, package id and version, such as
`Extras vl53l0x 1.0.0`. An example that uses a node type the App doesn't have opens without that node, and the console
names the example and the add-on.

[`thingstudio-compile`](https://docs.thingstudio.net/check-a-flow/) loads the installed add-ons' custom nodes too, so remove an installed copy, or
use `--custom-nodes`, when you test a new version.

## `package.json`

`package.json` says what the add-on is without the index. Four of its fields must equal the index's entry for this
version, or the App refuses the add-on:

| Field | Required | What it is | Must equal the index's |
|---|---|---|---|
| `formatVersion` | yes | `"1.0"`, the index format | — |
| `id` | yes | the package id | `id` |
| `name` | yes | the add-on's name | — |
| `summary` | no | one or two sentences | — |
| `docs` | no | an HTTPS link to read more | — |
| `version` | yes | `X.Y.Z` | `version` |
| `requires` | yes | the specs it needs, below | `requires`, exactly |
| `contains` | yes | its kinds, as in the table above: at least one, each once | `contains`, in any order |
| `hasCode` | yes | `true` if it carries Python | — |

Where `name`, `summary` and `docs` differ, the index's are shown.

A `version` is three whole numbers without leading zeros, compared as numbers: `1.10.0` is newer than `1.9.3`. No
`v` and no suffix such as `-rc1`.

### `hasCode`

`hasCode` is `true` when any file in the add-on, anywhere, ends in `.py` or `.mpy`. The App says so before installing:
the add-on runs Python on the board, and its compile hooks run in the editor. It works `hasCode` out from the zip
for itself: `false` with Python inside refuses the add-on. `true` with none is allowed.

### `requires`

An add-on depends on the formats it carries, not on a ThingStudio release, so `requires` names each format's spec
and the version the add-on needs: `{"node-descriptor": "2.0", "runtime-api": "1.0"}`.

`thingstudio-compile --spec-versions` prints the versions a ThingStudio build implements (add `--json` for JSON).
Run it from the build your add-on is tested against, and copy each version the add-on's kinds need:

```text
$ node dist-cli/thingstudio-compile.mjs --spec-versions
package-index         1.0
node-descriptor       2.0
node-compile-context  1.0
library-format        1.0
board-descriptor      1.0
runtime-api           1.0
flow-file             1.0
```

Which specs each kind needs:

| Kind | Put in `requires` |
|---|---|
| `boards`, `processors` | `board-descriptor` |
| `custom-nodes` | `node-descriptor` and `runtime-api`; `node-compile-context` if any node has a `.compile.py`; `library-format` if any bundle has a `lib/` |
| `libraries` | `library-format` |
| `examples` | `flow-file` |
| `presets` | nothing |

An App can use a version when, for every spec in `requires`, it knows the spec, the first numbers are equal, and
the add-on's second number is no higher than its own. With `node-descriptor` at 2.0, an add-on requiring 2.0 is
usable and one requiring 2.1 or 3.0 isn't: the App lists it, with the reason, and doesn't install it. The same goes
for a version that requires a spec the App doesn't know. `{}` is allowed, for an add-on of presets alone.

`requires` doesn't cover built-in nodes. An example flow that uses a node only a newer ThingStudio has fails to
open with an unknown node type error, naming the example.

## `index.json`

One JSON object, in UTF-8:

| Field | Required | What it is |
|---|---|---|
| `formatVersion` | yes | `"1.0"` |
| `id` | yes | the index id |
| `name` | yes | shown in the App, such as `ThingStudio Extras` |
| `serial` | yes | a whole number from 0, raised by one at every publish |
| `packages` | yes | the add-ons, possibly none |

Each entry of `packages` is one add-on:

| Field | Required | What it is |
|---|---|---|
| `id` | yes | the package id, once per index |
| `name` | yes | shown in the App |
| `summary` | no | one or two sentences |
| `docs` | no | an HTTPS link |
| `versions` | yes | at least one version entry, newest first |

Each version entry is one zip:

| Field | Required | What it is |
|---|---|---|
| `version` | yes | `X.Y.Z`, once per add-on |
| `requires` | yes | as in `package.json` |
| `contains` | yes | as in `package.json` |
| `hasCode` | yes | as in `package.json` |
| `url` | yes | the zip, over HTTPS |
| `sha256` | yes | the zip's SHA-256, 64 lowercase hex digits |
| `size` | yes | the zip's size in bytes, at most 10,485,760 |

```sh
shasum -a 256 vl53l0x-1.0.0.zip
wc -c < vl53l0x-1.0.0.zip
```

The App offers the newest version it can use, and the user may install an older listed one on purpose. A version
you stop listing stays installed where it is, shown as no longer listed.

The App remembers the highest `serial` it has accepted from each index and refuses an index with a lower one. An
equal one is accepted, so raise it at every publish.

A field the App doesn't know is ignored, at every level. A version with a kind in `contains`
or a spec in `requires` that it doesn't know can't be installed. The App offers the newest version it can use, so an
add-on that starts using a new kind should keep its last version without it in the list.

## Signing

`index.json.sig` is a JSON object naming a key and holding the Ed25519 signature of `index.json`'s exact bytes, in
base64:

```json
{
  "keyId": "main",
  "signature": "4uFMAQciAWBhLcNIMySst5RLE0Q4i3dWrMrB3hsPShRZlWjiIHGXu0M/1GOkQhhsOYivO/X0hioFPnabJ6SOCA=="
}
```

Nothing is normalized: sign the file as you publish it, and change no byte afterwards, not even its whitespace.

The public keys are in a keys file, one for each index, in this shape:

```json
{
  "keys": {
    "main": "<base64 of the 32-byte public key>",
    "spare": "<base64 of the 32-byte public key>"
  }
}
```

The App ships the keys file of each index it uses, checks an index only against that index's own keys, and fetches
nothing from an index it has no keys for. Make two keys: `main` to sign with, and `spare`, kept offline and used only
if `main` is lost or leaked.

Sign on your own machine, after the add-ons are tested, with the private keys outside every repository. Never sign
in CI: whoever can change the workflow could sign with the key.

### Signing from source

A copy of ThingStudio [built from source](https://docs.thingstudio.net/installation-details/#from-source) has a tool that makes keys and signs
any file. Name the keys file after the index id. Run these from the repository folder:

```sh
.venv/bin/python tools/catalogue_sign.py keygen main --keys ~/keys/my-index.json
.venv/bin/python tools/catalogue_sign.py keygen spare --keys ~/keys/my-index.json
.venv/bin/python tools/catalogue_sign.py sign --file index.json --keys ~/keys/my-index.json
.venv/bin/python tools/catalogue_sign.py verify --file index.json --keys ~/keys/my-index.json
```

- `keygen` asks for a passphrase, writes the encrypted private key to `~/.thingstudio-signing/my-index-main.pem`, and
  adds the public key to the keys file. Back up the private key and its passphrase. `THINGSTUDIO_SIGNING_DIR` names
  another folder.
- `sign` signs `index.json` as it is and writes `index.json.sig` beside it. It doesn't change the file: raise
  `serial` before signing. `--key-id spare` signs with the spare key.
- `verify` checks that `index.json.sig` signs `index.json` by a key in the keys file.

Any tool that writes the same signature file works.

## Worked example

An index at serial 7 listing two add-ons, signed with a **test key**. The test keys sign nothing real: their private
halves are made from published seeds, so anyone can sign with them. Don't ship them.

`index.json`, where `wake-on-lan`'s `sha256` is a stand-in:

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

Saved with two-space indents and a final newline, those bytes give the `index.json.sig` shown under
[Signing](#signing), by the test key `main`. The test keys file:

```json
{
  "keys": {
    "main": "YQxtNQaBFS2yvVjA7BlNC1kMJ7ZeuB9pmxAur1Q7Aow=",
    "spare": "mujvHDBdgiHGuseIfcESrX6gIW/QJr1fA4Y/2Ykt/EQ="
  }
}
```

Each test private key is the SHA-256 of `thingstudio package-index TEST KEY main` (or `spare`), used as an Ed25519
seed. To check your own signing tool, sign the file above with that seed and compare the signature.

vl53l0x's `package.json`, inside its zip as the tree under [The zip](#the-zip) shows:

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

It matches its index entry on `id`, `version`, `requires` and `contains`. Its folders are `custom-nodes/` and
`examples/`, exactly `contains`. It carries `.node.py`, `.compile.py` and `lib/` code, so `hasCode` is `true`. Its
`requires` follows the kinds table: a bundle with a compile hook and a `lib/`, and an example flow.
