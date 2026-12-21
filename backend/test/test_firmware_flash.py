# SPDX-License-Identifier: Apache-2.0
# backend/test/test_firmware_flash.py
#
# Flashing a blank board from the editor (decisions/firmware-catalogue.md, 2026-10-25): the chip family owns the
# tool, the chip id and the address; a build is a catalogue variant with a pinned sha256; the user picks a target
# and the backend writes it in one job. A fake esptool and a temp directory standing in for a mounted drive cover
# both tools, so the command, the progress and each refusal are checked without hardware.

from __future__ import annotations

import hashlib
import json
import shutil
import threading
import stat
import sys
import time
import urllib.error
from pathlib import Path

import pytest

from thingstudio_backend import builtin_reference, firmware_flash
from thingstudio_backend.firmware_flash import (
    FirmwareError,
    FirmwareJobs,
    catalogue,
    detect_chip,
    families,
    wait_for_port,
    family_for_image_name,
    image_path,
    inspect_image,
    list_targets,
    save_upload,
)
from thingstudio_backend.persisted_store import PersistedStore

FAKE = '''#!/usr/bin/env python3
import json, os, sys
argv = sys.argv[1:]
with open(os.environ["FAKE_ESPTOOL_LOG"], "a") as f:
    f.write(json.dumps(argv) + "\\n")
if argv and argv[0] == "image_info":
    print("Image header, 16 bytes:")
    print("Detected image type: " + os.environ.get("FAKE_IMAGE_TYPE", "ESP32-S3"))
    sys.exit(0)
if "chip-id" in argv:
    if os.environ.get("FAKE_NO_BOOTLOADER"):
        print("A fatal error occurred: Failed to connect to Espressif device: No serial data received.")
        sys.exit(2)
    print("Connecting....")
    print("Chip type:          " + os.environ.get("FAKE_CHIP", "ESP32 (revision v3.0)"))
    if os.environ.get("FAKE_FEATURES"):
        print("Features:           " + os.environ["FAKE_FEATURES"])
    print("Chip ID: 0x0000")
    sys.exit(0)
if os.environ.get("FAKE_WRONG_CHIP"):
    print("A fatal error occurred: This chip is " + os.environ["FAKE_WRONG_CHIP"] + ", not ESP32. Wrong --chip argument?")
    sys.exit(2)
print("Writing at 0x00000000... (50 %)")
print("Writing at 0x00001000... (100 %)")
print("Hash of data verified.")
sys.exit(int(os.environ.get("FAKE_ESPTOOL_EXIT", "0")))
'''


@pytest.fixture(autouse=True)
def no_port_wait(monkeypatch: pytest.MonkeyPatch) -> None:
    """The tests' ports ("/dev/fake") never exist; wait_for_port has its own tests below."""
    monkeypatch.setattr(firmware_flash, "wait_for_port", lambda *args, **kwargs: True)


