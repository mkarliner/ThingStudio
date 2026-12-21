# The ThingStudio folder

ThingStudio keeps its own files in one folder on your computer:

- macOS and Linux: `~/.thingstudio`
- Windows: `%USERPROFILE%\.thingstudio`

ThingStudio creates the folder the first time it starts. Your flows are not kept here. They are saved wherever you
choose (see [Flow lifecycle](https://docs.thingstudio.net/flow-lifecycle/#save-and-open)).

## What's in it

| Folder | Holds | Edit by hand? |
|---|---|---|
| `credentials/` | WiFi and MQTT broker logins, saved by name | No, use the editor (but see below to delete one) |
| `presets/` | Saved node settings, one folder per node type | Yes |
| `custom-nodes/` | Your own node types | Yes |
| `libraries/` | Your own Python libraries | Yes |
| `boards/` | Your own board definitions | Yes |
| `processors/` | Your own processor definitions | Yes |
| `packages/` | Installed add-ons | No |

Every file is plain JSON, except the Python files of custom nodes and libraries. The editor reads these folders through the
ThingStudio backend, so they aren't available when the editor talks to the board directly over USB.

## Credentials

A WiFi or MQTT broker config node holds only the name of a credential. The SSID, password, broker address and
login are stored in `credentials/wifi/<name>.json` or `credentials/mqtt-broker/<name>.json`. This keeps secrets out of flow files you share or commit. Create and edit credentials
from the config node (see [Config nodes](https://docs.thingstudio.net/working-in-the-editor/#config-nodes)).

The editor can't delete a saved credential yet. To delete one, delete its file: for example
`~/.thingstudio/credentials/wifi/<name>.json`. A config node that still names it then reports it missing, so pick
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

`boards/` and `processors/` hold only your own definitions. The built-in ones load from ThingStudio itself. A file of
yours with a built-in's name, such as `cyd.json`, replaces it. A file with any other name is a board or processor of its
own. See [Your definition files](https://docs.thingstudio.net/boards/#your-definition-files).

Earlier versions wrote the built-in files into these folders. The first start of this version removes those copies:
every file with a built-in's name. The file `.builtin-definitions-moved` records that it has been done.

## Add-ons

`packages/` holds each installed [add-on](https://docs.thingstudio.net/add-ons/) in a folder of its own. Install and remove them with
**Tools → Add-ons…**. Its nodes, libraries, boards and presets load after your
own files, so yours are used when both have the same one, and the console says so. Libraries are the exception: two with
the same name are both refused (see [Your own libraries](https://docs.thingstudio.net/custom-nodes/#your-own-libraries)). An add-on's example flows
are under **File → Examples**.

To change something from an add-on, copy the file into your own folder and edit the copy.

## Using a different folder

Start ThingStudio with `--data-dir`:

```sh
thingstudio --data-dir ~/projects/greenhouse/thingstudio-data
```

This keeps separate sets of credentials, presets and custom nodes, for example one per project.
