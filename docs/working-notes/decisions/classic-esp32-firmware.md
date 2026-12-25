# Classic ESP32 custom firmware image — decisions

Status: decision, 2026-10-22. Scope, reasoning and open work:
`../classic-esp32-firmware-briefing.md`. Technical basis: `../frozen-firmware-spike-briefing.md`
(2026-10-08). Trigger: the CYD gate failure the same day (`gui-layout.md`, 2026-10-09 gate /
2026-10-22 result) — the hero GUI flow hit `MemoryError allocating 13317 bytes` on stock MicroPython.

## The decision

The MVP ships **one optional custom firmware image for classic ESP32** (Xtensa LX6, 4 MB, no PSRAM),
distributed as a release asset alongside stock MicroPython, which stays the default install. It
replaces the earlier "CYD only" reading (2026-10-22, first draft of the briefing): pins and panel
come from the editor's board descriptor, so the image carries no board-specific setup and the CYD is
the board it is *verified* on, not the only board it is for.

**Optional and not the recommended route, for the moment** (Mike, 2026-10-22): the image stays an option a
user can flash, not the default answer to "GUI flow on a classic ESP32". Revisiting that waits on the stop-first
deploy sequence and a measured pass on a reflashed board; if it then runs GUI flows that stock cannot, that is the
case for recommending it — made on evidence, not on the gate.

S2/S3/C3 are out: different silicon or partitions, and the S3's PSRAM removes the need. RP2040/RP2350
are out for now; the same technique applies when a board needs it.

**Superseded in shape, 2026-11-04:** the tooling was then built for this one image only, which the next chip
exposed. The image is now the `classic-esp32` target of a family (`firmware/targets/`), built from MicroPython
v1.29.0 and ESP-IDF v5.5.2, next to `esp32-c3` and `esp32-c5`; see `custom-firmware.md`. The reasoning below
still holds for every target; paths in it name the old `firmware/classic-esp32/` layout.

## What makes it work

- **Freeze everything `runtime_manifest.py` lists**, derived from that file (`firmware/classic-esp32/
  stage.py`), not a second list — the image cannot ship a different set from what a stock install
  pushes. Frozen bytecode runs from flash, so the GUI stack, drivers and fonts never need a
  contiguous heap block at import.
- **`/lib` ahead of `.frozen`**: `deps.ensure_on_path()` inserts `LIB_DIR` at position 0 (it appended
  before 2026-10-22). Without this, a pushed copy of a library would lose to the frozen one and a
  library update through Deploy would silently do nothing.
- **`/lib/_deps.json` ships with the image**, hashed the way the editor hashes (`dependencyHash()`,
  compiled with the vendored mpy-cross WASM). `HELLO.dependencies` then reports the frozen libraries,
  `librariesToSend()` skips them, and no protocol change is needed. A hash mismatch only costs the
  saving (the editor pushes a real copy, which wins) — the failure mode is degrade, not break.
- **No `HELLO` change.** `runtimeVersion` already gates Deploy. Reporting frozen modules and hashes
  was considered and dropped: the index above gives the editor everything it needs. `runtimeBuild`
  reports `null` on these boards ("can't confirm"), which the editor's own check already handles.
