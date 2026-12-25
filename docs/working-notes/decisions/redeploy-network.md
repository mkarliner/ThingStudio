# Decisions — Redeploy / network fault handling

Status: detail file, split out of `decisions.md` on 2026-09-06 to keep that index quick to read — content below is unchanged from what previously lived inline there under this same heading. See `decisions.md` for the index, the log's scope boundary, and its maintenance rule.

- **2026-08-20 — Explicit cleanup registry (`runtime.register_cleanup`/
  `cancel_running`), not GC-timing reordering, fixes the redeploy socket
  leak.** A `gc.collect()` reorder would only make the `EADDRINUSE` flake
  less frequent, still relying on incidental collection timing for
  something that needs to be deterministic. `redeploy-cleanup-and-
  network-fault-detection-briefing.md` Problem 1, `runtime.py`.
- **2026-08-20 — `wifiConfigId` made mandatory for `wifi_status`/
  `udp_send`/`udp_receive` (Option B), reversing the config-node
  briefing's "optional" call.** The optional/implicit fallback was
  exactly what let `wifi_status` report a connection the flow never
  declared. `http_request` is untouched (still unmigrated to config
  nodes at all). Mike's own explicit sign-off, not a default. Same
  briefing, Problem 2b; see `config-node-and-palette-implementation-
  briefing.md`'s own retroactive note.
- **2026-08-20 — WiFi config `security` field: `"password"` (default) |
  `"open"` | `"unmanaged"`, not just the two the briefing scoped.** The
  third state (`"unmanaged"` -- no managed connection, ride on whatever
  the device already has) is the explicit, labeled replacement for what
  an omitted `wifiConfigId` used to mean implicitly, kept specifically so
  Option B's mandatory-config rule doesn't foreclose a future captive-
  portal/AP-fallback WiFi provisioning flow (raised by Mike 2026-08-20,
  not built or scoped -- see `outstanding-items.md`). An empty password
  on a `"password"`-security config is a compile-time `CompileError`.
  `config-types.ts`, `wifi-status.ts`.
- **2026-08-20 — Network OSError messages re-raised with host:port
  context, `udp_send`/`udp_receive` only.** `http_request`/`mqtt-
  shared.ts` left untouched -- the briefing flagged touching them as a
  judgment call, not mandated; not done this session, still open for
  whoever picks it up next.
