# Briefing: fewer docs in a session's initial context

Status: brief, 2026-12-28. Follows `working-notes-management-briefing.md`; Mike's rulings from that session are in
`decisions/notes-management.md`. Read those first.

## Where it stands, 2026-12-30

- **Step 1:** done for Claude Code; opencode not measured. The figures are under step 1.
- **Added since the brief:** `DEVELOPERS.md` in both repos, and the rules "RTFM", "Build vs external software", no new
  built-ins, and change the repo you're asked to (`decisions/developer-guidance.md`).
- **Steps 2 to 7:** not started. Suggested to Mike, not ruled: 5 and 6 first, since they save tokens in every session.
- **Next test:** Mike picks the task, one with no mention in either repo or its history. Run it in a throwaway copy,
  never in the real repos, and keep the task and its results out of both repos. The earlier runs broke both rules, so
  they can't be compared with later ones.
- **Not fixed:** the shared I2C bus example in `user-guide/custom-nodes.md` raises `KeyError` when no built-in node uses
  the bus, and the bus's pins aren't claimed. Extras' request of 2026-12-13 has the detail and isn't filed.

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
   - **Claude Code, 2026-12-28 (`/context all`, Opus 5.6):** 42,700 tokens before any work. Our rules 9,200
     (`AGENTS.md` 7,600, `CLAUDE.md` 1,600); system tools 12,000; connector (MCP) tools 7,500 and their instructions
     3,400; messages 4,000; skills 3,400; system prompt 3,200. The nested `CLAUDE.md` files were
     not loaded at the start.
   - **The table above is too low.** These two files come to about 2.8 characters a token, not four. If the notes are
     the same, multiply its figures by about 1.4: `outstanding-items.md` is nearer 28,000, and orienting nearer 78,000.
     The rules alone are already over the suggested 8,000.
   - **opencode:** not measured yet.
   - **A small coding task, Claude Code, 2026-12-28:** native arch for the ESP32-C2, H2 and P4. About 25 lines changed
     in four files, one of them `outstanding-items.md`. After turn 1: 91,000 tokens, of which messages 52,700, up
     48,700 from the start. That is more than everything loaded at the start. After turn 2 (docs and notes): 110,700,
     messages 72,400, up another 19,700. Prompts, to repeat at step 7:
     1. "ESP32-H2 and P4 boards compile native code for xtensawin, but they're RISC-V. Fix that, and check the C2 as
        well. Leave the processor match rule in the board definitions alone, that's a separate job. Don't commit."
     2. "Do any docs or notes need to change because of this? If so, change them."
     3. "List every file you read this session, whole or in part, and what made you open it: a rule, a link in another
        file, or your own search."
     Where the 68,400 added went, by the session's own estimates: code and tests 11,800; notes 7,700; the docs style
     guide 3,200; user guide 2,600; specs and MicroPython 2,300; searches, test runs and diffs 14,000; folder rules
     400. The other 26,400 is not itemised (edits, commands, its own working, or estimates that are too low).
   - **What it shows.** The session searched and read parts: 26 lines of `outstanding-items.md`, 31 of `decisions.md`.
     It opened no index or design doc whole, so the orienting cost above did not happen. That cost may still be real
     for an open-ended start ("what's next?"); not tested. The notes cost more in upkeep: one fact went into five
     notes files. It also skipped two rules: the security table, and reading the board descriptor spec before use.
   - **A new node, Claude Code, run twice:** a sensor node with documentation and a test flow, same prompt each time. A
     test case only: nothing from it is kept in either repo. Between the runs: `DEVELOPERS.md` in both repos,
     "RTFM", no new built-ins, change the repo you're asked to.

     | | 2026-12-28, before | 2026-12-29, after |
     |---|---|---|
     | Tokens at the end | 230,900 | 205,600 |
     | Output of shell commands | 78,000 | 75,700 |
     | Looked at first | the manual and existing sensor nodes, then `bme280` | `DEVELOPERS.md`, then the guide |
     | Model | `bme280`, then `lsm6ds3` | `vl53l0x` in Extras |
     | Asked where it should go | after building it | before |
     | Made | an example node in core, about 450 new lines | a set in Extras, about 1,500 new lines |

     One run each, so the token difference may be chance. Neither recorded a build vs library check. The second skipped
     some required reading, by its own account.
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
   Seen in one claude.ai chat, 2026-12-28: it was given the root `CLAUDE.md` with the line `@AGENTS.md`, but not the
   text of `AGENTS.md`. Check whether other chats start the same way.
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
