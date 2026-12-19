# SPDX-License-Identifier: Apache-2.0
# device-runtime/test/test_ts_link.py
#
# ts_link (src/vendor/thingstudio_link/ts_link.py) under the real MicroPython unix port. First the conformance test
# of interfaces/link-frame/SPEC.md: every accepted frame in vectors.json decoded to its fields and built again from
# them (same header and length; map key order isn't part of the format), every refused frame refused for its stated reason. Then the link itself, over a fake transport: the
# replay check, the message budget, the receiver handing msgs to the right link with from/rssi/snr, strangers'
# frames dropped before the CBOR decoder, and what a link refuses to carry.
#
#   cd device-runtime/test && micropython test_ts_link.py

import sys

import minitest

minitest.add_src_to_path()

_HERE = __file__.rsplit("/", 1)[0] if "/" in __file__ else "."
for _p in (_HERE + "/../src/vendor/thingstudio_link", _HERE + "/../src/vendor"):
    if _p not in sys.path:
        sys.path.insert(0, _p)

import asyncio  # noqa: E402
import json  # noqa: E402

import runtime  # noqa: E402
import ts_link  # noqa: E402

with open(_HERE + "/../../interfaces/link-frame/vectors.json") as f:
    VECTORS = json.load(f)
KEY = bytes.fromhex(VECTORS["key"])


class FakeSettings:
    def __init__(self):
        self.d = {}

    def get(self, k, default=None):
        return self.d.get(k, default)

    def set(self, k, v):
        self.d[k] = v


runtime.settings = FakeSettings()
STATUS = []
runtime.on_node_status = lambda n, s, t: STATUS.append((n, s, t))


def _eq(what, got, want):
    if got != want:
        raise AssertionError("%s: got %r, want %r" % (what, got, want))


# -- conformance (SPEC.md §4) -------------------------------------------------------------------------------------

def test_key_from_secret():
    _eq("key", ts_link.key_of(VECTORS["secret"]), KEY)


def test_vectors_accept():
    for v in VECTORS["accept"]:
        frame = bytes.fromhex(v["frame"])
        sid = bytes.fromhex(v["id"])
        fields = (sid, v["label"], v["boot"], v["seq"], v["msg"])
        _eq(v["name"] + ": decoded", ts_link.decode(KEY, frame), fields)
        built = ts_link.encode(KEY, sid, v["label"], v["boot"], v["seq"], v["msg"])
        start = 3 + len(sid) + 1 + len(v["label"]) + 8
        _eq(v["name"] + ": header built", built[:start], frame[:start])
        _eq(v["name"] + ": length built", len(built), len(frame))  # same bytes, perhaps in another key order
        _eq(v["name"] + ": built decodes back", ts_link.decode(KEY, built), fields)


def test_vectors_refuse():
    for v in VECTORS["refuse"]:
        try:
            ts_link.decode(KEY, bytes.fromhex(v["frame"]))
        except ts_link.Refused as e:
            _eq(v["name"], e.reason, v["reason"])
            continue
        raise AssertionError("%s: accepted" % v["name"])


# -- what a link carries --------------------------------------------------------------------------------------------

def test_body_drops_runtime_keys_and_refuses_what_cbor_cant_carry():
    _eq("runtime keys dropped", ts_link.body_of({"payload": 1, "_msgid": "x"}), {"payload": 1})
    for msg, text in (
        ({"payload": float("nan")}, "msg.payload is nan, which a link can't carry"),
        ({"payload": {"t": float("inf")}}, "msg.payload.t is inf, which a link can't carry"),
        ({"payload": [1, object()]}, "msg.payload[1] is a object, which a link can't carry"),
    ):
        try:
            ts_link.body_of(msg)
            raise AssertionError("carried %r" % msg)
        except ts_link.LinkError as e:
            _eq("refusal", str(e), text)


