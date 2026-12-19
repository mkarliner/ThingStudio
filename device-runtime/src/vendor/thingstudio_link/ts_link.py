# SPDX-License-Identifier: Apache-2.0
# device-runtime/src/vendor/thingstudio_link/ts_link.py
#
# ThingStudio's link layer, a flow dependency (the link out and link in nodes). Carries a whole msg between
# ThingStudio boards over a datagram transport (decisions/radio-links.md): LoRa through ts_lora first. The frame is
# interfaces/link-frame/SPEC.md -- read it before changing anything here that builds or parses one.
#
# One Link per link config (runtime.shared('link', <config id>)): its key and its message budget. A frame carries the
# chip's own ID, which replay protection keys on, and link out's optional "send as" as a label for people, which
# several boards may share (Mike, 2026-12-19: identical boards sending the same readings). Links on one radio share one receiver (runtime.shared('link_rx', <radio>)), which checks each frame's tag
# against every link's key before anything else, so no stranger's bytes reach the CBOR decoder. Then the replay
# check, then the body. Everything dropped is counted, by reason.
#
# The boot number (the frame's first counter) is kept in the board's settings store and raised once per boot, here,
# when the first Link is built; a receiver saves each sender's boot there only when it changes (SPEC.md §3).

import hashlib
import io
import math
import struct
import time

import runtime

VERSION = 1
TAG_BYTES = 8
MIN_BYTES = 22
ID_MAX = 16
LABEL_MAX = 16
_BOOT_KEY = "ts_link.boot"
_SEEN_KEY = "ts_link.seen.%s.%s"
_INBOX_LIMIT = 16


class LinkError(Exception):
    pass


class Refused(Exception):
    """A frame this board won't take. `reason` is the step of SPEC.md §3: length, version, flags, sender, tag,
    replay or body."""  # "sender" covers the sender ID and the label

    def __init__(self, reason, text):
        super().__init__(text)
        self.reason = reason


# -- the frame (SPEC.md §2) ---------------------------------------------------------------------------------------

def key_of(secret):
    return hashlib.sha256(str(secret).encode()).digest()


def _hmac(key, data):
    # RFC 2104 with SHA-256. MicroPython has no hmac module on most ports.
    if len(key) > 64:
        key = hashlib.sha256(key).digest()
    key = key + bytes(64 - len(key))
    inner = hashlib.sha256(bytes(b ^ 0x36 for b in key))
    inner.update(data)
    outer = hashlib.sha256(bytes(b ^ 0x5C for b in key))
    outer.update(inner.digest())
    return outer.digest()


def _tag(key, signed):
    return _hmac(key, signed)[:TAG_BYTES]


def _check_value(v, where):
    if v is None or isinstance(v, (bool, int, str, bytes, bytearray)):
        return
    if isinstance(v, float):
        if math.isnan(v) or math.isinf(v):
            raise LinkError("%s is %r, which a link can't carry" % (where, v))
        return
    if isinstance(v, (list, tuple)):
        for i, x in enumerate(v):
            _check_value(x, "%s[%d]" % (where, i))
        return
    if isinstance(v, dict):
        for k, x in v.items():
            if not isinstance(k, str):
                raise LinkError("%s has a key that isn't text (%r)" % (where, k))
            _check_value(x, "%s.%s" % (where, k))
        return
    raise LinkError("%s is a %s, which a link can't carry" % (where, type(v).__name__))


def body_of(msg):
    """The msg as a frame carries it: its keys, minus the runtime's own (starting with _), checked."""
    out = {}
    for k, v in msg.items():
        if not isinstance(k, str):
            raise LinkError("msg has a key that isn't text (%r)" % (k,))
        if k.startswith("_"):
            continue
        _check_value(v, "msg." + k)
        out[k] = list(v) if isinstance(v, tuple) else v
    return out


def encode(key, sender_id, label, boot, seq, msg):
    import cbor2

    sid = bytes(sender_id)
    if not 1 <= len(sid) <= ID_MAX:
        raise LinkError("a link sender ID must be 1 to %d bytes; this one is %d" % (ID_MAX, len(sid)))
    lab = str(label or "").encode()
    if len(lab) > LABEL_MAX:
        raise LinkError("a link label must be up to %d characters; %r is %d" % (LABEL_MAX, label, len(lab)))
    signed = (bytes([VERSION, 0, len(sid)]) + sid + bytes([len(lab)]) + lab + struct.pack(">LL", boot, seq)
              + cbor2.dumps(body_of(msg)))
    return signed + _tag(key, signed)


