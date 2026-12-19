# Link frame — v1 specification

Spec version **1.0** in `../versions.json` (2026-12-19, Mike; the same day, before anything was deployed, the sender
split into a chip ID and an optional label, so identical boards can share a label or have none). Bump the minor for an
addition an older receiver can ignore, the major for anything else, in the same change as the spec.

Status: v1, first implemented by `device-runtime/src/vendor/thingstudio_link/ts_link.py` (the `link out` and `link in`
nodes). The format two ThingStudio boards exchange over a datagram transport (`decisions/radio-links.md`, decisions 1
and 4): one `msg`, its sender, a counter against replay, and an authentication tag. Get it wrong and two boards
silently ignore each other, so it is a spec with vectors.

## 1. Datagrams

A frame is exactly one datagram. Its length comes from the transport (a LoRa packet's explicit header, a UDP datagram,
an ESP-NOW packet); nothing inside the frame says how long it is. A byte stream with no packet boundaries (a plain
UART) needs its own framing underneath (a length prefix, SLIP); a KISS TNC already has it. The frame must fit the
transport's MTU (255 bytes on LoRa); there is no fragmentation in v1.

## 2. Layout

| Bytes | Field | Rule |
|---|---|---|
| 1 | version | `1`. Anything else is refused. |
| 1 | flags | Bit 0: encrypted, reserved, must be 0 in v1. Bits 1-7 must be 0. Otherwise refused. |
| 1 | sender ID length | 1 to 16. |
| 1-16 | sender ID | The sending chip's unique ID (`machine.unique_id()`: six bytes on an ESP32). What replay protection keys on. |
| 1 | label length | 0 to 16. |
| 0-16 | label | A name for people, ASCII: the sender's "send as". Optional, and several boards may share one. An amateur callsign goes here later. |
| 4 | boot | Unsigned, big-endian. Kept on the sender across restarts and raised by one at each boot. |
| 4 | seq | Unsigned, big-endian. 0 at each boot, then one more per frame. If it would wrap, boot is raised instead. |
| n | msg | CBOR (RFC 8949): exactly one map, filling all the bytes between the header and the tag. |
| 8 | tag | The first 8 bytes of HMAC-SHA256(key, every byte before the tag). |

So a frame is at least 22 bytes, and the overhead is 20 bytes plus the sender ID and the label.

**Key.** 32 bytes: the SHA-256 of the link's shared secret as UTF-8. Every board on a link has the same secret, kept
in the editor's credential store, never in a flow file. Use a long random secret: the tag is checkable offline.

**msg.** The message's map with text keys. Keys starting with `_` (the runtime's own) are not sent. Values are what
CBOR's map, array, text, byte string, integer, `true`/`false`, `null` and float can hold. A sender encodes integers
and lengths in their shortest form and floats as doubles (major type 7, `0xfb`). The order of a map's keys is not part
of the format (MicroPython's dicts have none), so one msg may be sent as different bytes; a receiver never depends on
it. A sender refuses a message holding NaN or an infinity, or anything else CBOR can't carry, with an error naming the
key; it never sends a frame a receiver can't decode. A receiver must decode doubles; it may refuse a half float (the
v1 implementation's CBOR decoder can't read one), which no v1 sender writes.

## 3. Receiving

In this order, stopping at the first failure, which is counted and the frame dropped:

1. **Length**: at least 22 bytes, and long enough for its sender ID and label lengths.
2. **Version and flags** as in §2; **sender ID length** 1 to 16; **label length** 0 to 16 (else refused as `sender`).
3. **Tag**: computed with the key of each link listening on that transport, compared in full. No match: dropped as not
   ours. Only a frame that passes reaches step 4, so no stranger's bytes ever reach the CBOR decoder.
4. **Replay**: per link and sender ID (never the label), the receiver keeps the newest (boot, seq) it accepted. A
   frame is accepted only if its boot is higher, or the same with a higher seq. Otherwise it is dropped as a replay.
5. **Body**: exactly one CBOR map with text keys, ending exactly where the tag starts. Otherwise refused.

The receiver gives the flow the map as `msg`, with `msg.from` (the label, or the sender ID in lower-case hex when the
label is empty), `msg.fromId` (the sender ID in hex, always), and `msg.rssi` and `msg.snr` where the transport has
them, overwriting any keys of those names in the frame.

**Known weakness, accepted in v1.** The receiver keeps the (boot, seq) table in memory, and saves each sender's boot
to the board's settings store only when it changes (rare, so few flash writes). After the *receiver* restarts, a frame
replayed from a sender's current boot is accepted once. Saving every seq would close that at a flash write per frame.

## 4. Vectors and conformance

`vectors.json` holds the secret, its key, frames a receiver accepts (with the sender ID, label, boot, seq and msg each
decodes to) and frames it refuses (with the step of §3 that refuses them). It is generated by `make_vectors.py`, a
reference implementation in the CPython standard library alone, so the vectors don't come from the code they check.

`device-runtime/test/test_ts_link.py` asserts, under the MicroPython unix port, that `ts_link` decodes every accepted
frame to its fields (sender ID, label, boot, seq, msg), and builds from those fields a frame with the same header byte
for byte that decodes back to them (map key order aside, §2), and refuses every refused frame for the stated reason.

Change this format only with Mike's explicit permission: two boards must agree on it.
