# SPDX-License-Identifier: Apache-2.0
# DTR/RTS after open, by connection kind, from the shared table (editor/src/definitions/usb-connections.json).

import pytest

from thingstudio_backend import usb_connections
from thingstudio_backend.usb_connections import Signals, apply_signals, connection_kind, signals_for

BRIDGE_VIDS = [0x1A86, 0x10C4, 0x0403, 0x067B]  # CH340, CP210x, FTDI, Prolific


@pytest.mark.parametrize("vid", BRIDGE_VIDS)
def test_a_bridge_gets_both_lines_low(vid: int) -> None:
    assert connection_kind(vid) == "bridge"
    assert signals_for(vid) == Signals(dtr=False, rts=False)


@pytest.mark.parametrize("vid", [0x303A, 0x2E8A, 0x1234, None])
def test_anything_else_gets_rts_low_and_dtr_high(vid: int | None) -> None:
    assert connection_kind(vid) == "native"
    assert signals_for(vid) == Signals(dtr=True, rts=False)


def test_every_kind_in_the_table_says_both_lines() -> None:
    for name, kind in usb_connections._table()["kinds"].items():
        assert set(kind["afterOpen"]) == {"dtr", "rts"}, name


def test_rts_is_set_before_dtr() -> None:
    order: list[str] = []

    class Port:
        def __setattr__(self, name: str, value: bool) -> None:
            order.append(name)

    apply_signals(Port(), Signals(dtr=False, rts=False))
    assert order == ["rts", "dtr"]
