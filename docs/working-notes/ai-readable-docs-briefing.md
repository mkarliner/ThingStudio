# AI-readable docs — briefing

Status: written 2026-12-11; done and deployed the same day (variant B re-run recorded in `ai-route-newcomer-test.md`). One docs session, no editor code. For a Claude Code session in
`~/Src/ThingStudio`. Items: the 2026-12-10/11 [P1]s in `outstanding-items.md` (Docs / process), all from real
assistant runs:

- `ai-route-newcomer-test.md`: ChatGPT, logged out, wrote a Freenove + BME280 + BLE flow from the docs, twice.
- The ESP32-CAM agent runs: a local and a hosted Qwen4-35B-A3B wrote a camera custom node from `AGENTS.md` and
  the docs (Mike's doc "ESP32-CAM agent runs: findings for AGENTS.md and the docs",
  https://claude.ai/artifact/CueicTwUSwc2TuMCXHHgr6; write-ups in `~/octest/doc/results/`).
- GoatCounter, 2026-12-10: a real visitor followed four 404 links an assistant took from `llms-full.txt`
  (fixed in 9141f0dc, not yet deployed).

## Goal

An assistant pointed at the docs, in a chat or as an agent, writes a flow or custom node that compiles and
avoids the mistakes every test run made. One deploy at the end.

Four causes, the same across chat and agent runs: the AI files are too big or too noisy for small contexts;
rules that live only in prose get missed; the check catches structure, not behaviour; the instructions assume
one kind of harness. The items below each hit one of them.

## The work, in this order

1. **A chat branch in the standing instructions** (`ai-authoring.md`, "Setting up your assistant"). Run B:
   with the instructions pasted, ChatGPT refused to write the flow because it can't run `thingstudio-compile`
   and the text says fix errors "until it prints OK". Add, in the instruction block itself: if you can't run
   the check, write the file anyway, say plainly it hasn't been checked, and tell me to open it in the editor
   (File → Open, or https://web.thingstudio.net/ with nothing to install), which runs the same check when I
   press Compile. Keep the rest. Then the same rule in "The loop" for readers who skip the block.

2. **"Rules that bite" at the top of four pages.** A short bulleted list, each rule one line with one correct
   example, directly under the page's first paragraph. Only rules a test run actually broke:
   - `custom-nodes.md`: node types are `namespace/name` in lowercase letters, digits and underscores (set
     folders may use hyphens; `esp32-cam/camera` fails); a platform call that is a coroutine is awaited, and a
     test fake defines it `async def`; anything opened at top level gets a `register_cleanup`; base test fakes
     on the firmware's own stubs. Also state all the descriptor rules in one place (they are spread through
     "The descriptor"), so an agent has no reason to read the compiler: the hosted run read the minified CLI
     four times.
   - Compile hooks section of `custom-nodes.md` ("Compile time"): the `boardId` a hook or a `target` value gets
     is the bare id, `ai-thinker-esp32-cam`, while `--board` takes `board:ai-thinker-esp32-cam`. Both agent runs
     wrote the prefixed form; one wrote a debug hook to find out.
   - `ai-authoring.md`: the BLE advertisement budget (below), and "the check won't catch": payload sizes, units
     a widget shows, behaviour on the board.
   - `nodes/ble-advertise.md`: see item 3.
   Check each rule against the code before writing it (truth before reach). `ai-authoring.md` is also packaged
   into the flow-author skill (`packaging/ai-skill/`): rebuild or check the skill picks it up.

3. **ble advertise byte budget, worked** (`nodes/ble-advertise.md`). Both ChatGPT runs overflowed it: "RoomSensor"
   left 12 bytes for a 15-byte text payload; "Freenove-Weather" left 6 for 8. Near the top: 31 bytes − 3 flags −
   (name length + 2) − 4 header = what's left, worked for a 10-letter name. Lead the examples with the binary
   `struct.pack('<h', round(t * 100))` payload (2 bytes), text second. Say a short name is the first fix. (The
   compile warning with the bytes left is a separate code item.)

4. **AI files for small contexts.** `llms-full.txt` is 428 KB (~110k tokens): too big for a local model or a
   chat's web fetch, which keeps the start. `llms.txt` links to HTML with ~4,200 lines of navigation per page.
   In `tools/build_llms_txt.py` (run by `tools/mkdocs_llms_hook.py` after every build):
   - write each page's Markdown beside its HTML as `<page>/index.md` (links made absolute with
     `absolute_links()`), and point `llms.txt` entries at those;
   - write `llms-authoring.txt`: `ai-authoring.md` then `nodes-catalog.md`, about 67 KB / ~17k tokens, and
     list it first in `llms.txt` as "start here to write a flow";
   - mention it in `ai-authoring.md`'s opening and its standing instructions;
   - extend `tools/test_build_llms_txt.py`: every `llms.txt` link is a `.md` that exists in the build;
     `llms-authoring.txt` stays under 100 KB.

5. **Redirect pages at the old node URLs.** Assistants that read the old `llms-full.txt` keep handing out
   `docs.thingstudio.net/ble-advertise`. GitHub Pages has no server redirects: write `<name>/index.html` for each
   page in `docs/user-guide/nodes/` (same hook), with `<meta http-equiv="refresh">` and `rel="canonical"` to
   `/nodes/<name>/`, a plain link, and `noindex`. Skip a name that is a real page (none today). Not in
   `llms.txt`, the sitemap or search.

6. **"Stuck, or building something?" on the docs.** One line at the foot of every node page (an MkDocs template
   override in `overrides/main.html`, so it's in one place), on `ai-authoring.md`, and on the 404 page. Draft
   wording, house style:
   > Stuck, or building something? Say so in [Discussions](https://github.com/mkarliner/ThingStudio/discussions).
   > A one-line post is fine.
   Show Mike the wording before it ships. The editor's Help menu line is a separate code item.

## Done when

- `mkdocs build` passes; `python3 tools/docs_lint.py` and `tools/test_build_llms_txt.py` pass.
- In the built site: `llms.txt` links only `.md` files that exist; `llms-authoring.txt` exists and is under
  100 KB; `/ble-advertise/` redirects to `/nodes/ble-advertise/`.
- Deployed (`docs.yml` runs `mkdocs gh-deploy`), and the live checks above hold.
- Variant B of `ai-route-newcomer-test.md` re-run on ChatGPT, logged out: it writes a flow and says it's
  unchecked; note whether the BLE payload now fits. Record the run in that file.

## Not in this session

Code items, each in `outstanding-items.md`: the `ble_advertise` compile warning, `thingstudio-compile
--version`, the ThingStudio Web welcome dialog, the editor's "Stuck?" Help line, `http_response` content type,
readout units that follow a °C/°F switch (needs a decision first). `AGENTS.md` fixes for ThingStudioExtras
(working notes last, fakes, cleanup checklist) belong in that repo.
