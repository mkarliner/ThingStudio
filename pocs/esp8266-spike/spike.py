# SPDX-License-Identifier: Apache-2.0
"""ESP8266 spike: `spike.py flash` writes the image, `spike.py test` measures it,
`spike.py i2c` checks I2C on D1 (SCL) and D2 (SDA), `spike.py flash-stock` writes plain MicroPython and `spike.py watch` shows what the board prints. All ask which port."""
import base64, json, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
PROTO = os.path.join(HERE, "proto")
sys.path.insert(0, PROTO if os.path.isdir(PROTO) else os.path.join(HERE, "..", "..", "device-runtime", "src"))
import protocol
import serial
from serial.tools import list_ports


def pick_port():
    if len(sys.argv) > 2:
        return sys.argv[2]
    ports = [p for p in list_ports.comports() if p.vid is not None]
    if not ports:
        sys.exit("No USB serial ports found.")
    for i, p in enumerate(ports, 1):
        print("  %d  %s  %s  %s" % (i, p.device, p.description, p.serial_number or ""))
    return ports[int(input("Which one is the ESP8266? ")) - 1].device


def flash(port, name="thingstudio-esp8266-spike.bin"):
    tool = [sys.executable, "-m", "esptool", "--chip", "esp8266", "--port", port]
    if subprocess.call(tool + ["flash_id"]):
        sys.exit("Not an ESP8266, or it didn't answer. Nothing was written.")
    print("\nThis ERASES EVERYTHING on the board above. If it is the test rig's relay controller, stop here.")
    if input("Type yes to erase and write it: ").strip() != "yes":
        sys.exit("Nothing was written.")
    image = os.path.join(HERE, name)
    subprocess.check_call(tool + ["erase_flash"])
    subprocess.check_call(tool + ["--baud", "460800", "write_flash", "--flash_mode", "dio", "--flash_size", "detect", "0", image])
    print("Written. Watching it start (the first start formats the filesystem, so give it a few seconds).")
    watch(port)


def watch(port, seconds=25):
    """Prints what the board says after a reset. Returns the number of resets seen."""
    s = serial.Serial(port, 115200, timeout=0.2)
    s.dtr = False
    s.rts = True
    time.sleep(0.1)
    s.rts = False
    end, got = time.time() + seconds, b""
    while time.time() < end:
        got += s.read(4096)
        if b"LISTENER_READY" in got or b">>> " in got:
            time.sleep(0.5)
            got += s.read(4096)
            break
    s.close()
    text = got.decode("ascii", "replace")
    with open(os.path.join(HERE, "boot.log"), "w") as f:
        f.write(text)
    for line in text.splitlines():
        if line.strip() and "\ufffd" not in line and not line.startswith("F64:"):
            print("  | " + line[:150])
    resets = text.count("wdt reset")
    if "LISTENER_READY" in text:
        print("STARTED: ThingStudio is running. Now run: test")
    elif ">>> " in text:
        print("STARTED: plain MicroPython is running.")
    elif resets:
        print("NOT STARTING: the watchdog reset it %d times. Saved in boot.log" % resets)
    else:
        print("NOTHING USEFUL in %d seconds. Saved in boot.log" % seconds)
    return resets


class Board:
    def __init__(self, port, log):
        self.s = serial.Serial(port, 115200, timeout=0.05)
        self.buf = b""
        self.log = log
        self.errors = []
        self.nodes = []

    def reset(self):
        self.s.dtr = False
        self.s.rts = True
        time.sleep(0.1)
        self.s.rts = False

    def lines(self):
        self.buf += self.s.read(4096)
        *whole, self.buf = self.buf.split(b"\n")
        for raw in whole:
            text = raw.decode("utf-8", "replace").strip()
            self.log.write("%.2f %s\n" % (time.time(), text))
            at = text.find("F64:")
            if at >= 0:
                try:
                    for r in protocol.ProtocolStreamDecoder().push(base64.b64decode(text[at + 4:])):
                        if "message" in r:
                            yield r["message"]
                except ValueError:
                    pass
            else:
                for key in ("NODE_STATUS", "NODE_ERR", "DEBUG"):
                    if key in text:
                        self.nodes.append(text[text.index(key):][:160])
                if ("Error" in text or "ERR" in text) and "\ufffd" not in text and text.isprintable() and "WiFi transport" not in text:
                    self.errors.append(text[:200])
                yield {"type": "text", "text": text}

    def send(self, message):
        self.s.write(b"F64:" + base64.b64encode(protocol.encode_message(message)) + b"\n")
        self.s.flush()

    def wait(self, *types, timeout=8.0):
        end = time.time() + timeout
        while time.time() < end:
            found = None
            for m in self.lines():
                if m["type"] in types and found is None:
                    found = m
            if found:
                return found
        return None

    def hello(self):
        for _ in range(3):
            self.send({"type": "HELLO_REQUEST"})
            h = self.wait("HELLO", timeout=4)
            if h:
                return h
        return None

    def ask(self, code):
        self.send({"type": "EXEC", "code": code})
        end = time.time() + 15
        while time.time() < end:
            for m in self.lines():
                if m["type"] == "text" and m["text"].startswith("SPIKE "):
                    return m["text"][6:]
        return "no answer"

    def deploy(self, name, code, needs):
        for off in range(0, len(code), 256):
            for _ in range(3):
                self.send({"type": "FLOW_PUT", "offset": off, "total": len(code), "data": code[off:off + 256]})
                ack = self.wait("FLOW_ACK")
                if ack and ack["ok"]:
                    break
            else:
                return "piece at %d: %s" % (off, ack["error"] if ack else "no answer")
        self.send({"type": "FLOW_COMMIT", "total": len(code), "flowName": name, "deployId": "spike",
                   "wifiProvision": None, "dependencies": needs, "staticData": None})
        done = self.wait("DEPLOY_ACK", "DEPLOY_ERROR", timeout=30)
        if not done:
            return "no answer to the deploy"
        return None if done["type"] == "DEPLOY_ACK" else "%s: %s" % (done["code"], done["message"])


