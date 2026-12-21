# Does the radio work with VEXT (36) left in its reset state? Run straight after a hard reset, with pong.py running
# on the other board. Prints VEXT's level, then pings as ping.py does, without driving VEXT.
import time
from machine import Pin
import lora_spike

print("VEXT (36) level after reset:", Pin(lora_spike.PIN_VEXT, Pin.IN).value())
lora_spike.vext_on = lambda: None
m = lora_spike.modem()
print("radio init OK without VEXT")
for n in range(1, 11):
    m.send(("novext %d" % n).encode())
    rx = m.recv(timeout_ms=2000)
    if rx is not None and rx.valid_crc and bytes(rx).startswith(b"pong"):
        print("novext", n, "pong:", bytes(rx), "rssi", rx.rssi)
    else:
        print("novext", n, "no pong")
    time.sleep_ms(3000)