@pytest.fixture
def fake_tool(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "fake-esptool"
    path.write_text(FAKE)
    path.chmod(path.stat().st_mode | stat.S_IEXEC)
    log = tmp_path / "argv.log"
    monkeypatch.setenv("THINGSTUDIO_ESPTOOL", str(path))
    monkeypatch.setenv("FAKE_ESPTOOL_LOG", str(log))
    return log


def add_processor(store: PersistedStore, name: str, flash: dict | None = None) -> None:
    directory = store.base_dir / "processors"
    directory.mkdir(parents=True, exist_ok=True)
    data = {"name": name.upper(), "match": [name.upper()], "gpio": ["0-10"]}
    if flash is not None:
        data["flash"] = flash
    (directory / f"{name}.json").write_text(json.dumps(data))


@pytest.fixture
def store(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> PersistedStore:
    # No built-ins, so a test's processors are the ones it names.
    monkeypatch.setattr(builtin_reference, "default_definitions_dir", lambda: tmp_path / "no-built-ins")
    s = PersistedStore(base_dir=tmp_path / "ts")
    (s.base_dir / "boards").mkdir(parents=True)
    add_processor(s, "esp32", {"tool": "esptool", "chip": "esp32", "address": 4096})
    add_processor(s, "rp2040", {"tool": "uf2"})
    add_processor(s, "stm32f405")  # no flash block: not flashable from here
    return s


def write_catalogue(tmp_path: Path, builds: list[dict], monkeypatch: pytest.MonkeyPatch) -> Path:
    path = tmp_path / "builds.json"
    path.write_text(json.dumps({"schema": 1, "builds": builds}))
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [path])
    return path


def a_build(tmp_path: Path, build_id: str = "esp32-generic", family: str = "esp32", **over) -> dict:
    image = tmp_path / "image.bin"
    image.write_bytes(b"not a real firmware image")
    build = {
        "id": build_id,
        "family": family,
        "supplier": "micropython",
        "label": "ESP32 / WROOM (generic)",
        "infoUrl": "https://micropython.org/download/ESP32_GENERIC/",
        "runtime": "install",
        "versions": [
            {
                "version": "1.29.0",
                "date": "2026-08-24",
                "url": image.as_uri(),
                "sha256": hashlib.sha256(image.read_bytes()).hexdigest(),
            }
        ],
    }
    build.update(over)
    return build


def settled(job) -> None:
    for _ in range(200):
        if job.state != "running":
            return
        time.sleep(0.01)
    raise AssertionError("job did not finish")


def command(fake_tool: Path, index: int = 0) -> list[str]:
    return json.loads(fake_tool.read_text().splitlines()[index])


# -- the tool itself -------------------------------------------------------------------------------


def test_esptool_is_this_pythons_pinned_module_even_with_one_on_path(monkeypatch):
    """An older esptool on PATH (4.13 in ~/Library/Python/3.9/bin, 2026-12-08) must not replace the pinned one."""
    monkeypatch.delenv("THINGSTUDIO_ESPTOOL", raising=False)
    monkeypatch.setattr(shutil, "which", lambda name: f"/usr/local/bin/{name}")
    assert firmware_flash.esptool_command() == [sys.executable, "-m", "esptool"]


def test_esptool_override_wins(monkeypatch):
    monkeypatch.setenv("THINGSTUDIO_ESPTOOL", "/tmp/fake-esptool")
    assert firmware_flash.esptool_command() == ["/tmp/fake-esptool"]


# -- families come from the processors --------------------------------------------------------------


def test_a_family_is_a_processor_that_says_how_it_is_flashed(store):
    known = families(store)
    assert set(known) == {"esp32", "rp2040"}
    assert known["esp32"].tool == "esptool" and known["esp32"].chip == "esp32" and known["esp32"].address == 4096
    assert known["rp2040"].tool == "uf2"


def test_every_built_in_chip_is_offered_with_nothing_in_the_users_folder(tmp_path):
    # The built-ins used to be copied into the user's folder, and this read them there.
    source = builtin_reference.default_definitions_dir() / "processors"
    flashable = {p.stem for p in source.glob("*.json") if "flash" in json.loads(p.read_text())}
    assert "esp32" in flashable and set(families(PersistedStore(tmp_path / "empty"))) == flashable


def test_a_processor_with_an_unknown_flash_tool_is_not_offered(store, caplog):
    add_processor(store, "odd", {"tool": "telepathy"})
    assert "odd" not in families(store)
    assert "telepathy" in caplog.text


def test_an_image_names_its_family_by_id_chip_or_label(store):
    known = families(store)
    assert family_for_image_name("ESP32-S3", known) is None  # no S3 processor in this fixture
    assert family_for_image_name("ESP32", known) == "esp32"
    assert family_for_image_name("esp32", known) == "esp32"
    assert family_for_image_name(None, known) is None


def test_a_uf2_image_is_not_inspected_at_all(tmp_path, fake_tool):
    image = tmp_path / "board.uf2"
    image.write_bytes(b"uf2")
    assert inspect_image(image) is None
    assert not fake_tool.exists()


def test_the_family_of_a_local_bin_is_read_from_the_image(tmp_path, fake_tool, monkeypatch):
    image = tmp_path / "ESP32_GENERIC-20260824-v1.29.0.bin"
    image.write_bytes(b"header")
    monkeypatch.setenv("FAKE_IMAGE_TYPE", "ESP32-S3")
    assert inspect_image(image) == "ESP32-S3"
    assert command(fake_tool) == ["image_info", "--version", "2", str(image)]


def test_an_image_esptool_cannot_read_is_simply_unknown(tmp_path, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_ESPTOOL_EXIT", "2")  # not what the fake does for image_info; force the missing line
    monkeypatch.setenv("FAKE_IMAGE_TYPE", "")
    image = tmp_path / "junk.bin"
    image.write_bytes(b"?")
    assert inspect_image(image) is None


# -- the catalogue ---------------------------------------------------------------------------------


def test_the_catalogue_lists_every_build_with_its_versions(tmp_path, store, monkeypatch):
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [write_catalogue(tmp_path, [a_build(tmp_path)], monkeypatch)])
    listed = catalogue(store)
    assert [f["id"] for f in listed["families"]] == ["esp32", "rp2040"]
    build = listed["builds"][0]
    assert build["id"] == "esp32-generic" and build["family"] == "esp32" and build["tool"] == "esptool"
    assert build["versions"][0]["version"] == "1.29.0" and build["versions"][0]["cached"] is False


def test_a_cached_version_is_marked_so_it_needs_no_network(tmp_path, store, monkeypatch):
    build = a_build(tmp_path)
    write_catalogue(tmp_path, [build], monkeypatch)
    sha = build["versions"][0]["sha256"]
    cache = store.base_dir / "firmware"
    cache.mkdir(parents=True)
    (cache / f"{sha}.bin").write_bytes((tmp_path / "image.bin").read_bytes())
    assert catalogue(store)["builds"][0]["versions"][0]["cached"] is True


def test_a_build_of_a_family_we_cannot_flash_is_left_out(tmp_path, store, monkeypatch):
    write_catalogue(tmp_path, [a_build(tmp_path, "stm32-thing", family="stm32f405")], monkeypatch)
    assert catalogue(store)["builds"] == []


def test_a_missing_catalogue_is_a_refusal_not_an_empty_list(tmp_path, monkeypatch):
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [tmp_path / "nope.json"])
    with pytest.raises(FirmwareError) as exc:
        firmware_flash.load_catalogue()
    assert exc.value.step == "catalogue" and "no firmware catalogue" in exc.value.message


