#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""stage.py <out_dir> [--stubs]: the files the ESP8266 image freezes.

firmware/stage.py's tree, less the libraries not in libraries.txt and three dropped modules, with runtime/ on top and
the library list as one flat tuple (deps_frozen.LIBS). --stubs adds fake hardware modules for simulate.py.
"""
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, os.path.join(REPO, "device-runtime"))
import runtime_manifest as m  # noqa: E402

DROPPED = ("wifi_provision.py", "net_transport.py", "board_settings.py")


def main(out, stubs):
    subprocess.check_call([sys.executable, os.path.join(REPO, "firmware", "stage.py"), out])
    index = out.rstrip("/") + "-deps.json"
    subprocess.check_call(["node", os.path.join(REPO, "firmware", "gen_deps_index.mjs"), out, index])
    with open(index) as f:
        inventory = json.load(f)
    with open(os.path.join(HERE, "libraries.txt")) as f:
        keep = f.read().split()
    for dep in m.DEPENDENCIES:
        if dep["name"] not in keep:
            for _, dest in dep["files"]:
                os.remove(os.path.join(out, dest))
    for name in DROPPED:
        os.remove(os.path.join(out, name))
    for name in os.listdir(out):
        if os.path.isdir(os.path.join(out, name)):
            shutil.rmtree(os.path.join(out, name))
    shutil.copytree(os.path.join(HERE, "runtime"), out, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__"))
    if stubs:
        shutil.copytree(os.path.join(HERE, "stubs"), out, dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__"))
    with open(os.path.join(out, "deps_frozen.py"), "w") as f:
        f.write("LIBS=(%s)\n" % "".join("%r,%r," % (n, inventory[n]["hash"]) for n in keep))


if __name__ == "__main__":
    main(os.path.abspath(sys.argv[1]), "--stubs" in sys.argv)
