# Radio links and networks: how cellular, LoRa and the "comms bus" fit together

Status: kickoff, 2026-12-19, now background: the plan is `radio-links-roadmap-briefing.md`, built on a service model
(datagram, session, store-and-forward) rather than this doc's networks/links split. Written to start a design session, not a decision. Mike asked for a session on "the
relationship between this work [the SIM800L modem] and support for the LoRa boards" before the cellular work goes
further. Nothing here is built except what "Already built" says.

## Why now

The T-Call work (`tcall-uart-modem-sms-briefing.md`) gave ThingStudio a UART resource, a modem config that owns its
UART, and SMS. Its next step was GPRS over PPP as a second network beside WiFi. Mike has Heltec WiFi LoRa 32 V3 boards
(two), other LoRa boards and a TTN gateway in storage. LoRa and cellular share enough design that they should be
shaped together, so the GPRS brief waits for this session.

## Who it's for (Mike, 2026-12-19)

The audience is still makers who start in the browser and Home Assistant users. But growth is left organic for now
(no marketing, a small trickle of walk-in users), so **Mike is the audience too**: features that make an interesting
project, a good blog post, or use hardware he already has are valid on their own.

## Mike's priorities, in order (2026-12-19)

"Eventually, all of those use cases, but it may be we have different packages supporting them":

1. **Home lab**: LoRa sensors reporting through a local gateway to Home Assistant, or just MQTT.
2. **Meshtastic / MeshCore**.
3. **TTN** (LoRaWAN). Mike has a TTN gateway, so coverage isn't the obstacle it would be for most users.

## The proposed split: networks and links

The first thing to agree. Everything here is one of two kinds:

- **Networks** give the board IP: WiFi today, cellular over PPP next. The network nodes (mqtt, http, ntp, udp, ha)
  should run over whichever is up. This needs a network-interface layer where WiFi is wired in today (`ts_wifi`,
  `wifi status`/`wifi gate`, the WiFi config's role as "the flow's network").
- **Links** carry small messages and no IP: SMS (to phones), raw LoRa (board to board), LoRaWAN (to a gateway),
  ESP-NOW, UART, BLE. `outstanding-items.md` already has the shape, from 2026-09-26: transport-independent
  `link out`/`link in` nodes carrying a whole `msg` as a CBOR frame, "UART first, I2C target next, ESP-NOW later",
  with "which LoRa board" an open question for Mike. The Heltec V3 answers it.

Question for the session: is that split right, and is SMS a link (to phones) or its own family?

## What the two share, and what's already built

- **A config that owns the hardware.** Built for the modem: `thingstudio/config/modem` owns its UART (`resources`
  `uart` with `owner: true`), and its pins come from the config (`pin` with `config`). A LoRa radio config would own
  its SX1262 the same way: the SPI bus, plus CS, BUSY, DIO1 and reset. `decisions/hardware-singletons.md`, History.
- **One library per device on the board**, a flow dependency with status, retry and fault handling: `ts_modem`
  (`device-runtime/src/vendor/thingstudio_modem/`), tested on the unix port (`test_ts_modem.py`, scripted fake modem).
- **Limits on sending.** sms out drops a text sooner than one a minute (money). LoRa has duty cycle, a legal limit
  in the EU (1% on most of the 868 MHz band). Worth designing once: a per-link airtime or rate budget, enforced on
  the board and stated at compile time.
- **Small payloads.** An SMS is 160 characters; a LoRa packet about 255 bytes, LoRaWAN less. How a `msg` is encoded
  (CBOR, as the comms-bus item says) and what happens when it doesn't fit.
- **Unknown and stale values.** A remote sensor that stops reporting: the GUI's value states already have unknown,
  stale and so on (`launch-mvp-scope-briefing.md`). A link should feed them.

## Each priority, as it stands

### 1. Home lab: sensor to gateway to HA or MQTT

Both ends are ThingStudio flows: the sensor board's flow ends in a link out over LoRa; the gateway (a second Heltec
on WiFi) starts with a link in and goes on to mqtt publish or the ha nodes. No outside service. Needs, beyond the
modem pattern:

- **Security**: anyone in range can transmit. At least a shared key per link (AES on the ESP32 family), and a
  counter against replay.
- **Addressing**: several sensors on one gateway.
- **Driver**: micropython-lib has LoRa drivers (believed to cover SX126x and SX127x, with an asyncio interface).
  Check that first; vendor it pinned under "Third-party code: pinned, scriptless, gated".
- **Follow-on**: the gateway announcing each remote sensor to Home Assistant as its own device (ts_ha).

### 2. Meshtastic and MeshCore

Two existing MicroPython projects, read 2026-12-19:

- `varna9000/micropython-meshtastic`: a MicroPython board (a Pico) on UART to a radio running Meshtastic firmware
  with its Serial module in protobuf mode, injecting telemetry protobufs. Carries a minimal protobuf library adapted
  from Allan Boll's MiniMeshT (`pb.py`). One day of history (2025-10-11).
- `fdlamotte/meshcore_upy`: bindings to a MeshCore companion radio over serial. Blocking, not asyncio, by design.
  Tested on an ESP32-S3. Last pushed 2026-08-03.