def test_a_bad_catalogue_entry_is_refused_by_name(tmp_path, monkeypatch):
    good = a_build(tmp_path)
    bad = {**good, "versions": [{**good["versions"][0], "sha256": "abc"}]}
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [write_catalogue(tmp_path, [bad], monkeypatch)])
    with pytest.raises(FirmwareError) as exc:
        firmware_flash.load_catalogue()
    assert "sha256 must be 64 hex characters" in exc.value.message

    monkeypatch.setattr(
        firmware_flash, "catalogue_sources", lambda: [write_catalogue(tmp_path, [good, good], monkeypatch)]
    )
    with pytest.raises(FirmwareError) as exc:
        firmware_flash.load_catalogue()
    assert "listed twice" in exc.value.message


# -- targets: enumeration only ---------------------------------------------------------------------


def test_targets_lists_the_serial_ports_usb_first_and_by_device_path(monkeypatch):
    class Port:
        def __init__(self, device, description, vid=None):
            self.device = device
            self.description = description
            self.vid = vid

    # pyserial's own placeholders for "the OS named this port nothing": a label of "n/a" hides the one part of
    # the line the user can match against esptool's output (2026-10-25).
    monkeypatch.setattr(
        firmware_flash.list_ports,
        "comports",
        lambda: [
            Port("/dev/ttyS0", "n/a"),
            Port("/dev/ttyUSB0", "CH340", vid=0x1A86),
            Port("/dev/ttyACM0", ""),
            Port("/dev/ttyACM1", "USB Serial", vid=0x2E8A),
        ],
    )
    assert list_targets("serial") == [
        {"kind": "serial", "value": "/dev/ttyUSB0", "label": "/dev/ttyUSB0 -- CH340"},
        {"kind": "serial", "value": "/dev/ttyACM1", "label": "/dev/ttyACM1 -- USB Serial"},
        {"kind": "serial", "value": "/dev/ttyS0", "label": "/dev/ttyS0"},
        {"kind": "serial", "value": "/dev/ttyACM0", "label": "/dev/ttyACM0"},
    ]


def test_targets_lists_mounted_volumes(monkeypatch, tmp_path):
    root = tmp_path / "media"
    (root / "RPI-RP2").mkdir(parents=True)
    (root / "other").mkdir()
    monkeypatch.setattr(firmware_flash, "_volume_roots", lambda: [root])
    assert list_targets("volume") == [
        {"kind": "volume", "value": str(root / "RPI-RP2"), "label": "RPI-RP2", "model": None, "boardName": None},
        {"kind": "volume", "value": str(root / "other"), "label": "other", "model": None, "boardName": None},
    ]


