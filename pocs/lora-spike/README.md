# LoRa spike

Throwaway code for phase 1's spike in `docs/working-notes/radio-links-roadmap-briefing.md`. Findings go into a
working note; this folder can stay off main.

Libraries come from micropython-lib through `mip` (all MIT): `lora-sync`, `lora-sx126x` (which pulls in `lora`),
`cbor2`, `hmac`. Nothing is vendored here.

| File | What it is |
|---|---|
| `lora_spike.py` | Heltec V3 pins and radio settings (869.525 MHz, SF9, 125 kHz, 14 dBm); `modem()`, `led()` |
| `probe.py` | Board facts, library sizes on flash, import and init cost, time on air, CBOR and HMAC timing |
| `ping.py` | The portable end, copied to the board as `main.py`: ping every 5 s, LED flash on a pong |
| `pong.py` | The fixed end, run from the Mac: prints RSSI and SNR, answers each ping |
