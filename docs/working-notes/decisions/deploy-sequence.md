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

## Background: the long form of "Fail well" (moved from `AGENTS.md`, 2026-12-28)

`AGENTS.md`'s "Fail well" is the rule, reworded by Mike on 2026-12-28 because the text below had become hard to follow.
This is the old section "Engineering priority: fault handling over happy-path behavior", kept whole for its deploy and
protocol detail. Where it says a deploy must not stop the flow or restart the board, the rulings above win: those are
planned steps of every deploy, not repairs.

>
> The measure of a good system is not how well it works but how well it fails. When a choice trades off
> clarity/robustness of fault handling against the happy path, fault handling generally takes priority — timeouts,
> error attribution, degradation behavior, and recovery paths are not secondary polish, they're load-bearing. Already
> the working convention for hardware/protocol work (§5's fault isolation, the wire protocol's adversarial framing
> tests, bounded timeouts on network I/O).
>
> **Corollary, 2026-10-22: one deterministic path, not a recovery chain — fail well, not work badly.** When a failure
> shows up, the first question is "what is the limit?", not "what retry gets around it?". Adding a fallback per
> observed error — free this, retry that, restart, try again — produces a system whose states nobody can describe.
> Prefer one sequence decided before anything is sent, with each step a named state and one clear failure per step;
> if the board cannot do the thing, say so in one line up front. What a failure looks like when a session is
> tempted to repair it:
>
> - **No automatic recovery inside a user action:** a deploy that does not fit fails once, says so, and stops — no
>   freeing memory, stopping the flow, dropping modules, restarting, retrying, or escalating on the user's behalf.
> - **Warn on a prediction; refuse only on a fact:** a version mismatch or an unreadable flow is a fact — refuse.
>   A memory estimate is not: say what you expect ("this may not fit"), then do as asked.
> - **Every failure line carries three things:** what happened, the figure that names it (bytes free, message size,
>   host:port, the node), and the one or two things the user can do next. Nothing the editor could have done itself.
> - **Prefer the honest size to the safe size:** shrinking work into ever-smaller pieces to dodge a limit makes the
>   product slow and the limit invisible.
> - **A retransmit is not a repair:** resending an unacknowledged piece, or a bounded timeout that gives up and
>   reports, stays — those are named states of one path. A retransmit that renegotiates the plan is the chain this
>   rule forbids.
>
> Incidents and Mike's words: `decisions/classic-esp32-firmware.md` (2026-10-22).
>
> **Corollary, 2026-09-06: don't chase every board's idiosyncrasies — make the failure legible instead.** Each
> platform's WiFi/network stack has its own timing and failure modes; a general-purpose fix aimed at holding across
> all of them is a moving target, not a one-time close-out. Default to a clear, attributed failure — a `NODE_ERROR`
> naming the operation and its host:port, the pattern built into `udp-send.ts`/`udp-receive.ts`/`http-request.ts`/
> `mqtt-shared.ts` — over an open-ended chase. Not a license to skip a real, cheaply-fixable bug — a call on where
> further effort pays off. Incident: `outstanding-items/wifi-status-mqtt-connect-ordering-race.md`.