def test_a_uf2_volume_states_its_own_board(monkeypatch, tmp_path):
    root = tmp_path / "media"
    pico = root / "RPI-RP2"
    pico.mkdir(parents=True)
    (pico / "INFO_UF2.TXT").write_text("UF2 Bootloader v3.0\nModel: Raspberry Pi RP2\nBoard-ID: RPI-RP2\n")
    monkeypatch.setattr(firmware_flash, "_volume_roots", lambda: [root])
    assert list_targets("volume")[0]["model"] == "RPI-RP2"


def test_on_linux_the_user_directory_between_the_root_and_the_drive_is_skipped(monkeypatch, tmp_path):
    # Pin the platform: unpinned, this ran macOS's branch on a Mac and failed (2026-11-10).
    monkeypatch.setattr(sys, "platform", "linux")
    root = tmp_path / "media"
    user = root / "mike"
    (user / "RPI-RP2").mkdir(parents=True)
    monkeypatch.setattr(firmware_flash, "_volume_roots", lambda: [root])
    assert [t["value"] for t in list_targets("volume")] == [str(user / "RPI-RP2")]


def test_on_macos_the_volumes_are_the_children_of_volumes_and_never_drilled_into(monkeypatch, tmp_path):
    # The regression this pins (2026-10-25): Linux's extra level applied to /Volumes listed the boot disk's own
    # folders -- an ls of / -- because a mounted volume contains directories of its own.
    monkeypatch.setattr(sys, "platform", "darwin")
    root = tmp_path / "Volumes"
    pico = root / "RPI-RP2"
    (pico / "subdir").mkdir(parents=True)
    (root / "Macintosh HD").symlink_to("/")
    monkeypatch.setattr(firmware_flash, "_volume_roots", lambda: [root])
    assert [t["value"] for t in list_targets("volume")] == [str(pico)]


def test_an_unknown_transport_is_refused_by_name():
    with pytest.raises(FirmwareError) as exc:
        list_targets("telepathy")
    assert exc.value.step == "target"
    assert "telepathy" in exc.value.message and "serial" in exc.value.message


# -- images ----------------------------------------------------------------------------------------


def test_a_catalogue_image_is_fetched_verified_and_cached_by_hash(store, tmp_path):
    image = tmp_path / "image.bin"
    image.write_bytes(b"bytes")
    sha = hashlib.sha256(b"bytes").hexdigest()
    path = image_path(store, "esptool", sha, image.as_uri())
    assert path.read_bytes() == b"bytes"
    assert path.name == f"{sha}.bin"
    image.unlink()
    assert image_path(store, "esptool", sha, image.as_uri()) == path  # served from the cache


def _refuse_download(monkeypatch, exc):
    def urlopen(*_args, **_kwargs):
        raise exc

    monkeypatch.setattr(firmware_flash.urllib.request, "urlopen", urlopen)


def test_a_missing_image_says_so_and_asks_for_a_report(store, monkeypatch):
    url = "https://example.com/releases/download/v1/image.bin"
    _refuse_download(monkeypatch, urllib.error.HTTPError(url, 404, "Not Found", {}, None))
    with pytest.raises(FirmwareError) as exc:
        image_path(store, "esptool", "0" * 64, url)
    message = exc.value.message
    assert exc.value.step == "download"
    assert "missing from its download site (HTTP 404)" in message and url in message
    assert "Pick another version" in message and "Report a problem" in message
    assert not (store.base_dir / "firmware" / f"{'0' * 64}.bin").exists()


def test_a_server_error_says_try_later(store, monkeypatch):
    url = "https://example.com/image.bin"
    _refuse_download(monkeypatch, urllib.error.HTTPError(url, 503, "Unavailable", {}, None))
    with pytest.raises(FirmwareError) as exc:
        image_path(store, "esptool", "0" * 64, url)
    assert "refused the firmware (HTTP 503)" in exc.value.message and "Try again later" in exc.value.message


def test_no_network_says_check_the_connection(store, monkeypatch):
    url = "https://example.com/image.bin"
    _refuse_download(monkeypatch, urllib.error.URLError("nodename nor servname provided"))
    with pytest.raises(FirmwareError) as exc:
        image_path(store, "esptool", "0" * 64, url)
    assert "could not download the firmware (nodename nor servname provided)" in exc.value.message
    assert "internet connection" in exc.value.message


