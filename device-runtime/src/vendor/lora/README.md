# Vendored: `lora` (micropython-lib)

Source: [micropython/micropython-lib](https://github.com/micropython/micropython-lib), `micropython/lora/`: the
`lora` base package, `lora-async` and `lora-sx126x`. License: MIT (each file's header: "MIT license; Copyright (c)
2023 Angus Gratton"). Fetched 2026-12-19 from `master` at `0fe96b4d29c5efcc6044a6b0d6aa1fc530b7ce9a`, for `ts_lora`
(`../thingstudio_lora/`), phase 1 of `docs/working-notes/radio-links-roadmap-briefing.md`. Tried first on two Heltec
V3s in the LoRa spike (`docs/working-notes/lora-spike-findings.md`), through `mip`.

Last commit to touch each file (from a `--filter=blob:none` full-history clone, not a shallow one: see
`../ssd1306/README.md` for why) and SHA-256 as fetched; vendored unmodified, so these are also the committed hashes:

| File here | Upstream path | Commit | SHA-256 |
|---|---|---|---|
| `__init__.py` | `lora/lora/__init__.py` | `7d0a1f86beb7ab035f9cbf60f4b4204603eb150d` | `977599c683033ec1ceacc83f904e4952758de382b38a941b690ef84c3f301349` |
| `modem.py` | `lora/lora/modem.py` | `b3125247bfd0fa4d03662c49eb416aa3397a36de` | `783893f5265654c93575c5f98403cb4189203649175f345008c2de5361763935` |
| `async_modem.py` | `lora-async/lora/async_modem.py` | `992eecfed416b042ba5ef80c0b0bf2ca3887549f` | `2eb521ed21cc4ab4967a7a088f37cded68bb641675e5bb32d557a19a67b0a449` |
| `sx126x.py` | `lora-sx126x/lora/sx126x.py` | `9f7f99b066f9cb0912a397063b5a4b8586bb0a2d` | `60b0ca6f95169c1677a4d40c15c759f922e746631cfa650d765ba3a8e5956bf4` |

On the board it is the package `lora/` (`__init__.py`, `modem.py`, `async_modem.py`, `sx126x.py`). Left out:
`sync_modem.py` (ts_lora uses the asyncio API), and the SX127x and STM32WL55 drivers; `__init__.py` skips a driver
whose module is missing, so adding one later is a new file and a manifest line.