- **2026-08-21 — "sta is connecting, cannot set config" deploy failure
  (real hardware, `mqtttest.flow.json`) fixed on Thingstudio's own side,
  NOT by patching the vendored `mqtt_as` -- reversing this same day's
  earlier call to patch it, on Mike's own explicit direction after he
  reviewed the library's own issue history.** Root cause, confirmed by
  reading the vendored source directly: mqtt_as's `wifi_connect()` (ESP32
  branch) does `s.active(True)` then unconditionally
  `s.connect(self._ssid, self._wifi_pw)`, with no check for a connect
  already in progress; `s.active(True)` alone can trigger ESP-IDF's own
  NVS-cached auto-reconnect from a previous deploy's saved station config,
  and if that's still resolving when the very next line fires its own
  connect, ESP-IDF refuses the second connect's config-set. Ruled out
  first: not a cross-node-type race (wifi_status/http_request/udp_send/
  udp_receive vs. mqtt_as's own connect) -- the reproducing flow has only
  `mqtt_publish`/`mqtt_subscribe`, sharing one `wifiConfigId`/
  `brokerConfigId`, and the existing lock/dedup mechanism
  (`mqttEnsureConnectedSnippet`) was already working correctly, so the bug
  is entirely inside `wifi_connect()` itself.
  A local patch to the vendored file (adding the missing guard, mirroring
  the ESP8266 branch's own existing `isconnected()` check a few lines
  above) was drafted, applied, and delivered -- then reverted the same
  day. Mike reviewed this library's own GitHub issue history and found
  this exact class of fix (an `isconnected()`/connecting-state guard on
  the ESP32 branch) already raised more than once
  ([peterhinch/micropython-mqtt#59](https://github.com/peterhinch/micropython-mqtt/issues/59),
  [#61](https://github.com/peterhinch/micropython-mqtt/issues/61), and a
  `_is_connecting`-flag variant discussed in
  [#57](https://github.com/peterhinch/micropython-mqtt/pull/57)) without
  landing in the base implementation -- his call was not to carry a
  diverging local patch against the maintainer's evident preference, and
  to fix this entirely on Thingstudio's own side instead.
  `mqttWifiPrecheckStatement()` (`mqtt-shared.ts`) is that fix: a
  module-scope statement, emitted by every mqtt_publish/mqtt_subscribe
  node (deduped to one occurrence per flow via the existing `mergeSetup`
  mechanism), that WAITS OUT -- never cancels -- any WiFi connect already
  in progress, bounded, before mqtt_as's own async `.connect()` ever gets
  a chance to run. Waiting rather than cancelling is what keeps this safe
  for a flow that also has wifi_status/http_request/udp_send/udp_receive:
  those issue their own real `.connect()` call in their own module-scope
  setup, and a cancel-based approach (the reverted vendored-file patch)
  would have risked tearing down another node's legitimate, still-
  resolving connect attempt; a wait can only let something already
  destined to finish, finish, before mqtt_as's own connect call runs.
  Deliberately gated to `sys.platform == "esp32"` -- the underlying race
  is an ESP-IDF-specific behavior, and `network.STAT_CONNECTING` isn't
  confirmed present on every MicroPython port this project targets (the
  vendored file's own code only ever references that constant inside its
  own `if ESP32:` branches). Verified against the real reproducing flow:
  compiled `mqtttest.flow.json`'s equivalent graph and confirmed the
  precheck statement appears exactly once, ahead of the client-setup
  code, in the generated source (`ast.parse`-checked). 273/273 editor
  tests still pass (existing tests updated to look up the client-setup
  statement by content rather than a fixed array index, since the
  precheck statement is now emitted first). The vendored file itself is
  back to byte-identical-with-upstream; `device-runtime/src/vendor/
  mqtt_as/README.md`'s "Local patches" section now says so explicitly and
  points here. Filing an issue upstream (not a PR, given the history) may
  still be worth doing independent of our own fix -- Mike's call, not
  decided either way this session -- see `outstanding-items.md`.
- *(WiFi ownership replaced 2026-12-25: the board owns the network, `wifi-transport.md`. Not built.)*
  **2026-09-04 — `wifi_status` made the flow's sole owner of WiFi
  credentials; `udp_send`/`udp_receive`/`mqtt_publish`/`mqtt_subscribe`/
  `http_request` lose their own independent `wifiConfigId`.** Mike's own
  real-hardware finding: nothing stopped a flow's `wifi_status` node
  being set to `"unmanaged"` while an `mqtt_publish` node in the same
  flow independently referenced a different WiFi config with real
  credentials -- two disagreeing claims about the one physical radio.
  Fixed via a new `ctx.findNodesOfType()` (`node-definition.ts`/
  `compile.ts`) and `wifi-status.ts`'s `resolveFlowWifiCredentials()`,
  which every other network node type now calls instead of resolving its
  own config reference; requires exactly one `wifi_status` node per flow
  (Mike's explicit "assume one interface for now"), a `CompileError` for
  zero or more than one. Deliberately not a one-way door against a later
  multi-interface extension (CLAUDE.md's dead-end principle) -- see full
  reasoning in `outstanding-items/wifi-single-owner-fix.md`. `wifi_status`
  itself keeps its name and its own `wifiConfigId` unchanged -- Mike's
  explicit call not to rename it this session. No real-hardware pass of
  this specific change yet -- flagged, not assumed safe.
- **2026-09-05 -- runtime/editor version-check gap closed with two
  layers, both kept, neither replacing the other: the existing manually-
  bumped semver stays (with a new CLAUDE.md rule for when to bump it),
  plus an automatic git-SHA marker as a non-blocking backstop -- a raw
  content hash rejected outright.** Surfaced by a real hardware failure:
  `register_trigger` landed in `runtime.py` (2026-09-02) without
  `_RUNTIME_VERSION`/`EDITOR_TARGET_VERSION` being bumped, so a stale
  RP2040 board's HELLO still read `0.1.0`, `decideDeploy` said
  "compatible," and the flow crashed with `AttributeError: 'module'
  object has no attribute 'register_trigger'`. Mike's own explicit call,
  having been offered a hash-only option: a content hash can't
  distinguish a real behavioral change from a harmless comment/rename
  edit (both would just read "different"), so it was rejected in favor
  of keeping semver as the actual compatibility decision, backed by a
  documented rule for deciding when a `device-runtime/src` change is
  breaking (CLAUDE.md's "Device-runtime version bump discipline" --
  given `decideDeploy` only gates on `major`, the rule is blunter than
  textbook semver: any codegen-visible change gets a `major` bump, not a
  `minor` one, since `minor`/`patch` bumps give zero actual protection
  today). Mike also asked for the git-SHA marker "for belt and braces" on
  top of the rule, not instead of it -- `test-flows/deploy_runtime.py`
  now stamps a board with `device-runtime/src`'s git SHA at push time;
  HELLO gains an optional `runtimeBuild` field echoing it; `version.ts`'s
  `checkRuntimeBuild` compares it to the editor's own build-time SHA
  (`vite.config.ts`'s `define`) and logs a warning, never blocks a
  DEPLOY. `messages.py`/`messages.ts`, `codec.ts`, `listener.py`,
  `deploy_runtime.py`, `vite.config.ts`, `main.ts`.
- **2026-09-05 -- new `HELLO_REQUEST` message (editor -> device, number
  10) added specifically to solve "get the editor to a known state after
  connecting/reconnecting, with no reset," kept deliberately separate
  from `reset-before-deploy.md`'s bigger, still-unscoped idea.** Surfaced
  by the RP2040 hardware pass: the Pico W has no reset button, and
  `_send_hello()` only ever runs once, at boot -- a reconnecting editor
  (or a board that's simply been running a while) had no way to learn
  the device's current version/build/free-memory state without a
  physical reset. Mike's own framing, correcting an earlier version of
  this idea from me that conflated two different problems: this is
  explicitly NOT about getting newly-pushed `runtime.py` code running
  (that genuinely needs a reboot, and native-USB boards drop their
  connection on any real reset regardless of what triggers it -- a
  separate, harder problem `reset-before-deploy.md` already flags with
  its own open protocol-shape questions); it's only about reaching a
  known state with an already-running device, no side effects at all (no
  redeploy, no runtime reload). Device-side: `listener.py`'s dispatch
  just calls the same `_send_hello()` boot already uses -- deliberately
  no separate code path to keep in sync. Editor-side: the Connect handler
  now actively requests a HELLO instead of passively hoping one arrives
  (a passive wait could only ever catch a boot-time HELLO by lucky
  timing), plus a standalone "Check status" button for use any time.
  Numbered after `TRIGGER`, same append-only convention -- an old
  listener.py just logs `LISTENER_IGNORED`, no version bump needed
  (matches `TRIGGER`'s own precedent, CLAUDE.md's bump-discipline rule
  doesn't apply to protocol additions an old device degrades safely on).
  `messages.ts`/`messages.py`, `codec.ts`, `listener.py`, `main.ts`,
  `index.html`.
- **2026-09-05 -- boot-time flow auto-resume built: a persisted flow
  (`/_flow.mpy`) now restarts on any cold boot, not only on a live
  DEPLOY.** Mike's own explicit, unambiguous call, surfaced while
  scoping how far to take a flow-triggered reset-node idea (itself
  prompted by a real RP2040 finding -- stuck `wifi_status` oscillation
  under invalid-then-corrected credentials, clearing only on a power
  cycle, never a redeploy): "not persisting flows to survive reset or
  power cycle is pretty fundamental. fix it." Before this, every
  reset/power-cycle silently lost the running flow until a human
  noticed and manually redeployed, even though the compiled bytecode
  itself survived on flash the whole time -- `_handle_deploy` only ever
  ran `import _flow` in response to a live DEPLOY message arriving over
  an already-open connection, never at boot. Fixed with a new
  `listener.py` function, `_resume_flow()`, called once from `main()`
  before `run_forever()` starts (same synchronous-task-scheduling timing
  `_listener()`/`_heartbeat()`/`_send_hello()` already use): checks
  `_FLOW_PATH` for a persisted flow and imports it exactly the way
  `_handle_deploy` does, degrading to a logged no-op (never a boot
  failure) when the file is absent or corrupt/incompatible. Deliberately
  not routed through `_handle_deploy()` itself -- no incoming DEPLOY
  message to acknowledge, nothing running yet to cancel, no live
  connection this early in boot to send a DEPLOY_ACK to anyway.
  Confirmed against a real MicroPython unix-port build + real
  mpy-cross-compiled flows (not just `py_compile`):
  `test_listener_integration.py`'s `test_boot_time_flow_auto_resume`
  deploys once, kills that listener process, starts a brand new one
  against the same on-disk flow file with no second DEPLOY sent, and
  confirms the flow runs again; a second test confirms a corrupt
  persisted flow file doesn't block boot. Explicitly does NOT resolve
  `reset-before-deploy.md`'s own bigger, still-unscoped idea (DEPLOY_ACK
  semantics across a reset, host tooling tolerating a connection drop) --
  it closes exactly the one prerequisite that idea's own "not a
  one-liner" list already named, and separately makes the reset-node
  idea viable (a reset no longer loses the running flow). See
  `reset-before-deploy.md`'s 2026-09-05 update. `listener.py`,
  `test_listener_integration.py`.
- **2026-09-05 -- `messages.encode_message_body` now drops any
  `None`-valued key before CBOR-encoding, instead of passing it through
  to `cbor.encode` verbatim.** Found while building the real MicroPython
  toolchain to verify the auto-resume work above: `cbor.py` has no
  null/undefined support at all (by design -- its own header says this
  protocol's optional fields are meant to be omitted from the map
  entirely, never encoded as CBOR null), but `_send_hello()` was
  unconditionally sending `"runtimeBuild": _RUNTIME_BUILD`, which is
  `None` on any board with no `_runtime_build.txt` marker file. That
  raises `TypeError` inside `cbor.encode`, silently swallowed by
  `_send_message_safe` -- HELLO would never have actually reached the
  wire on exactly the boards this field was least tested against
  (anything bootstrapped before 2026-09-05, or pushed without git
  available). Fixed at the general encode path rather than patched
  around at the one call site, symmetric with the read side's own
  `_expect_optional_string`/`expectOptionalString`, which already treat
  "missing key" and "explicit None" as the same "not provided" case.
  Caught only because this session ran the actual off-device test suite
  against a real build rather than relying on `py_compile` alone -- see
  `learnings.md`. `messages.py`.

- **2026-09-05 -- flow identity: a stable, user-edited `flowName` (flow
  file + wire protocol) plus a per-deploy `deployId` (uuid, wire protocol
  only) -- deliberately two different kinds of identifier, not one.**
  Direct follow-on to boot-time flow auto-resume: once a flow can survive
  a reset, "is the flow running on this board the one I have open"
  becomes a real, recurring question, not hypothetical. Mike's own
  explicit call, correcting my initial framing (which had the uuid as the
  stable identity and the name as derived): "stable name, per deploy
  uuid. otherwise how do I know which flow to load in the editor?
  matching uuid against flow files would be painful" -- there's no index
  of flow files by uuid to search, so the field meant to be read by a
  human (which flow is this) has to be the human-chosen name, not an
  opaque generated id. `flowName` lives in the flow file itself
  (flow-file.ts, new `DEFAULT_FLOW_NAME`-backed field, a new toolbar text
  input in `index.html`/`main.ts`) and travels with every DEPLOY;
  `deployId` is a fresh `crypto.randomUUID()` main.ts generates on every
  single Deploy click, identifying *that one deploy action* -- redeploying
  the identical, unchanged flow twice still gets two different deployIds.
  Both come back out in HELLO as `currentFlowName`/`currentFlowDeployId`
  (null together = no flow has successfully started this boot), purely
  informational like `runtimeBuild`'s own check -- never gates a DEPLOY.
  Device-side: `listener.py` persists both to a new sidecar file
  (`_flow_meta.json`, alongside `_flow.mpy`/`_flow_static.bin`) on a
  successful deploy, recovers it in `_resume_flow()` on boot, and
  explicitly clears it (`_set_current_flow(None, None)`) right after
  `cancel_running()` in `_handle_deploy` -- a fixed pre-existing gap found
  while building this: a failed redeploy used to leave the OLD flow's
  identity looking "current" even though it had already been cancelled.
  Both new DEPLOY fields are optional/nullable on decode (an old editor
  that predates this feature still deploys fine against a new
  device-runtime), same additive-field convention as `runtimeBuild` --
  no version bump needed. Verified against the real MicroPython
  toolchain, not just `py_compile`: a new integration test deploys a
  named flow, kills that listener process, starts a brand new one, and
  confirms the SAME name/deployId come back in the boot HELLO with no
  second DEPLOY sent; a second new test confirms a failed redeploy
  reports no flow running, not the stale old one.
  `flow-file.ts`, `messages.ts`/`messages.py`, `codec.ts`, `listener.py`,
  `main.ts`, `index.html`.

- **2026-09-06 -- fail well rather than chase every board's idiosyncrasies: the ESP32 wifi-ordering race stays a
  documented limitation, not a design to keep iterating on.** Direct response to the ESP32 leg of the
  wifi_status-vs-mqtt_as ordering-race fix failing retest (2026-09-05,
  `outstanding-items/wifi-status-mqtt-connect-ordering-race.md`) after already holding on RP2040 -- the fix
  narrows the race but doesn't eliminate it against ESP32's ESP-IDF WiFi stack. Mike's own words: "the general
  rule, 'fail well rather than work badly' stands. there are a lot of boards, all with different idiosyncrasies.
  Rather than play whack-a-mole and try to make all cases work, it's better to have really clear error messages."
  Generalized into a standing project rule, not just this one bug: `CLAUDE.md`'s "Engineering priority: fault
  handling over happy-path behavior" section now has a corollary saying so explicitly. Concretely for this bug:
  the current state -- a clean, attributed `NODE_ERROR` with host:port context, thanks to the same week's Problem
  2a loud-error work, rather than the original raw `OSError: Wifi Internal State Error` crash -- is accepted as
  the resting state on ESP32; none of the candidate ordering-guarantee redesigns in the detail file's own "What a
  real fix looks like" section are being pursued. Not a blanket rule against ever fixing a board-specific bug (a
  real, cheaply-fixable one still gets fixed) -- a call on where further effort on THIS one actually pays off.

- **2026-09-11 -- `wifi_status` defers connection ownership to `mqtt_as` entirely (not just credentials) when the
  flow has any mqtt node -- the credentials fix (2026-09-04, above) turned out to be only half the job.** Found by
  Mike on real hardware via the new connection-status dots (`outstanding-items/node-status-indicators.md`): WiFi
  visibly cycling up/down with no real signal problem, once mqtt nodes were in the flow. Root cause: unifying
  *credentials* onto `wifi_status`'s own resolved config (2026-09-04) never touched *connection ownership* --
  `wifi_status`'s own setup statement still independently called `.connect()` once at flow start, while `mqtt_as`
  (vendored, `mqtt_publish`/`mqtt_subscribe`) separately drives its own connect plus a background
  `_keep_connected()` watchdog that runs forever, polling `isconnected()` roughly every second and proactively
  forcing a `.disconnect()`+reconnect on its own initiative if it ever perceives the link as down -- two
  independent owners of the one physical `STA_IF`, unaware of each other. Mike's own proposed direction: have
  `wifi_status` back off when mqtt nodes are present. Implemented at compile time, not a runtime flag: `wifi-
  status.ts`'s `codegenSource` now checks `ctx.findNodesOfType("thingstudio/mqtt_publish"/"thingstudio/
  mqtt_subscribe")` and, if either is non-empty, passes `security: "unmanaged"` into `wifiSetupStatement()`
  regardless of the referenced WiFi config's own declared security -- reusing the exact code path `"unmanaged"`
  already means for a config someone picks by hand (skip `.connect()`, still bring the interface up, still poll
  and report real status every cycle). No new runtime state, no new code path -- purely a different choice
  between two already-existing, already-proven branches. Credential validation is unaffected: `mqtt-shared.ts`'s
  own `parseMqttBrokerProps` independently resolves and validates the same underlying config's real
  ssid/password, and separately still rejects an actually-`"unmanaged"`-configured WiFi config outright when mqtt
  nodes are present -- this override only ever decides whether `wifi_status` ALSO tries to connect, never what
  credentials `mqtt_as` connects with. Verified off-device: the generated code for a flow with `wifi_status` +
  `mqtt_publish` no longer emits a `.connect()` call from `wifi_status`'s own setup statement at all, confirmed
  against both the direct codegen output and a full `compile()` run through the `pymock` fixtures; three new
  `node-wifi-status.test.ts` tests lock in the behavior (defers for both mqtt node types, unaffected when neither
  is present). Real-hardware re-verification of whether this actually stops the observed flapping (versus just
  removing part of the startup race) is still Mike's to confirm -- the more likely primary driver of the *ongoing*
  cycling is `mqtt_as`'s own `_keep_connected()` watchdog reacting to real-but-transient link state, which this
  change doesn't touch; flagged as an open question, not assumed solved. `wifi-status.ts`.

- **2026-09-11, same day, revision to the entry just above: `deferToMqtt` is now a separate `wifiSetupStatement()`
  parameter, not an overload of `security: "unmanaged"`.** Mike's own call, right after seeing the first cut: reusing
  `"unmanaged"` for two different meanings -- "the flow author chose this" versus "the compiler decided this because
  an mqtt node exists" -- reads fine in the moment but is exactly the kind of thing that confuses a future
  maintainer (him) staring at a property panel showing "unmanaged" with no way to tell which reason applies, or at
  generated code with no connect() call and no way to tell why. Fixed by giving `wifiSetupStatement()` a genuinely
  separate `deferToMqtt: boolean` parameter (default `false`), with its own doc comment explaining the distinction,
  and a new `flowHasMqttNodes(ctx)` helper (wifi-status.ts) computing it -- `security` keeps meaning only what the
  flow author declared. The generated code now also carries its own explanatory comment when deferring
  (`# WiFi connection managed by mqtt_as -- ...`), so reading the compiled output alone answers "why no connect()
  call here" without needing the property panel. Also closed a latent correctness gap found while making this
  change, not just a naming one: `http-request.ts`/`udp-send.ts`/`udp-receive.ts`/`http-in.ts` all independently
  call `wifiSetupStatement()` under the same shared `"wifi-sta"` dedup key (compile.ts's `mergeSetup`, first-writer-
  wins, order depends on graph node array order) -- if any of THEM happened to compile before `wifi_status`'s own
  turn, their un-updated call would have won the dedup race and silently reintroduced the redundant `.connect()`
  call regardless of `wifi_status`'s own deferral. All four now also compute and pass `flowHasMqttNodes(ctx)`, so
  whichever caller wins the race makes the same decision. Four new `node-wifi-status.test.ts` tests (the
  mqtt-deferral comment appears/doesn't appear correctly, and a dedicated test proving a user-chosen `"unmanaged"`
  config never gets the mqtt-deferral comment -- the two stay visibly distinct). `tsc --noEmit` clean; off-device
  verified only, same real-hardware caveat as the entry above. `wifi-status.ts`, `http-request.ts`, `udp-send.ts`,
  `udp-receive.ts`, `http-in.ts`.

- **2026-09-11, real-hardware confirmation: the `deferToMqtt` fix (two entries above) stops the WiFi flapping.**
  Mike's own words: "seems to have fixed it." Resolves the open question both prior entries left flagged (whether
  this actually addressed the ongoing cycling, versus only the startup race) -- it does. The "`mqtt_publish` doesn't
  connect until selected" report from earlier the same day, tentatively flagged as a possible downstream artifact of
  this same flapping (outstanding-items/node-status-indicators.md), has not been independently re-checked since this
  fix landed -- worth revisiting if it recurs, not assumed resolved just because this is.
- 2026-09-25: ESP32 mqtt connect retry now calls `sta.disconnect()` after a failed attempt (then 1 s, not 500 ms,
  before the next). A redeploy of the `wifistatus` flow on an ESP32-C3 failed all 3 attempts with "sta is
  connecting, cannot set config": ESP-IDF's NVS auto-reconnect outlasted the 5 s precheck wait. The 2026-08-21
  "wait, never cancel" rule no longer applies inside mqtt flows -- since `deferToMqtt` (2026-09-11) mqtt_as is the
  only thing that connects WiFi there, and mqtt_as's own `_keep_connected()` disconnects before every reconnect.
  Editor codegen only; no runtime bump. `mqtt-shared.ts`, `test/mqtt-connect-retry.test.ts`.
- 2026-09-25, later the same day (experiment, Mike's call): the `sta.disconnect()` retry above is **removed** --
  on the ESP32-C3 it ended with the WiFi driver unable to restart ("Expected to init 10 rx buffer, actual is 0",
  netif "duplicate key", "Failed to deinit Wi-Fi"), needing a power cycle. Instead: (1) the vendored `mqtt_as`
  carries a one-line local patch -- `wifi_connect()` returns early when the station is already connected, the
  check its ESP8266 branch already has -- reversing the 2026-08-21 "no local patch" call; (2) on ESP32 the
  generated MQTT code joins WiFi itself (waits out an in-flight connect, then `connect()` and up to ~15 s)
  before calling `mqtt_as`'s `connect()`; `mqtt_as` still owns reconnection after an outage. The final NODE_ERROR
  now lists every attempt with the station status code. Runtime 4.0.0 (the patched file is pushed to the board,
  and new codegen with the unpatched one would double-connect again). `vendor/mqtt_as/README.md`,
  `mqtt-shared.ts`. Hardware result pending.
  Bench result, same afternoon: joining from inside the MQTT coroutine failed on the ESP32-C3 (station idle,
  our connect accepted, 15.9 s at 1001, then 202) where the identical connect() at flow start works. So the
  first ESP32 join now runs at flow start (`wifiSetupStatement`'s deferToMqtt branch, contributed by the MQTT
  nodes too), and the MQTT path only waits for the link. Why the in-coroutine join fails is not known.
  Then: the flow-start join also failed (fresh board, station idle), but succeeded when a wifi_status-only flow
  joined first. The generated MQTT flow calls `active(True)` again right after the flow-start `connect()` (the
  mqtt_as constructor, then the wait step); a flow without MQTT never does. So `active(True)` is now only called
  on an inactive interface -- in the wait step and, as a second local patch, in mqtt_as's constructor and
  `wifi_connect()`. Runtime 5.0.0. Hardware result pending.
- 2026-09-25: MQTT clients are stopped on redeploy. mqtt_as runs its own tasks, which `cancel_running()` never
  reached, so the old flow's client kept running beside the new one with the same client ID; the broker kicked each
  off in turn and every reconnect dropped WiFi ("bouncing" after editing a subscribe topic). The generated setup now
  registers a `runtime.register_cleanup()` that stops `_keep_connected`, cancels the client's tasks, sends DISCONNECT and
  closes the socket, leaving WiFi up. Hardware-confirmed on the ESP32-C3. Known gap: a client mid-`connect()` at
  redeploy (broker down) may complete it once. `mqtt-shared.ts` (`mqttSetupStatement`).