- **Single-app partition table, merged image**: 3 MB app + 960 KB filesystem. Dual OTA on 4 MB gives
  1.5 MB per slot (MicroPython's own table) and the frozen set is expected to exceed that. Moving to
  OTA later costs one USB reflash, which is already the install path — the one-way door is cheap here.

## Deploying a second time: guidance, not a sequence (Mike, 2026-10-23)

**Replaced 2026-12-25:** the stop-first sequence is wanted after all, with a restart (`deploy-sequence.md`). The advice
below stays right until that is built.

The stop-first deploy sequence was settled in principle on 2026-10-22 and never built. Mike's call the next day: **the
hardware test that would decide it is irrelevant**, because the answer a user needs is the same on every low-memory
board and does not depend on what the sequence could achieve:

1. **Remove flow…, power cycle the board, deploy again.**
2. **If it still fails, the flow may be too big for this board.** Say that plainly. Then: make the flow smaller, use a
   board with more memory, or run a firmware image with the libraries built in (this image, or the same technique on
   another board). If none of those applies, the flow does not fit — nothing in the editor can make room the board
   does not have.

So no new wire message, no `HELLO` field, no stop action, no 13.0.0 bump. The failure path stays exactly as 12.x
left it: one `DEPLOY_ERROR` with the board's figures, one advice line with a docs link, nothing repaired. The advice
text lives in one constant (`DEPLOY_MEMORY_HINT`) so the three memory failures cannot drift apart, and the ladder is
written once in `docs/user-guide/debugging.md`, with the question in `faq.md` and the third step on this image's page.

Why this is the "fail well" answer rather than a shrug: a user on a 264 KB board or a 4 MB ESP32 hits the same wall
for the same reason, and a recovery chain cannot move a wall. Naming the wall and giving three real exits is more use
than a sequence that works on one board and hides the limit on the others.

## How the image is built and published (2026-10-23, Mike)

**Built locally, attached to a release by hand.** The image is produced by `firmware/classic-esp32/build.sh` on a
machine with ESP-IDF and the Xtensa toolchain, and the person attaching it to the release has flashed and run it on
a board. That makes the published binary the one that was tested, which matters more here than a build server. The
hand-attach is two scripts, not a checklist in someone's head (2026-10-23, after a review of the manual steps found
five ways to get it wrong): `record-tested.sh` records the sha256 of a binary that ran on a board, and `publish.sh`
attaches it only if that hash is recorded, the build commit is an ancestor of the tag, the `.sha256` agrees, the
release is a draft, and every upload reads back with the same hash. The release notes name the image and its tested
board. `editor/test/firmware-assets.test.ts` keeps the user guide's download name honest against the same record.
`.github/workflows/firmware.yml` exists, includes the pinned MicroPython tag and the `espressif/idf` image, and is
**not** the build path — it has never completed a build (it stops in the container step: the esp32 port fetches its
submodules through `idf.py`, which is inside the container, and the container also lacks the node the index generator
needs). It no longer triggers on tags; running it is a manual choice.

Revisit when published images need rebuilding without this VM (a second machine, a maintainer who does not hold the
toolchain) — then CI has to be designed as the release path rather than patched into one, starting from what it is
allowed to publish and how the "flashed and run" check is recorded.

## Install and integrity

`esptool write_flash 0x0 <merged.bin>`, then two `mpremote fs cp` lines for `/main.py` (a frozen
module cannot be the boot script) and `/lib/_deps.json`; `firmware/classic-esp32/install.sh` is those
three commands and is meant to be readable. No editor flashing in v1: the backend owns the serial
port, and the ROM bootloader protocol is a new subsystem where a half-right implementation bricks
boards.

Integrity is SHA-256 per artifact **plus** a rebuildable image — published build script, workflow and
pinned MicroPython/ESP-IDF versions. A checksum detects corruption, not tampering; the docs say so.
Signed firmware is deferred to the first OTA-capable release, where delivery over the air raises the
stakes; that is the named trigger, not an implicit "later".

## Repository placement

Build inputs live in this repo (`firmware/classic-esp32/`: stage script, manifest, board directory,
partition table, build/install scripts, CI workflow). Artifacts are release assets, never committed.

A separate firmware repo was considered and rejected: the frozen set *is* `runtime_manifest.py` plus
the vendored libraries, so a second repo needs a submodule or a pinned copy, and "image stale
relative to the runtime" becomes a silent failure mode. `runtimeBuild` stamping and the
`_RUNTIME_VERSION` ↔ `EDITOR_TARGET_VERSION` pairing also only work in one repo, and the
third-party-license ledger stays single.

Trigger to revisit: several image variants on their own release cadence, or signing/OTA
infrastructure with its own key custody and access controls.

## Version

`deps.ensure_on_path()`'s order change is 11.1.0 (minor): it is a behavior change to a pushed file,
but no codegen depends on it, and a 11.0 `.py` on the board runs 11.1 flows unchanged.

## Chunked deploy (2026-10-22, after the first hardware session)

The original design assumed a Deploy over a running flow just works; on the CYD it did not. Two device facts settled
it:

