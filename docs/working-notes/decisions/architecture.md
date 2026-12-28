# Decisions — Architecture

Status: detail file, split out of `decisions.md` on 2026-09-06 to keep that index quick to read — content below is unchanged from what previously lived inline there under this same heading. See `decisions.md` for the index, the log's scope boundary, and its maintenance rule.

- **2026-08-11 — MicroPython over CircuitPython.** Already validated
  end-to-end by POC-A/B/D against stock MicroPython; re-spiking
  CircuitPython would strand that validation for an unlikely win.
  `thingstudio-design-doc.md` §11.
- **2026-08-11 — Litegraph.js over Drawflow for the canvas (POC-C).**
  Native type-checked wiring, live value propagation, multi-select;
  Drawflow needed all three hand-rolled. **Reversed 2026-08-16** — see
  below.
- **2026-08-16 — Rete.js over Litegraph.js (reversal of the above).**
  Not a correction of POC-C's method — a maintenance/ecosystem finding
  POC-C wasn't scoped to weigh: Litegraph is a vendored, unmaintained
  single file; Rete is a real, actively-installed npm package set.
  `rete-migration-decision.md`, `thingstudio-design-doc.md` §11.
- **2026-08-11 — Human-readable generated Python, not a compact
  intermediate form.** `mpy-cross` compile latency is sub-millisecond
  regardless of source verbosity, so compactness buys nothing; readable
  source keeps `NODE_ERROR` reports traceable. `thingstudio-design-doc.md`
  §11.
- **2026-08-11 — No function-node sandboxing for v1.** No marketplace or
  shared-flow mechanism exists yet, so the only stated reason to harden it
  doesn't apply. Revisit if/when one is scoped. §11.
- **2026-08-11 — No node distribution/versioning system for v1.** v1's
  node set is fixed at flash time as part of the runtime image; a node's
  "version" is just the runtime image's version, already carried by
  `HELLO`. §11.
- **2026-08-11 — No no-hardware simulation mode, ever — not deferred, out
  of the project's roadmap entirely.** Real hardware doesn't behave like a
  simulator; POC-D's own hardware-only bug list is exactly what a
  simulator wouldn't catch. §11.
- **2026-08-11 — USB-only runtime image updates for v1; OTA deferred to
  v2.** No wireless transport exists yet for OTA to ride on. One hedge
  taken now regardless: reserve OTA-capable ESP32 partitions from the
  first flash (still not actually done — see `outstanding-items.md`). §11.
- **2026-08-12 — Precompiled `.mpy` bytecode over raw-source `exec()`.**
  Not a latency call (POC-A showed raw-source is fast enough) — a RAM
  call: on-device compilation needs RAM on top of what the compiled code
  needs, and can OOM a constrained board even when the bytecode runs fine.
  §15.1 addendum.
- **2026-10-25 — Before external testing, the bias is purity, not compatibility.**
  With no user base yet, every choice leans to the clean/right architecture and
  never to backward compatibility; preserving an old shape only starts to matter
  after user testing begins. Mike's framing: "while we have no user base, the
  bias is always to keep the architecture pure/clean, and don't worry about
  backward compatibility. This only is relevant after user testing." It is the
  one-way-door rule from `AGENTS.md` read in reverse: while nothing is deployed,
  the door is still open, so take the shape the design wants rather than the
  shape that avoids a migration nobody has to run. Applied the same day to the
  firmware block: no interim `_deps.json` URL, the inventory gets frozen into
  the image instead.
- **2026-12-28 — Architecture takes precedence over convenience in implementation (Mike).** The rule is in `AGENTS.md`,
  in his words. It replaces the three sections below. Interfaces still change only with his permission ("yes", the
  same day). Whether "no user base" still holds, so that compatibility can be ignored, was asked and not answered.

## Background: the `AGENTS.md` sections replaced on 2026-12-28

Kept whole. Where they differ from the rule above, the rule wins.

> ## No premature optimization, but don't paint into an architectural dead end
>
> Default to the cheapest implementation that's actually correct — don't build the general/heavy version on spec.
> But before taking the cheap path, check whether it forecloses a future direction: if a shortcut is a one-way door
> (a field that can't be added later without stranding deployed devices, a data shape that can't grow without a
> breaking migration), avoiding the lock-in now is usually much cheaper than undoing it later. Existing examples:
> `HELLO`'s reserved auth fields, OTA-capable ESP32 partitions (`mvp-feature-priorities.md`, Tier 0). Worth naming
> so it's applied consistently, not re-derived per feature.
>
> **While there is no user base, take the clean shape and ignore compatibility.** Compatibility work exists to protect
> something already deployed; nothing is, until user testing starts. An interim field, a legacy alias or a "keep the
> old one working" branch is a cost with no beneficiary. The one-way-door rule still applies; most doors are still
> open, so walk through the one that leads to the clean design. Mike, 2026-10-25. Recorded with its first
> application in `decisions/architecture.md`.
>
> **Scope is not shape.** When a decision limits work to one instance (one board, one firmware image, one
> transport, one peer), the code is still shaped for N: the instance is a folder, an entry or a parameter, never a
> constant, a path or a name built into the shared tooling. Before merging, write down what adding a second one
> would change; if the answer is more than "a new folder or entry with its own facts", the shape is wrong. A
> decision note that narrows scope to one instance carries a line **"A second one would need: …"**, so the
> question is asked when the decision is made, not when the second one arrives. Where there is a registry (target
> folders, board files, catalogue entries), tests iterate over it rather than naming its first member, so a new
> entry that is missing a part fails the build. Mike, 2026-11-04, after the classic-ESP32 image was built as the
> only image although its decision said the technique would apply to other boards: `decisions/custom-firmware.md`.
>
> ## Architecture is discovered as much as designed
>
> Make alike things work alike, but don't force a square peg into a round hole. A general shape is a working
> hypothesis: abstract on the second real case, and change it when it stops fitting. Interfaces two parties must
> agree on still become specs once found. Mike, 2026-12-19: `decisions/radio-links.md`.
>
> ## Architecture first at subsystem interfaces: MVP-ready is not tester-hardened
>
> Two bars, not one. "MVP" means feature-complete enough to demonstrate and dogfood on hardware we hold; "suitable
> for initial testers" is higher. Don't read "we're on the MVP path" as permission to defer structure.
>
> A known architectural problem gets fixed now, in the change that names it: a boundary an agent can couple across
> wrongly, a format implemented in more than one place and left to drift, a descriptor with no single home. This is
> the one-way-door rule applied to structure — where a cheap-but-wrong shape today becomes a breaking change once
> boards and saved flows are in the field. Still not a license to build the general version on spec: the
> cheapest-correct default holds *within* a settled boundary.
