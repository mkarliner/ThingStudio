# Does the radio work with VEXT (36) switched off (driven high; it is active low)? Run with pong.py on the other
# board. If the radio isn't powered through VEXT, it starts and pongs come back as usual.
import time
from machine import Pin
import lora_spike

vext = Pin(lora_spike.PIN_VEXT, Pin.OUT, value=1)
time.sleep_ms(200)
print("VEXT driven high (off), reads", vext.value())
lora_spike.vext_on = lambda: None
try:
    m = lora_spike.modem()
except Exception as e:
    print("radio didn't start with VEXT off:", type(e).__name__, e)
    raise SystemExit
print("radio init OK with VEXT off")
for n in range(1, 11):
    m.send(("novext %d" % n).encode())
    rx = m.recv(timeout_ms=2000)
    if rx is not None and bytes(rx).startswith(b"pong"):
        print("vext off", n, "pong:", bytes(rx), "rssi", rx.rssi)
    else:
        print("vext off", n, "no pong")
    time.sleep_ms(3000)