def test_a_wrong_hash_refuses_and_leaves_no_cached_file(store, tmp_path):
    image = tmp_path / "image.bin"
    image.write_bytes(b"bytes")
    with pytest.raises(FirmwareError) as exc:
        image_path(store, "esptool", "0" * 64, image.as_uri())
    assert exc.value.step == "download" and "not the expected image" in exc.value.message
    assert not (store.base_dir / "firmware" / f"{'0' * 64}.bin").exists()


def test_an_uploaded_file_is_kept_under_its_hash_with_a_safe_name(store):
    saved = save_upload(store, "../../evil name.uf2", b"uf2 bytes")
    assert saved["name"] == "evil_name.uf2"
    assert Path(saved["path"]).is_file() and Path(saved["path"]).parent.name == "uploads"
    assert saved["sha256"] == hashlib.sha256(b"uf2 bytes").hexdigest()


def test_an_empty_or_oversized_upload_is_refused(store, monkeypatch):
    with pytest.raises(FirmwareError) as exc:
        save_upload(store, "x.bin", b"")
    assert "empty" in exc.value.message
    monkeypatch.setattr(firmware_flash, "MAX_UPLOAD_BYTES", 4)
    with pytest.raises(FirmwareError) as exc:
        save_upload(store, "x.bin", b"12345")
    assert "limit is 4" in exc.value.message


# -- one flash job ---------------------------------------------------------------------------------


def test_an_esptool_flash_runs_one_command_with_the_address_erase_and_keep_options(store, tmp_path, fake_tool, monkeypatch):
    build = a_build(tmp_path)
    write_catalogue(tmp_path, [build], monkeypatch)
    job = FirmwareJobs(store).start(
        {
            "target": {"kind": "serial", "value": "/dev/fake"},
            "family": "esp32",
            "build": "esp32-generic",
            "version": "1.29.0",
        }
    )
    settled(job)
    assert job.state == "done", job.error
    argv = command(fake_tool)
    assert argv[:6] == ["--chip", "esp32", "--port", "/dev/fake", "--baud", "460800"]
    assert argv[6:11] == ["write_flash", "--flash_mode", "keep", "--flash_size", "keep"]
    assert argv[11] == "--erase-all"
    assert argv[12] == "0x1000" and argv[13].endswith(".bin")
    assert job.progress == 100 and job.version == "1.29.0"


def test_erase_can_be_turned_off_and_no_stub_and_baud_passed(store, tmp_path, fake_tool, monkeypatch):
    build = a_build(tmp_path)
    write_catalogue(tmp_path, [build], monkeypatch)
    job = FirmwareJobs(store).start(
        {
            "target": {"kind": "serial", "value": "/dev/fake"},
            "family": "esp32",
            "build": "esp32-generic",
            "version": "1.29.0",
            "erase": False,
            "noStub": True,
            "baud": 115200,
        }
    )
    settled(job)
    argv = command(fake_tool)
    assert "--no-stub" in argv and "--erase-all" not in argv
    assert argv[argv.index("--baud") + 1] == "115200"