def test_sender_id_and_label_length():
    for sid, label, text in ((bytes(17), "", "1 to 16 bytes"), (b"", "", "1 to 16 bytes"), (b"\x01", "a" * 17, "up to 16")):
        try:
            ts_link.encode(KEY, sid, label, 1, 0, {"payload": 1})
            raise AssertionError("accepted %r %r" % (sid, label))
        except ts_link.LinkError as e:
            if text not in str(e):
                raise


# -- the link over a fake transport ---------------------------------------------------------------------------------

class Packet:
    def __init__(self, data, rssi=-80, snr=6.5):
        self.data = data
        self.rssi = rssi
        self.snr = snr


class FakeTransport:
    def __init__(self):
        self.sent = []
        self.box = None

    async def send(self, frame):
        self.sent.append(frame)

    def listen(self, node_id):
        return self

    async def get(self):
        await asyncio.sleep_ms(1000000)


class FakeTicks:
    def __init__(self):
        self.ms = 0

    def __call__(self):
        return self.ms


CFG = {"id": "l1", "secret": VECTORS["secret"], "perMinute": 3}
ID_A = bytes.fromhex("a0b1c2d3e4f5")
ID_B = bytes.fromhex("a0b1c2d3e4f6")


async def _send_and_count():
    ticks = FakeTicks()
    t = FakeTransport()
    ln = ts_link.Link(t, CFG, ticks)
    for i in range(3):
        await ln.send({"payload": i}, "shed", ID_A)
    try:
        await ln.send({"payload": 3}, "shed", ID_A)
        raise AssertionError("a fourth message in a minute was sent")
    except ts_link.LinkError as e:
        _eq("budget text", str(e), "not sent: this link sends at most 3 messages a minute")
    _eq("counts", (ln.counts["sent"], ln.counts["over_budget"], len(t.sent)), (3, 1, 3))
    _eq("third frame", ts_link.decode(KEY, t.sent[2]), (ID_A, "shed", ln.boot, 2, {"payload": 2}))
    ticks.ms = 60001
    await ln.send({"payload": 4}, "shed", ID_A)


def test_send_and_count():
    asyncio.run(_send_and_count())


def test_boot_number_is_raised_and_kept():
    s = FakeSettings()
    s.d[ts_link._BOOT_KEY] = 41
    runtime.settings, saved = s, runtime.settings
    ts_link._boot = None
    try:
        _eq("boot", ts_link.boot_number(), 42)
        _eq("kept", s.d[ts_link._BOOT_KEY], 42)
        _eq("once per boot", ts_link.boot_number(), 42)
    finally:
        runtime.settings = saved


def test_receiver_hands_on_and_checks_replay():
    t = FakeTransport()
    r = ts_link._Receiver(t)
    mine = ts_link.Link(t, CFG)
    other = ts_link.Link(t, dict(CFG, id="l2", secret="another secret"))
    box = ts_link._Inbox(mine, "n1", ())
    mine.inboxes.append(box)
    r.links = [other, mine]
    f = lambda boot, seq, msg=None, sid=ID_A, label="shed": ts_link.encode(KEY, sid, label, boot, seq, msg or {"payload": seq})
    got = r.take(Packet(f(5, 1), rssi=-88, snr=1.5))
    _eq("handed on", got, {"payload": 1, "from": "shed", "fromId": "a0b1c2d3e4f5", "rssi": -88, "snr": 1.5})
    _eq("in the inbox", box.items[0]["fromId"], "a0b1c2d3e4f5")
    _eq("replay of the same frame", r.take(Packet(f(5, 1))), None)
    _eq("older seq", r.take(Packet(f(5, 0))), None)
    _eq("older boot", r.take(Packet(f(4, 9))), None)
    _eq("newer seq", r.take(Packet(f(5, 2)))["payload"], 2)
    _eq("newer boot, seq from 0", r.take(Packet(f(6, 0)))["payload"], 0)
    _eq("counts", (mine.counts["received"], mine.counts["replay"]), (3, 3))
    _eq("sender's boot saved when it changed", runtime.settings.get(ts_link._SEEN_KEY % ("l1", "a0b1c2d3e4f5")), 6)
    _eq("keys of those names in the frame are overwritten", r.take(Packet(f(6, 1, {"payload": 0, "from": "liar", "fromId": "x"})))["fromId"], "a0b1c2d3e4f5")


