# Briefing: radio links and networks, the plan

2026-12-19. Turns `radio-links-and-networks-scoping.md` (the background: options, what exists, open questions) into
something doable now and a longer-term order.

**Where it stands:** `radio-links-phase-1-briefing.md` (steps 1-4 built and working on the boards).

**Update, same day:** the seven decisions are confirmed and recorded, amended, in `decisions/radio-links.md`
(the service model became one datagram transport interface; its spec is `interfaces/link-transport/`). That file
wins where it and this note differ. The T-Call work it builds on: `tcall-uart-modem-sms-briefing.md`.

## The goal

ThingStudio boards that talk over radio and networks, built on **network concepts, not on radios** (Mike,
2026-12-19: "think in terms of network concepts, datagram, session based, something else as the foundation for
implementations"). Each radio or network is a transport that offers services; features are built on services; the
layers between them are written once.

What every transport also uses, already built for the modem: a config that owns the hardware, a board-side library
with status and retry, compile-time claims, a limit on sending.

## Foundation: the service model

OSI's split, which Mike knows from X.25: connection-mode and connectionless-mode service, plus one more.

| Service | What it promises | Examples |
|---|---|---|
| **Datagram** | One message, best effort; may be lost, duplicated or reordered | LoRa packet, SMS, APRS UI frame, ESP-NOW, UDP |
| **Session** | Set up first; ordered, reliable, flow-controlled; closed | TCP (so MQTT, HTTP), AX.25 connected mode, a BLE connection |
| **Store-and-forward** | A datagram that may hop or wait: delay unbounded, maybe a delivery receipt | Meshtastic/MeshCore, APRS digipeaters and iGates, the SMS centre, TTN |

Store-and-forward may turn out to be a datagram with properties, not a service of its own: a question for the
session. Publish/subscribe (MQTT topics, Meshtastic channels) is an application pattern over a service, not a
service.

**Transports declare what they offer**, with properties the compile can check:

- services offered (an IP network offers datagram and session; LoRa offers datagram; AX.25 both);
- MTU (SMS 160 characters, LoRa about 255 bytes, LoRaWAN less, IP effectively unlimited for our messages);
- addressing: unicast, broadcast, channel or group; what an address is (node id, phone number, callsign, IP);
- a sending budget: messages per period, airtime per hour (EU868 duty cycle), cost (SMS);
- security allowed: encryption allowed or refused (amateur bands), authentication always;
- latency class: immediate, seconds, unbounded (store-and-forward).

**Layers on top, each written once for every transport**:

- **framing**: a `msg` as CBOR, with sender, counter;
- **security**: authentication on every frame; encryption only where the transport allows it;
- **fragmentation**: a `msg` larger than the MTU split and rejoined (or a compile-time error where sizes are known);
- **reliability (ARQ)**: acknowledgements and retries, turning a datagram service into reliable delivery, so any
  datagram transport can offer it.

**Nodes declare what they need**, and the compile checks it against the transport, as node capabilities are checked
today: `link out` needs a datagram service; a "reliable" link needs a session, or datagram plus the ARQ layer; mqtt
needs an IP session. A mismatch is a compile error that says which service is missing.

Networks and links then fall out of the model: a "network" is a transport offering IP's datagram and session
services, which the existing network nodes use; a "link" is everything else. Instruments (beacons) send without a
service: they're outside the model, and stay simple.

## First: decisions to confirm (one short session)

The phases below assume these. Each is a proposal.

1. **The service model above**: datagram, session, and whether store-and-forward is its own service. Record it as a
   spec (`interfaces/link-services/`), since transports, layers and nodes all depend on it.
2. **Transport properties** as listed, declared by each transport's config, checked at compile time.
3. **One link layer** on the datagram service: the `link out` / `link in` nodes of the 2026-09-26 comms-bus item,
   carrying a whole `msg`, the transport chosen by the link's config. Transports that can't carry a `msg` (SMS to a
   phone, APRS to other stations) keep their own nodes as well.
4. **Frames**: CBOR `msg`, a sender id, a counter, a signature. Its own spec with vectors (two boards must agree).
5. **Security by band**: authentication always; encryption only on licence-free bands; on amateur bands it is
   refused (the licence forbids it) and the callsign goes in every frame. A radio config knows its band.
6. **One sending budget** per link, in messages per period and airtime per hour, enforced on the board and shown in
   the node's panel. sms out's one-a-minute guard becomes this.
7. **Which layers phase 1 needs**: framing and security certainly; fragmentation and ARQ can wait if the first
   messages fit one frame and loss is acceptable (a sensor that reports every minute).

## The phases

Each phase ends with something working on Mike's hardware and a story worth a blog post. Mike may reorder; the
reasons for this order are in each phase.

| # | Phase | What it gives | Hardware | Size |
|---|---|---|---|---|
| 0 | SMS close-out | sms in/out tested both ways; T-Call done for now | T-Call, giffgaff SIM | S |
| 1 | **LoRa link, home lab** | sensor Heltec to gateway Heltec to MQTT and HA | two Heltec V3 | M |
| 2 | Networks: cellular | GPRS over PPP; mqtt and http over the T-Call | T-Call | M |
| 3 | Mesh bridges | Meshtastic, then MeshCore, through a radio on a UART | Heltec + a mesh radio | M |
| 4 | Amateur links | APRS: LoRa APRS on 70 cm, then AX.25 through a KISS TNC | Heltec, radios, TNC | M |
| 5 | Beacon | Si5351A node, WSPR encoded at compile time; FT8 later | Si5351A on a Pico or ESP32 | S-M |
| 6 | TTN | LoRaWAN, as an Extras package | Heltec, TTN gateway | L |
| - | PSKReporter display | spots for a callsign or band on a display, existing nodes | any display board | S |

- **1 first** because it's Mike's first priority, and it builds the link layer everything after it uses.
- **2 next** because the modem is half done and the network-interface layer is the other half of the design. After
  1, so the two share the ownership and status pieces rather than diverge.
- **3 before 4** following Mike's order, and because the bridges reuse the UART ownership as-is.
- **5** is small and independent once there's an Si5351A node; it can move earlier as a change of pace.
- **6 last**: the biggest stack for the least new design.
- **PSKReporter** needs no new nodes (check TLS first). Any time.

Core or Extras: phases 1, 2 and the link layer are core; 3 and 6 are Extras packages; 4 and 5 are to decide
(core if they need core changes, Extras if they fit the custom-node API).

## Phase 1 in detail: LoRa link, home lab

**Done when**: a Heltec V3 reading a BME280 sends its readings every minute to a second Heltec V3 on WiFi, which
publishes them to MQTT and shows them in Home Assistant as their own sensors. A forged or replayed frame is dropped.
Pull the power on the sensor and HA shows it unavailable after a set time.

Steps, in order:

1. **Spike (a session)**, done 2026-12-19, `lora-spike-findings.md`: check micropython-lib's LoRa drivers
   (chips, licence, asyncio API, size) on a Heltec V3;
   the Heltec V3's pins from Heltec's schematic (SX1262, OLED, the Vext power switch); a raw packet between the two
   boards, and the range across the house. Write up what was found before building.
2. **Board file**: `heltec-wifi-lora-32-v3`, from the schematic, checked on the board. Built 2026-12-19 from the
   spike's pins; USB is a CP2102 (checked); the schematic is still to check.
3. **Radio config** `thingstudio/config/lora` (built 2026-12-19: config, `lora-shared.ts`, vendored driver, `ts_lora`;
   no package uses it until step 4): the chip, its SPI bus and pins (CS, BUSY, DIO1, reset), band (EU868
   licence-free first), frequency, spreading factor, bandwidth, power. It owns the radio (the modem pattern); the SPI
   bus stays shareable. Board side: `ts_lora`, a flow dependency over the vendored driver.
4. **Link layer** (built 2026-12-19, and working between Mike's two Heltec V3s the same evening: `interfaces/link-frame/`, `ts_link`, link out, link in,
   `test-flows/lora-link-*.flow.json`): `link out` / `link in` on the datagram service, the frame (CBOR, sender id, counter, signature),
   keys from the credential store (not the flow file), the sending budget with EU868 duty cycle; LoRa declares its
   services and properties per the model. Board side: `ts_link`. Tests on the unix port
   with a fake radio, as `test_ts_modem.py` does.
5. **Gateway to HA**: the gateway's flow names the remote sensor; the ha nodes announce it as its own device, and
   mark it unavailable when it goes quiet. Decide in the step whether that needs a new ha node or a property.
6. **Docs and examples**: node pages, the Heltec in the hardware tables, the two example flows, a user-guide page
   on links and keys.

**Interfaces it will touch** (each needs Mike's permission when it comes up): node-descriptor `resources` (a radio
owning its pins; possibly an `spi` with `config`), the runtime-api kinds (`'lora'`, `'link'`), the flow file if
links need flow-level settings, and a new spec for the link frame, which two boards must agree on
(`interfaces/link-frame/`, with vectors).

## Later phases, in a few lines each

- **2 Cellular**: a network-interface layer (WiFi and PPP behind one "the flow's network", both offering IP's
  datagram and session services); the modem switching
  between AT and data mode (SMS paused while PPP is up, or CMUX later); giffgaff's APN in the network config; the
  T-Call's lack of flow control (115200, a large rxbuf, small transfers). Done when mqtt publish works over GPRS.
- **3 Mesh bridges**: a mesh-radio config owning its UART; Meshtastic's serial protobuf API, then MeshCore's
  companion protocol; references `varna9000/micropython-meshtastic` and `fdlamotte/meshcore_upy` (no licences:
  read, don't vendor). Extras packages.
- **4 Amateur**: the radio config's amateur band (callsign, no encryption); APRS frames (position, telemetry,
  messages); LoRa APRS on the Heltec, then AX.25 through a KISS TNC (a TNC config owning its UART).
- **5 Beacon**: an `si5351` node on the I2C bus; WSPR symbols computed in a compile hook from callsign, locator and
  power; tones played on the even minute from `ntp` time. Mike built the Easy-Digital-Beacons hardware; we'd take
  the underlying libraries. FT8 after, if its timing needs a hardware timer or a native piece.
- **6 TTN**: LoRaWAN OTAA on the Heltec through Mike's gateway, an Extras package.

## What the next session does

Confirm or change the seven decisions above (record them in `decisions/radio-links.md`; the service model as a spec
once agreed), confirm the phase order, then start phase 0 if the SIM has come, and phase 1's spike.

## Environment

As `tcall-uart-modem-sms-briefing.md`'s Environment section: tests in a private copy in the VM, never npm or make on
the shared mount, the MicroPython unix port built in the VM, `rm -f .git/index.lock` before Mike's commits, reload
the editor tab after a rebuild.
