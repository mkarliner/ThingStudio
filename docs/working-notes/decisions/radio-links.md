# Radio links and networks

Status: decision, started 2026-12-19. The plan is `radio-links-roadmap-briefing.md`; background in
`radio-links-and-networks-scoping.md`. Decisions 1-7 of the briefing confirmed
2026-12-19; phase order 0-6 kept, the beacon free to move earlier.

## Entries

- **2026-12-19, transport model (decision 1, reworded).** One datagram transport interface with declared
  properties (MTU, address kind, sending budget, encryption allowed, latency class); transports that implement it
  get `link out`/`link in` and the shared layers. Session stays the flow's IP network, with no new abstraction.
  Store-and-forward is properties of a datagram transport, not a service. Transports whose peers aren't
  ThingStudio boards (SMS to phones, APRS) keep their own nodes and share only budget and status. The spec becomes
  `interfaces/link-transport/`. Mike: we keep this until it stops working; the general rule is in `AGENTS.md`,
  "Architecture is discovered as much as designed".
- **2026-12-19, transport properties (2).** Declare only what something checks. Phase 1: services offered and
  encryption allowed (compile time, against node needs and the band); MTU and sending budget (runtime). Latency
  class waits for a node that uses it.
- **2026-12-19, one link layer (3).** As decision 1. A link is a named channel: frames are broadcast, and a
  receiver accepts only senders whose keys it holds. Unicast to a node id when a case needs it.
- **2026-12-19, frames (4).** CBOR `msg`, preceded by a version byte and a flags byte (a bit reserved for
  "encrypted"), sender id, a counter of (boot number, sequence), and an HMAC-SHA256 truncated to 8 bytes with one
  shared key per link, from the credential store. The boot number is persisted and bumped once per boot; receivers
  keep the last (boot, sequence) per sender and drop anything not newer. Own spec with vectors
  (`interfaces/link-frame/`).
- **2026-12-19, security by band (5).** Authentication always. Amateur bands: callsign in every frame, encryption
  refused (cleartext HMAC doesn't obscure meaning). Licence-free bands: no encryption in phase 1; added later via
  the reserved flag.
- **2026-12-19, sending budget (6).** One per link: messages per period and airtime per hour (computed from SF,
  bandwidth and payload against EU868's 1% duty cycle). Over budget, a message is dropped, counted and shown on the
  node's status; never queued without limit. sms out's one-a-minute guard becomes this.
- **2026-12-19, phase 1 layers (7).** Framing and authentication only. A `msg` over the MTU is a runtime error on
  the node's status. No fragmentation or ARQ yet.
- **2026-12-19, step 3 interface permission (Mike).** Node-descriptor `resources`: an `spi` resource may take its
  bus and pins from the config the node names (`config`), as `pin` can, so a LoRa config's SPI bus is checked and
  claimed. A `lora` kind for `runtime.shared` turned out not to be an interface change: the runtime-api spec lists
  the kinds *generated code* uses, and `ts_lora` (a library, like `ts_modem` with `modem`) is the only caller.
  Also allowed, the same day: an optional `miso` on the `spi` resource. A bus with MISO claims it and signs
  `runtime.shared('spi', bus, (sck, mosi, miso, baud))`; a bus without keeps today's claim and signature, so display
  flows are unchanged and a display and a radio on one bus are a compile error naming both.
- **2026-12-19, no power pin on the LoRa config.** VEXT on the Heltec V3 is on at reset (GPIO 36 reads low; it is
  active low), and with it driven off the SX1262 still starts and works (`pocs/lora-spike/vextoff.py`). VEXT powers
  the OLED and the 3.3 V header pin only. A board whose radio is switched gets the field when it turns up.
- **2026-12-19, step 4: the link frame is a spec (Mike).** `interfaces/link-frame/SPEC.md` v1.0 with
  `vectors.json` from a stdlib-only reference (`make_vectors.py`): version, flags, sender (1-16 bytes), boot, seq,
  CBOR msg, 8-byte truncated HMAC-SHA256 with key = SHA-256(secret). A frame is one datagram; its length comes from
  the transport, and the CBOR must end exactly at the tag (Mike asked how the body's length is known). Map key order
  isn't part of the format: MicroPython's dicts have none, found when the vectors were checked on the unix port.
  `cbor2` vendored from micropython-lib for the body (the runtime's `cbor.py` has no arrays or null, and extending it
  would mean a runtime bump on every board).
- **2026-12-19, the transport is the node's, not the link config's.** Decision 3 said a link's config chooses its
  transport. Built instead: link out and link in each pick a LoRa radio and a link, because the resource checks reach
  only one config level down, and a link (a secret, a name, a budget) can then ride a later transport unchanged.
  The link secret is a saved credential of a new type, `link`.
- **2026-12-19, the link is what boards share; the sender is link out's (Mike).** "'link' is overloaded": the link
  config held the board's name too, so it couldn't be picked unchanged on every board. Now the Link config holds
  only the saved secret and the message budget, and link out has an optional **send as**; blank sends as the chip's
  ID (`machine.unique_id()` in hex). Mike: send as "could be blank or duplicate" (a batch of identical boards). So
  the sender can't be what replay protection keys on. Mike allowed the frame change the same day: the frame carries
  the chip ID (replay keys on it) and an optional label; `msg.from` is the label or the ID, `msg.fromId` the ID.
  The same overloading in the LoRa config (pins are a board's, channel settings must match on all) is noted for
  after the link has run on the boards.
- **2026-12-19, step 4 works on the boards.** `lora-link-sender` to `lora-link-gateway` on two Heltec V3s, with the
  shared link (`link1`) picked on both and send as left blank (Mike: "works").
- **2026-12-19, the LoRa config splits into channel and radio (Mike).** LoRa channel (new config): band, frequency,
  SF, bandwidth, coding rate, the same on every board. LoRa radio: its channel, its power (per board: antennas
  differ), and its hardware, either the board's own radio or pins wired by hand. Board descriptor 1.2 adds an
  optional `lora` block (chip, SPI bus, pins, DIO2 switch, TCXO voltage), with Mike's permission; the Heltec V3's
  board file has one. `resolveLoraConfigs()` (lora-shared.ts) merges both into each radio config before the hooks
  and the compile, in the editor and the command-line check alike, so the band rules and the pin claims are
  unchanged and switching boards switches the pins.
- **2026-12-19, the split works on the boards.** Both test flows, reopened with a LoRa channel and the board's own
  radio (no pins set), between the two Heltec V3s (Mike: "all works").
- **2026-12-21, LoRa and SMS stay out of v0.18.0 (Mike).** LoRa belongs in Extras but can't move yet, and shipping it in
  core first would break the flows that use it when it does. SMS waits for a SIM to test with. So link in, link out, sms
  in and sms out are `hidden`, and their pages, their configs' pages and their catalog entries aren't published
  (`mkdocs.yml` `exclude_docs`; the catalog follows `hidden`, which also drops the navigator, hidden since 2026-10-09;
  `cli-describe.test.ts` keeps them in step). Flows that have the nodes still open, compile and deploy. UART and the two boards do ship.
