# Briefing: fewer docs in a session's initial context

Status: brief, 2026-12-28. Follows `working-notes-management-briefing.md`; Mike's rulings from that session are in
`decisions/notes-management.md`. Read those first.

## Goal

A session starts with the rules and one page saying where things are, and opens the rest only when the task needs it.
Suggested target, for Mike to set: under 8,000 tokens of our own docs before work starts.

## Measured 2026-12-28 (characters divided by four, so estimates)

| When | What | Tokens |
|---|---|---|
| Always loaded | `AGENTS.md` (7,100 that morning) | 5,300 |
| Always loaded (Claude Code) | `CLAUDE.md` | 1,100 |
| Told to read, or likely to | `outstanding-items.md` | 20,000 |
| | `thingstudio-design-doc.md` ("in full", for architecture changes) | 9,600 |
| | `decisions.md`, the index | 9,200 |
| | `security-policy.md` (the rule asks only for the table at the top) | 5,200 |
| | `learnings.md`, the index | 3,800 |
| | `BRIEFINGS.md` | 3,600 |
| | `BACKLOG.md` | 3,100 |

So the rules are about 6,400, and orienting from the notes can cost another 55,000. Behind the indexes, `decisions/` is
108,000 and `outstanding-items/` 106,000.

Not in our control: the tool's own instructions. A claude.ai chat starts at roughly 200,000 (worked out from one
session's usage), Claude Code at 25,000 to 40,000 in all (estimate, 2026-11-28).

One session measured (2026-12-28, claude.ai, all docs and no code, so not typical): 48 requests at about 380,000 tokens
of context each. By share of usage: the tool's own instructions 53%, reading the repo 31%, past chats 7%, the
conversation 6%. Most of the 31% was notes read in the first few minutes and paid for again on every request after.
Mike expects that 31% to hold for coding sessions too: check it on one.

## Work, in order

1. **Measure a real start.** On the Mac, a fresh Claude Code session in the repo: `/context all`. Then the same for
   opencode, which loads only `AGENTS.md` (`opencode.json`). Record both here.
2. **Merge the open work into `BACKLOG.md`**, one line each. Already ruled. Do it as Mike's first weekly review, so
   he rules on each item once. It replaces `outstanding-items.md` and `BRIEFINGS.md`. Flag it to him if it passes
   a few hundred lines. The largest saving.
3. **Cut the two indexes to one short line per topic.** `decisions.md` has entries that retell the decisions; a
   session needs only the topic and the file name.
4. **Shorten the decision files**, one topic at a time, node authoring (about 23,000) first. Already ruled: only what is
   true now, the original kept whole in the archive, each short version shown to Mike.
5. **Move folder-only rules out of the root `AGENTS.md`.** Candidates: npm, stray `.js` and flow layout to `editor/`;
   version bump and the MicroPython suite to `device-runtime/`; writing docs to a new `docs/AGENTS.md`. The nested
   `CLAUDE.md` files added 2026-12-28 import each folder's `AGENTS.md`, and Claude Code loads them when it reads a file
   in that folder. Check first that opencode picks up nested files: if it doesn't, a moved rule is lost there.
   Alternative: Claude Code 2.1.277 and later reads every `AGENTS.md` directly, but only when there is no `CLAUDE.md` in
   the working directory or above it (code.claude.com/docs/en/memory). Moving the root `CLAUDE.md`'s sandbox rules to
   `.claude/rules/` would let all the `CLAUDE.md` files go. Check first that claude.ai chats do the same.
6. **Look at what `AGENTS.md` tells a session to read**, and cut each to the part that is needed.
7. **Measure again**, the same way as step 1.

## Rules for this session

- Changes to `AGENTS.md` are suggested to Mike, never made without his agreement. His words, not a session's.
- Report as you go, briefly, and offer to stop at each point.
- Nothing is dropped: old text goes whole to `decisions/` or the archive.
- Moving a file breaks links: search for its name and fix them in the same change.

## Left over from the 2026-12-28 session

- `AGENTS.md` sections not reworked: Commits (a draft was shown to Mike, not agreed), third-party code and npm (three
  sections on one subject), version bump, human-facing documentation, handoff filenames, decisions and learnings logs
  (describes the old way, before the archive ruling). Mike: "I think we've triaged the worst of AGENTS".
- Asked, not answered: whether "no user base" still holds, so that compatibility can be ignored.
- Not done: the weekly review as a scheduled task (no day chosen), the random sample of open items against the code, the
  claude.ai project's unique docs, a script to check links and indexes, retiring the MVP and launch labels.

## Environment

- The repo is read through the Mac's connected folder (`$HOME/mnt/Thingstudio`), or in Claude Code on the Mac. Step 1
  needs Claude Code on the Mac.
- Git: read-only with `git --no-optional-locks`. Commit only with Mike's approval, once he has allowed deletion in the
  folder (`CLAUDE.md`). Otherwise hand him the commands: zsh, no comments, `rm -f .git/index.lock` first.
- No npm, MicroPython or board needed.
