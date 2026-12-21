#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
# tools/smoke_test_bundle.py
#
# Checks a bundle from tools/make_bundle.py the way a user would meet it: unpacks the archive into a
# fresh folder (proving the folder still works after it moves), starts it with the launcher, and checks
# that the editor, docs, runtime sources and definitions are served from the packaged layout. On
# macOS/Linux it also starts it through a symlink, the way the installer puts it on PATH.
#
# Stdlib only; run with any Python 3.10+. Exit status 0 = pass. Every failure names the check that failed
# and prints the backend's own output.

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

START_TIMEOUT_S = 60


class SmokeError(Exception):
    pass


def unpack(archive: Path, dest: Path) -> Path:
    if archive.name.endswith(".zip"):
        with zipfile.ZipFile(archive) as z:
            z.extractall(dest)
    else:
        with tarfile.open(archive) as tar:
            if hasattr(tarfile, "tar_filter"):
                tar.extractall(dest, filter="tar")
            else:
                tar.extractall(dest)
    folders = [p for p in dest.iterdir() if p.is_dir()]
    if len(folders) != 1:
        raise SmokeError(f"archive should hold one top folder, found {[p.name for p in folders]}")
    return folders[0]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def get(port: int, path: str, timeout: float = 10) -> tuple[int, bytes]:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as exc:
        return exc.code, exc.read()


def stop(proc: subprocess.Popen) -> None:
    if proc.poll() is not None:
        return
    if os.name == "nt":
        # The launcher is a .cmd; killing cmd.exe alone would leave python.exe running.
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
    else:
        proc.terminate()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()


def check_running(launcher: Path, data_dir: Path, log_path: Path) -> list[str]:
    port = free_port()
    cmd = [str(launcher), "--no-browser", "--port", str(port), "--data-dir", str(data_dir), "--log-level", "INFO"]
    passed: list[str] = []
    with log_path.open("w") as log:
        proc = subprocess.Popen(cmd, stdout=log, stderr=subprocess.STDOUT, cwd=tempfile.gettempdir())
        try:
            deadline = time.monotonic() + START_TIMEOUT_S
            while True:
                if proc.poll() is not None:
                    raise SmokeError(f"backend exited early with status {proc.returncode}")
                try:
                    if get(port, "/api/alive", timeout=2)[0] == 200:
                        break
                except OSError:
                    pass
                if time.monotonic() > deadline:
                    raise SmokeError(f"backend didn't answer /api/alive within {START_TIMEOUT_S}s")
                time.sleep(0.5)
            passed.append("started and answered /api/alive")

            status, body = get(port, "/")
            if status != 200 or b"<html" not in body.lower() or b"isn't built" in body:
                raise SmokeError(f"/ returned {status}, not the editor")
            passed.append("editor served at /")

            status, body = get(port, "/docs/")
            if status != 200 or b"aren't built" in body:
                raise SmokeError(f"/docs/ returned {status}, not the docs")
            passed.append("docs served at /docs/")

            status, body = get(port, "/api/runtime-sources", timeout=30)
            files = json.loads(body).get("files", []) if status == 200 else []
            names = {f["name"] for f in files}
            if status != 200 or "listener.py" not in names or "runtime.py" not in names:
                raise SmokeError(f"/api/runtime-sources returned {status} with {sorted(names)}")
            passed.append(f"runtime sources served ({len(files)} files)")

            # The built-in boards and processors load from the install, not the data folder (package-index SPEC §12,
            # 2026-12-21): Install firmware's chip families are read from the shipped files.
            status, body = get(port, "/api/firmware/catalogue", timeout=60)
            families = json.loads(body).get("families", []) if status == 200 else []
            if not families:
                raise SmokeError(f"/api/firmware/catalogue returned {status} with no chip families: {body[:200]!r}")
            passed.append(f"built-in processors load from the install ({len(families)} chip families)")
            (data_dir / "boards").mkdir(parents=True, exist_ok=True)
            copied = [p.name for p in (data_dir / "boards").glob("*.json")]
            if copied:
                raise SmokeError(f"built-in boards were written into the user's folder: {copied[:3]}")
            (data_dir / "boards" / "smoke.json").write_text('{"name": "Smoke test"}', encoding="utf-8")
            status, body = get(port, "/api/definitions")
            names = [b.get("name") for b in json.loads(body).get("boards", [])] if status == 200 else []
            if names != ["smoke"]:
                raise SmokeError(f"/api/definitions returned {status}: {body[:200]!r}, not the user's own board")
            passed.append("the user's own boards are read")

            # Add-ons need the index keys, schemas and spec versions shipped. The index itself may be unreachable.
            status, body = get(port, "/api/packages", timeout=60)
            indexes = json.loads(body).get("indexes", []) if status == 200 else []
            refusals = [i["refusal"]["code"] for i in indexes if i.get("refusal")]
            if not indexes or any(code != "fetch-failed" for code in refusals):
                raise SmokeError(f"/api/packages returned {status}: {body[:300]!r}")
            listed = sum(len(i["packages"]) for i in indexes)
            passed.append("add-ons: index not reachable from here" if refusals else f"add-ons: {listed} listed, signature checked")
        finally:
            stop(proc)

    log_text = log_path.read_text(errors="replace")
    if "serving the packaged layout" not in log_text:
        raise SmokeError("backend didn't report the packaged layout (is it reading a repo checkout instead?)")
    if "NODE_ERROR" in log_text:
        raise SmokeError("backend logged a NODE_ERROR")
    if "take responsibility" in log_text or "no responsibility_spawnattrs_setdisclaim" in log_text:
        # packaging/macos/thingstudio-python.c: without this, macOS judges Local Network access for the
        # terminal app, not Thingstudio (2026-09-27)
        raise SmokeError("thingstudio-python couldn't make itself its own responsible process (see log)")
    passed.append("packaged layout, no NODE_ERROR in the log")
    return passed


