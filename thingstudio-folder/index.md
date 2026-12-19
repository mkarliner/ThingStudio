# The ThingStudio folder

ThingStudio keeps its own files in one folder on your computer:

- macOS and Linux: `~/.thingstudio`
- Windows: `%USERPROFILE%\.thingstudio`

ThingStudio creates the folder the first time it starts. Your flows are not kept here. They are saved wherever you
choose (see [Flow lifecycle](https://docs.thingstudio.net/flow-lifecycle/#save-and-open)).

## What's in it

| Folder | Holds | Edit by hand? |
|---|---|---|
| `credentials/` | WiFi and MQTT broker logins and link secrets, saved by name | No, use the editor (but see below to delete one) |
| `presets/` | Saved node settings, one folder per node type | Yes |
| `custom-nodes/` | Your own node types | Yes |
| `libraries/` | Your own Python libraries | Yes |
| `boards/` | Board definitions | Yes |
| `processors/` | Processor definitions | Yes |

Every file is plain JSON, except the Python files of custom nodes and libraries. The editor reads these folders through the
ThingStudio backend, so they aren't available when the editor talks to the board directly over USB.

## Credentials

A WiFi, MQTT broker or link config node holds only the name of a credential. The SSID, password, broker address,
login and link secret are stored in `credentials/wifi/<name>.json`, `credentials/mqtt-broker/<name>.json` or
`credentials/link/<name>.json`. This keeps secrets out of flow files you share or commit. Create and edit credentials
from the config node (see [Config nodes](https://docs.thingstudio.net/working-in-the-editor/#config-nodes)).

The editor can't delete a saved credential yet. To delete one, delete its file: for example
`~/.thingstudio/credentials/link/<name>.json`. A config node that still names it then reports it missing, so pick
another.

The files are not encrypted. Anyone who can read your home folder can read them. Don't commit this folder or copy it
to shared storage.

## Presets

A preset is a named set of property values for one node type, such as the pins and size of a display panel. You save
and load presets from a node's property panel (see [Presets](https://docs.thingstudio.net/working-in-the-editor/#presets)). Each one is a file at
`presets/<node type>/<name>.json`. A file that isn't valid JSON appears in the list disabled, with the file named.

## Custom nodes

A custom node is two files with the same base name: `<name>.node.json` and `<name>.node.py`. The first time
ThingStudio starts, it puts two examples here. Deleted examples don't come back. See
[Custom nodes](https://docs.thingstudio.net/custom-nodes/).

A folder inside `custom-nodes/` is a bundle: nodes that belong together, with the libraries they share in its `lib/`
(see [Bundles](https://docs.thingstudio.net/custom-nodes/#bundles)).

## Libraries

`libraries/` holds Python modules of your own that your nodes and function nodes import. ThingStudio sends each one
to the board when a flow needs it (see [Your own libraries](https://docs.thingstudio.net/custom-nodes/#your-own-libraries)).

## Boards and processors

At every start, ThingStudio writes the built-in definitions into `boards/` and `processors/`, replacing files of the
same name. An upgrade's changes therefore arrive on the next start.

- To keep your own version of a built-in, save it under a different name (for example `my-cyd.json`). It is then a
  board or processor of its own, and is never overwritten.
- Editing a built-in file in place works until the next start, when the built-in replaces it.

See [Boards and processors](https://docs.thingstudio.net/boards/).

## Using a different folder

Start ThingStudio with `--data-dir`:

```sh
thingstudio --data-dir ~/projects/greenhouse/thingstudio-data
```

This keeps separate sets of credentials, presets and custom nodes, for example one per project.
