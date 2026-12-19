# LoRa spike findings: Heltec V3, micropython-lib drivers

Status: resolved, 2026-12-19. Phase 1's spike from `radio-links-roadmap-briefing.md`, run on Mike's two Heltec
WiFi LoRa 32 V3 boards with stock MicroPython v1.29.0 (`ESP32_GENERIC_S3`). Scripts: `pocs/lora-spike/`.

## Answers

- **Drivers**: micropython-lib's `lora` packages, MIT (Angus Gratton). SX1261/2, SX1276-9, STM32WL55; sync
  (`lora-sync`) and asyncio (`lora-async`) APIs over a shared base. Installed with `mip`: `lora`, `lora-sync`,
  `lora-sx126x` come to about 10 KB of `.mpy` on flash; importing takes 218 ms and about 15 KB of RAM; modem init
  100 ms. The async API (`AsyncSX1262`) is untested so far: the runtime will want it.
- **Libraries for the frame**: micropython-lib `cbor2` (MIT, Arduino SA/KPN) and `hmac` (stdlib port), about 5 KB
  of `.mpy` and 8 KB of RAM together. A BME280-sized `msg` encodes to 56 bytes in 3.4 ms and decodes in 2.3 ms,
  round trip exact; HMAC-SHA256 takes 21 ms at the default 160 MHz.
- **Board**: ESP32-S3FN8, 8 MB embedded flash, **no PSRAM**; 223 KB free at start, 199 KB after radio, CBOR and
  HMAC are loaded. USB serial goes through a CP2102 bridge (`10c4:ea60`, checked), so GPIO 19-20 are free.
- **Pins** (Espressif's arduino-esp32 variant and Meshtastic's `heltec_v3` agree; confirmed on hardware by a clean
  radio init and good packets; Heltec's schematic not yet seen, its site is blocked from the agent sandbox):
  SX1262 on SPI SCK 9, MOSI 10, MISO 11, CS 8, RESET 12, BUSY 13, DIO1 14; DIO2 is the RF switch; DIO3 drives a
  1.8 V TCXO. Vext on 36 (active low) powers the OLED and peripherals. LED 35, button 0. OLED I2C SDA 17, SCL 18,
  reset 21. Battery ADC on 1, enabled by 37 low. Free I2C on SDA 41, SCL 42.
- **Radio settings used**: 869.525 MHz (EU868 sub-band 869.4-869.65, 10% duty, licence-free), SF9, 125 kHz,
  CR 4/5, 14 dBm. Time on air at SF9: 16 bytes 181 ms, 32 bytes 263 ms, 64 bytes 406 ms, 128 bytes 693 ms,
  255 bytes 1266 ms. A signed reading of about 75 bytes is about 450 ms: once a minute is about 27 s an hour, under
  even the 1% sub-bands' 36 s.
- **Range, in the house**: point-blank RSSI -24 dBm, SNR about 11 dB. Through four brick walls RSSI -88 dBm, SNR
  about +1.5 dB, against SF9 limits of about -129 dBm and -12.5 dB: roughly 14 dB of SNR margin. Not yet tried
  outdoors.

## Surprises

- **VEXT is on at reset and the radio doesn't need it** (2026-12-19, `pocs/lora-spike/novext.py`, `vextoff.py`):
  GPIO 36 reads low after a hard reset (VEXT is active low), and with it driven high the SX1262 still starts and
  pongs come back. So the LoRa config needs no power pin; VEXT is the OLED's and the 3.3 V header pin's.

- **SNR comes in quarter-dB** from the driver (`RxPacket.snr` 47 means about 11.75 dB). The link layer converts.
- **Packets lost at any signal level**: about one in seven in the first runs, up to half in the VEXT runs (RSSI -11
  and -35 dBm), point-blank and through walls alike, so not the radio's range. The driver drops a bad-CRC packet
  silently and only counts it (`modem.crc_errors`), which the spike scripts never printed; the sync send/receive
  turnaround is the other suspect. `ts_lora` counts both; look again on the async API. **Gone on the async API**
  (2026-12-19, link out to link in, `ts_lora`'s continuous receive): 11 of 11 in a row at -42 dBm, SNR about 11
  dB. Loss stays tolerable for phase 1's once-a-minute sensor either way (no ARQ, decision 7).
- The firmware dialog offered the octal-PSRAM image first; logged in `outstanding-items.md`, P2, with the fix.

## For the next steps

- Board file `heltec-wifi-lora-32-v3` from the pins above; the radio's pins belong to the LoRa config.
- `ts_lora` over `lora-async`, vendored or as a flow dependency per `AGENTS.md` "Third-party code".
- Shorter CBOR keys if frames grow; SF7 would cut airtime about 4x where range allows.
