# Briefing: backlog, context and working-note management

Status: brief, 2026-12-28; worked through with Mike the same day, rulings in `decisions/notes-management.md`, what's left
in `smaller-initial-context-briefing.md`. For one session, or a few. The deliverable is a report with proposals for Mike to rule
on. Until he rules, change nothing but the report, as in the decision trawl.

## Why

The notes are how a session knows what Mike decided, what's open and how to work. They have grown faster than they
are kept:

- **The decision trawl** (`decision-trawl-ledger.md`, topics 1 to 5) found about forty records that disagree with a
  ruling or with the code. Its running count of how they went missing is the evidence for this brief: rulings left
  in an outstanding item or a brief (7), items settled but still listed as open (7), branches never merged (7), a
  later ruling that doesn't mark the earlier one (4), rules applied in some places and not others (2).
- **What's open lives in many places:** `outstanding-items.md`, `BACKLOG.md`, the "Launch MVP" section,
  `road-to-mvp.md`, `docs/tester-ready.md`, the "Still open" sections of briefs, `mikes-questions-and-points.md`,
  and now the trawl's ledger. A session can't tell which is current.
- **The house rules have grown back.** `AGENTS.md` went from 503 to 325 lines in the October context diet; it is
  401 lines today. Mike wants house rules short: a line, not a section (trawl brief), and on 2026-12-19 asked for a
  rule at a quarter of its first length, as reported in that chat's summary, so check the transcript before quoting
  him.
- **Ideas outrun the work.** Mike, 2026-11-28, on the length of the new backlog: "too many ideas late at night". He
  turned down a now/next/not-this-year pass that day, wanting a session of its own for it.

## Measured on 2026-12-28 (`main` at `93c32979`)

| What | Size | Note |
|---|---|---|
| `docs/working-notes/` top level | 130 Markdown files | 58 briefs, 36 scoping notes |
| `outstanding-items.md` | 852 lines, 80 KB | 428 lines after the 2026-10-24 restructure; "last audited 2026-10-30" |
| `outstanding-items/` | 93 detail files | 13 linked from neither the index nor `resolved.md` |
| `BRIEFINGS.md` | 89 entries | 13 briefs at the top level aren't in it; 2 it calls archived aren't in the archive |
| `BACKLOG.md` | 66 lines | 5 rows point at docs that exist only in the claude.ai project |
| `decisions.md` and `decisions/` | 36 KB index, 41 files | the index's entry counts are often stale |
| `learnings.md` and `learnings/` | 15 KB index, 13 files | |
| `AGENTS.md`, `CLAUDE.md` | 401 and 57 lines | both loaded into every Claude Code session |
| claude.ai project docs | 51 under `claude/` | about 14 exist only there; most of the rest are older copies of repo files |

Recount these at the start: they will have moved.

## Questions for the session

1. **What does a session load, and what does it need?** Measure what a fresh Claude Code session on the Mac reads
   before any work (the 2026-11-28 chat "TS core repo context size" put it at 25 to 40k tokens), and what a typical
   task then has to open. Which of that changes what the session does? opencode with a local model works from the
   same repo with a smaller window: check what it gets.
2. **One home for each kind of fact.** Kinds: Mike's rulings, open work items, initiatives, launch gates, session
   handoffs, learnings, how-to rules. For each: where it lives today, every other place it is also written, and
   which copy a session would trust. The trawl's counts say where the leaks are.
3. **A life cycle each kind follows.** An idea becomes an item or an initiative, gets a brief, is built, is closed.
   Who moves it at each step, and in which change? Where do the closed ones go (`resolved.md`, `briefings-archive/`,
   "Shipped recently")? What happens to a brief's "Still open" list when the brief is archived?
4. **What a script can check.** Like `tools/docs_lint.py` for the user guide: a brief at the top level missing from
   `BRIEFINGS.md`, a detail file nobody links to, a link that doesn't resolve, an index count that's wrong, a "not
   built" ruling with no outstanding item, lines over 120 characters. Which checks would have caught the trawl's
   finds? Whether it runs in CI is Mike's call.
5. **`AGENTS.md`.** Which sections are rules a session needs every time, which are reference it could open when the
   topic comes up, and which are incident history that belongs in `decisions/` or `learnings/`? Propose cuts as a
   diff for Mike to read; it is his voice. Compress, never drop a rule.
6. **The claude.ai project.** The 8 December brief records that briefs belong in `docs/working-notes`, not in the
   project, and that Mike would move them at his desk; nothing is to be deleted from the project meanwhile. List
   which project docs exist only there and which are stale copies, and propose what to do with each. Project memory
   files are part of the same question.
7. **Picking the next piece of work.** If Mike wants it in this session: the verdict pass on `BACKLOG.md`'s ready
   rows (now, next, not this year), and a limit on work in progress. Ask him before starting it.

## What already exists (read before proposing)

- `priorities-restage-and-context-diet-briefing.md` and `context-diet-and-tooling-continuation-briefing.md`: the
  October diet, its phases A to D and what was agreed. Find out why its gains didn't hold before proposing a repeat.
- `decisions/handoff-notes.md`, `decisions/documentation-process.md`, `decisions/session-sequencing.md`.
- `AGENTS.md`'s sections "Handoff/briefing note filenames", "Decisions and learnings logs" and "Line length".
- The headers of `outstanding-items.md`, `BACKLOG.md` and `BRIEFINGS.md`, which each state their own rules.
- `lost-decisions-trawl-briefing.md`, step 5 ("Ask why they got lost"), and the ledger's running count.

## Method

1. **Inventory first.** One table per kind of fact: file, size, last real update (from `git log`, not the file's
   own date), what points at it, what it duplicates.
2. **Sample, then generalise.** Take ten open items, five briefs and five initiatives at random, and follow each to
   the code: is it open, done, or decided elsewhere? The rate found is the finding; don't fix them one by one here.
3. **Report to Mike in plain words:** what's broken and how much it costs a session, then at most five proposals,
   each with what it changes and what it costs to keep up. A proposal that needs every session to remember one more
   rule is weaker than one a script enforces.
4. **After his rulings:** record them the same day in `decisions/` (a new topic file and index line), then make the
   agreed moves. Housekeeping he approves in one go, such as indexing or archiving briefs, can be done in the same
   session.

## Rules for this session

- Don't do the trawl's remaining topics (6 to 10) here, and don't edit its ledger. Use its findings.
- Quote Mike exactly, and say when a quote comes from a chat summary rather than the transcript.
- Don't settle anything yourself. Don't delete or move notes until he has ruled: a move breaks links, and what looks
  stale may hold the only record of a decision.
- A brief or note moved to an archive keeps its name and gets a pointer from wherever it was referenced.
- Wrap working-notes prose at 120 characters.

## Environment

- **Where:** a claude.ai chat in the ThingStudio project, for the past-chat search, with the repo read through the
  Mac's connected folder (`device_bash` at `$HOME/mnt/Thingstudio`). Nothing here needs npm, MicroPython or a board.
- **Git:** read-only commands only, with `git --no-optional-locks`. Mike runs writes in his own Terminal:
  `rm -f .git/index.lock` first. Moves are `git mv`, so hand him those too. Commands for him are zsh with no comments
  in the block.
- **Delete is not permitted** on the mount. Files that should go get named in the report; Mike removes them.
- `docs/working-notes/.outstanding-items.md.swp` shows as deleted in `git status`: a Vim swap file, not yours.
- **Measuring context:** count characters and divide by about four for tokens; say it is an estimate.
