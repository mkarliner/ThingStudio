# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/usb_connections.py
#
# The kind of a USB serial connection, from its USB vendor id, and the DTR/RTS state to set right after opening
# it. The table is the editor's definitions/usb-connections.json (shipped with the definitions, assets.py), so the
# App and ThingStudio Web decide the same way: by connection kind, never by board
# (docs/working-notes/decisions/first-ten-minutes-boards.md).
#
# Why: pyserial raises DTR and RTS when it opens a port, as browsers do. On a USB-UART bridge whose RTS drives EN
# directly, that holds the chip in reset until something lowers RTS (2026-12-08, ESP32-C5 with a CH340E: install
# runtime and connect both waited on a board that never ran).

from __future__ import annotations

import json
from dataclasses import dataclass
from functools import lru_cache

import serial.tools.list_ports

from .assets import asset_dirs

TABLE_NAME = "usb-connections.json"


@dataclass(frozen=True)
class Signals:
    dtr: bool
    rts: bool


@lru_cache(maxsize=1)
def _table() -> dict:
    return json.loads((asset_dirs().definitions / TABLE_NAME).read_text())


def connection_kind(vid: int | None, table: dict | None = None) -> str:
    t = table or _table()
    bridges = {int(v, 16) for v in t["kinds"]["bridge"]["vendorIds"]}
    return "bridge" if vid is not None and vid in bridges else "native"


def signals_for(vid: int | None, table: dict | None = None) -> Signals:
    t = table or _table()
    s = t["kinds"][connection_kind(vid, t)]["afterOpen"]
    return Signals(dtr=bool(s["dtr"]), rts=bool(s["rts"]))


def port_vid(device: str) -> int | None:
    """The USB vendor id of a serial device path, or None (not USB, or gone)."""
    for p in serial.tools.list_ports.comports():
        if p.device == device:
            return p.vid
    return None


def signals_after_open(device: str) -> Signals:
    return signals_for(port_vid(device))


def apply_signals(port: object, signals: Signals) -> None:
    """Sets the lines on an open pyserial port. RTS first: lowering it releases EN before DTR changes, so the two
    are never both in the state that drives IO0 low during a reset."""
    port.rts = signals.rts  # type: ignore[attr-defined]
    port.dtr = signals.dtr  # type: ignore[attr-defined]
