# Decisions — First ten minutes on real boards

Status: decision. Detail file for `decisions.md`'s "First ten minutes on real boards" index entry. Work in progress:
`../first-ten-minutes-briefing.md`.

- **2026-12-08 — Generic by connection kind, never per board (Mike).** Flashing, bootloader entry and exit, runtime
  install and deploy decide from what the hardware and the transport report: USB vendor/product ids (`getInfo()` on
  the web, port descriptors natively), the chip esptool reads, whether the port is still there, what the REPL
  prints. Never a board name. Every finding is stated for a kind of connection (bridge chip, the chip's own
  USB-Serial/JTAG, its USB OTG, UF2 drive, other MicroPython) with its mechanism, and checked on a second board of
  the same kind before it is generalised. One automatic attempt chosen by connection kind; if the bootloader doesn't
  answer, one message naming the generic human step; then stop. No reset recipes or board-specific steps in board
  definitions: this supersedes "Feeding it back into the product" in `../hardware-test-rig-scoping.md`.
  A second connection kind would need: a new entry in the kind table (its ids and its automatic attempt), nothing
  else.
- **2026-12-08 — A first-ten-minutes failure is a popup, not only a console line (Mike).** When flash, runtime
  install or deploy stops, the editor shows the failure in a dialog the user has to dismiss: the console is too easy
  to miss among other output. The message may run to more than one line but stays short enough to read at a glance:
  what happened, the figure that names it, the one or two things to do next, and a link to the docs page. The
  console still gets the line, for bug reports. Both transports (ThingStudio Web and the App) use the same dialog.
  This widens `AGENTS.md`'s "Console messages: terse" for these failures only; ordinary console chatter stays one
  line.
- **2026-12-09 — The kind table is one data file, read by both transports.** `editor/src/definitions/
  usb-connections.json` (shipped with the definitions to the App, `tools/build_assets.py`), read by
  `definitions/usb-connections.ts` and the backend's `usb_connections.py`. First use: DTR/RTS right after opening a
  port. Known bridge vendors get both lines low; anything else (the chip's own USB, unknown vendors) RTS low, DTR
  high. Unknown defaults to the native row because DTR low may silence TinyUSB CDC, and RTS low is what frees a
  board held in reset. Internal data, not a cross-subsystem interface (Mike, 2026-12-09).
  A second kind would need: a new entry under `kinds` with its ids and `afterOpen`, and the two readers'
  matching rule if it matches on more than the vendor id.
- **2026-12-28 -- Recovery advice starts with unplugging, in every message (Mike).** The 2026-11-30 rule in
  `../../first-ten-minutes.md` ("I had to powercycle the c3, other boards need boot mode") covers every popup,
  console line and user-guide line that says what to do when the board doesn't answer: unplug it and plug it back
  in first, then reset or BOOT. A Pico has no reset button. Replaces the "reset first" choice a session made on
  2026-12-08 (`board-diagnosis.ts`), which he wasn't asked about. Mike: "yes" (decision trawl 5.1). Not built:
  `../outstanding-items.md`.
- **2026-12-28 -- The popup covers every failure on the way to a first flow (Mike).** On Set up a board that includes
  a chip with no image, an image that won't download or doesn't match its hash, and a failed UF2 download; in the
  App, a chip with no image. A line at the foot of the page is off screen and the button looks dead. Mike: "yes"
  (decision trawl 5.3). Not built: `../outstanding-items.md`.