def header(frame):
    """(sender ID, label, boot, seq, body start), or Refused: steps 1 and 2 of SPEC.md §3."""
    n = len(frame)
    if n < MIN_BYTES:
        raise Refused("length", "%d bytes is too short for a link frame (at least %d)" % (n, MIN_BYTES))
    if frame[0] != VERSION:
        raise Refused("version", "link frame version %d; this board reads %d" % (frame[0], VERSION))
    if frame[1] != 0:
        raise Refused("flags", "link frame flags 0x%02x; this board knows none" % frame[1])
    idlen = frame[2]
    if not 1 <= idlen <= ID_MAX:
        raise Refused("sender", "a sender ID of %d bytes (1 to %d)" % (idlen, ID_MAX))
    at = 3 + idlen
    if n < at + 1:
        raise Refused("length", "%d bytes is too short for a frame with a %d-byte sender ID" % (n, idlen))
    lablen = frame[at]
    if lablen > LABEL_MAX:
        raise Refused("sender", "a label of %d bytes (up to %d)" % (lablen, LABEL_MAX))
    start = at + 1 + lablen + 8
    if n < start + 1 + TAG_BYTES:
        raise Refused("length", "%d bytes is too short for this frame's sender ID and label" % n)
    try:
        label = bytes(frame[at + 1:at + 1 + lablen]).decode()
    except UnicodeError:
        raise Refused("sender", "a label that isn't text")
    boot, seq = struct.unpack(">LL", bytes(frame[at + 1 + lablen:start]))
    return bytes(frame[3:at]), label, boot, seq, start


def signed_by(key, frame):
    expect = _tag(key, bytes(frame[:-TAG_BYTES]))
    got = bytes(frame[-TAG_BYTES:])
    diff = 0
    for a, b in zip(expect, got):
        diff |= a ^ b
    return diff == 0


def body(frame, start):
    """The msg map, or Refused: step 5 of SPEC.md §3."""
    import cbor2

    stream = io.BytesIO(bytes(frame[start:-TAG_BYTES]))
    try:
        msg = cbor2.CBORDecoder(stream).decode()
    except Exception as e:
        raise Refused("body", "the frame's CBOR doesn't decode (%s)" % e)
    if stream.read(1):
        raise Refused("body", "bytes left over after the frame's CBOR")
    if not isinstance(msg, dict) or not all(isinstance(k, str) for k in msg):
        raise Refused("body", "the frame's CBOR isn't a map with text keys")
    return msg


def decode(key, frame):
    """(sender ID, label, boot, seq, msg) for a frame signed with `key`, or Refused. No replay check: see
    _Receiver."""
    sid, label, boot, seq, start = header(frame)
    if not signed_by(key, frame):
        raise Refused("tag", "the frame isn't signed with this link's key")
    return sid, label, boot, seq, body(frame, start)


def hex_of(b):
    return "".join("%02x" % x for x in b)


# -- the board's ID ------------------------------------------------------------------------------------------------

_id = None


def board_id():
    """The chip's own ID (machine.unique_id(): the six-byte MAC on an ESP32), the frame's sender ID."""
    global _id
    if _id is None:
        import machine

        _id = bytes(machine.unique_id())[:ID_MAX]
    return _id


# -- the board's boot number ----------------------------------------------------------------------------------------

_boot = None


def boot_number():
    """This board's boot number, raised once per boot and kept in the settings store. If the store can't be
    written, a number from the clock is used instead, so a counter is never reused after a restart."""
    global _boot
    if _boot is None:
        try:
            _boot = (int(runtime.settings.get(_BOOT_KEY, 0)) + 1) & 0xFFFFFFFF
            runtime.settings.set(_BOOT_KEY, _boot)
        except Exception:
            _boot = int(time.time()) & 0xFFFFFFFF
    return _boot


# -- links ----------------------------------------------------------------------------------------------------------

class _Inbox:
    def __init__(self, link, node_id, only):
        self.link = link
        self.node_id = node_id
        self.only = only
        self.items = []
        self.event = None

    def put(self, msg):
        if self.only and msg.get("from") not in self.only and msg.get("fromId") not in self.only:
            return
        if len(self.items) >= _INBOX_LIMIT:
            self.items.pop(0)
            self.link.counts["dropped"] += 1
            runtime.report_status(self.node_id, "error", "messages arrived faster than the flow took them: dropped the oldest")
        self.items.append(msg)
        if self.event is not None:
            self.event.set()

    async def get(self):
        import asyncio

        if self.event is None:
            self.event = asyncio.Event()
        while not self.items:
            self.event.clear()
            await self.event.wait()
        return self.items.pop(0)


