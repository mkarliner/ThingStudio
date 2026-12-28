# Project rules for ThingStudio

Rules here are Mike's words. Read it back: if either of us can't follow it, it's wrong. Explanations go in
`decisions/`.

Behavior Preferences
Keep responses concise and focused on code. Do not repeat large blocks of unchanged code in explanations.
Provide complete, copy-pasteable files when rewriting components.

Orientation for anyone (human or AI) picking this project up: `docs/thingstudio-design-doc.md` is the design doc,
`docs/working-notes/` is active planning — read the design doc in full before proposing architecture changes.
Built-in node work: `docs/node-conventions.md`. Interface specs live in `interfaces/` (wire protocol first). Before
any change, check the table at the top of `docs/security-policy.md`: it says in a few lines whether the change has
security implications and which section to read.

## Architecture takes precedence over convenience in implementation

An implementation can be naive or basic, so long as it doesn't compromise the architecture.

Do not allow technical debt to linger for very long, the longer it lasts the more it hurts to fix it.

Software is discovered as much as designed. Architecture, interfaces and code can all be radically changed if
justified by significant gains in a cleaner architecture, a more flexible product, or addressing new requirements.
The previous rules apply, do not monkey patch, except possibly for spikes, pay for the structural changes at the
time and don't defer them.

## Message shape: the `msg`/`payload` convention

Every message through a compiled flow is a dict: `msg = {'payload': ..., 'topic': ..., <anything else>}`. `payload`
is the one key every generic downstream node reads and the one a port's declared type checks against (`debug`
prints only `msg['payload']`). `topic` is a routing/identification string, required on every message even when a
node has no natural topic — set it to `''` rather than omitting it. Every source node also has an optional
**topic** property the compiler applies over whatever the source set (node-descriptor SPEC §1), so sources can
fan in to one node that tells them apart by topic. Anything else rides along unchecked. Full
explanation and examples: `docs/user-guide/custom-nodes.md`.

## The name is ThingStudio

ThingStudio, with a capital S, is the official name (Mike, 2026-11-09): in docs, the README, UI text and comments.
Exact strings the code produces or the user types keep their own spelling until the code changes: the `thingstudio`
command, `%LOCALAPPDATA%\Thingstudio`, the **Thingstudio-Setup-XXXX** network, console messages.

## Do not use the following phrases/words
- load bearing

## Fail well

A system is judged by how well it fails, not how well it works. Better to fail well than work badly.

Ever increasing levels of exception handling rapidly run into diminishing returns. It results in a
non-recoverable failure anyway, and one that is much harder to unwind.

When you are in a hole, stop digging


## Unsupported boards: expect them anyway

ThingStudio has a list of supported processors (ESP32 family, RP2040/RP2350), but expect people to connect anything
that runs MicroPython -- STM32, nRF, SAMD, whatever they have to hand. We may not have tested it; they'll try it
anyway. Docs and console messages shouldn't assume the board is on the list. Where a step differs by chip
(installing MicroPython, pins, flashing), say what we cover and point the rest at the MicroPython docs
(micropython.org/download, docs.micropython.org) rather than leaving the reader with nothing. Mike, 2026-10-01,
from the first newcomer test.

## Hardware resources are keyed singletons

