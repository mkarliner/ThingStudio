# Briefing: find Mike's decisions that were lost, buried, reversed or contradicted

Status: brief, 2026-12-25. For one session, or a few if the trawl is large. The deliverable is a ledger for Mike to
rule on, not fixes: nothing about a decision changes without his say-so.

## Why

On 2026-12-25, while getting the ESP8266 running, a session twice put to Mike as new something he had already settled
(chat "ESP8266 runtime size cuts"):

- **Stopping the flow before a deploy.** The session asked whether a failed deploy should go back to the previous flow.
  Settled 2026-10-22: "Stop the flow first, anything else is nonsense" (`decisions/classic-esp32-firmware.md`), and
  `AGENTS.md`'s "no automatic recovery". Mike: "we've had this conversation multiple times before".
- **Restarting the board on deploy.** Presented as a new idea; Mike had raised it on 2026-09-04
  (`outstanding-items/reset-before-deploy.md`), where it sat as an open item for three months.

Earlier cases of the same kind:

- The hardware-singleton rule, raised 2026-09-08, filed as a P3 "investigate" item, and lost for a month while nodes
  were built against it (`decisions/hardware-singletons.md`, History). That's why `AGENTS.md` says a rule goes into
  `decisions/` the day Mike states it.
- 2026-11-29 (chat "Flow deploy GC question"): a session recommended reversing runtime 12.0.0's choice to leave a
  running flow alone when a deploy fails. Whether Mike agreed, and whether the docs followed, is one of the things
  to check.
- `user-guide/flow-lifecycle.md` said a failed deploy leaves the current flow running, which was wrong once the new flow
  had started. Found and corrected 2026-12-25.

## What counts

A **decision** is something Mike chose or ruled: a rule ("X should always work like Y"), a choice between options, a
priority, a "no", a scope cut. Not a session's recommendation that Mike didn't take up, and not a fact about hardware.

Each one found goes in one of these classes:

- **Recorded:** in `decisions/`, `AGENTS.md` or an interface spec, findable, and the code and docs agree with it.
- **Buried:** written down only in an outstanding item, a briefing, a scoping note, the backlog, a commit message, the
  claude.ai project docs or memory, where a session working on that topic wouldn't look.
- **Lost:** said in a chat and written down nowhere.
- **Reversed:** a later decision replaced it. Note whether Mike made the reversal, or a session did and he didn't
  object, and whether the older record says it's been replaced.
- **Contradicted:** the code, the user guide or another note does something else, with nobody having decided so.

## Where to look

1. **Past claude.ai chats in the ThingStudio project.** The most likely home of lost decisions. Only a claude.ai chat in
   this project can search them (`conversation_search`, `recent_chats`, `read_conversation`): Claude Code on the Mac
   can't. Search by topic, not by date. Summaries can merge a session's suggestion with Mike's answer: confirm from the
   transcript that Mike said it. Read one or two pages per chat at most; search inside a chat to find the spot.
2. **The repo's notes:** `decisions.md` and `decisions/` (41 files), `outstanding-items/` (92) and
   `outstanding-items.md`, `BACKLOG.md`, live briefings and `briefings-archive/`, `archive/`, the scoping notes,
   `mikes-questions-and-points.md`, `learnings/`, `AGENTS.md`, `CLAUDE.md`, `docs/thingstudio-design-doc.md`,
   `interfaces/*/SPEC.md`.
3. **The claude.ai project:** its docs (`claude/*.md`, 51 of them, some older copies of repo notes) and its memory
   files.
4. **Git history:** commit messages quoting Mike, and `git log -p` on `AGENTS.md` and `decisions/` for lines removed or
   reworded.
5. **Other repos, if time allows:** ThingStudioExtras (`docs/core-requests/`, its own decisions) and ThingStudioWiki.

## Topics first

Start with those where a lost decision costs most: deploy and the flow lifecycle (stop, restart, save, failure),
fault handling and recovery, hardware resources and singletons, interface specs and their versions, the first ten
minutes and board install, node parity and "everything is a plugin", security, the runtime version rules, what goes
in core and what in Extras. Then the rest.

## Method

1. **Ledger first, judgement second.** For each decision: topic, Mike's words quoted, date, source (chat link, or file
   and line), class, where it ought to live, and what disagrees with it. Keep it in
   `docs/working-notes/decision-trawl-ledger.md`, a table per topic.
2. **Check each against the records, the user guide and the code.** A decision the code doesn't follow is the
   valuable find.
3. **Bring it to Mike in batches**, one topic at a time, the "contradicted" and "reversed" ones first. For each, a
   one-line proposal: record it here, mark the old one replaced, or ask him which stands.
4. **Record his rulings the same day:** a line in the right `decisions/` file (a new topic gets a file and an index
   line), the replaced record marked as replaced with a pointer, and a buried item moved out of `outstanding-items/`.
   Code or docs that contradict a ruling become outstanding items; don't change behaviour in this session.
5. **Ask why they got lost.** At the end, a short list of the ways decisions went missing, with a count of each, and
   at most one or two proposed changes to how sessions work. Mike wants house rules short, so propose a line, not a
   section. One candidate: before putting a design question to Mike, search `decisions/` and the past chats for it.

## Rules for this session

- Quote Mike; don't paraphrase a ruling into something stronger or weaker.
- A session's suggestion that Mike only said "sounds good" to is his choice of that approach, not of every detail.
- Don't settle anything yourself, even where the answer seems obvious.
- Git: Mike does the writes in his own Terminal (`rm -f .git/index.lock` first), or a cloud session pushes a branch.
- Commands for Mike are zsh, with no comments in the blocks.

## Environment

Run it as a claude.ai chat in the ThingStudio project, for the past-chat search, with the repo either read through
the Mac's connected folder (`device_bash`, read-only commands; `git --no-optional-locks` to avoid leaving
`.git/index.lock`) or cloned into the cloud session. Nothing here needs npm or MicroPython.
