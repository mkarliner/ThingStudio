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
