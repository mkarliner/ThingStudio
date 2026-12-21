# Heltec WiFi LoRa 32 V3: pins and radio settings for the LoRa spike.
# Pins from Espressif's arduino-esp32 variant and Meshtastic's heltec_v3 variant (they agree);
# not yet checked against Heltec's schematic.
import time
from machine import Pin, SPI

PIN_VEXT = 36  # active low: powers the OLED and peripherals
PIN_LED = 35
PIN_LORA_CS = 8
PIN_LORA_SCK = 9
PIN_LORA_MOSI = 10
PIN_LORA_MISO = 11
PIN_LORA_RESET = 12
PIN_LORA_BUSY = 13
PIN_LORA_DIO1 = 14

# EU868 sub-band 869.4-869.65 MHz: 10% duty cycle, licence-free.
FREQ_KHZ = 869525
LORA_CFG = {
    "freq_khz": FREQ_KHZ,
    "sf": 9,
    "bw": "125",
    "coding_rate": 5,
    "output_power": 14,
}


def vext_on():
    Pin(PIN_VEXT, Pin.OUT, value=0)
    time.sleep_ms(50)


def led():
    return Pin(PIN_LED, Pin.OUT, value=0)


def modem():
    from lora import SX1262

    vext_on()
    spi = SPI(1, baudrate=2_000_000, sck=Pin(PIN_LORA_SCK), mosi=Pin(PIN_LORA_MOSI), miso=Pin(PIN_LORA_MISO))
    return SX1262(
        spi,
        Pin(PIN_LORA_CS, Pin.OUT, value=1),
        busy=Pin(PIN_LORA_BUSY, Pin.IN),
        dio1=Pin(PIN_LORA_DIO1, Pin.IN),
        reset=Pin(PIN_LORA_RESET, Pin.OUT),
        dio2_rf_sw=True,
        dio3_tcxo_millivolts=1800,
        lora_cfg=LORA_CFG,
    )
