# Briefing: radio links, phase 1 to the end of step 4

2026-12-19. Handoff from the session that took `radio-links-roadmap-briefing.md` from plan to a working LoRa link
between Mike's two Heltec WiFi LoRa 32 V3s. Every decision, with the reasoning, is in `decisions/radio-links.md`
(14 entries); this note says where things stand and what is next.

## What works on the boards

`test-flows/lora-link-sender.flow.json` (timer → link out) to `test-flows/lora-link-gateway.flow.json` (link in →
debug), both on the board's own radio (no pins set), one shared LoRa channel (869.525 MHz, SF9, 125 kHz) and one
saved link secret (`link1`). 11 of 11 messages in a row at -42 dBm, SNR about 11 dB: the losses the spike saw are
gone on the async driver. Gateway: 111 KB free with radio, link and debug running.

## What's built

- **Model** (`decisions/radio-links.md`): one datagram transport interface with declared properties; session stays
  the flow's IP network. House rules added to `AGENTS.md`: "Architecture is discovered as much as designed".
- **Spike**: `lora-spike-findings.md`, scripts in `pocs/lora-spike/` (not committed: Mike's call). VEXT is on at
  reset and the radio doesn't need it.
- **Board**: `heltec-wifi-lora-32-v3`, with a `lora` block (board descriptor 1.2): chip, SPI bus, pins, DIO2, TCXO.
- **Device runtime** (flow dependencies, no runtime bump): micropython-lib `lora` (asyncio + SX126x) and `cbor2`
  vendored and pinned; `ts_lora` (one radio per CS pin, continuous receive, SNR in dB, EU868 airtime guard in
  one-minute buckets); `ts_link` (frames, HMAC, replay check per chip ID, boot counter in `runtime.settings`,
  per-link message budget). Tests: `test_ts_lora.py` 7/7, `test_ts_link.py` 12/12.
- **Interfaces**: `interfaces/link-frame/` v1.0 (version, flags, chip ID, optional label, boot, seq, CBOR msg,
  8-byte HMAC-SHA256; vectors from the stdlib-only `make_vectors.py`); board descriptor 1.2 (`lora`);
  node-descriptor `spi` resource gains `config` and `miso` (core-only, no version bump).
- **Editor**: configs LoRa channel (shared), LoRa radio (channel, power, board's own radio or wired by hand) and
  Link (saved `link` credential, messages a minute); `resolveLoraConfigs()` merges channel and board radio before
  the hooks, in the editor and the CLI; EU868 band rules only in `LORA_HOOK_PY`; nodes link in and link out
  (`send as` optional, `msg.from`/`msg.fromId`/`msg.rssi`/`msg.snr`). Tests: `lora-config`, `node-link`.
- **Also fixed on the way**: the firmware dialog defaults to the build that fits the chip's embedded PSRAM
  (`install/psram.ts`, catalogue `psramMB`, re-signed at serial 7).
- **Docs**: node pages link in, link out, Link, LoRa radio, LoRa channel (with the EU868 sub-band table); boards,
  supported hardware, the ThingStudio folder (link secrets), working in the editor.

## Next

1. **Step 5, gateway to Home Assistant** (finishes phase 1): the gateway announces each remote sender as its own HA
   device (keyed by `msg.fromId`), and marks it unavailable when it goes quiet. Decide whether that's a new ha node
   or a property. "Done when" wants a BME280 on the sender.
2. **Delete configs and saved credentials in the editor** (`outstanding-items.md`, P2): today a config stays in
   the flow file forever and a credential can only be deleted as a file.
3. Smaller, logged: the firmware write's progress bar going back and forth (P3); the Board menu forgetting a
   hand-picked board on reload (P3, from the T-Call session).
4. Not done yet: range outdoors; the pins checked against Heltec's schematic (its site is blocked from the
   sandbox; the radio starting cleanly confirms them); phases 0 (SMS, waiting for the SIM) and 2-6 as in the
   roadmap.

## Environment (what worked)

As `tcall-uart-modem-sms-briefing.md`'s Environment section, plus:

- Mike's Mac runs commands in zsh from `~/Src/ThingStudio`: always start a command block with that `cd` (one commit
  failed when run from `pocs/lora-spike`). The repo's `.venv` has `mpremote`, `esptool` and `cryptography`:
  `.venv/bin/python tools/catalogue_sign.py sign` re-signs the catalogue.
- With two Heltecs plugged in, both are CP2102 (`10c4:ea60`) with serial `0001`: `mpremote devs` shows
  `/dev/cu.usbserial-0001` and another; plug one at a time to tell them apart.
- The sandbox can't delete what it creates on the shared mount: don't `py_compile` there (it leaves
  `__pycache__`), and `mv` works where `rm` doesn't. Even `git diff --stat` from the sandbox can leave
  `.git/index.lock`: always hand Mike `rm -f .git/index.lock` first.
- Tests run in a private copy in the VM (`$HOME/work/ts`); the MicroPython 1.29.0 unix port builds there in three
  steps under the time limit. `test_deps.py` fails in the VM only because `/tmp` isn't writable there;
  `test_admin_api.py::test_put_then_get_custom_node_round_trips` fails there because of the home path.
- After editing node descriptions or config types, regenerate `docs/user-guide/nodes-catalog.md`
  (`npm run build:cli`, then `--describe-all --markdown`); a config type's page must be `nodes/<tail>.md`
  (`lora.md`, `lora-channel.md`, `link.md`) for `tools/build_llms_txt.py`.
- Mike's rules met this session: no made-up names in flows others open (a board name "garden" had to come out);
  keep house rules short; read the user manual before the code.