Anything that can only be set up once -- GPIO pin, ADC channel, I2C or SPI bus, UART, PWM output -- is a keyed
singleton after Peter Hinch's
[functor_singleton](https://github.com/peterhinch/micropython-samples/blob/master/functor_singleton/README.md)
pattern: the first user builds the one object, later users get the same object. A node that touches hardware must (1)
claim each pin and bus at compile time (`resources` in a core package, `pinUse` or a hook's `claims` in a custom
node), and (2) get the object on the board through `runtime.shared(kind, key, signature, factory)`, never by
constructing `machine.Pin`/`ADC`/`I2C`/`SPI`/`UART`/`PWM` itself. Unlike Hinch's version, a second user with
different settings is an error, not silently ignored. Mike, 2026-09-08, restated 2026-10-12:
`decisions/hardware-singletons.md`.

## Install instructions: never `curl | sh` alone

Piping a downloaded script into a shell (`curl ... | sh`, `irm ... | iex`) is widely regarded as unsafe. Wherever
docs give an installer one-liner, give a plain download (the GitHub releases page) alongside it as an equal choice,
and say how to read the script before running it. Mike, 2026-10-01.

## The first ten minutes

The first 10 minutes of a user's encounter with ThingStudio are the most vital. If what you are doing affects that,
read `docs/first-ten-minutes.md`. Mike, 2026-11-30.

## Any work that impacts the user experience should update the user documentation to reflect that.

## Read the user manual before the code

When a question is "how does X work" or "how do I use X", read the user-facing docs first — `docs/user-guide/`
(including the node pages and the FAQ/debugging pages), the READMEs, the walkthroughs — before reading the
implementation. The docs are the intended picture; the code is the fallback. If they disagree, that is a
documentation bug — fix the docs in the same change, don't quietly trust the code. Mike, 2026-10-17.

The same goes for making things: build a new node, or bring up a board, by following the user manual as a user
would. Where it doesn't get you there, a user wouldn't get there either: fix the manual in the same change.
Mike, 2026-11-03 (`decisions/node-authoring.md`).

## Console messages: terse

People skim the console, so a long message gets skipped. One line: what happened, then what to do, in fragments if
that's shorter. No explaining why, no hedged asides; the detail goes on the linked docs page. Keep a raw error text
in brackets when it helps a bug report. Mike, 2026-10-07.

## Watch for troubleshooting and FAQ entries

Whenever a session turns up something a user could hit and wouldn't understand on their own -- a confusing error,
a hardware limit, a board quirk, a "why does it do that" question from Mike -- add it, in the same change, to
`docs/user-guide/faq.md` or `docs/user-guide/debugging.md`. Short entries in the user-guide style, linked rather
than repeated. Mike, 2026-10-07.

## Custom nodes and built-in nodes are interchangeable, except for `function`, `comment` and the `gui_*` nodes

If a new node requires new core features, raise it as an issue. New nodes built in the core repo are subject to
this rule.

## Everything is a plugin

Default to making new functionality something a user can extend the same way they extend custom nodes and board
definitions. Before building a feature into the core, ask "could a third party add this without a core change?"
Where the answer is cheap to make yes, do so. It applies to review as much as new work: if an existing feature is
hard-wired into the core that a package or descriptor could carry, name it and propose the extension point.

This is a default, not a mandate. Reasonable exceptions, each decided and stated:

- editor-executed stranger code stays out (the editor never runs package code, `custom-node-authoring-scoping.md`
  Decision 5);
- `function` (verbatim user code) and the `gui_*` family are the named built-in-only residue;
- where an extension point would cost more than the feature it generalizes, or would foreclose a settled interface,
  the core-only path is fine -- say why in the change and in the relevant `decisions/` note.

Mike, 2026-10-17.

## Interface specs: read before you implement, change only with permission

Each cross-subsystem interface has one specification artifact; code that touches one is written *against that
spec*, never against a guess or a neighbouring implementation:

- **Wire protocol** — `interfaces/protocol/SPEC.md` + `messages.json`, conformance vectors in
  `interfaces/protocol/vectors/`.
- **Device runtime API** — `interfaces/runtime-api/SPEC.md` + `api.json`.
- **Node descriptor** — `interfaces/node-descriptor/SPEC.md` + `custom-node.schema.json`.
- **Board/processor descriptor** — `interfaces/board-descriptor/SPEC.md` + `{board,processor}.schema.json`.
- **The rest** — listed in `interfaces/README.md`.

Each is checked by conformance tests (see `interfaces/*/README.md` and the per-subsystem `AGENTS.md` files).

**Before implementing or changing anything an interface defines, read that interface's spec and run its
conformance test.** If what you need isn't expressible in the spec, stop and raise it — don't widen the code
quietly and leave the spec behind.

**Interfaces change only with Mike's explicit permission.** A session may add conformance vectors and fix an
implementation that has drifted; it may not change a message id, field, framing rule, descriptor shape, or runtime
API signature — or add or remove one — without Mike saying so in the session. Propose the change, state the blast
radius, and wait. **Specs are written for humans and must stay readable.** **Boundaries are enforced
mechanically:** per-subsystem `AGENTS.md` files, `.github/CODEOWNERS`, `editor/test/module-boundaries.test.ts`,
and each interface's conformance test; when a boundary test catches a coupling, fix the coupling — don't relax
the test.

## Commits

Prompt Mike at suitable points to commit — don't assume auto-commit and don't let uncommitted work pile up silently.
Suitable points: after a coherent unit of work lands, before starting something new or risky, and at the end of a
work session regardless of how small the change was.

**Major features are built on a branch, not on `main`** (Mike, 2026-11-18). `main` stays releasable so a fix for a
user's problem can go out at any time. A feature branch is named for the feature (for example
`online-editor-webserial`) and merged when it's done and checked. Small fixes and docs changes can still go straight to
`main`.

