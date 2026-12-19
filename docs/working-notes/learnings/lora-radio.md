# Learnings: LoRa radios

## micropython-lib `lora`: SNR is in quarter-dB (2026-12-19)

`RxPacket.snr` from the SX1262 driver reads 42-47 at point-blank range, about 11 dB once divided by 4; RSSI is in
plain dBm. Seen in the LoRa spike (`lora-spike-findings.md`). Convert before showing it or comparing it with SF
limits.
