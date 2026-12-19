# SPDX-License-Identifier: Apache-2.0
# device-runtime/src/vendor/thingstudio_lora/ts_lora.py
#
# ThingStudio's LoRa radio, a flow dependency (a flow with no LoRa node never carries it). Written for the SX1262 on
# the Heltec WiFi LoRa 32 V3 (2026-12-19, phase 1 of docs/working-notes/radio-links-roadmap-briefing.md), over
# micropython-lib's asyncio driver (vendor/lora/).
#
# A datagram transport, per decisions/radio-links.md: send() puts one packet on air, best effort; packets heard go
# to every listener with their RSSI and SNR. Its properties are on the object (MTU, airtime allowance), and
# everything above it (framing, keys, the message budget) belongs to the link layer, not here.
#
# One radio per CS pin (runtime.shared('lora', <CS pin>)), and the radio owns its chip: nothing else talks to it.
# The editor has already checked the pins against the board and the settings against the band: the compile hook
# (editor/src/node-library/lora-shared.ts) passes the sub-band's duty cycle here, so the band table lives in one
# place. What this file enforces is the airtime: a send that would take the last hour's airtime past the duty cycle
# is refused (BudgetError) and counted, never queued (decisions/radio-links.md, decision 6).
#
# Receiving runs continuously in one task; a send suspends it and the driver resumes it afterwards. A packet with
# a bad CRC never reaches us: the driver counts it (modem.crc_errors), and so do the counts here.

import asyncio
import machine
import runtime
import time

MTU = 255
_INBOX_LIMIT = 16
_SEND_WAIT_MS = 10000


class LoraError(Exception):
    pass


class BudgetError(LoraError):
    pass


class Airtime:
    """Airtime spent in the last hour, in one-minute buckets, against an allowance in ms. Bounded however many
    packets are sent. `ticks` is time.ticks_ms, or a fake in tests."""

    def __init__(self, allowed_ms, ticks=None):
        self.allowed_ms = allowed_ms
        self._ticks = ticks or time.ticks_ms
        self._t0 = self._ticks()
        self._minute = 0
        self._ms = [0] * 60
        self._at = [-60] * 60  # the minute each bucket holds

    def _now(self):
        d = time.ticks_diff(self._ticks(), self._t0)
        if d < 0:  # lost track (ticks wrapped while idle for days): forget the old buckets
            self._t0 = self._ticks()
            self._at = [-60] * 60
            d = 0
        if d >= 60000:
            steps = d // 60000
            self._minute += steps
            self._t0 = time.ticks_add(self._t0, steps * 60000)
        return self._minute

    def used_ms(self):
        now = self._now()
        return sum(self._ms[i] for i in range(60) if now - self._at[i] < 60)

    def add(self, ms):
        now = self._now()
        i = now % 60
        if self._at[i] != now:
            self._at[i] = now
            self._ms[i] = 0
        self._ms[i] += ms

    def wait_s(self, ms):
        """Seconds until `ms` more fits, 0 if it fits now."""
        now = self._now()
        over = self.used_ms() + ms - self.allowed_ms
        if over <= 0:
            return 0
        for age in range(59, -1, -1):  # oldest minute first
            m = now - age
            i = m % 60
            if self._at[i] == m:
                over -= self._ms[i]
                if over <= 0:
                    return (60 - age) * 60
        return 3600


class Packet:
    def __init__(self, data, rssi, snr_db):
        self.data = data
        self.rssi = rssi
        self.snr = snr_db


class _Inbox:
    def __init__(self, radio, node_id):
        self.radio = radio
        self.node_id = node_id
        self.items = []
        self.event = asyncio.Event()

    def put(self, packet):
        if len(self.items) >= _INBOX_LIMIT:
            self.items.pop(0)
            self.radio.counts["dropped"] += 1
            runtime.report_status(self.node_id, "error", "packets arrived faster than the flow took them: dropped the oldest")
        self.items.append(packet)
        self.event.set()

    async def get(self):
        while not self.items:
            self.event.clear()
            await self.event.wait()
        return self.items.pop(0)


