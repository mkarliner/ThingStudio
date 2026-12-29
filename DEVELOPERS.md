# Developing ThingStudio

Start here if you're changing ThingStudio, whether you're a person or an AI agent. Find your task in the table, read
what it names, then look at the code. The rules are in [`AGENTS.md`](AGENTS.md); how to build, test and propose a
change is in [`CONTRIBUTING.md`](CONTRIBUTING.md).

This page only says where things are. If something moves, change it here.

## Which repository

| Repository | What's in it |
|---|---|
| [ThingStudio](https://github.com/mkarliner/ThingStudio) (this one) | the editor, compiler, backend, device runtime, firmware builds and user guide |
| [ThingStudioExtras](https://github.com/mkarliner/ThingStudioExtras) | add-ons: custom nodes for particular sensors and devices. Its [`DEVELOPERS.md`](https://github.com/mkarliner/ThingStudioExtras/blob/main/DEVELOPERS.md) is the way in |

## What to read

| To do this | Read first |
|---|---|
| Find out how something works, or how to use it | the user guide: [`docs/user-guide/`](docs/user-guide/index.md) |
| Make a new node | [Writing a custom node](docs/user-guide/custom-nodes.md) and [Node conventions](docs/user-guide/node-conventions.md), then the nearest worked example in the table below. New nodes are custom nodes |
| Test a custom node | [Testing custom nodes](docs/user-guide/testing-custom-nodes.md), [Check a flow without the editor](docs/user-guide/check-a-flow.md) |
| Write a flow | [Writing flows with an AI assistant](docs/user-guide/ai-authoring.md) |
| Add a board or a processor | [Boards](docs/user-guide/boards.md), [board descriptor spec](interfaces/board-descriptor/SPEC.md) |
| Fix a built-in node | its page in [`docs/user-guide/nodes/`](docs/user-guide/nodes/index.md), then [`docs/node-conventions.md`](docs/node-conventions.md) |
| Change the editor or compiler | [`editor/AGENTS.md`](editor/AGENTS.md) |
| Change the backend | [`backend/AGENTS.md`](backend/AGENTS.md) |
| Change what runs on the board | [`device-runtime/AGENTS.md`](device-runtime/AGENTS.md) |
| Change anything two parts of the system share | the spec, listed in [`interfaces/README.md`](interfaces/README.md) |
| Build or release firmware | [`firmware/README.md`](firmware/README.md) |
| Write user documentation | [the style guide](docs/working-notes/docs-style-guide.md) |
| Propose a change to the architecture | [the design doc](docs/thingstudio-design-doc.md) |

Before any change, check the table at the top of [`docs/security-policy.md`](docs/security-policy.md).

## Worked examples of custom nodes

Each explains how it was built, using only the user guide.

| Your node | Example |
|---|---|
| Your first one, or one that uses the network | [wake-on-lan](https://github.com/mkarliner/ThingStudioExtras/blob/main/wake-on-lan/docs/how-it-works.md) |
| Reads an I2C sensor, or ports a driver | [vl53l0x](https://github.com/mkarliner/ThingStudioExtras/blob/main/vl53l0x/docs/how-it-works.md) |
| Needs special firmware | [esp32-cam](https://github.com/mkarliner/ThingStudioExtras/blob/main/esp32-cam/docs/how-it-works.md) |

## What not to start from

- **`docs/working-notes/`** is planning and history. Some of it is out of date. Read it when you're asked why something
  is the way it is, or to find open work.
- **A built-in node's code** isn't a model for a new node. Built-in nodes are made a different way.

## If the documentation doesn't say

That's a bug in the documentation. Raise an issue in the repository that should have said it.