def test_identical_boards_share_a_label_or_have_none():
    runtime.settings = FakeSettings()  # no senders seen before
    t = FakeTransport()
    r = ts_link._Receiver(t)
    ln = ts_link.Link(t, CFG)
    r.links = [ln]
    a = r.take(Packet(ts_link.encode(KEY, ID_A, "temp", 1, 5, {"payload": 20})))
    b = r.take(Packet(ts_link.encode(KEY, ID_B, "temp", 1, 2, {"payload": 21})))  # lower counter, other chip
    _eq("both taken", (a["from"], a["fromId"], b["from"], b["fromId"]), ("temp", "a0b1c2d3e4f5", "temp", "a0b1c2d3e4f6"))
    c = r.take(Packet(ts_link.encode(KEY, ID_A, "", 1, 6, {"payload": 22})))
    _eq("no label: from is the ID", c["from"], "a0b1c2d3e4f5")


def test_only_from_matches_label_or_id():
    ln = ts_link.Link(FakeTransport(), CFG)
    by_label = ts_link._Inbox(ln, "n1", ("temp",))
    by_id = ts_link._Inbox(ln, "n2", ("a0b1c2d3e4f6",))
    for box in (by_label, by_id):
        box.put({"payload": 1, "from": "temp", "fromId": "a0b1c2d3e4f5"})
        box.put({"payload": 2, "from": "a0b1c2d3e4f6", "fromId": "a0b1c2d3e4f6"})
    _eq("by label", [m["payload"] for m in by_label.items], [1])
    _eq("by ID", [m["payload"] for m in by_id.items], [2])


def test_receiver_after_restart_uses_saved_boot():
    t = FakeTransport()
    r = ts_link._Receiver(t)
    ln = ts_link.Link(t, CFG)
    r.links = [ln]
    runtime.settings.set(ts_link._SEEN_KEY % ("l1", "a0b1c2d3e4f6"), 9)
    f = lambda boot, seq: ts_link.encode(KEY, ID_B, "", boot, seq, {"payload": seq})
    _eq("an older boot than the saved one", r.take(Packet(f(8, 100))), None)
    _eq("the saved boot (the known weakness: accepted once)", r.take(Packet(f(9, 3)))["payload"], 3)


def test_strangers_never_reach_the_decoder():
    t = FakeTransport()
    r = ts_link._Receiver(t)
    r.links = [ts_link.Link(t, CFG)]
    stranger = ts_link.encode(ts_link.key_of("not ours"), ID_A, "x", 1, 0, {"payload": 1})
    _eq("dropped", r.take(Packet(stranger)), None)
    _eq("garbage", r.take(Packet(b"\x01\x00\x05hello\x00" + bytes(30))), None)
    _eq("not a frame", r.take(Packet(b"short")), None)
    _eq("counted", (r.not_ours, r.refused.get("length")), (2, 1))


minitest.run(
    [
        test_key_from_secret,
        test_vectors_accept,
        test_vectors_refuse,
        test_body_drops_runtime_keys_and_refuses_what_cbor_cant_carry,
        test_sender_id_and_label_length,
        test_send_and_count,
        test_boot_number_is_raised_and_kept,
        test_receiver_hands_on_and_checks_replay,
        test_identical_boards_share_a_label_or_have_none,
        test_only_from_matches_label_or_id,
        test_receiver_after_restart_uses_saved_boot,
        test_strangers_never_reach_the_decoder,
    ]
)