A cloud session builds the branch in its own clone and pushes it. How Mike tests it (2026-12-21):

- **A short branch**, merged within a day or so: in his main checkout, with `git switch --detach origin/<branch>`, then
  back to `main`. Don't hand him a worktree for this.
- **A long-running branch**, or one whose dependencies differ from `main`'s: in a separate `git worktree`, which needs
  its own `npm ci`, build and `.venv`. His main checkout stays on `main`.

Either way `npm run build` in `editor/` comes after every switch, back to `main` included: the App serves
`editor/dist`, which git doesn't update. Put it in the commands. Detail: `decisions/repo-tooling.md`.

## Third-party code: pinned, scriptless, gated

Anything fetched from outside the repo — npm packages, Python packages, GitHub Actions, the firmware toolchain,
vendored libraries — is untrusted until it is all three of: **pinned** to an immutable identifier, **installed
without its own code running**, and **covered by a check that fails rather than warns when it changes**.
Per-source pin inventory, exceptions and reasoning: `decisions/third-party-pinning.md`; the ledger is
`docs/third-party-licenses.md`.

## npm / Node.js package use

Warn Mike before installing or adding any npm package — name it, why, and flag before running the install. Then,
where reasonable, [lirantal/npm-security-best-practices](https://github.com/lirantal/npm-security-best-practices):

- **Install with scripts disabled by default** — `npm install --ignore-scripts`; re-enable a specific package's
  install script only after checking what it does.
- **Avoid git-based dependency URLs** — they bypass registry scanning and can ship an `.npmrc` that re-enables
  scripts.
- **Lockfiles and deterministic installs** — `npm ci`, not bare `npm install`, once a lockfile exists; commit the
  lockfile.
- **In `editor/`, the install command is `npm ci --ignore-scripts`.** A plain `npm install` fails on this tree
  (npm 10 arborist bug; incident in `learnings/editor-build-tooling.md`). To regenerate the lock:
  `npm install --ignore-scripts --legacy-peer-deps`, then consume with `npm ci`; never delete the lock.
- **Never blindly bulk-upgrade** (`npm update`, `ncu -u`) — review updates individually.
- **Sanity-check before adding** — recent maintenance, install scripts, `npm pack <pkg> --dry-run` if anything
  looks off. **Prefer fewer dependencies** where reasonable.
- **Never run arbitrary `npx <package>`** — pre-install into a lockfile-tracked location first.
- **Always run `npx` with `--no`** when the package isn't already a project dependency — npm silently assumes
  `--yes` in a non-interactive shell; `--no` makes npm refuse.

## Check for stray compiled `.js` before trusting any test/tsc run

`editor/src` and `editor/test` are TypeScript-only — a `.js` file next to a `.ts` source is never intentional.
`npx tsc --noEmit` has been observed not to respect the flag in sandboxed shells, and stale output then silently
shadows real sources at module-resolution time — no error, just wrong behavior. So: run
`find editor/src editor/test -name "*.js" -type f` before trusting any test/tsc result; if non-empty, delete
(`-delete`) before testing. Prefer the direct binary, `./node_modules/.bin/tsc --noEmit`, over `npx tsc`.

## `device-runtime/src` changes: run the real MicroPython suite, not just `py_compile`

`python3 -m py_compile` only proves a file parses — it has already missed a real runtime bug
(`learnings/micropython-device-runtime.md`, the CBOR `None`-encoding bug, 2026-09-05). `device-runtime/test/`'s
suite is what exercises this code; it needs `micropython` and `mpy-cross`, neither vendored — the build recipe is
in `device-runtime/test/README.md`, in a throwaway/scratch location (never the shared Mac mount). Run it whenever
a change touches `device-runtime/src` in a way that could actually run.

## Authored flows read left to right

When you write or generate a flow file — `test-flows/`, docs examples, anything handed to someone — lay it out left
to right, kept visually tight (columns ~220 px, ~36 px between stacked nodes, ~66 px between chains; full rules in
`docs/user-guide/ai-authoring.md#layout`). `editor/dist-cli/thingstudio-compile.mjs --relayout <flow.json>` lays it
out, `--layout` checks it, and `editor/test/flow-layout.test.ts` fails the build for a shipped flow with a leftward
wire (a feedback wire back into a two-faced node's own input excepted). A user's own flow keeps their layout. Mike, 2026-10-22; "kept tight", 2026-10-23. Background:
`decisions/flow-authoring.md`.

## Third-party software tracking

`docs/third-party-licenses.md` is the running ledger of every third-party dependency — runtime/platform components,
build tooling, anything vendored — with its license. Keep it current in the same change: a new npm package, a newly
vendored library, or a platform/runtime component decision each gets a line immediately, pulling version/license
from the installed package metadata, not memory.

## Device-runtime version bump discipline

`_RUNTIME_VERSION` (`device-runtime/src/listener.py`) and its manually-mirrored `EDITOR_TARGET_VERSION`
(`editor/src/app/main.ts`) gate deploys, but `decideDeploy()` only blocks on a `major` mismatch.

**Rule:** any change to a file `deploy_runtime.py` pushes onto real hardware gets evaluated, in the same change,
for whether it's breaking — and if so, both numbers get bumped together, in the same commit. **Breaking:** could
an editor with this change's codegen produce a flow that a board running the OLD `runtime.py` would fail to run
correctly? If yes — even for only some node types — bump `major`. That's the only level enforced. Reserve "no
bump" for changes with no codegen-visible effect at all. This is blunter than textbook semver — most additions end
up `major` — a known, accepted cost; if the granularity becomes a real pain, revisit `decideDeploy` itself, don't
quietly under-bump. Origin (the `register_trigger` bug): `learnings/micropython-device-runtime.md`.

**A major bump and the firmware images:** a ThingStudio firmware image carries its runtime frozen in, and Install
runtime on it writes only `/main.py`, so it can't change the version. Every target in `firmware/targets/` therefore
needs a new image built, benched and recorded at the new runtime before the release (`release.yml` refuses the
tag otherwise: `tools/firmware_targets.py current`). Until then, a ThingStudio image from `/setup` or Install
firmware carries the previous major, and the editor at HEAD refuses to deploy to it: test a bumped runtime on stock
MicroPython plus Install runtime (2026-11-30, 15.2.0 image under a 16.0.0 editor).

**Automatic backstop, non-blocking:** `test-flows/deploy_runtime.py` stamps a board with a git SHA of
`device-runtime/src`; the board echoes it back in HELLO as `runtimeBuild`; the editor warns on mismatch
(`checkRuntimeBuild`). Diagnostic only. `runtimeBuild: null` means "can't confirm," not "confirmed stale."

## Human-facing documentation: concise, not exhaustive

Applies to documentation written *for people to read* — end-user docs, READMEs, anything handed to someone as
their whole picture of how to do something. Not to working-notes files, the design doc, or this file. Default
output tends toward exhaustive; human-facing docs should state what a thing is and how to use it — short
sentences, short paragraphs, definitions over elaboration, an example only where one clarifies. **Style guide:**
`docs/working-notes/docs-style-guide.md` (draft, 2026-10-11). Read it before writing or editing anything in
`docs/user-guide/`.

Before committing a change under `docs/user-guide/`, run `python3 tools/docs_lint.py` (standard library only; CI
runs it too). It checks the mechanical subset of the style guide against `docs/style-lint-baseline.json`, which
lists today's violations and only shrinks: fix a violation, then delete its baseline entry (`--prune` does it).
A new lint rule lands in the same change as the page fixes that make it pass. Voice, chattiness and repeated
ideas are not linted; they stay with editing and review.

Some places in the docs suit Mike's own voice (human, a little humorous, personal). Don't write that voice yourself:
write the neutral version, flag the place to Mike by page and heading in your summary, and add it to the style guide's
"Places for Mike's own voice" list.

## Handoff/briefing note filenames: lead with the topic, not "next-session-picks"

Before naming or writing the handoff file, actually do this, in order:

1. Write down the one-sentence topic of the session in your own head first — what this session actually *did* or
   *is handing off* (not "what's next"; that's the content, not the topic). That sentence is where the name comes
   from.
2. Turn it into a short kebab-case phrase (3-6 words), plus `-briefing.md`. A date suffix only if another briefing
   already uses that exact topic phrase.
3. The string `next-session-picks` must not appear in the filename you're about to write. If it does, you've
   defaulted to the deprecated pattern — stop and go back to step 1.
4. Check the new name against `ls docs/working-notes/*briefing*.md` for a collision or near-miss, disambiguate if
   needed.

**A brief's environment facts cover every toolchain the session used, not just the device** — commands that work
and don't included. Incident history (violated once after being written down; a brief missing its npm line cost
Mike an hour): `decisions/handoff-notes.md`. Existing `next-session-picks-briefing-*.md` files stay as-is.

## Decisions and learnings logs

`docs/working-notes/decisions.md` and `docs/working-notes/learnings.md` are each a short index — one line per
topic, pointing at that topic's own detail file under `decisions/` or `learnings/`. Read the index to orient
fast; open only the detail file(s) matching your task's topic — read everything only for genuinely cross-cutting
work.

A design rule Mike states ("X should always work like Y") goes into `decisions/` the day he states it, even when
building it waits: a rule parked only as an `outstanding-items.md` entry doesn't bind the work done meanwhile.
The hardware-singleton rule was lost for a month this way (`decisions/hardware-singletons.md`, History).

Update in the same change, not batched for later: a session writing a `Status: decision`/`Status: resolved` note
adds one line to the relevant `decisions/<topic>.md` (a new topic gets a new file plus an index entry);
a session hitting a surprising platform behavior, library gotcha, test-methodology trap, or hardware quirk does
the same in `learnings/<topic>.md`. If a learning turns out to be a repeatable process rule, promote the *rule*
to its own section in this file, keep the *incident* in `learnings/<topic>.md` — see `learnings.md`'s "Already
promoted to the project rules". `outstanding-items.md` is the third leg — current open work, not history.

## Line length in markdown working-notes files

Wrap prose at under 120 characters per source line, continuation lines indented to align under the bullet/point
they belong to. Applies to this file and to `docs/working-notes/decisions.md`/`outstanding-items.md`/
`learnings.md` and their per-topic detail files. A one-line index/pointer entry still counts as one logical entry
even when its text wraps across several physical source lines — the constraint is line width, not entry count.
Markdown headers are exempt. Governs new and edited content going forward — not a retroactive rewrap of every
existing file.

## ThingStudioExtras is a user of ThingStudio (Mike, 2026-11-25)

`mkarliner/ThingStudioExtras` (optional custom-node bundles) is a separate project that works
from the user guide and an installed ThingStudio only, to dogfood both. It asks for core changes through requests:
a pull request against `docs/user-guide/` for docs, an issue for behaviour (Extras `docs/core-requests/`). So a
change that affects custom-node authors (descriptor fields, compile hooks, libraries and bundles, `ts_mqtt`,
`runtime`) isn't finished until `custom-nodes.md` or the relevant user-guide page says it: Extras can't see anything
else. Don't fix Extras' bundles from this repo.
