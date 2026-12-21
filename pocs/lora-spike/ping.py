# Portable end: copy to the board as main.py and run it from a power bank.
# Sends "ping <n>" every 5 s and listens 2 s for a pong.
# LED: a blink for each ping; a long flash when a pong comes back.
import time
import lora_spike

m = lora_spike.modem()
led = lora_spike.led()
n = 0
while True:
    n += 1
    led.on()
    m.send(("ping %d" % n).encode())
    led.off()
    rx = m.recv(timeout_ms=2000)
    if rx is not None and rx.valid_crc and bytes(rx).startswith(b"pong"):
        print("ping", n, "pong:", bytes(rx), "rssi", rx.rssi, "snr", rx.snr)
        led.on()
        time.sleep_ms(600)
        led.off()
    else:
        print("ping", n, "no pong")
    time.sleep_ms(3000)
