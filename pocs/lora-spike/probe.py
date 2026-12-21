# Spike probe: board facts, library sizes and costs, radio init, CBOR + HMAC.
import gc, os, sys, time, machine

def free():
    gc.collect()
    return gc.mem_free()

def ms_since(t):
    return time.ticks_diff(time.ticks_ms(), t)

print("== board")
print("micropython", sys.version, "|", os.uname().machine)
print("cpu MHz", machine.freq() // 1_000_000)
try:
    import esp
    print("flash MB", esp.flash_size() // (1024 * 1024))
except Exception as e:
    print("flash size unknown", e)
print("free RAM at start", free())

print("== installed libraries (bytes on flash)")
for d in ("/lib", "/lib/lora", "/lib/cbor2"):
    try:
        for name in sorted(os.listdir(d)):
            st = os.stat(d + "/" + name)
            if st[0] & 0x8000:
                print(" ", d + "/" + name, st[6])
    except OSError:
        print(" ", d, "missing")

print("== lora driver")
before = free()
t = time.ticks_ms()
import lora
print("import ms", ms_since(t), "RAM used", before - free())
import lora_spike
before = free()
t = time.ticks_ms()
m = lora_spike.modem()
print("modem init ms", ms_since(t), "RAM used", before - free())
for n in (16, 32, 64, 128, 255):
    print("time on air, %d bytes, SF%d: %d ms" % (n, lora_spike.LORA_CFG["sf"], m.get_time_on_air_us(n) // 1000))
m.standby()

print("== cbor2 + hmac")
before = free()
import cbor2, hmac, hashlib
print("import RAM used", before - free())
msg = {"topic": "bme280", "payload": {"t": 21.5, "h": 48.2, "p": 1013.1}}
t = time.ticks_us()
b = cbor2.dumps(msg)
print("cbor dumps us", time.ticks_diff(time.ticks_us(), t), "bytes", len(b))
t = time.ticks_us()
back = cbor2.loads(b)
print("cbor loads us", time.ticks_diff(time.ticks_us(), t), "round trip", back == msg)
key = bytes(range(32))
t = time.ticks_us()
tag = hmac.new(key, b, hashlib.sha256).digest()[:8]
print("hmac-sha256 us", time.ticks_diff(time.ticks_us(), t), "tag", tag.hex())
print("free RAM at end", free())
print("== probe OK")
