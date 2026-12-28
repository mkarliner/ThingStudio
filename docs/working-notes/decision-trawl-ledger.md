# Decision trawl: ledger

Status: started 2026-12-25. Working from `lost-decisions-trawl-briefing.md`. Nothing here is settled by being written
here: each open row waits for Mike's ruling. File and line references are to `main` at `b228eda3` (topic 3:
`11f6384f`; topic 4: `f7b1dfdb`; topic 5: `a7d63f6a`).

Classes (from the brief): **Recorded**, **Buried**, **Lost**, **Reversed**, **Contradicted**.

## Progress

| Topic | Trawled | Ruled on |
|---|---|---|
| 1. Deploy and the flow lifecycle | 2026-12-25 | 2026-12-25 (1.1 to 1.3) |
| 2. Fault handling and recovery | 2026-12-25 | 2026-12-25 |
| 3. Hardware resources and singletons | 2026-12-25 | 2026-12-25 |
| 4. Interface specs and their versions | 2026-12-25 | 2026-12-25 |
| 5. First ten minutes and board install | 2026-12-25 | 2026-12-28 |
| 6. Custom and built-in node equivalence (parity), "everything is a plugin" | no | |
| 7. Security | no | |
| 8. Runtime version rules | no | |
| 9. Core or Extras | no | |
| 10. The rest | no | |

## 1. Deploy and the flow lifecycle

### For Mike to rule on

