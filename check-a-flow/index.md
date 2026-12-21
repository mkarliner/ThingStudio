# Check a flow without the editor

`thingstudio-compile` compiles and checks a flow file from the command line, with the same errors the editor gives.
Use it in a script, in CI, or to let an AI assistant check a flow it has written.

It needs a copy of ThingStudio built from source: the packages and the installer script don't include it yet. See
[From source](https://docs.thingstudio.net/installation-details/#from-source) for getting the repository and building it.

## Build it

From the `editor/` folder of that copy:

```text
npm ci --ignore-scripts
npm run build:cli
```

This writes `dist-cli/thingstudio-compile.mjs`, one script that needs only Node 22 or later.

## Use it

```text
node dist-cli/thingstudio-compile.mjs my-flow.flow.json
```

A good flow prints one line:

```text
OK  my-flow.flow.json: 25 nodes, 21 wires, 4 configs, 38980 bytes of MicroPython, 0 warnings
```

A bad one lists every problem it found:

```text
FAIL  my-flow.flow.json: 2 errors
  error: wire from node t1 output 4 to node g1 input 1: node t1 has no output 4 (it has 1)
  error: node x1: unknown node type "thingstudio/teleporter"
```

The exit code is 0 for a valid flow, 1 for a flow with errors, and 2 for a bad command or a file it can't read.

## Options

`--help` lists every option.

- `--board board:freenove-s3-4in` checks pins against that board. `--list-boards` shows the choices. Without a
  board, pins are checked against the widest range and a warning says so.
- `--board-info board:freenove-s3-4in` prints that board's labelled pins (the LED, the display, the I2C pins), the
  GPIOs that exist, and the ones to avoid or that are reserved, as JSON.
- `--out flow.py` writes the generated MicroPython.
- `--json` prints the result as JSON: `ok`, `errors`, `warnings`, `notes`, `stats` and the `source`.
- `--strict` makes warnings fail the check.
- `--layout` also checks the layout: wires run left to right, nodes are close but don't overlap, and the flow starts
  on screen. Problems come back as `layout:` warnings (so `--strict` fails on them). The rules are in
  [Layout](https://docs.thingstudio.net/ai-authoring/#layout).
- `--relayout` rewrites each file's node positions to follow those rules, then checks it. It changes positions only,
  and it overwrites the file.
- `--describe timer` prints a node's type, ports and properties with their defaults. `--describe-all` prints every
  node and config node (add `--json` for JSON). The same list is on the [node catalog](https://docs.thingstudio.net/nodes-catalog/) page,
  generated from the code.
- `--spec-versions` prints the interface spec versions this build implements, the ones an add-on's `requires` is
  checked against (see [requires](https://docs.thingstudio.net/publishing-add-ons/#requires)). Add `--json` for JSON.
- `--custom-nodes ~/my-nodes` loads custom node packages from that folder only. Without it, the check loads
  `~/.thingstudio/custom-nodes/` and the installed add-ons, as the editor does. `--no-custom-nodes` loads none.
- `--no-syntax` skips the MicroPython syntax check. `--arch` sets its `-march`; the default is the `--board`'s
  processor (`rv32imc` for an ESP32-C3 or C5), or `xtensawin` without a board.

## What it checks

- The file is a flow file, and every node type exists.
- Every wire joins real ports, and is one the editor would accept. The editor drops a wire it refuses when it opens the file.
- A property the file leaves out gets the editor's default, as when you open the file in the editor.
- The flow compiles: pins, properties, GUI layouts, nodes with nothing wired to them.
- Custom node packages load as they do in the editor. A package that doesn't load is named with its file and the
  reason, and its nodes' wires and properties are checked like a built-in node's.
- The generated code is valid MicroPython. This uses the same `mpy-cross` the editor deploys with, and catches a
  typo in a function node's code before you deploy.

## What it doesn't check

- **WiFi and MQTT credentials.** The secrets are in the backend, so the check uses stand-in values and says so in a
  note. A missing credential shows up when you open the flow in the editor.
- **What a custom node's Python does.** It is checked for syntax, not run. Test its body on its own with sample
  messages.
- **A real board.** It can't tell you the display is wired right, or that the memory is enough. Deploy does that;
  [Command line](https://docs.thingstudio.net/command-line/#deploy-and-run-a-flow-without-the-editor) can deploy and run a flow without the
  editor.
