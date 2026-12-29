# Contributing to ThingStudio

Bug reports, board reports, docs fixes and ideas are all welcome, as issues. This page says how to build
ThingStudio, how to run the tests, and how a change gets in.

## Build from source

You need Python 3.11 or later, Node.js 22.12 or later, `make` and `git`. In the repository folder:

```sh
make
thingstudio-backend
```

`make` builds the editor and the user guide, installs the backend into `.venv`, and puts `thingstudio-backend` on
your `PATH`. It rebuilds only what changed, and says what's missing if a tool is too old. The header of the
`Makefile` lists the other targets.

To work on the editor with hot reload, start the backend, then run `npm run dev` in `editor/`.

## Run the tests

```sh
make test
```

This runs the editor typecheck and tests, the backend tests and the wire-protocol checks: the same as CI.

Some changes need more:

- **`device-runtime/src`:** run the MicroPython unix-port tests. They need a MicroPython build;
  `device-runtime/test/README.md` says how to make one.
- **`docs/user-guide/`:** run `python3 tools/docs_lint.py`, and read `docs/working-notes/docs-style-guide.md`
  first.
- **Anything that runs on a board:** try it on a real board. `test/hil/` has the hardware-in-the-loop rig.

## How a change gets in

Pull requests are open to maintainers only, for now. Projects like this one are getting a flood of AI-generated
pull requests that nobody has reviewed, and one maintainer can't keep up. Raise an issue instead, and a maintainer
makes the change.

1. **Open an issue.** Say what you want to change and why. That includes a typo or a broken link.
2. **Say if you used AI.** AI-assisted reports are welcome; say which tool and how you used it. The project rules
   in `AGENTS.md` and `CLAUDE.md` apply to people and AI agents alike.
3. **Show it working on hardware.** A new node or board definition needs evidence from a real board: the board
   and chip, the MicroPython version, the flow you ran, and what happened (console output, a photo or a short
   video). Attach the definition or node to the issue.
4. **Keep an issue to one change.**

Before you suggest a change, read what [`DEVELOPERS.md`](DEVELOPERS.md) lists for it.

A change to a spec in `interfaces/`, or a new dependency (npm, PyPI, GitHub Actions, vendored files), needs agreement
in the issue before it goes in.

## Review

ThingStudio has one maintainer, Mike Karliner. Expect a first reply to an issue within a couple of days, and within
a week at most. A change goes in when it fits the design and the project rules, the tests pass, and hardware
changes have been seen working on a board.

## Other ways to help

- [Discussions](https://github.com/mkarliner/ThingStudio/discussions): questions, what you're building, and
  onboarding reports from a blank board.

## Conduct and security

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md). To report a security problem, follow
[SECURITY.md](SECURITY.md); don't open a public issue.