- **A whole `DEPLOY` needs one contiguous block the size of the message** (~1.3× the bytecode, base64-inflated).
  ESP32 MicroPython runs on a **split heap** (`MICROPY_GC_SPLIT_HEAP`), so `gc.mem_free()` sums several regions and
  116 KB "free" can still mean no 10 KB block. A 9,537-byte flow could not be deployed over a running GUI flow, and
  freeing the flow first did not help: stopping it freed RAM (50 → 116 KB) but left the heap too fragmented.
- **Failing was silent**, too: the allocation failed during CBOR decode, which no path answered, so the editor sat
  out its 30 s timeout.

Decision (Mike, same day): the flow goes in pieces, `FLOW_PUT` / `FLOW_COMMIT` / `FLOW_ACK` (ids 21–23, runtime
11.3.0), the same treatment `DEP_PUT`/`DEP_COMMIT` gave libraries in 8.0.0. Every allocation is one 1 KB piece, so it
fits wherever there is room. `DEPLOY` stays valid; the editor uses the chunked messages on 11.3.0+ and falls back
otherwise.

The editor-side workaround tried first and then removed — free the flow, retry, then clear the flow and restart the
board — is gone. It was an escalating recovery chain hiding a board limit, which is the "work badly" the project's
fault-handling rule exists to avoid.

**Status after testing the chunked path (2026-10-22 evening): the transfer works, the start does not.** Pieces
arrived and were acknowledged one by one; the commit then failed starting the flow, `MemoryError` allocating **376
bytes**, with the running GUI flow's memory freed but the heap fragmented. So chunking fixed the right thing and the
deploy-under-load problem is still open — it is not an allocation-size problem, it is that the board cannot hold a
running GUI flow and take another one in the same session.

Mike's call on the pattern, worth carrying further than this feature: *"we're spent hours on this… it falls squarely
on 'fail well, not work badly'."* A recovery step was added for each failure observed, and the design never stated
the limit. The sequence to build instead is in the briefing: one deterministic deploy (stop, free, receive, start),
a stop action that keeps the listener, and one failure per step that says what to do.

### Second pass, same evening: no repairs at all (Mike)

