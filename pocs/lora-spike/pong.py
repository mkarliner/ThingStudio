# Fixed end, on the Mac: prints every packet with its RSSI and SNR, and answers each
# ping with "pong <n> <rssi heard>".
import lora_spike

m = lora_spike.modem()
led = lora_spike.led()
print("listening on", lora_spike.FREQ_KHZ, "kHz, SF", lora_spike.LORA_CFG["sf"])
while True:
    rx = m.recv(timeout_ms=15000)
    if rx is None:
        print("(nothing for 15 s)")
        continue
    if not rx.valid_crc:
        print("bad CRC, rssi", rx.rssi, "snr", rx.snr)
        continue
    led.on()
    data = bytes(rx)
    print("got", data, "rssi", rx.rssi, "snr", rx.snr)
    if data.startswith(b"ping ") or data.startswith(b"novext "):
        m.send(b"pong " + data.split(b" ", 1)[1] + b" " + str(rx.rssi).encode())
    led.off()
