# Vendored: `cbor2` (micropython-lib)

Source: [micropython/micropython-lib](https://github.com/micropython/micropython-lib), `python-ecosys/cbor2/cbor2/`.
License: MIT (the files' own header: Copyright (c) 2023 Arduino SA, (c) 2018 KPN (Jan Bogaerts)). Fetched
2026-12-19 from `master` at `0fe96b4d29c5efcc6044a6b0d6aa1fc530b7ce9a`, for `ts_link` (`../thingstudio_link/`), the
CBOR body of a link frame (`interfaces/link-frame/SPEC.md`). The runtime's own `cbor.py` handles only what the
editor link needs (no arrays, no null), and extending it would mean a runtime bump on every board. Tried first in
the LoRa spike through `mip`.

Last commit to touch each file (full-history clone) and SHA-256 as fetched; vendored unmodified:

| File | Commit | SHA-256 |
|---|---|---|
| `__init__.py` | `68e0dfce0a8708e7d9aef4446fad842cc5929410` | `d249a05173e63a4d684da312f2447c05f41fc4afa852d8231f8f0ded89dd4fc9` |
| `_decoder.py` | `9ff562640dabca05f07e27835ebad97a0428578c` | `39bd9d4f57a03c316df54d6ef0d3f4021c52d28b5e791731e491e260c879bc86` |
| `_encoder.py` | `68e0dfce0a8708e7d9aef4446fad842cc5929410` | `6a50e6d005999f24c252c280d6b4ea0d584758842180336d859fdaf5df46be7c` |

Known gaps, handled in `ts_link` rather than patched here: the decoder can't read a half float (`0xf9`), yet the
encoder writes NaN and the infinities as half floats, so `ts_link` refuses to send either (the spec says so); and
`loads()` ignores bytes after the first item, so `ts_link` checks the body ends exactly at the tag.
