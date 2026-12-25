# Decisions — Deploy sequence

Status: rulings, 2026-12-25 (Mike, during the decision trawl). **Not built:** the code, `interfaces/protocol/SPEC.md`
§7.3 and `docs/user-guide/flow-lifecycle.md` still describe the old sequence. These replace the scattered earlier
records, each now marked.

- **2026-12-25 — The running flow is stopped before anything is sent.** Mike: "before, we want to release the memory".
  Confirms 2026-10-22, "Stop the flow first, anything else is nonsense" (`classic-esp32-firmware.md`), and replaces
  2026-10-23's "guidance, not a sequence". The code today receives the new flow first, then stops the old one.
- **2026-12-25 — Every deploy restarts the board.** Mike: "yes", asked whether every deploy should. Replaces 2026-10-07's
  manual-only restart (`flow-dependencies.md`); the manual Tools commands stay. **It waits for the board to own its WiFi**
  (`outstanding-items/wifi-deploy-chicken-and-egg.md`): until then a flow that fails to start after the restart leaves
  the board off the network.
- **2026-12-25 — A failed deploy stays stopped and says why.** The board doesn't go back to the previous flow. Mike:
  "quite. and we've had this conversation multiple times before", then "yes" to recording it. It holds across a power
  cut: `board-recovery-and-commands.md`, 2026-12-25.
- **2026-12-25 — Once a deploy begins, the old flow is gone, even if the transfer is cut off.** Mike: "fail well, rather
  than work badly. A redeploy is an implicit decision that the old flow should be replaced." The next power-up doesn't
  start it: the board stays empty until a deploy succeeds. In practice the saved flow is removed when the running one is
  stopped. A deploy refused before that point (a compile error, a runtime mismatch) hasn't begun, and changes nothing.

Together: stop the flow and remove it, receive, save, restart, start the new flow, report.

**Still to settle, in the design session:**

- The protocol: a way to stop the flow before sending, and reporting the result after the restart. **Needs Mike's
  permission.** Checks that need no memory on the board (compile, runtime version) can still come before the stop.
- Soft or hard reset. A hard reset drops native-USB boards off the bus; a soft one doesn't give back ESP-IDF memory
  (CYD, 2026-10-07).

Working example: the ESP8266 spike restarts on deploy (`outstanding-items/reset-before-deploy.md`, last section).
