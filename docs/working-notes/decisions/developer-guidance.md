# Decisions: where developers and agents start

- **2026-12-29, read the documentation first (Mike).** `AGENTS.md`, "RTFM": the user guide and Extras' docs before the
  code, for every change, not only nodes. Why: asked for a new sensor node, a session took a built-in node as its
  model.
- **2026-12-29, `DEVELOPERS.md` in each repo (Mike).** It points at the right material, with a section in the user
  manual, and "also minimises changes if we move stuff around".
- **2026-12-29, built-in nodes (Mike).** "the rule is don't make builtin nodes unless explicitly asked to, builtins are
  deprecated."
- **2026-12-29, which repo (Mike).** "the rule is: make changes in the repo you are asked to."
- **2026-12-29, build vs external software (Mike).** "always do an 'build vs external library. check' when evaluating
  making new code." His factors: "actively maintained or actively used and stable", ease of building ourselves,
  license; the rest were suggested to him and agreed. Why: two sessions in a row wrote a sensor driver from scratch
  without saying whether they had looked for one.
  **2026-12-30:** he rewrote it: non-trivial additions only, 10 to 15 minutes' effort, a permissive open source license,
  and a recommendation he answers before anything is built. "this covers all external software, it's not restricted to
  libraries."

## Replaced

"Read the user manual before the code", in `AGENTS.md` until 2026-12-29, when "RTFM" replaced it:

> When a question is "how does X work" or "how do I use X", read the user-facing docs first — `docs/user-guide/`
> (including the node pages and the FAQ/debugging pages), the READMEs, the walkthroughs — before reading the
> implementation. The docs are the intended picture; the code is the fallback. If they disagree, that is a
> documentation bug — fix the docs in the same change, don't quietly trust the code. Mike, 2026-10-17.
>
> The same goes for making things: build a new node, or bring up a board, by following the user manual as a user
> would. Where it doesn't get you there, a user wouldn't get there either: fix the manual in the same change.
> Mike, 2026-11-03 (`decisions/node-authoring.md`).
