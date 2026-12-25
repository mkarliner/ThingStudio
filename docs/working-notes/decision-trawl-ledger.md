# Decision trawl: ledger

Status: started 2026-12-25. Working from `lost-decisions-trawl-briefing.md`. Nothing here is settled by being written
here: each open row waits for Mike's ruling. File and line references are to `main` at `b228eda3` (topic 3:
`11f6384f`).

Classes (from the brief): **Recorded**, **Buried**, **Lost**, **Reversed**, **Contradicted**.

## Progress

| Topic | Trawled | Ruled on |
|---|---|---|
| 1. Deploy and the flow lifecycle | 2026-12-25 | 2026-12-25 (1.1 to 1.3) |
| 2. Fault handling and recovery | 2026-12-25 | 2026-12-25 |
| 3. Hardware resources and singletons | 2026-12-25 | 2026-12-25 |
| 4. Interface specs and their versions | no | |
| 5. First ten minutes and board install | no | |
| 6. Node parity, "everything is a plugin" | no | |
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

## Why decisions went missing (running count)

| Way | Count | Rows |
|---|---|---|
| A later ruling recorded without marking the earlier one | 3 | 1.1, 1.2, 2.12 |
| Recorded only on a branch that was never merged | 6 | 2.1 to 2.5, 2.9 |
| Recorded under another topic's file, so the item it settles never heard | 1 | 1.2 |
| Ruling or proposal left in an outstanding item or a brief | 5 | 1.3, 1.4, 1.5, 2.7, 2.8 |
| Item settled, but still listed as open | 3 | 2.10, 3.9, 3.10 |
| A session's design credited to Mike | 2 | 1.3, 2.5 |
| Built differently from what he approved, and mentioned only at the end | 1 | 3.2 |
| Rule recorded, but a later change to the code broke it and no test failed | 3 | 3.1, 3.3, 3.8 |
| Rule extended in its history, but not in the rule itself | 2 | 3.5, 3.6 |