def test_a_local_file_is_written_at_the_family_address_after_an_override(store, tmp_path, fake_tool):
    image = tmp_path / "s3.bin"
    image.write_bytes(b"bytes")
    jobs = FirmwareJobs(store)
    settled(jobs.start({"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(image)}))
    assert command(fake_tool)[-2] == "0x1000"
    assert command(fake_tool)[1] == "esp32"
    settled(
        jobs.start(
            {"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(image), "address": 0}
        )
    )
    assert command(fake_tool, 1)[-2] == "0x0"


def test_a_local_merged_image_is_written_at_0_not_the_family_address(store, tmp_path, fake_tool):
    # 2026-11-29: Thingstudio's own classic-ESP32 image chosen as a local file went to 0x1000, putting its 4 KB of
    # 0xFF padding where the bootloader belongs ("invalid header: 0xffffffff"). A merged file goes at 0.
    image = tmp_path / "thingstudio-classic-esp32-15.2.1-dirty.bin"
    image.write_bytes(b"\xff" * 0x1000 + bytes([0xE9]) + b"rest of the bootloader")
    jobs = FirmwareJobs(store)
    job = jobs.start({"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(image)})
    settled(job)
    assert job.state == "done", job.error
    assert command(fake_tool)[-2] == "0x0"
    # A typed address still wins.
    settled(
        jobs.start(
            {"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(image), "address": 4096}
        )
    )
    assert command(fake_tool, 1)[-2] == "0x1000"


def test_only_padding_followed_by_the_image_magic_counts_as_merged(tmp_path):
    def bin_file(name: str, data: bytes) -> Path:
        path = tmp_path / name
        path.write_bytes(data)
        return path

    assert firmware_flash.is_merged_image(bin_file("m.bin", b"\xff" * 0x1000 + b"\xe9xx"), 0x1000)
    assert not firmware_flash.is_merged_image(bin_file("app.bin", b"\xe9" + b"\0" * 0x1100), 0x1000)  # bootloader/app
    assert not firmware_flash.is_merged_image(bin_file("pad.bin", b"\xff" * 0x1000 + b"\0xx"), 0x1000)  # no magic
    assert not firmware_flash.is_merged_image(bin_file("short.bin", b"\xff" * 100), 0x1000)
    assert not firmware_flash.is_merged_image(bin_file("s3.bin", b"\xe9xx"), 0)  # bootloader at 0: nothing to fix
    assert not firmware_flash.is_merged_image(tmp_path / "missing.bin", 0x1000)


def test_a_merged_build_writes_at_its_own_address_not_the_familys(store, tmp_path, fake_tool, monkeypatch):
    # Thingstudio's classic-ESP32 image is one merged file (bootloader + partition table + app) written at 0,
    # while the esp32 family's own address is 0x1000. The build's address has to win.
    build = a_build(tmp_path, "thingstudio-classic-esp32", supplier="thingstudio", address=0)
    write_catalogue(tmp_path, [build], monkeypatch)
    job = FirmwareJobs(store).start(
        {"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "build": "thingstudio-classic-esp32", "version": "1.29.0"}
    )
    settled(job)
    assert job.state == "done", job.error
    assert command(fake_tool)[-2] == "0x0"


def test_a_uf2_flash_copies_the_file_to_the_volume(store, tmp_path, monkeypatch):
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [])
    volume = tmp_path / "RPI-RP2"
    volume.mkdir()
    (volume / "INFO_UF2.TXT").write_text("UF2 Bootloader v1.0\nModel: Raspberry Pi RP2\nBoard-ID: RPI-RP2\n")
    image = tmp_path / "board.uf2"
    image.write_bytes(b"uf2 bytes")
    copied: list[bytes] = []

    def board_restarts() -> None:
        # The bootloader takes the file and restarts: its drive goes away.
        for _ in range(200):
            if (volume / "board.uf2").exists() and (volume / "board.uf2").stat().st_size == 9:
                copied.append((volume / "board.uf2").read_bytes())
                shutil.rmtree(volume)
                return
            time.sleep(0.01)

    watcher = threading.Thread(target=board_restarts)
    watcher.start()
    job = FirmwareJobs(store).start(
        {"target": {"kind": "volume", "value": str(volume)}, "family": "rp2040", "imagePath": str(image)}
    )
    settled(job)
    watcher.join()
    assert job.state == "done", job.error
    assert copied == [b"uf2 bytes"]


def test_a_uf2_image_the_board_ignores_is_a_failure(store, tmp_path, monkeypatch):
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [])
    monkeypatch.setattr(firmware_flash, "_UF2_TAKE_S", 0.3)
    volume = tmp_path / "RPI-RP2"
    volume.mkdir()
    (volume / "INFO_UF2.TXT").write_text("Board-ID: RPI-RP2\n")
    image = tmp_path / "xiao.uf2"
    image.write_bytes(b"nrf bytes")
    job = FirmwareJobs(store).start(
        {"target": {"kind": "volume", "value": str(volume)}, "family": "rp2040", "imagePath": str(image)}
    )
    settled(job)
    assert job.state == "failed"
    assert "didn't take xiao.uf2" in job.error and "still mounted" in job.error


def test_a_drive_that_is_not_a_bootloader_is_refused_before_writing(store, tmp_path, monkeypatch):
    monkeypatch.setattr(firmware_flash, "catalogue_sources", lambda: [])
    volume = tmp_path / "Backups"
    volume.mkdir()
    image = tmp_path / "board.uf2"
    image.write_bytes(b"uf2 bytes")
    job = FirmwareJobs(store).start(
        {"target": {"kind": "volume", "value": str(volume)}, "family": "rp2040", "imagePath": str(image)}
    )
    settled(job)
    assert job.state == "failed"
    assert "isn't a board's bootloader drive" in job.error and "Nothing was written" in job.error
    assert not (volume / "board.uf2").exists()


# -- refusals --------------------------------------------------------------------------------------


def test_a_request_gives_a_build_or_a_file_and_never_both(store, tmp_path, monkeypatch):
    write_catalogue(tmp_path, [a_build(tmp_path)], monkeypatch)
    jobs = FirmwareJobs(store)
    target = {"kind": "serial", "value": "/dev/fake"}
    with pytest.raises(FirmwareError) as exc:
        jobs.start({"target": target, "family": "esp32"})
    assert "not both and not neither" in exc.value.message
    with pytest.raises(FirmwareError) as exc:
        jobs.start({"target": target, "family": "esp32", "build": "esp32-generic", "version": "1.29.0", "imagePath": "/tmp/x.bin"})
    assert "not both and not neither" in exc.value.message


def test_an_unknown_build_or_version_is_refused_by_name(store, tmp_path, monkeypatch):
    write_catalogue(tmp_path, [a_build(tmp_path)], monkeypatch)
    jobs = FirmwareJobs(store)
    target = {"kind": "serial", "value": "/dev/fake"}
    with pytest.raises(FirmwareError) as exc:
        jobs.start({"target": target, "family": "esp32", "build": "nope", "version": "1.29.0"})
    assert "'nope'" in exc.value.message
    with pytest.raises(FirmwareError) as exc:
        jobs.start({"target": target, "family": "esp32", "build": "esp32-generic", "version": "9.9.9"})
    assert "no version '9.9.9'" in exc.value.message and "1.29.0" in exc.value.message


def test_a_serial_flash_without_a_family_is_refused_because_the_chip_is_written_there(store, tmp_path):
    image = tmp_path / "any.bin"
    image.write_bytes(b"bytes")
    with pytest.raises(FirmwareError) as exc:
        FirmwareJobs(store).start({"target": {"kind": "serial", "value": "/dev/fake"}, "imagePath": str(image)})
    assert "chip family" in exc.value.message


def test_a_family_whose_tool_does_not_match_the_transport_is_refused(store, tmp_path):
    image = tmp_path / "any.bin"
    image.write_bytes(b"bytes")
    with pytest.raises(FirmwareError) as exc:
        FirmwareJobs(store).start(
            {"target": {"kind": "volume", "value": str(tmp_path)}, "family": "esp32", "imagePath": str(image)}
        )
    assert "written with esptool" in exc.value.message


def test_a_uf2_flash_takes_no_address(store, tmp_path):
    image = tmp_path / "board.uf2"
    image.write_bytes(b"uf2")
    with pytest.raises(FirmwareError) as exc:
        FirmwareJobs(store).start(
            {"target": {"kind": "volume", "value": str(tmp_path)}, "family": "rp2040", "imagePath": str(image), "address": 0}
        )
    assert "takes no address" in exc.value.message


def test_a_volume_that_is_gone_is_refused_with_the_next_step(store, tmp_path):
    image = tmp_path / "board.uf2"
    image.write_bytes(b"uf2")
    gone = tmp_path / "RPI-RP2"
    job = FirmwareJobs(store).start(
        {"target": {"kind": "volume", "value": str(gone)}, "family": "rp2040", "imagePath": str(image)}
    )
    settled(job)
    assert job.state == "failed"
    assert "not there any more" in job.error and "BOOTSEL" in job.error


def test_a_missing_local_file_fails_the_job_with_the_path(store, tmp_path):
    job = FirmwareJobs(store).start(
        {"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(tmp_path / "gone.bin")}
    )
    settled(job)
    assert job.state == "failed" and "gone.bin" in job.error


def test_an_esptool_failure_names_the_exit_code_and_the_port(store, tmp_path, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_ESPTOOL_EXIT", "2")
    image = tmp_path / "any.bin"
    image.write_bytes(b"bytes")
    job = FirmwareJobs(store).start(
        {"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(image)}
    )
    settled(job)
    assert job.state == "failed"
    assert "esptool exited 2" in job.error and "/dev/fake" in job.error


def test_a_wrong_chip_family_says_which_chip_the_board_is(store, tmp_path, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_WRONG_CHIP", "ESP32-C5")
    image = tmp_path / "any.bin"
    image.write_bytes(b"bytes")
    job = FirmwareJobs(store).start(
        {"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(image)}
    )
    settled(job)
    assert job.state == "failed"
    assert "This board is an ESP32-C5, not an ESP32" in job.error
    assert "Nothing was written" in job.error and "Choose ESP32-C5" in job.error


def test_a_second_flash_while_one_runs_is_refused(store, tmp_path, monkeypatch):
    # A slow tool keeps the first job running while the second arrives.
    monkeypatch.setattr(firmware_flash.Esptool, "run", lambda self, job, options, target, image: time.sleep(0.3))
    image = tmp_path / "any.bin"
    image.write_bytes(b"bytes")
    jobs = FirmwareJobs(store)
    request = {"target": {"kind": "serial", "value": "/dev/fake"}, "family": "esp32", "imagePath": str(image)}
    first = jobs.start(request)
    with pytest.raises(FirmwareError) as exc:
        jobs.start(request)
    assert "already running" in exc.value.message
    settled(first)


def test_detect_names_the_chip_and_its_family(store, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_CHIP", "ESP32 (revision v3.0)")
    found = detect_chip("/dev/fake", families(store))
    assert found == {"chip": "ESP32", "description": "ESP32 (revision v3.0)", "family": "esp32", "features": ""}
    assert command(fake_tool) == ["--port", "/dev/fake", "--after", "no-reset", "chip-id"]


@pytest.mark.parametrize("package", ["ESP32-D0WDQ6", "ESP32-D0WD-V3", "ESP32-PICO-D4", "ESP32-S0WD"])
def test_detect_a_classic_esp32_named_by_its_package_is_the_esp32_family(store, fake_tool, monkeypatch, package):
    monkeypatch.setenv("FAKE_CHIP", f"{package} (revision v1.0)")
    found = detect_chip("/dev/fake", families(store))
    assert found == {"chip": "ESP32", "description": f"{package} (revision v1.0)", "family": "esp32", "features": ""}


def test_detect_passes_on_esptools_features_line(store, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_CHIP", "ESP32-S3 (QFN56) (revision v0.2)")
    monkeypatch.setenv("FAKE_FEATURES", "Wi-Fi, BT 5 (LE), Dual Core + LP Core, 240MHz, Embedded Flash 8MB (GD)")
    found = detect_chip("/dev/fake", families(store))
    assert found["chip"] == "ESP32-S3"
    assert found["features"] == "Wi-Fi, BT 5 (LE), Dual Core + LP Core, 240MHz, Embedded Flash 8MB (GD)"


def test_detect_a_chip_with_no_family_here_says_so_with_none(store, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_CHIP", "ESP32-C5 (revision v1.0)")
    found = detect_chip("/dev/fake", families(store))
    assert found["chip"] == "ESP32-C5" and found["family"] is None


def test_detect_without_a_bootloader_says_what_to_do(store, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_NO_BOOTLOADER", "1")
    with pytest.raises(FirmwareError) as exc:
        detect_chip("/dev/fake", families(store))
    assert exc.value.step == "connect"
    assert "didn't answer as an ESP32 bootloader" in exc.value.message and "Hold BOOT" in exc.value.message


def test_a_port_that_stays_is_ready_after_the_settle_time(tmp_path, monkeypatch):
    monkeypatch.setattr(firmware_flash.os.path, "exists", lambda path: True)
    assert wait_for_port("/dev/fake", timeout=1, settle=0.2)


def test_a_port_that_never_comes_back_times_out(monkeypatch):
    monkeypatch.setattr(firmware_flash.os.path, "exists", lambda path: False)
    assert not wait_for_port("/dev/fake", timeout=0.3, settle=0.1)


def test_a_path_that_is_not_a_device_is_not_waited_on():
    assert wait_for_port("/Volumes/RPI-RP2", timeout=0.01)


def test_detect_quotes_esptools_error_line_not_its_help_link(store, fake_tool, monkeypatch):
    monkeypatch.setenv("FAKE_NO_BOOTLOADER", "1")
    with pytest.raises(FirmwareError) as exc:
        detect_chip("/dev/fake", families(store))
    assert "(Failed to connect to Espressif device: No serial data received.)" in exc.value.message