def ram(h):
    return "%5d free, largest block %5d" % (h["freeRamBytes"], h["largestRamBlockBytes"]) if h else "no HELLO"


SDK = "import gc,esp,micropython\ngc.collect()\nprint('SPIKE %d free in MicroPython, %d free in the chip SDK, stack %d' % (gc.mem_free(), esp.freemem(), micropython.stack_use()))"
WIFI = "import network\n_w=network.WLAN(0)\n_w.active(True)\nprint('SPIKE scan found %d networks' % len(_w.scan()))"


def test(port):
    needs = json.load(open(os.path.join(HERE, "flows", "needs.json")))
    with open(os.path.join(HERE, "spike.log"), "w") as log:
        b = Board(port, log)
        b.reset()
        h = b.wait("HELLO", timeout=30) or b.hello()
        if not h:
            sys.exit("The board never sent HELLO. Send me spike.log.")
        out = []

        def say(line):
            print(line, flush=True)
            out.append(line)
        say("chip      %s, runtime %s" % (h["chipType"], h["runtimeVersion"]))
        say("idle      " + ram(h))
        say("sdk       " + b.ask(SDK))
        for name, times in (("blink", 10), ("settings", 10)):
            code = open(os.path.join(HERE, "flows", name + ".mpy"), "rb").read()
            for n in range(1, times + 1):
                problem = b.deploy(name, code, needs[name])
                if problem:
                    say("%-9s %2d FAILED %s" % (name, n, problem))
                    break
                time.sleep(1)
                say("%-9s %2d %s" % (name, n, ram(b.hello())))
        say("sdk       " + b.ask(SDK))
        b.reset()
        h = b.wait("HELLO", timeout=30)
        say("restart   %s, saved flow running: %s" % (ram(h), h["currentFlowName"] if h else None))
        say("wifi      " + b.ask(WIFI))
        say("sdk       " + b.ask(SDK))
        code = open(os.path.join(HERE, "flows", "mqtt.mpy"), "rb").read()
        for n in range(1, 11):
            problem = b.deploy("mqtt", code, needs["mqtt"])
            if problem:
                say("mqtt      %2d FAILED %s" % (n, problem))
                break
            time.sleep(3)
            say("mqtt      %2d %s" % (n, ram(b.hello())))
        say("sdk       " + b.ask(SDK))
        b.reset()
        h = b.wait("HELLO", timeout=30)
        say("restart   %s, saved flow running: %s" % (ram(h), h["currentFlowName"] if h else None))
        time.sleep(5)
        say("sdk       " + b.ask(SDK))
        code = open(os.path.join(HERE, "flows", "toobig.mpy"), "rb").read()
        say("too big   should be refused: " + (b.deploy("toobig", code, needs["toobig"]) or "IT WAS ACCEPTED"))
        say("after     " + ram(b.hello()))
        for e in b.errors[-12:]:
            say("error     " + e)
        with open(os.path.join(HERE, "results.txt"), "w") as f:
            f.write("\n".join(out) + "\n")
        print("\nSaved in results.txt and spike.log")


SCAN = """from machine import I2C, Pin
b = I2C(0, scl=Pin(5), sda=Pin(4), freq=100000)
I2C(scl=Pin(5), sda=Pin(4), freq=100000)
print('SPIKE bus made; found %s' % ([hex(a) for a in b.scan()] or 'nothing'))
"""


def i2c(port):
    needs = json.load(open(os.path.join(HERE, "flows", "needs.json")))
    with open(os.path.join(HERE, "i2c.log"), "w") as log:
        b = Board(port, log)
        b.reset()
        h = b.wait("HELLO", timeout=30) or b.hello()
        if not h:
            sys.exit("The board never sent HELLO. The log is i2c.log.")
        out = []

        def say(line):
            print(line, flush=True)
            out.append(line)
        say("idle      " + ram(h))
        say("scan      " + b.ask(SCAN))
        code = open(os.path.join(HERE, "flows", "bmp280.mpy"), "rb").read()
        for n in (1, 2, 3):
            problem = b.deploy("bmp280", code, needs["bmp280"])
            if problem:
                say("bmp280    %2d FAILED %s" % (n, problem))
                break
            time.sleep(1)
            say("bmp280    %2d %s" % (n, ram(b.hello())))
        print("Listening for 15 seconds...")
        end = time.time() + 15
        while time.time() < end:
            for _ in b.lines():
                pass
        for line in list(dict.fromkeys(b.nodes))[:12]:
            say("flow      " + line)
        if not b.nodes:
            say("flow      nothing in 15 seconds")
        with open(os.path.join(HERE, "i2c-results.txt"), "w") as f:
            f.write("\n".join(out) + "\n")
        print("\nSaved in i2c-results.txt and i2c.log")


COMMANDS = {"flash": flash, "test": test, "i2c": i2c, "watch": watch,
            "flash-stock": lambda port: flash(port, "micropython-stock-same-toolchain.bin")}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        sys.exit("usage: spike.py flash | test | i2c | watch | flash-stock")
    COMMANDS[sys.argv[1]](pick_port())
