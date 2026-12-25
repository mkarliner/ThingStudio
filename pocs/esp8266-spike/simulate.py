#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""simulate.py <work_dir> <flow.flow.json>... [--heap 38k] [--piece 256] [--times 5]

Deploys flows to the spike's runtime in a 32-bit desktop MicroPython with the ESP8266's heap size, and prints free memory
and the largest block after each deploy. Restarts really restart the process. Needs build.sh's <work_dir>, gcc -m32
(gcc-multilib) and the editor's headless compiler (npm run build:cli). It matched the real board to within 300 bytes for
memory. It can't show C stack depth, the chip SDK's own heap, or a live network connection.
"""
import argparse
import base64
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(REPO, "device-runtime", "src"))
import protocol  # noqa: E402


def build(work):
    port = os.path.join(work, "micropython", "ports", "unix")
    exe = os.path.join(port, "build-esp8266-sim", "micropython")
    stage = os.path.join(work, "stage-sim")
    subprocess.check_call([sys.executable, os.path.join(HERE, "stage.py"), stage, "--stubs"], stdout=subprocess.DEVNULL)
    manifest = os.path.join(work, "manifest-sim.py")
    with open(manifest, "w") as f:
        f.write('include("$(PORT_DIR)/variants/standard/manifest.py")\nfreeze(%r)\n' % stage)
    subprocess.check_call(["make", "-C", port, "-j4", "CFLAGS_EXTRA=-m32", "LDFLAGS_EXTRA=-m32", "MICROPY_PY_FFI=0", "MICROPY_PY_SSL=0",
                           "MICROPY_SSL_MBEDTLS=0", "MICROPY_PY_BTREE=0", "MICROPY_PY_BLUETOOTH=0", "FROZEN_MANIFEST=" + manifest,
                           "BUILD=build-esp8266-sim"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return exe


def compile_flow(work, path, hashes):
    src, mpy = os.path.join(work, "flow.py"), os.path.join(work, "flow.mpy")
    subprocess.check_call(["node", os.path.join(REPO, "editor", "dist-cli", "thingstudio-compile.mjs"), "--no-custom-nodes", "--out", src, path],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.check_call([os.path.join(work, "micropython", "mpy-cross", "build", "mpy-cross"), "-march=xtensa", "-o", mpy, src])
    with open(src) as f:
        names = set(re.findall(r"^\s*(?:import|from) (\w+)", f.read(), re.M))
    if "ts_mqtt" in names:
        names.add("mqtt_as")
    if "events" in names:
        names.add("delay_ms")
    with open(mpy, "rb") as f:
        return f.read(), {n: hashes[n] for n in names if n in hashes}


class Board:
    def __init__(self, exe, heap):
        d = tempfile.mkdtemp()
        env = dict(os.environ, MICROPYPATH=".frozen", THINGSTUDIO_BOOT_DELAY_S="0", THINGSTUDIO_STABLE_AFTER_MS="400", THINGSTUDIO_LIB_DIR=d + "/lib")
        for key, name in dict(SETTINGS="s", FLOW="_flow.mpy", STATIC_DATA="st", FLOW_META="m", BOOT_COUNT="bc", WIFI_PROVISION_MARKER="w").items():
            env["THINGSTUDIO_%s_PATH" % key] = d + "/" + name
        with open(d + "/go.py", "w") as f:
            f.write("import listener\nlistener.main()\n")
        self.p = subprocess.Popen(["bash", "-c", "while :; do %s -X heapsize=%s %s/go.py; done" % (exe, heap, d)], stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env=env, start_new_session=True)
        self.got = []
        threading.Thread(target=self._pump, daemon=True).start()

    def _pump(self):
        for line in self.p.stdout:
            line = line.decode("utf-8", "replace").strip()
            if line.startswith("F64:"):
                for r in protocol.ProtocolStreamDecoder().push(base64.b64decode(line[4:])):
                    if "message" in r:
                        self.got.append(r["message"])

    def ask(self, message, *answers, timeout=8):
        n = len(self.got)
        if message:
            self.p.stdin.write(b"F64:" + base64.b64encode(protocol.encode_message(message)) + b"\n")
            self.p.stdin.flush()
        end = time.time() + timeout
        while time.time() < end:
            for m in self.got[n if message else 0:]:
                if m["type"] in answers:
                    return m
            time.sleep(0.01)
        return None

    def deploy(self, code, needs, piece):
        for off in range(0, len(code), piece):
            a = self.ask({"type": "FLOW_PUT", "offset": off, "total": len(code), "data": code[off:off + piece]}, "FLOW_ACK")
            if not a or not a["ok"]:
                return "piece at %d: %s" % (off, a["error"] if a else "no answer")
        a = self.ask({"type": "FLOW_COMMIT", "total": len(code), "flowName": "t", "deployId": "x", "wifiProvision": None, "dependencies": needs,
                      "staticData": None}, "DEPLOY_ACK", "DEPLOY_ERROR")
        if not a:
            return "no answer"
        return None if a["type"] == "DEPLOY_ACK" else a["message"]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("work")
    ap.add_argument("flows", nargs="+")
    ap.add_argument("--heap", default="38k")
    ap.add_argument("--piece", type=int, default=256)
    ap.add_argument("--times", type=int, default=5)
    a = ap.parse_args()
    work = os.path.abspath(a.work)
    exe = build(work)
    with open(os.path.join(work, "stage-sim-deps.json")) as f:
        hashes = {k: v["hash"] for k, v in json.load(f).items()}
    for path in a.flows:
        code, needs = compile_flow(work, path, hashes)
        b = Board(exe, a.heap)
        try:
            h = b.ask(None, "HELLO")
            print("%s (%d bytes): idle %s" % (os.path.basename(path), len(code), h and "%d/%d" % (h["freeRamBytes"], h["largestRamBlockBytes"])))
            for n in range(a.times):
                problem = b.deploy(code, needs, a.piece)
                if problem:
                    print("  %d FAILED %s" % (n + 1, problem))
                    break
                time.sleep(0.5)
                h = b.ask({"type": "HELLO_REQUEST"}, "HELLO")
                print("  %d %s" % (n + 1, h and "%d free, largest block %d" % (h["freeRamBytes"], h["largestRamBlockBytes"])), flush=True)
        finally:
            os.killpg(b.p.pid, 9)


if __name__ == "__main__":
    main()