def check_runtime_stamp(folder: Path) -> str:
    py = bundle_python(folder)
    code = (
        "from thingstudio_backend.runtime_installer import RuntimeInstaller;"
        "f = dict(RuntimeInstaller().build_file_list());"
        "print(f.get('_runtime_build.txt', b'').decode())"
    )
    out = subprocess.run([str(py), "-I", "-c", code], capture_output=True, text=True, cwd=tempfile.gettempdir())
    sha = out.stdout.strip()
    if out.returncode != 0 or len(sha) != 40:
        raise SmokeError(f"runtime build stamp missing or wrong: {sha!r} {out.stderr[-500:]}")
    return f"runtime build stamp {sha[:12]}"


def check_serial_listing(folder: Path) -> str:
    """Lists serial ports with the bundled Python. On macOS pyserial does this through ctypes into IOKit,
    the part most likely to trip over the hardened runtime of a signed build."""
    py = bundle_python(folder)
    code = "import serial.tools.list_ports as lp; print(len(lp.comports()))"
    out = subprocess.run([str(py), "-I", "-c", code], capture_output=True, text=True, cwd=tempfile.gettempdir())
    if out.returncode != 0:
        raise SmokeError(f"listing serial ports failed: {out.stderr[-800:]}")
    return f"serial port listing works ({out.stdout.strip()} ports on this machine)"


def check_macos_signature(folder: Path) -> str:
    exe = folder / "python" / "bin" / "thingstudio-python"
    if not exe.is_file():
        raise SmokeError(f"{exe} missing; macOS bundles must carry it (Local Network permission)")
    verify = subprocess.run(["codesign", "--verify", "--strict", str(exe)], capture_output=True, text=True)
    info = subprocess.run(["codesign", "-dv", str(exe)], capture_output=True, text=True).stderr
    if verify.returncode != 0 or "Identifier=org.thingstudio.backend" not in info or "Info.plist entries=" not in info:
        raise SmokeError(f"thingstudio-python isn't signed as expected: {verify.stderr.strip()} {info}")
    team = next((line.split("=", 1)[1] for line in info.splitlines() if line.startswith("TeamIdentifier=")), "none")
    return f"thingstudio-python signed with Info.plist (team {team})"


def bundle_python(folder: Path) -> Path:
    if os.name == "nt":
        return folder / "python" / "python.exe"
    exe = folder / "python" / "bin" / "thingstudio-python"
    return exe if exe.is_file() else folder / "python" / "bin" / "python3"


def smoke(archive: Path) -> list[str]:
    passed: list[str] = []
    with tempfile.TemporaryDirectory(prefix="ts smoke ") as tmp:  # a space in the path, on purpose
        tmp_path = Path(tmp)
        folder = unpack(archive, tmp_path / "unpacked")
        passed.append(f"unpacked {archive.name} to a new folder")
        windows = os.name == "nt"
        launcher = folder / ("thingstudio.cmd" if windows else "thingstudio")
        if not launcher.exists():
            raise SmokeError(f"no launcher at {launcher}")
        log = tmp_path / "backend.log"
        try:
            passed += check_running(launcher, tmp_path / "data", log)
            if not windows:
                bindir = tmp_path / "bin"
                bindir.mkdir()
                (bindir / "thingstudio").symlink_to(launcher)
                passed += [f"via symlink: {p}" for p in check_running(bindir / "thingstudio", tmp_path / "data2", log)]
        except SmokeError:
            if log.exists():
                print("---- backend output ----\n" + log.read_text(errors="replace") + "\n------------------------")
            raise
        passed.append(check_runtime_stamp(folder))
        passed.append(check_serial_listing(folder))
        if sys.platform == "darwin":
            passed.append(check_macos_signature(folder))
    return passed


def main(argv: list[str] | None = None) -> int:
    args = argv if argv is not None else sys.argv[1:]
    if len(args) != 1:
        print("usage: smoke_test_bundle.py <thingstudio-...tar.gz|zip>", file=sys.stderr)
        return 2
    try:
        for line in smoke(Path(args[0]).resolve()):
            print(f"ok  {line}")
    except (SmokeError, OSError, ValueError) as exc:
        print(f"FAIL  {exc}", file=sys.stderr)
        return 1
    print("smoke test passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
