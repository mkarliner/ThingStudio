# SPDX-License-Identifier: Apache-2.0
# interfaces/link-frame/make_vectors.py
#
# The reference implementation of the link frame (SPEC.md), CPython standard library only, so the vectors don't
# come from the code they check (device-runtime/src/vendor/thingstudio_link/ts_link.py). Regenerate with
#   python3 interfaces/link-frame/make_vectors.py > interfaces/link-frame/vectors.json
# and review the diff: a changed vector is a changed interface.

import hashlib
import hmac
import json
import struct


def cbor(v):
    def head(major, n):
        if n < 24:
            return bytes([major << 5 | n])
        for ai, fmt in ((24, ">B"), (25, ">H"), (26, ">L"), (27, ">Q")):
            if n < 1 << (8 * struct.calcsize(fmt)):
                return bytes([major << 5 | ai]) + struct.pack(fmt, n)
        raise ValueError(n)

    if v is None:
        return b"\xf6"
    if v is True:
        return b"\xf5"
    if v is False:
        return b"\xf4"
    if isinstance(v, int):
        return head(0, v) if v >= 0 else head(1, -1 - v)
    if isinstance(v, float):
        return b"\xfb" + struct.pack(">d", v)
    if isinstance(v, str):
        b = v.encode()
        return head(3, len(b)) + b
    if isinstance(v, bytes):
        return head(2, len(v)) + v
    if isinstance(v, list):
        return head(4, len(v)) + b"".join(cbor(x) for x in v)
    if isinstance(v, dict):
        return head(5, len(v)) + b"".join(cbor(k) + cbor(x) for k, x in v.items())
    raise TypeError(type(v))


def key_of(secret):
    return hashlib.sha256(secret.encode()).digest()


def frame(secret, sender_id, label, boot, seq, body, version=1, flags=0):
    l = label.encode()
    head = bytes([version, flags, len(sender_id)]) + sender_id + bytes([len(l)]) + l + struct.pack(">LL", boot, seq)
    signed = head + body
    return signed + hmac.new(key_of(secret), signed, hashlib.sha256).digest()[:8]


SECRET = "correct horse battery staple, but longer and random in real use"
MSG = {"topic": "bme280", "payload": {"t": 21.5, "h": 48, "ok": True, "note": None, "list": [1, -2, "x"]}}
ID_A = bytes.fromhex("a0b1c2d3e4f5")  # an ESP32's six-byte ID
ID_B = bytes.fromhex("a0b1c2d3e4f6")

good = [
    {"name": "a reading, labelled", "id": ID_A, "label": "shed", "boot": 7, "seq": 42, "msg": MSG},
    {"name": "no label", "id": ID_B, "label": "", "boot": 1, "seq": 0, "msg": {"payload": "hello"}},
    {"name": "another board with the same label", "id": ID_B, "label": "shed", "boot": 3, "seq": 9, "msg": {"payload": 0}},
    {"name": "large counters, sixteen-byte ID and label", "id": bytes(range(16)), "label": "abcdefghijklmnop",
     "boot": 4294967295, "seq": 65536, "msg": {"payload": 1.5}},
]

out = {"secret": SECRET, "key": key_of(SECRET).hex(), "accept": [], "refuse": []}
for g in good:
    f = frame(SECRET, g["id"], g["label"], g["boot"], g["seq"], cbor(g["msg"]))
    out["accept"].append(dict(g, id=g["id"].hex(), frame=f.hex()))

base = frame(SECRET, ID_A, "shed", 7, 42, cbor(MSG))
flipped = bytearray(base)
flipped[-1] ^= 1
refuse = [
    ("tag", "a tag that doesn't match", bytes(flipped)),
    ("tag", "signed with another secret", frame("another secret", ID_A, "shed", 7, 42, cbor(MSG))),
    ("version", "version 2", frame(SECRET, ID_A, "shed", 7, 42, cbor(MSG), version=2)),
    ("flags", "the encrypted flag set (reserved in version 1)", frame(SECRET, ID_A, "shed", 7, 42, cbor(MSG), flags=1)),
    ("length", "too short to be a frame", base[:21]),
    ("sender", "an empty sender ID", frame(SECRET, b"", "shed", 7, 42, cbor(MSG))),
    ("sender", "a sender ID longer than 16 bytes", frame(SECRET, bytes(17), "shed", 7, 42, cbor(MSG))),
    ("sender", "a label longer than 16 bytes", frame(SECRET, ID_A, "abcdefghijklmnopq", 7, 42, cbor(MSG))),
    ("body", "bytes left over after the CBOR", frame(SECRET, ID_A, "shed", 7, 42, cbor(MSG) + b"\x00")),
    ("body", "CBOR cut short", frame(SECRET, ID_A, "shed", 7, 42, cbor(MSG)[:-1])),
    ("body", "CBOR that isn't a map", frame(SECRET, ID_A, "shed", 7, 42, cbor([1, 2]))),
]
for reason, name, f in refuse:
    out["refuse"].append({"name": name, "reason": reason, "frame": f.hex()})

print(json.dumps(out, indent=2))