Both are **bridges**: the mesh runs on a radio with its own firmware, and MicroPython talks to it over UART. That
fits the UART ownership just built (a "mesh radio" config owning its UART, as the modem does). Notes:

- **Neither repo has a licence**, so neither can be vendored. Read as references and write our own (asyncio, the
  ts_modem pattern), or ask the authors to add a licence.
- A Heltec V3 runs Meshtastic firmware **or** MicroPython. The bridge needs two boards. Running the mesh protocol on
  a ThingStudio board itself (over the SX1262) is the big job, and a moving target.
- Probably an Extras package, not core.

### 3. TTN (LoRaWAN)

A LoRaWAN stack (joining, MAC commands, regional parameters, duty cycle) is the expensive part. With Mike's own
gateway, coverage isn't the obstacle. Probably an Extras package.

## Amateur radio (Mike, 2026-12-19)

Mike is a radio amateur (G8LKD), with radios from HF to UHF and unbuilt radio hardware. He stimulated PSKReporter's
MQTT feed (mqtt.pskreporter.info) and wrote Spotty (github.com/mkarliner/spotty, a live map of its spots). Of the
amateur options, **AX.25 and APRS** are the interesting ones.

- **Encryption is not allowed on amateur bands.** The UK licence: messages "shall not be encrypted for the purposes of
  rendering the Message unintelligible to other radio spectrum users" (the one exception is emergency work at a User
  Service's request, logged). So link security must depend on the band: encrypt on licence-free bands (868 MHz),
  **authenticate, not encrypt**, on amateur bands (a readable signature, and the callsign in every frame for
  identification). Check the current wording in Ofcom's conditions booklet (OFW611, February 2024).
- **APRS**: positions, telemetry, messages, over AX.25. Two routes: LoRa APRS on 70 cm (believed widely used on these
  Heltec and TTGO boards; check frequencies and frame format), or classic 1200-baud APRS through a TNC.
- **Packet (AX.25)**: the simplest way in is a KISS TNC on a UART (Direwolf, or a hardware TNC), a TNC config owning
  its UART as the modem does. A software modem on the ESP32 itself (AFSK into a radio) is a bigger project.
- **PSKReporter MQTT: a quick win with existing nodes.** mqtt subscribe on the spots feed, a function node filtering by
  callsign or band, into a display or sms out ("G8LKD heard in Brazil on 20 m"). Check whether the broker needs TLS,
  and whether ThingStudio's mqtt nodes can do it.

- **Beacons (WSPR, FT8, FT4)**: a third kind, neither network nor link: a transmitter as an instrument.
  `kholia/Easy-Digital-Beacons-v1` (ESP8266 / Pico / Arduino; an Si5351A clock chip as the RF source, NTP plus a
  DS3231 RTC for timing, optional GPS; licence "Other", read before reusing anything; last pushed 2023-10). For
  ThingStudio: the Si5351A is an I2C chip on the existing bus (a `si5351` node); timing from the `ntp` node plus an RTC
  or GPS; the fixed message (callsign, locator, power) encoded to symbols **at compile time** by a hook, so the board
  only plays tones on time. WSPR's symbols (~0.68 s) suit asyncio; FT8's (~0.16 s) may want a hardware timer, or a
  first native piece. The loop closes nicely: a beacon heard by FT8 stations shows up in PSKReporter's MQTT feed, and
  so in Spotty or on a ThingStudio display.

Questions it adds: does APRS sit in the link layer (a message link with callsigns as addresses), and is "a radio that
needs a licence" something the editor should know about (callsign in the config, encryption refused on those bands)?

## Packaging, proposed

- **Core**: the link layer (`link in`/`link out`, the frame format, the rate budget), a LoRa radio config and raw
  LoRa transport, the Heltec V3 board file, the network-interface layer when cellular data comes.
- **Extras packages** (the Add-ons mechanism, decided 2026-12-18): Meshtastic bridge, MeshCore bridge, TTN.

## Questions for the session

1. Networks vs links: agree the split, and where SMS sits.
2. Does the comms-bus item become the link layer, with LoRa its first radio transport?
3. Link security: shared key per link, or per board pair? Replay counter? What does a newcomer have to set up?
4. Frame format: CBOR `msg` as in the comms-bus item, or something smaller for LoRa's payloads?
5. Rate and airtime budgets: one mechanism for SMS cost and LoRa duty cycle?
6. How far the network-interface layer goes before the link layer, given they share the ownership and status pieces.
7. Order: home-lab LoRa first (Mike's priority 1), then GPRS, or GPRS first since the modem is half done?
8. Hardware for testing: which two boards first (two Heltec V3s), and the TTN gateway for priority 3.
9. Link security by band: encryption on licence-free bands, authentication only on amateur bands (see above).
10. Where AX.25 and APRS come in the order, beside Mike's three priorities.

## To check before or in the session

- micropython-lib's LoRa drivers: chips, licence, asyncio API, size.
- The Heltec V3's pins from Heltec's schematic (SX1262 on SPI, the OLED on I2C, the Vext power switch), not from
  memory; then its board file.
- EU868 duty-cycle rules as they apply to the sub-bands in use.