| # | Decision | Mike's words | Date and source | Class | What disagrees | Proposal |
|---|---|---|---|---|---|---|
| 1.1 | When a deploy stops the running flow | (a) "stop the flow first, anything else is nonsense". (b) Next day, reported not quoted: the hardware test that would decide it "is irrelevant"; the stop-first sequence is "not going to be built" | (a) 2026-10-22, `briefings-archive/classic-esp32-image-hardware-session-briefing.md:107`. (b) 2026-10-23, `decisions/classic-esp32-firmware.md:49-64`, `classic-esp32-serial-link-briefing.md:53`, commit `1907a2fd` | Reversed, not marked | The same file still states (a) as live at 17, 150, 180 and 220, as does `decisions/gui-layout.md:151`. The note added 2026-12-25 to `reset-before-deploy.md` and the trawl brief both cite (a) and miss (b). The code, `interfaces/protocol/SPEC.md` §7.3 and `flow-lifecycle.md` follow neither wording of (a): they receive the flow, then stop the old one, then start | Ask which stands: stop before receiving, or receive, stop, start (today's code). Then mark the other as replaced |
| 1.2 | Restarting the board on every deploy | For: his own estimate of +3 s, "likely worth it" (reported). Against: "Maybe we have manual soft and hard reset buttons with messages to suggest them" | For: 2026-09-04, `outstanding-items/reset-before-deploy.md`. Against: 2026-10-07, chat [Nano-gui spike research](https://claude.ai/chat/032edcd5-63fa-4748-92f8-ad1f4203301d), `decisions/flow-dependencies.md:38-46, 54-56` | Reversed, not marked | `reset-before-deploy.md`, `BACKLOG.md:45`, `outstanding-items.md:347` and the runtime weight brief still list it as open, and none mentions 7 October. The trawl brief calls it an open item for three months. The record says "Mike's call"; what he said began "Maybe", and the reasons given are the session's. Since then the ESP8266 spike does restart on deploy, 30 of 30 on the board | Ask: does 7 October stand for the main runtime, with the ESP8266 as an exception, or is it open again? Then link the two records |
| 1.3 | What happens after a failed deploy | "quite. and we've had this conversation multiple times before" (to: stay stopped, don't go back to the previous flow) | 2026-12-25, chat [ESP8266 runtime size cuts](https://claude.ai/chat/ec9b5388-ce90-3ad0-b0d1-9da8e95a40ad); `AGENTS.md:47` | Contradicted (note only) | `BACKLOG.md:45` still proposes "fall back to the saved `.mpy`". It also credits "leave the running flow alone" to "Mike 2026-10-22", the evening he said the opposite; that was how 12.0.0 was built. The plain rule is written as a heading in an outstanding item, not in `decisions/` | Record "a failed deploy stays stopped and says why" in `decisions/`; correct the backlog row |

### Mike's rulings, 2026-12-25

The table above is as it stood before these. All three are in `decisions/deploy-sequence.md`, with the older records
marked as replaced. The code follows neither 1.1 nor 1.2 yet, so both are in `outstanding-items.md`.

| # | Mike's words |
|---|---|
| 1.1 | "before, we want to release the memory" |
| 1.2 | "yes", to restarting the board on every deploy, once the board owns its WiFi |
| 1.3 | "yes", to recording that a failed deploy stays stopped and says why |
| New: a transfer cut off halfway | "fail well, rather than work badly. A redeploy is an implicit decision that the old flow should be replaced." The old flow doesn't come back at the next power-up |

### The brief's question about 29 November

Did Mike agree to reverse 12.0.0's "leave the running flow alone"? **No.** In
[Flow deploy GC question](https://claude.ai/chat/52c2f59a-ae5a-454f-8e29-8580ad8e64bd) he asked "should we remove flow
and trigger a GC before every flow deploy?", the session recommended it, and he answered "add to backlog". He agreed
to put it on the list, not to the change. What shipped was a smaller fix (15.2.1). The larger question is 1.1.

### Buried

| # | Decision | Mike's words | Date and source | What disagrees | Proposal |
|---|---|---|---|---|---|
| 1.4 | WiFi state left over after a redeploy: past MVP, probably a troubleshooting note | None quoted: "Mike's call: deferred past MVP" | 2026-09-06, `outstanding-items.md:352-356` | The detail file (`wlan-state-not-torn-down-on-redeploy.md`) still says it needs his sign-off and doesn't mention the deferral | Add the deferral to the detail file |
| 1.5 | Deploy grays out after a success until the flow is edited; a failed deploy leaves it enabled | None quoted: his ask, and his answer on the failed case (2026-09-06) | 2026-09-04, `outstanding-items/gray-deploy-button-until-edit.md` | Nothing: code and `flow-lifecycle.md` agree | One line in `decisions/editor-canvas.md` |

### Recorded, and the code and docs agree

| # | Decision | Mike's words | Date and source |
|---|---|---|---|
| 1.6 | A saved flow starts again after a reset or power cut | "not persisting flows to survive reset or power cycle is pretty fundamental. fix it." | 2026-09-05, `decisions/redeploy-network.md:166` |
| 1.7 | No automatic fixes when a deploy fails | "if it fails, say so clearly with some suggestions about what to do, remove any attempts at automatic fixes" | 2026-10-22, `decisions/classic-esp32-firmware.md:152`, `AGENTS.md:47` |
| 1.8 | Warn about low memory, don't refuse | "you can warn about limited memory, but the user may know better" | 2026-10-22, same place; `memory-advice.ts` `lowFlowMemoryWarning` |
| 1.9 | Flow and library pieces are 5 KB | None quoted | 2026-10-22, same place; `transfer.ts:47` |
| 1.10 | Five deploys in a row is no longer a gate | "the 5 cycle gate can go, at least on small memory boards" | 2026-10-22, `decisions/gui-layout.md:147` |

### Not covered

The 22 and 23 October sessions didn't turn up in the project's chat search, so 1.1 rests on the repo's notes. Its (b) is
a session's report of what Mike said, not a quote. Saving and opening flow files, and Remove flow, weren't trawled.

## 2. Fault handling and recovery

The centre of this topic is the WiFi deploy chicken-and-egg problem. Mike ruled on it on 2026-11-13, in chat
[Wi-Fi deploy requirements scoping](https://claude.ai/chat/9a2645cf-ca5e-494c-a7b8-b6401fe53616). The write-up,
`outstanding-items/wifi-deploy-chicken-and-egg.md` ("the branch note" below), is only on `origin/remote-display-spike`
(tip `2eeb9eb1`, 2026-11-14, never merged). Nothing on `main` mentions it, and `main` still records the opposite.

### For Mike to rule on

| # | Decision | Mike's words | Date and source | Class | What disagrees | Proposal |
|---|---|---|---|---|---|---|
| 2.1 | The board owns the network, not the flow. The board joins WiFi at boot, before any flow and in safe mode too. A flow can't override it | "I should be able to flash a board, set a wifi password and then be able to work with the board over wifi without deploying a flow first". On no override: "agreed". Earlier: "this is a structural problem, not something that can be patched over" | 2026-11-13, the chat above; 2026-11-12, branch note. Recalled by Mike 2026-12-25, [ESP8266 runtime size cuts](https://claude.ai/chat/ec9b5388-ce90-3ad0-b0d1-9da8e95a40ad) | Lost from `main`; reverses 2026-09-04 and 2026-09-24, not marked | `decisions/wifi-transport.md:4`, `decisions.md:239`, `wifi-transport-scoping.md:23`, `decisions/redeploy-network.md:93` all say the flow owns WiFi. So do the code (`ts_wifi.py`, `listener.py` `main()`) and `user-guide/wifi-connection.md:10, 52` | Record the ruling in `decisions/wifi-transport.md`, mark the September entries as replaced, bring the branch note to `main` as the P1 item. On 2026-12-25 Mike said no to copying it that day, because the design needs its own session: ask again, for the record only |
| 2.2 | One network, a main and an alternate, or a list | "do we want a list of ssid's? or maybe just an alternate ssid?" | 2026-11-13, same chat, last message. The session recommended an ordered list of up to four; the chat ends there | Open: his question, never closed | Nothing | Ask |
| 2.3 | The setup portal also opens when the board can't join its network | "portal is for unassigned networks, and when a network is assigned, but cannot be accessed after a reasonable number of attempts. It isn't used if the board is not set to use wifi." | 2026-11-13, same chat. He was reminded of the September caveat when asked | Lost from `main`; reverses 2026-09-14, not marked | `security-policy.md` §3.5 and design doc line 297 say it does not reopen unless the flow opts in, because anyone in range could redirect the board. Code follows them | Record with 2.1. The security policy needs changing in the same change as the code |
| 2.4 | The board password is on by default but can be turned off for dev work | "default is secure, but can be disabled for dev" | 2026-11-13, same chat | Lost from `main`; reverses 2026-09-24 "Call 2", not marked | `wifi-transport-scoping.md:53`, `security-policy.md` §3.3 ("a board with no password opens no listener"), code | Record with 2.1 |
| 2.5 | Saved credentials in `~/.thingstudio` shouldn't be plain text | "I'm don't think credentials in .thingstudio should be kept in plain text, or they should be secured in some way." | 2026-11-13, same chat; he called it "separate" | Lost from `main` | `security-policy.md` §3.1 and §4 record plain text (files `0600`) as the design and list no gap; code agrees. The branch note files "OS keychain, via `keyring`" as a decision, but that was the session's proposal: Mike never answered it | Its own outstanding item, a gap line in the security policy, and ask about the keychain. `keyring` would be a new dependency |
| 2.6 | Does "a failed deploy stays stopped" (1.3) hold after a power cut? | None: never asked | Found in the code, 2026-12-25 | Question raised by 1.3 | The new flow is saved over the old one before it starts (`listener.py` `_handle_flow_commit`, `_deploy_flow`), and a failed start leaves it there. The next boot tries it again, on a clean heap, so a flow that failed for memory may run then. `user-guide/flow-lifecycle.md:51` says nothing runs "until you deploy again" | Ask: try it again at boot (today), or stay stopped until a deploy |
| 2.7 | Three quick resets put a healthy board in safe mode until the next deploy | None: twice noted as "Mike's call" | 2026-12-08, `install-matrix-briefing.md:89`, `first-ten-minutes-briefing.md:191` | Buried question, never put to him as far as the chats show | Safe mode itself is his ("do all", 2026-09-23). Today a safe-mode board is also off WiFi, so one reached only over WiFi needs USB; 2.1 fixes that part | Ask: leave it, or let the next power-up try the flow again |
| 2.8 | A reset node, so a flow can restart its board | None quoted: "Mike's own proposal" | 2026-09-05, `decisions/redeploy-network.md:169`, `outstanding-items/reset-before-deploy.md` | Buried | It was never built and has no item. But the recovery button was rejected on 2026-09-06 because "the reset node" covers it (`outstanding-items/resolved.md:295`) | Ask: still wanted? If so, give it an item; if not, correct the rejection's reason |

### Mike's rulings, 2026-12-25

The table above is as it stood before these.

| # | Mike's words | Recorded in |
|---|---|---|
| 2.1 | Answering whether to record it, with changes: "a flow can override the board level wifi, but maybe with a warning popup. I can see a use can where I want to remotely change ssid's, which is a risk, but maybe what I want to do". Reverses his own "agreed" of 2026-11-13 on no override | `decisions/wifi-transport.md`; the September entries marked; the branch note is now on `main`, P1 |
| 2.2 | "list would be good" | Same |
| 2.3, 2.9 | No change asked for | Same; `security-policy.md` §3.5 |
| 2.4 | "board password is on only if if set". Then, on a board with none: "refuse. no password no access." Replaces "on by default" and the dev opt-out; today's behaviour stands | Same |
| 2.5 | "defer to backlog, but remember it this time" | `BACKLOG.md`, `security-policy.md` §4 |
| 2.6 | "fail well rather than work badly. I can't enumerate all the ways that the retry could go badly wrong, I think the dumb answer may be best. thoughts?" Then "yes" to: the board only starts a flow at boot if it has started successfully once | `decisions/board-recovery-and-commands.md`; the code contradicts it, so also `outstanding-items.md` |
| 2.7 | "wait until the actual requirement reveals itself, keeps as a note" | `outstanding-items.md`, as a note |
| 2.8 | "as above" | Same; the 2026-09-06 rejection corrected in `outstanding-items/resolved.md` |

### How this bears on 1.1 and 1.2

| Deploy choice | Over WiFi today | Once the board owns the network |
|---|---|---|
| Stop the flow, then receive (1.1 a) | The radio stays up, so the transfer can finish. If the new flow then fails, the board stays reachable until its next restart | Reachable |
| Receive, stop, start (today) | Same | Reachable |
| Restart on every deploy (1.2) | **A flow that fails to start leaves the board off the network** | Reachable, but the session drops, so the board must report the result when the editor reconnects |

So 1.1 can be ruled on now. If 1.2 becomes "restart", it has to wait for 2.1, at least for deploys over WiFi. A flow
that hangs the processor is not covered by any of these: that needs a watchdog (2.11).

### The branch note is out of date in two places

Both make the `mqtt_as` spike, its "main technical unknown", smaller than it says.

- It says stopping an MQTT flow turns the radio off, through `mqtt_as.close()`. ThingStudio doesn't call that:
  `ts_mqtt.py`'s `stop()` closes only the socket and leaves WiFi up (since 2026-09-25, confirmed on an ESP32-C3).
- It says the project avoids patching `mqtt_as` (2026-08-21). Mike reversed that on 2026-09-25, and the file carries
  local patches (2.12).

What's left for the spike is reconnection: `mqtt_as`'s `_keep_connected()` still manages the radio after an outage.

### Buried or stale

| # | Decision | Mike's words | Date and source | What disagrees | Proposal |
|---|---|---|---|---|---|
| 2.9 | A board's network can be changed over WiFi; if the new one can't be joined it goes back to the old one | "yes. It's caveat emptor, although less risky with a fallback ssid" | 2026-11-13, the chat above | Only in the branch note | Record with 2.1 |
| 2.10 | A stuck I2C device mustn't hang a flow | None quoted: raised by Mike 2026-08-16 | Resolved 2026-09-26, `outstanding-items/i2c-spi-sensor-nodes.md:22` | `outstanding-items.md:223` and line 6 of the same file still call it open | Mark both closed |
| 2.11 | No watchdog for a flow that hangs the processor | None quoted | Design doc lines 144 and 337 (post-MVP) | Nothing, but it has no backlog row | Name it in the 2.1 design session |
| 2.12 | `mqtt_as` may carry local patches | None quoted: "experiment, Mike's call" | 2026-09-25, `decisions/redeploy-network.md:344`, reversing 2026-08-21 (line 36) | The August entry isn't marked. `vendor/mqtt_as/README.md` lists the patches at line 18 and says "None" at line 106 | Mark the August entry; delete the README's old section |

### Recorded, and the code and docs agree

| # | Decision | Mike's words | Date and source |
|---|---|---|---|
| 2.13 | Fail well; don't chase every board's quirks | "it's better to have really clear error messages" | 2026-09-06, `decisions/redeploy-network.md`, `AGENTS.md` |
| 2.14 | Safe mode, Remove flow, stop to prompt, command box | "do all" | 2026-09-23, `decisions/board-recovery-and-commands.md` |
| 2.15 | Console messages are one line: what happened, what to do | "too wordy, human eyes will skip over them" | 2026-10-07, `decisions/editor-connect-errors.md`, `AGENTS.md` |
| 2.16 | A failure in the first ten minutes is a popup, not only a console line | None quoted | 2026-12-08, `decisions/first-ten-minutes-boards.md:16`. Records only: the code wasn't checked (topic 5) |

### Not covered

`origin/remote-display-spike` also holds dated rulings by Mike in `decisions/remote-display.md` and
`decisions/custom-firmware.md` that `main` lacks. They weren't compared one by one: do that under topics 5 and 10. The
behaviour in 2.6 and in the table above was read from the code, not run on a board.

## 3. Hardware resources and singletons

The rule itself is safe: `decisions/hardware-singletons.md`, `AGENTS.md`, the design doc and the user guide all have
it. What this topic found is code that stopped following it when the nodes became packages (October), with tests that
didn't notice. The rule's own words for two nodes on one pin: "Two nodes with the same settings share the driver" (the
session's wording, 2026-10-12, under Mike's rule).

"Tested" below means compiled with the real compiler in a scratch copy, and the output run on CPython with the repo's
mock `machine`. Nothing was run on a board.

### For Mike to rule on

| # | Decision | Mike's words | Date and source | Class | What disagrees | Proposal |
|---|---|---|---|---|---|---|
| 3.1 | Two nodes on one pin share one driver | "the singleton pattern for gpio and other unique hardware resources was decided on long ago. Why has it been lost?" | 2026-10-12, chat [ESP32C3 board definition](https://claude.ai/chat/f968421e-80a0-40f1-a55b-db61bb27801e); `decisions/hardware-singletons.md`, "Drivers on a pin" | Contradicted | Tested. **Two `interrupt` nodes, same pin and edge:** compiles, but each sets its own handler on the pin and the last one wins, so the first never sends. **Two `neopixel` nodes, same pin and settings:** compiles, but each has its own copy of the strip, so a one-pixel message to one wipes what the other drew. Neither gives an error. Both shared one driver until `c288a619` and `fc191e4a` (2026-10-16). `eswitch`, `ebutton` and `encoder` still share the driver | Outstanding item. Ask which: make them share, as the rule says, or refuse the second node |
| 3.2 | Whether each pin has its own config node | "GPIO, ADC and other hardware config nodes ... should be singleton nodes with no palette presence" | 2026-09-08, `decisions/hardware-singletons.md`, History. On 2026-10-12 he said "go ahead" to a plan that included "a keyed pin config with no palette presence, one per pin" | Reversed by the session | The same session built it without pin configs: each node keeps its own pin number, and the compiler compares them. It told him at the end; he went on to the next thing. The record gives the reason but not that it was the session's choice | Ask him to confirm it. Then say so in the record |
| 3.3 | A clash is caught before the deploy, not on the board | None quoted: part of the rule as written, "the compile-time claim catches the same thing before deploy" | 2026-10-12, `decisions/hardware-singletons.md` | Contradicted | Tested: two `display_spi` nodes on one bus with different **SPI mode** compile. The mode, added in November, is in the board's check but not in the compiler's (`hardware-shared.ts` `sharedSpi`), so the flow stops on the board at start | Outstanding item: add the mode to the claim. No interface change |
| 3.4 | A custom node that takes a pin in its own Python is caught when the flow starts | None quoted | `decisions/hardware-singletons.md`, "Custom nodes"; `user-guide/custom-nodes.md`, "Limitations" | Contradicted | Tested: caught only against another plain pin. Against a `pwm out`, an `adc` or an I2C bus on the same pin, nothing is caught, because each is filed under its own kind and builds its pins directly. A `pin` field with `pinUse` is checked properly | Correct the guide and the record now. Ask whether the board should check it too: that changes `runtime.shared()` or the generated code, so it needs his permission |

### Mike's rulings, 2026-12-25

The table above is as it stood before these.

| # | Mike's words | Recorded in |
|---|---|---|
| 3.1 | "share. KISS" | `decisions/hardware-singletons.md`; the code contradicts it, so also `outstanding-items.md` |
| 3.2 | "singletons are intrinsically more reliable and need less code to keep coherence - thoughts?" Then "yes" to: the SPI bus becomes a singleton config, in the backlog; plain pins stay as they are | `decisions/hardware-singletons.md`, `BACKLOG.md` |
| 3.3 | "it may be quite difficult to cover all the cases of a clash, because it depends on both mosi/moso and csi, let's leave it until we see real issues in the field. comes under the category of 'premature optimisations'" | `decisions/hardware-singletons.md`; a note in `outstanding-items.md` |
| 3.4 | "as 3" | Same. The sentence in `user-guide/custom-nodes.md` that promised the check is corrected |
| 3.5, 3.6, 3.8 to 3.10 | "yes", to the record fixes | `AGENTS.md`, `decisions.md`, `decisions/hardware-singletons.md`; 3.9 and 3.10 moved to `outstanding-items/resolved.md` |

### Buried or stale

| # | Decision | Mike's words | Date and source | What disagrees | Proposal |
|---|---|---|---|---|---|
| 3.5 | A UART is a singleton too | "It's a resouce that can only be configured once, so it's a singleton , isn't it?" | 2026-12-18, chat [LilyGO T-Call and SIM800L](https://claude.ai/chat/7c903998-a8f2-3a6c-a1da-77b009743d57) | Recorded in the History only. `AGENTS.md`, the rule at the top of the same file and the `decisions.md` index still list pin, ADC, I2C, SPI and PWM. The record quotes his question as a statement | Word the rule as his test, "anything that can only be set up once", so the next kind (I2S, on `midi-i2s-node`) is covered without a new entry. Fix the quote |
| 3.6 | How a node claims hardware | None quoted: he approved the `resources` field | 2026-10-16, `shared-resource-facility-scoping.md` §9 | `AGENTS.md` and the record still say to call `claimResource()`. A core package now declares `resources`; a custom node uses `pinUse` or its compile hook | One line in each |
| 3.7 | A display's DC and CS pins belong to that display alone | None: the session's design, reported to him | 2026-10-12, same chat as 3.1 | Tested: two `display_spi` nodes with the same CS and DC compile, since "same use" shares. Two nodes drawing on one panel may be wanted | Note only, unless he wants it refused |
| 3.8 | Two `adc` nodes on one pin with different settings | None | 2026-10-12, `decisions/hardware-singletons.md`, History, says the driver is claimed | Tested: they compile. The claim went when `adc` became a package (`58ff1efd`, 2026-10-21). Each node has its own bounds on one shared channel | Correct the record: sharing looks right here |
| 3.9 | ADC2 pins come from the processor files | None quoted | Resolved 2026-10-14, `outstanding-items/adc-esp32-adc2-pins.md` | `outstanding-items.md:539` still lists it as open | Close it |
| 3.10 | The AADC node, deferred | "Mike's call" (reported) | 2026-09-17 | `outstanding-items.md:235` says not started. The `adc` node is AADC, built 2026-10-12 | Close it |

### Recorded, and the code and docs agree

| # | Decision | Mike's words | Date and source |
|---|---|---|---|
| 3.11 | An I2C bus is one config per bus number | "I'd make an i2c bus a keyed singleton" | 2026-09-26, `decisions/config-nodes-tier1-scope.md:102` |
| 3.12 | "Singleton" means Hinch's pattern | "singleton means this", with the link | 2026-09-26, chat [ThingStudio MVP progress](https://claude.ai/chat/69b1f6f1-fbec-48fc-99d6-03dd1598cad6), same file, line 109 |
| 3.13 | One MQTT broker per flow, for now | "assume 1 mqtt broker for the moment ... for new users this is a trap" | 2026-10-29, same file |
| 3.14 | A modem owns its UART; a UART has one reader | None quoted: he approved `owner` | 2026-12-19, `decisions/hardware-singletons.md` |
| 3.15 | A display and a LoRa radio can't share an SPI bus | None quoted: "also allowed" | 2026-12-19, `decisions/radio-links.md:37`, `user-guide/nodes/lora.md` |
| 3.16 | A board file can free a pin its processor reserves | "this isn't a qio board, so why warn?", then "2" (the `free` list) | 2026-10-12, same chat as 3.1, `decisions/chip-board-definitions.md` |
| 3.17 | `interrupt` has no debounce | "interrupt does not need debounce now there is ebutton." | 2026-10-16, `decisions/node-authoring.md:853` |

### Not covered

- **Custom nodes get no bus checks** (`node-parity-remaining.md`, item 1). That's parity: topic 6.
- **WiFi as a singleton config.** Mike's rulings on 2.1 and 2.2 change who owns it, so it belongs to that design.
- **The `midi-i2s-node` branch** was read for I2S only.
- Whether `interrupt` and `neopixel` behaved properly with two nodes on one pin before 16 October wasn't tested.

## 4. Interface specs and their versions

References are to `main` at `f7b1dfdb`. **Nothing here reverses a ruling of Mike's.** Most spec changes since the
permission rule (2026-10-14) have his go-ahead in the spec, the commit or a decision file. The ones that don't are in
4.3.

"Tested" means in a scratch clone outside the repo: the editor's spec, protocol and compile-hook tests (17 files), the
26 device test files that run under MicroPython, the listener integration and exchange scripts (MicroPython 1.29.0
unix port), and the probes named in each row. All pass except the one in 4.5. The backend's tests weren't run, and
nothing ran on a board.

### For Mike to rule on

| # | Decision | Mike's words | Date and source | Class | What disagrees | Proposal |
|---|---|---|---|---|---|---|
| 4.1 | Say so when a deploy puts a library over the copy built into a ThingStudio image. Needs `HELLO` to list the built-in ones (`frozenDependencies`) | "You should get a warning." Then, to the protocol field: "Yes, add it" | 2026-11-13, `decisions/custom-firmware.md` and `hello-frozen-dependencies-briefing.md`, both on `origin/remote-display-spike` only (`454ef216`, `2eeb9eb1`). The original chat didn't turn up, so both are as those notes quote him | Lost from `main`; permission given, never reached the spec | Not in `main`'s protocol spec, code or decisions. Tested with the board's `deps.py`: after a newer copy is sent, the board loads it from `/lib` and `HELLO` shows one hash, so the editor can't tell. The console says only "sending ...". Already due: `threadsafe_event` changed on 2026-12-25 (`7fc341d4`) and no longer matches the published 16.0.0 images, so the next release will send it to every image board whose flow has an `inject` or `interrupt`. The runtime version didn't move, and the release check on images goes by version. `user-guide/custom-firmware.md:27` says Deploy doesn't send them | Record the rule on `main` now. Bring the field and the two warnings over as their own change, without the rest of the branch. Boards report it only from a rebuilt image, so rebuild the images for the next release: that also clears the `threadsafe_event` mismatch |
| 4.2 | What an unknown ESP32 variant (C6, H2, P4) is taken for | None: noted as needing "Mike's call on the board-descriptor spec" | 2026-09-30, `outstanding-items.md:177`; 2026-11-06, `release-0.12-plan.md:229` | Buried question | The spec says `match` is a substring, and `esp32.json` matches "ESP32". Tested: chip names ending `ESP32C6`, `ESP32H2` and `ESP32P4` all resolve to the classic ESP32, with its pins and native code type, and nothing is said. `AGENTS.md` says to expect unsupported boards | Allow the `match` rule in the spec to change, so that a variant with no file of its own resolves to "unknown, pick your board". No file format change |
| 4.3 | Whether the compile context spec is approved | Direction approved 2026-10-18. On building before the review: "the reason I let the implementation go ahead is so you had some concrete code to look at. I'm willing to risk the investment" | 2026-10-19, chat [Release docs and node parity](https://claude.ai/chat/42c00f20-2e7a-488a-9dac-042920dda89c) | Open: the review never came back to him | The spec, `interfaces/README.md` and `security-policy.md` still say draft, "a proposal, not a contract". But it is numbered 1.0, add-ons require it, and core nodes are built on it. Four additions have no permission on record either: `flow.links` (this spec, 2026-10-23), `runtime.settings` (runtime API, 2026-10-17; its scoping note says it needs his OK), and `runOnce` (2026-10-21) and the two-faced sink (2026-10-19) in the node descriptor. That's absence of a record, not proof: not every October session is in the project's chat search | Approve all five as they stand, and drop "draft" |
| 4.4 | Bring the specs and checks that have drifted back into line | None needed for fixing drift; asked because this session changes only the ledger | — | Contradicted (small) | 4.5 to 4.10 | One yes for the lot |

### Mike's rulings, 2026-12-25

The table above is as it stood before these.

| # | Mike's words | Recorded in |
|---|---|---|
| 4.1 | "agree to recommendations" | `decisions/custom-firmware.md`; not built, so also `outstanding-items.md`, due before the next release |
| 4.2 | "agreed (say install micropython yourself?)" | `decisions/chip-board-definitions.md`; not built, so also `outstanding-items.md`. Install firmware already says it for a chip with no image. A board that reports its chip has MicroPython on it, so that message needs other words |
| 4.3 | "agreed" | `decisions/subsystem-interfaces.md`; "draft" removed from the specs |
| 4.4 | "yes" | Done: 4.5 to 4.10 fixed the same day, and `BACKLOG.md` has a row for a flow file spec |

### Drift: fixes covered by 4.4

| # | Where | What disagrees | Fix |
|---|---|---|---|
| 4.5 | Protocol, exchange test | Tested: `device-runtime/test/test_exchanges.py` fails 1 of 13 (`deploy-one-piece`). `DEPLOY_ACK` gained `largestRamBlockBytes` on 2026-11-29 (`69175426`) and the test's list of memory figures to ignore didn't. It isn't in CI, so nobody saw. The board is right. The synth brief met this and named the wrong case | Add the field to the list: 13 of 13 in the scratch clone |
| 4.6 | Board descriptor, `processor.schema.json` | Tested: five built-in processors (ESP32, S2, S3, C3, C5) fail the published schema. `fastPins` accepts only named pins, not numbers, since 2026-10-14 (`79ec20b8`). The parser accepts both. The conformance test compares key names only | Accept numbers, and make the test check every built-in file against its schema |
| 4.7 | Node descriptor §3 | Says `eventSource` is only for a source and a sink has no outputs. §2, the schema, the code and the guide all allow the two-faced sink. §3's key list omits `runOnce`; `integer` isn't in the spec at all | Correct §3, add both |
| 4.8 | Compile context §3; `user-guide/custom-nodes.md:766` | Say a hook's `claims` are checked like a pin field. Tested on an ESP32-C3: claims on GPIO 99 (doesn't exist), GPIO 12 (flash) and `gpio2` (misspelt) all compile. Only clashes on identical text are caught | Correct both sentences. Checking them is parity item 1 (topic 6) |
| 4.9 | Stale statuses and numbers | Library format and node-descriptor §3.1 say "not yet released", runtime API §3 "not yet implemented": all shipped in 0.14.0. `interfaces/README.md` has the add-on loaders "to come" and Home Assistant "moving into core". Package index §4.2's table has node-descriptor 2.0 and board-descriptor 1.0 (now 2.1 and 1.2). Protocol §7.4 omits the second, 8 s wait for a board that is booting. `AGENTS.md` lists four specs of nine. `BACKLOG.md:34` lists the settings store as unbuilt | Correct each; in the package index, point at `versions.json` instead of copying it |
| 4.10 | `lora` in a board file (1.2) | Not in `user-guide/boards.md`, so someone writing a board file can't find it | Add it |

### Versions

`versions.json`, the spec headers and the CLI agree: node-descriptor 2.1, board-descriptor 1.2, the rest 1.0. No number
that an add-on depends on failed to move. Three things to know:

- **Core-only additions haven't moved the node-descriptor number.** `uart`, `owner`, `miso` and `config` in `resources`
  (18 and 19 December) stayed at 2.0. That is safe, because an add-on can't use them. The reason is written down only on
  `midi-i2s-node`, and it is the sessions' practice, not Mike's ruling.
- **`flow-file` 1.0 has no spec.** Add-ons can require it and Mike approved the table, but the format is described only
  in `user-guide/ai-authoring.md` and `flow-file.ts`. Proposal: a backlog row (with 4.4), no rush, since the format
  hasn't changed since October.
- **The protocol and Home Assistant specs aren't in the table**, so an add-on can't require them. No harm today, but
  `interfaces/README.md` says the table has every spec.

### Ruled on, not built yet (pending, not contradictions)

| Ruling | Specs it changes | Permission for the spec change |
|---|---|---|
| Stop the flow and remove it before sending; restart on every deploy; a cut-off deploy leaves nothing (`decisions/deploy-sequence.md`) | Protocol §5 "Nothing is repaired automatically", §7.3, §7.4, `states.json`, the exchange vectors. Needs a new way to stop the flow, and a way to report the result after the restart | Still to ask, once designed |
| Start a flow at boot only if it has started once (`decisions/board-recovery-and-commands.md`) | Protocol §7.3 step 4, "saved flow: the new flow" after a failed start | Same design |
| The board owns its WiFi, with a list of networks (`decisions/wifi-transport.md`) | Protocol: `SET_BOARD_SETTINGS` (USB only today), `wifiProvision`, `HELLO` | Still to ask, once designed |
| The SPI bus becomes a config (`BACKLOG.md:47`) | Node descriptor, the `spi` resource. It can already take its bus from a config (`config`, 2026-12-19), so the change may be small | Still to ask |

**Waiting for his wording or a design, not ruled on:** Home Assistant `o.sw` and `dev.sw` (D2); request ids in protocol
replies; a spec for the backend leg; a descriptor key for custom display nodes.

### Only on an unmerged branch

| Branch | Spec change | Permission | State |
|---|---|---|---|
| `midi-i2s-node` | Node descriptor: `optional` on an `i2c` resource | "yes", 2026-12-25, chat [I2S MIDI synth node](https://claude.ai/chat/245f936d-0cb5-3a34-a2f1-2085bbf8a9dd) | Arrives with the merge. Nothing to do here |
| `remote-display-spike` | Protocol: `HELLO.frozenDependencies` | "Yes, add it" | 4.1 |
| `remote-display-spike` | A new spec, `remote-display/` (draft) | Given for the spec as a whole (`remote-display-scoping.md`, position 6) | Waits for that work. It holds one unanswered question to him: the spec's widget names (`histogram`, `slider`) differ from the ones sent (`trend`, `ctl`) |

No other unmerged branch touches `interfaces/`.

### Recorded, and the code and docs agree

| # | Decision | Mike's words | Date and source |
|---|---|---|---|
| 4.11 | Add-ons depend on spec versions, not on the App's version | "it's min custom node spec etc. the internals of ts don't bother it" | 2026-12-18, chat [Package-index-spec briefing](https://claude.ai/chat/b2cf3615-bf66-3ac3-88c8-3757736adc18), `package-index/SPEC.md` §4.2 |
| 4.12 | An example that needs a newer built-in node isn't covered by a version | "caveat emptor for the others ... so long as the 'fail well' principle applies I think that's ok" | Same chat |
| 4.13 | The protocol's state machines are data, and both sides run them | None quoted | 2026-10-24, `decisions/subsystem-interfaces.md` |
| 4.14 | The link frame carries the chip ID, and an optional label | None quoted: "Mike allowed the frame change" | 2026-12-19, `decisions/radio-links.md`. Tested: `ts_link` 12 of 12 against the vectors |
| 4.15 | Every source has a topic (node-descriptor 2.1) | None quoted: "the interface change you approved" | 2026-12-20, chat [Neopixel hex color payload error](https://claude.ai/chat/fc7f936b-e066-3a14-94b0-63b94a56db2b) |

### Noted for other topics

- **Topic 6 (parity):** `claims` from a hook aren't checked against the board (4.8).
- **Topic 7 (security):** `thingstudio-compile` has no time limit on a compile hook, though the spec and guide say one
  that runs too long is stopped. Tested: a hook that loops forever was still running at 25 s. `security-policy.md`
  lists it as a known gap.
- **Topic 8 (runtime versions):** a library can change with no version bump, so nothing prompts an image rebuild (4.1).
  The spike branch uses 15.1.0 and 16.1.0 for its own changes, and `main` has used 15.1.0 for something else.

### Not covered

Package index, library format and Home Assistant were checked for versions, status and permission only, not line by line
against the code. The browser half of the compile hook wasn't run.

## 5. First ten minutes and board install

References are to `main` at `a7d63f6a`. The rules are in `docs/first-ten-minutes.md` and
`decisions/first-ten-minutes-boards.md`. "Tested" means in scratch copies outside the repo: `/setup` in headless Chrome
with a stand-in for the board and the flasher, and the editor's and backend's own functions called directly. Nothing
ran on a board. The existing install, firmware, raw-REPL, diagnosis and version tests pass (137 editor, 115 backend).

### For Mike to rule on

| # | Decision | Mike's words | Date and source | Class | What disagrees | Proposal |
|---|---|---|---|---|---|---|
| 5.1 | Recovery advice starts with unplugging the board | "I had to powercycle the c3, other boards need boot mode." On the "press reset" line: "should also say. or power cycle the board, which is what I had to do" | 2026-11-30, chat [Count boards reached briefing](https://claude.ai/chat/427709aa-73a2-4a21-b37a-2fb8b34fe0d5); rule in `docs/first-ten-minutes.md` | Contradicted | Tested. The page text was fixed, the popups weren't. A failed Connect, on `/setup` and in the App, says only "Hold BOOT, tap RESET, release BOOT". "No reply" and three Install runtime failures say only "Press reset", and a Pico has no reset button. `in-your-browser.md` ("An ESP32 doesn't answer") and `debugging.md`'s table say the same. A 2026-12-08 session put reset first (`board-diagnosis.ts:70`), with no sign he was asked | The rule stands. Every one of these says unplug and plug back in first, then reset or BOOT |
| 5.2 | A chip the App has no image for | None quoted: "refuse", point at micropython.org, "then use **Choose a file…**" | 2026-10-24, `editor-firmware-flashing-scoping.md`, "Answers and decisions"; `decisions/editor-firmware-flashing.md` | Contradicted | Tested with an ESP32-C6. The App says "write it with Advanced…". Advanced asks for the chip family, and C6 isn't in the list. By reading: picking another family ends in "Choose ESP32-C6 as the chip family". So the user goes round in a circle. `/setup` gets it right: it sends them to Espressif's own tools | The App says what `/setup` says. Do it with 4.2, which is about the same chips |
| 5.3 | A failure in the first ten minutes is a popup | None quoted: "When flash, runtime install or deploy stops, the editor shows the failure in a dialog the user has to dismiss" | 2026-12-08, `decisions/first-ten-minutes-boards.md` | Contradicted | Tested on `/setup` in a 1100 x 760 window. No popup for: a chip with no image, an image that won't download (404 or no network), a damaged image, or a failed Pico download. The message goes to a line at the foot of the page, off screen in every case, so Write it looks dead. The App shows popups for a failed write, but not for the unknown chip | Popups for all of these |
| 5.4 | Correct what has gone stale | None needed; asked because this session changes only the ledger | — | Contradicted (small) | 5.5 to 5.10 | One yes for the lot |

### Mike's rulings, 2026-12-28

The table above is as it stood before these. Mike answered "yes" to each.

| # | Recorded in |
|---|---|
| 5.1 | `decisions/first-ten-minutes-boards.md`; not built, so also `outstanding-items.md` |
| 5.2 | `decisions/editor-firmware-flashing.md`; not built, so added to the C6 item in `outstanding-items.md` |
| 5.3 | `decisions/first-ten-minutes-boards.md`; not built, in the same outstanding item as 5.1 |
| 5.4 | Done the same day: 5.5 to 5.10 fixed, 5.11's two launch items added |

### Stale: fixes covered by 5.4

| # | Where | What disagrees | Fix |
|---|---|---|---|
| 5.5 | `outstanding-items.md:163` (P2), `installing-micropython.md:69` | Say a local copy of our classic ESP32 image is written at the wrong address unless you type `0x0`. Fixed 2026-11-29 (`70714938`). Tested: the file is recognised as one for address 0 | Close the item, drop the advice for the App; the by-hand esptool command keeps `0x0` |
| 5.6 | `installing-micropython.md:67` | Calls the ESP32-C5 "a chip with no pinned build yet". It has had our own image since 0.12 | Name no chip |
| 5.7 | `outstanding-items.md:507` | "Install MicroPython from the editor", post-MVP on his call of 2026-10-01. He reversed that on 2026-10-24 (flashing "comes first") and it shipped | Close, with a pointer |
| 5.8 | `outstanding-items.md:77`, `decisions/editor-firmware-flashing.md:44` | Still ask whether the App's Install firmware should open Set up a board. On 2026-12-09 the App got its own version of that page's steps instead (Mike: "very slick", of the page) | Close both |
| 5.9 | `outstanding-items.md:100` | "Count boards reached": the code half was built 2026-11-30. Only the server's import filter may be left | Cut to that |
| 5.10 | `decisions/editor-connect-errors.md`, comments in `connect-error-help.ts` and `main.ts` | Say direct Web Serial is a frozen fallback with no new investment. Reversed 2026-11-18, and marked so only in the runtime install record | Mark as replaced for ThingStudio Web |

### Buried

| # | Decision | Mike's words | Date and source | What disagrees | Proposal |
|---|---|---|---|---|---|
| 5.11 | Homebrew, and Windows on real hardware, come before the launch | None quoted | 2026-10-05, `decisions/launch-scope.md`; 2026-09-30, `decisions/packaging.md` ("Homebrew stays in MVP") | Neither is in `outstanding-items.md` or `BACKLOG.md`, only in a brief from before the launch plan. No note found of a person having run it on Windows | Add both as launch items (with 5.4) |

### Ruled on, not built yet (pending, not contradictions)

- **A double-click App on macOS and Windows**, with the DMG leading in Getting started (2026-11-25,
  `decisions/packaging.md`). It's in `BACKLOG.md`. Getting started leads with the package, which is right until then.
- **A second newcomer test**, with someone from the target group. The first took 27 minutes with coaching, against a
  target of 15 with none, and nobody has repeated it since the docs and the installer changed.

### Recorded, and the code and docs agree

| # | Decision | Mike's words | Date and source |
|---|---|---|---|
| 5.12 | Getting started is one straight line and opens with the list of steps | "the narrative flow has to be a straight line" | 2026-10-01, chat [Newcomer test debrief](https://claude.ai/chat/ebc6bcec-4a1c-4cfd-af7a-4dc9fbcd4a16) |
| 5.13 | The package download comes before `curl … \| sh` | "*remember* curl ... \| sh is regarded as dangerous nowadays" | Same chat |
| 5.14 | Don't send the reader back and forth between computer and board | "the manual in general shouldn't break the logical folow unecessarily" | 2026-10-11, chat [Documentation style guide review](https://claude.ai/chat/a90518f6-d94e-451f-9858-a45437196927) |
| 5.15 | Instructions are never grey | None quoted | 2026-11-30, `docs/first-ten-minutes.md`. Checked in the styles of `/setup` and the editor's dialogs |
| 5.16 | After the firmware is written, a popup or button offers Install runtime | "after a flash of firmware, a popup should tell me that I should install the runtime" | 2026-11-30, chat [Count boards reached briefing](https://claude.ai/chat/427709aa-73a2-4a21-b37a-2fb8b34fe0d5) |
| 5.17 | After Install runtime on `/setup`, a popup opens the editor | "make open editor a popup after the runtime message" | 2026-12-09, `editor/src/install/main.ts` |
| 5.18 | ESP32s without PSRAM are pointed at our own image | "We strongly suggest that you flash these boards with one of our custom micropython images" | 2026-11-06, chat [Firmware family build plan](https://claude.ai/chat/74c56498-25ab-4b81-8476-9276730c3da1) |
| 5.19 | Code decides by kind of USB connection, never by board name | None quoted | 2026-12-08, `decisions/first-ten-minutes-boards.md`. Read in the flashing and install code |

### Noted, no ruling found

- **Getting started's six steps are for the App.** ThingStudio Web is one link above them, though the first-ten-minutes
  brief says most newcomers start there. No record of him choosing either way for the docs.
- **In the editor, Install runtime ends with a console line** ("Click Connect"), not a popup. He asked for the popup on
  `/setup` only.

### Not covered

The installers themselves, the signed catalogue (topic 7) and image rebuilds (topic 8). The 9 December work was done
in Claude Code on the mini, whose chats can't be searched from here, so his words from that day are as the notes
quote them.

## 6. Custom and built-in node equivalence: what to check

Not trawled yet. Mike, 2026-12-25: "ensure that custom and builtin node equivalence is on the list to check".

- Every time he asked for equivalence, or was told it existed, against what was true then. Start with chat
  [Latest briefing and pages commands](https://claude.ai/chat/371e9c49-c344-3aa3-aa29-768590991d44), 2026-12-21.
- The 21 gaps in `node-parity-remaining.md`: still accurate, and is each one a decision of his or a session's? The same
  for its "Different on purpose" list, and for every field marked core-only in the node-descriptor spec.
- Any doc that claims equivalence, or promises a custom node something only a built-in gets.
- Already found: custom nodes get no bus checks (topic 3), and a hook's `claims` aren't checked against the board (4.8).

## Why decisions went missing (running count)

| Way | Count | Rows |
|---|---|---|
| A later ruling recorded without marking the earlier one | 4 | 1.1, 1.2, 2.12, 5.10 |
| Recorded only on a branch that was never merged | 7 | 2.1 to 2.5, 2.9, 4.1 |
| Recorded under another topic's file, so the item it settles never heard | 1 | 1.2 |
| Ruling, proposal or question left in an outstanding item or a brief | 7 | 1.3, 1.4, 1.5, 2.7, 2.8, 4.2, 5.11 |
| Item settled, but still listed as open | 7 | 2.10, 3.9, 3.10, 5.5, 5.7, 5.8, 5.9 |
| A session's design credited to Mike | 2 | 1.3, 2.5 |
| Built differently from what he approved, and mentioned only at the end | 1 | 3.2 |
| Rule recorded, but a later change to the code broke it and no test failed | 4 | 3.1, 3.3, 3.8, 5.2 |
| Rule recorded, but applied in only some of the places it covers | 2 | 5.1, 5.3 |
| Rule extended in its history, but not in the rule itself | 2 | 3.5, 3.6 |
| Built ahead of a review he was meant to give, and never brought back | 1 | 4.3 |