class Radio:
    def __init__(self, make_modem, cfg, ticks=None):
        self._make = make_modem
        self.chip = str(cfg.get("chip") or "sx1262").upper()
        self.where = "the %s radio (CS %s)" % (self.chip, cfg.get("cs"))
        self.freq_khz = int(cfg["freqKhz"])
        self.sf = int(cfg["sf"])
        self.band = str(cfg.get("band") or "")
        self.duty_permille = int(cfg["dutyPermille"])
        self.mtu = MTU
        self.airtime = Airtime(3600000 * self.duty_permille // 1000, ticks)
        self.counts = {"sent": 0, "received": 0, "bad_crc": 0, "over_budget": 0, "dropped": 0}
        self.modem = None
        self.ready = asyncio.Event()
        self.failed = None
        self.nodes = []
        self.inboxes = []
        self.status = ("connecting", "starting %s" % self.where)
        self.started = False
        self._lock = asyncio.Lock()

    # -- nodes ----------------------------------------------------------------------------------------------------

    def attach(self, node_id):
        if node_id not in self.nodes:
            self.nodes.append(node_id)
        runtime.report_status(node_id, self.status[0], self.status[1])
        self.start()

    def listen(self, node_id):
        box = _Inbox(self, node_id)
        self.inboxes.append(box)
        self.attach(node_id)
        return box

    def _set_status(self, state, text):
        if self.status == (state, text):
            return
        self.status = (state, text)
        for n in self.nodes:
            runtime.report_status(n, state, text)

    def start(self):
        if not self.started:
            self.started = True
            runtime.spawn(self._run(), self.nodes[0] if self.nodes else None)

    def stop(self):
        if self.modem is not None:
            try:
                self.modem.standby()
            except Exception:
                pass

    # -- the radio ------------------------------------------------------------------------------------------------

    def _listening_text(self):
        return "%s MHz, SF%d, %s" % (_mhz(self.freq_khz), self.sf, self.band) if self.band else "%s MHz, SF%d" % (_mhz(self.freq_khz), self.sf)

    async def _run(self):
        try:
            self.modem = self._make()
        except Exception as e:
            self.failed = "%s didn't start (%s: %s). Check its pins and TCXO voltage in the LoRa config" % (
                self.where, type(e).__name__, e)
            self._set_status("error", self.failed)
            self.ready.set()
            return
        self.ready.set()
        self._set_status("connected", self._listening_text())
        if not self.inboxes:
            return
        crc_seen = 0
        receiver = self.modem.recv_continuous()
        while True:
            try:
                rx = await receiver.__anext__()
            except StopAsyncIteration:
                receiver = self.modem.recv_continuous()
                continue
            crc = getattr(self.modem, "crc_errors", 0)
            if crc != crc_seen:
                self.counts["bad_crc"] += crc - crc_seen
                crc_seen = crc
            packet = Packet(bytes(rx), rx.rssi, (rx.snr or 0) / 4)
            self.counts["received"] += 1
            for box in self.inboxes:
                box.put(packet)

    def time_on_air_ms(self, length):
        if self.modem is None:
            raise LoraError("%s hasn't started yet" % self.where)
        return (self.modem.get_time_on_air_us(length) + 999) // 1000

    async def send(self, payload, wait_ms=_SEND_WAIT_MS):
        """Puts one packet on air and returns its airtime in ms. Raises LoraError if it can't, BudgetError if the
        band's duty cycle has no airtime left for it."""
        payload = bytes(payload)
        if len(payload) > MTU:
            raise LoraError("a LoRa packet holds at most %d bytes; this one is %d" % (MTU, len(payload)))
        try:
            await asyncio.wait_for_ms(self.ready.wait(), wait_ms)
        except asyncio.TimeoutError:
            raise LoraError("%s isn't ready yet (%s), so the packet wasn't sent" % (self.where, self.status[1]))
        if self.failed:
            raise LoraError(self.failed)
        ms = self.time_on_air_ms(len(payload))
        wait = self.airtime.wait_s(ms)
        if wait:
            self.counts["over_budget"] += 1
            raise BudgetError(
                "not sent: %d ms more airtime would pass the %s duty cycle (%d of %d s used in the last hour). Room again in about %d s"
                % (ms, _duty_text(self.duty_permille), self.airtime.used_ms() // 1000, self.airtime.allowed_ms // 1000, wait))
        async with self._lock:
            await self.modem.send(payload)
        self.airtime.add(ms)
        self.counts["sent"] += 1
        return ms


def _mhz(khz):
    s = "%d.%03d" % (khz // 1000, khz % 1000)
    return s.rstrip("0").rstrip(".")


def _duty_text(permille):
    return "%d%%" % (permille // 10) if permille % 10 == 0 else "%d.%d%%" % (permille // 10, permille % 10)


def _pin(num, out):
    n = int(num)
    if out:
        return runtime.shared("pin", n, ("out", "none"), lambda: machine.Pin(n, machine.Pin.OUT, value=1))
    return runtime.shared("pin", n, ("in", "none"), lambda: machine.Pin(n, machine.Pin.IN))


def _sx1262(spi, cfg):
    from lora import AsyncSX1262

    tcxo = int(cfg.get("tcxoMv") or 0)
    lora_cfg = {
        "freq_khz": int(cfg["freqKhz"]),
        "sf": int(cfg["sf"]),
        "bw": str(cfg["bw"]),
        "coding_rate": int(cfg["cr"]),
        "output_power": int(cfg["powerDbm"]),
    }
    return AsyncSX1262(
        spi,
        _pin(cfg["cs"], True),
        busy=_pin(cfg["busy"], False),
        dio1=_pin(cfg["dio1"], False) if cfg.get("dio1") not in (None, "") else None,
        reset=_pin(cfg["reset"], True) if cfg.get("reset") not in (None, "") else None,
        dio2_rf_sw=bool(cfg.get("dio2RfSwitch", True)),
        dio3_tcxo_millivolts=tcxo or None,
        lora_cfg=lora_cfg,
    )


_CHIPS = {"sx1262": _sx1262}


def radio(spi, cfg):
    """The flow's radio on CS pin cfg['cs'], built on first use. `spi` is the shared machine.SPI; `cfg` the LoRa
    config's properties as the compile hook resolved them (pins, settings, band and its duty cycle)."""
    chip = str(cfg.get("chip") or "sx1262")
    if chip not in _CHIPS:
        raise ValueError("LoRa chip %r isn't known. Known: %s" % (chip, ", ".join(sorted(_CHIPS))))
    cs = int(cfg["cs"])
    sig = (chip, cfg.get("busy"), cfg.get("dio1"), cfg.get("reset"), cfg.get("tcxoMv"), cfg.get("freqKhz"),
           cfg.get("sf"), cfg.get("bw"), cfg.get("cr"), cfg.get("powerDbm"))

    def make():
        r = Radio(lambda: _CHIPS[chip](spi, cfg), cfg)
        runtime.register_cleanup("lora-%d" % cs, r.stop)
        return r

    return runtime.shared("lora", cs, sig, make)