The rule was restated with the second half spelled out (*"Don't be too clever… you can warn about limited memory, but
the user may know better… if it fails, say so clearly with some suggestions about what to do, remove any attempts at
automatic fixes"*), and the three repairs that were still in the code came out:

- **Piece size 1 KB → 5 KB** (flow pieces and library pieces). Slow deploys are their own bug: a 1 KB piece means
  hundreds of round trips for one flow, since each waits for an ack. 5 KB is still small enough for a fragmented heap,
  and a board that cannot take 5 KB has a memory problem worth seeing. Because an 11.3.0 board may refuse a 5 KB
  piece, this pairs with runtime **12.0.0** and the editor's `EDITOR_TARGET_VERSION` 12.0.0 — `decideDeploy` refuses
  an older board up front instead of failing mid-transfer.
- **Listener: no recovery.** `_report_receive_oom` no longer stops the running flow or drops `_flow`/library modules
  (`_free_running_flow_for_retry`, 11.2.0–11.2.2, deleted). It answers `DEPLOY_ERROR` with the free-memory figure and
  changes nothing. A failed `import _flow` (the 376-byte case) now carries the free figure in its message.
- **Editor: no retry.** The wait-900 ms-then-redeploy block is gone. One deploy, one result, advice from
  `memory-advice.ts`.
- **Warn, don't refuse.** A new pre-deploy line (`lowFlowMemoryWarning`) says the board may not fit this flow and
  deploys anyway; refusing on a memory estimate was explicitly rejected, because the user may know the board better
  than the figure does.

What this does not fix: the board still cannot start a flow it cannot fit. That is the open design work above (a stop
action, and the sequence decided before anything is sent). Failing well is where this stops for now.

### Third pass: the gate is retired, the sequence is settled (Mike)

Two more calls the same evening:

- **"Stop the flow first, anything else is nonsense."** No negotiation about a deploy that keeps the old flow
  running while the new one is loaded: the deploy sequence stops the flow, then receives, then starts. The
  remaining design question is only whether stopping is enough or whether the board needs a power cycle in this
  session too — and the honest state of that is: unproven. Stopping frees RAM but not a block big enough for the
  flow (50 → 116 KB free, then a 376-byte failure), and a soft restart keeps the same heap regions and returns no
  chunk of chip memory. So stopping is necessary and may not be sufficient; measure it on the board before
  building on it.
- **The five-cycle gate is retired, at least on small-memory boards** (`decisions/gui-layout.md`, Mike's call). It
  asked for five deploys in one powered session with a display flow resident and no reset, which is the exact case
  this hardware does not do, and chasing it is what produced the recovery chain. Its intent survives as the
  deploy rule above.

**User-facing answer until the sequence exists:** `Tools → Remove flow…`, **power cycle the board** (unplug and
replug the USB cable, or `Tools → Reset board (hard)`), then deploy. That is a fair thing to tell a user on a
PSRAM-less ESP32: this class of board never had deploy-over-a-running-app, and the console now says so in one line,
with the figure that proves it.

### Fourth pass: the serial link was the limit this time, not the heap (first hardware run of 12.0.0)

12.0.0 went onto the CYD and deployed the hero flow twice, then failed: `MessageDecodeError('unsupported CBOR
additional-info value 29 ...')` on the first `FLOW_PUT`, twice, then the editor gave up. Not memory — that deploy's
`DEPLOY_ACK` was 101 KB free.

Cause: `ports/esp32/mphalport.c` hardcodes a **260-byte** REPL input ring buffer (rp2 makes it a macro). At 115200
that is 22 ms; a GUI flow's full-frame SPI draw blocks the VM for ~30 ms; `ringbuf_put()` drops the bytes in flight
with no error. A 5 KB piece is a 6.9 KB base64 line, 590 ms of streaming, so it met the draw and lost its middle.
Smaller pieces only lower the odds (that is what the "resend a dropped piece" retry was really covering for).

Two changes, both narrow:

- **The image patches the buffer to 8192** (`patches/0001-...`, applied by `build.sh`, recorded in
  `docs/third-party-licenses.md`). Covers a whole 5 KB piece for ~690 ms of stall; 8 KB of static RAM out of 149 KB.
- **An unreadable line is reported, not silently dropped** (runtime 12.1.0): `FLOW_ACK{ok:false,
  code:"Garbled"}` for the offset the board has stored. The editor resends that piece (the existing bounded
  retransmit) and, if it fails again, reports "the board could not read that piece" instead of a 30-second timeout
  with no explanation. No new recovery: same piece, same count, clearer words.

**Result on hardware (2026-10-23, Mike): install clean, hero GUI flow deployed, and three consecutive deploys over
the already-running GUI flow.** That settles what the image was for: with the libraries frozen there is heap enough
to start a second flow, so the "cannot deploy over a running flow" limit is a *stock-runtime* limit, not a board
one. The stop-first sequence still belongs on the list for boards without the image.

**2026-10-24: the 13.0.0 image shipped in v0.5.0.** Built from `7f607bc`, flashed on the CYD, ran 13.0.0 with all
34 libraries frozen, and was recorded by `record-tested.sh`; `publish.sh v0.5.0 --publish` attached and verified
the image, `_deps.json` and `main.py` on the release. The orphan v0.4.0 draft (a duplicate left beside the
published v0.4.0) was deleted. The frozen-library skip was verified by reproducing `_deps.json` with the editor's
own mpy-cross rather than by a CLI deploy -- see `learnings/micropython-device-runtime.md`, "The headless device
CLI installs every library".

**2026-10-25: the 14.1.0 image carries the frozen library inventory, and the skip was checked by a deploy that
sent nothing.** Built from `a236ba0`, so it includes `deps_frozen.py` (`c7aff3d`): `HELLO.dependencies` lists all
34 libraries and Deploy sends none of them. Verified on the CYD by deploying the theme flow with
`dependencies={}` -- no library pushed, every module imported from flash, and the demo drew. This closes, with a
direct check, the gap left by the 13.0.0 release, where the skip could only be inferred from a reproduced deps
index because the headless CLI installs libraries unconditionally. With the theme flow running: 62,736 bytes free
and a 14,336-byte largest IDF block, against 41,520 / 10,752 on 14.0.1.