class Link:
    def __init__(self, transport, cfg, ticks=None):
        self.transport = transport
        self.id = str(cfg["id"])
        self.key = key_of(cfg["secret"])
        self.per_minute = int(cfg.get("perMinute") or 0)
        self._ticks = ticks or time.ticks_ms
        self._sent_at = []
        self.seq = 0
        self.boot = boot_number()
        self.inboxes = []
        self.seen = {}  # sender -> (boot, seq) accepted last
        self.counts = {"sent": 0, "over_budget": 0, "received": 0, "replay": 0, "refused": 0, "dropped": 0}

    def listen(self, node_id, only=()):
        box = _Inbox(self, node_id, tuple(only))
        self.inboxes.append(box)
        _receiver(self.transport).add(self)
        return box

    def _budget(self):
        if not self.per_minute:
            return
        now = self._ticks()
        self._sent_at = [t for t in self._sent_at if time.ticks_diff(now, t) < 60000]
        if len(self._sent_at) >= self.per_minute:
            self.counts["over_budget"] += 1
            raise LinkError("not sent: this link sends at most %d messages a minute" % self.per_minute)

    async def send(self, msg, label="", sender_id=None):
        """Frames msg from this board (its chip ID, or `sender_id`) under `label`, and sends it. Raises LinkError if it can't be carried or is over the link's budget; the
        transport's own errors (ts_lora.LoraError, its duty-cycle BudgetError) pass through."""
        self._budget()
        if self.seq > 0xFFFFFFFF:
            self.seq = 0
            self.boot = (self.boot + 1) & 0xFFFFFFFF
        frame = encode(self.key, sender_id if sender_id is not None else board_id(), label, self.boot, self.seq, msg)
        self.seq += 1
        await self.transport.send(frame)
        self._sent_at.append(self._ticks())
        self.counts["sent"] += 1
        return len(frame)

    def _fresh(self, sender, boot, seq):  # sender: the sender ID in hex
        last = self.seen.get(sender)
        if last is None:
            saved = None
            try:
                saved = runtime.settings.get(_SEEN_KEY % (self.id, sender))
            except Exception:
                pass
            if saved is not None and boot < int(saved):
                return False
        elif not (boot > last[0] or (boot == last[0] and seq > last[1])):
            return False
        if last is None or boot != last[0]:
            try:
                runtime.settings.set(_SEEN_KEY % (self.id, sender), boot)
            except Exception:
                pass
        self.seen[sender] = (boot, seq)
        return True


class _Receiver:
    """One per transport: reads its packets, finds the link whose key signed each, and hands the msg on."""

    def __init__(self, transport):
        self.transport = transport
        self.links = []
        self.not_ours = 0
        self.refused = {}
        self.started = False

    def add(self, link):
        if link not in self.links:
            self.links.append(link)
        if not self.started:
            self.started = True
            self.box = self.transport.listen(link.inboxes[0].node_id if link.inboxes else None)
            runtime.spawn(self._run(), link.inboxes[0].node_id if link.inboxes else None)

    def take(self, packet):
        """Handles one packet (ts_lora.Packet: data, rssi, snr). Returns the msg handed on, or None."""
        frame = packet.data
        try:
            sid, label, boot, seq, start = header(frame)
        except Refused as e:
            self.refused[e.reason] = self.refused.get(e.reason, 0) + 1
            return None
        for link in self.links:
            if not signed_by(link.key, frame):
                continue
            sender = hex_of(sid)
            if not link._fresh(sender, boot, seq):
                link.counts["replay"] += 1
                return None
            try:
                msg = body(frame, start)
            except Refused:
                link.counts["refused"] += 1
                return None
            msg["from"] = label or sender
            msg["fromId"] = sender
            msg["rssi"] = getattr(packet, "rssi", None)
            msg["snr"] = getattr(packet, "snr", None)
            link.counts["received"] += 1
            for box in link.inboxes:
                box.put(dict(msg))
            return msg
        self.not_ours += 1
        return None

    async def _run(self):
        while True:
            self.take(await self.box.get())


_receivers = {}


def _receiver(transport):
    r = _receivers.get(id(transport))
    if r is None:
        r = _Receiver(transport)
        _receivers[id(transport)] = r
        runtime.register_cleanup("link_rx-%d" % id(transport), lambda: _receivers.pop(id(transport), None))
    return r


def link(transport, cfg):
    """The flow's link for one link config, built on first use. `transport` is a datagram transport with send()
    and listen() (a ts_lora.Radio); `cfg` the link config as the compile hook resolved it (id, secret, perMinute)."""
    sig = (key_of(cfg.get("secret", "")), cfg.get("perMinute"))
    return runtime.shared("link", str(cfg["id"]), sig, lambda: Link(transport, cfg))
