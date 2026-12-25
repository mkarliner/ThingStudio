# SPDX-License-Identifier: Apache-2.0
# device-runtime/runtime_manifest.py
#
# The one file list for "what device-runtime/src/*.py + vendor libs get pushed onto a board's
# filesystem to install/upgrade the runtime" -- shared by test-flows/deploy_runtime.py (the
# existing manual mpremote-based path) and backend/src/thingstudio_backend/runtime_installer.py
# (the new browser-triggered path, outstanding-items/deploy-runtime-from-editor.md's 2026-09-22
# scoping) so the two can't silently drift the way two hand-maintained copies of the same list
# eventually do -- CLAUDE.md's own concern elsewhere in this project (device-runtime version
# bump discipline), applied here before a second copy of this particular list got a chance to
# exist at all rather than after the fact.
#
# Plain-data module, stdlib only, deliberately living at device-runtime/'s top level (not under
# src/) -- this file itself is host-side tooling metadata, never pushed to a board, and living
# outside src/ keeps that distinction obvious rather than relying on a comment alone.

from __future__ import annotations

# Copied as-is onto the device -- everything listener.py imports at module scope. wifi_provision.py
# added 2026-09-14 (see listener.py's own guarded `import wifi_provision`, which degrades to a
# no-op on a board bootstrapped before this line existed, so a re-run of an install onto an
# already-bootstrapped board is never destructive just because this list grows).
# deps.py added 2026-10-07 (flow dependencies).
# board_fs.py added 2026-10-14 (the filesystem root, so paths work on the stm32 port, which mounts
# its filesystem at /flash rather than /).
CORE_FILES: list[str] = ["errors.py", "cbor.py", "framing.py", "messages.py", "protocol.py", "runtime.py", "wifi_provision.py", "board_settings.py", "net_transport.py", "protocol_states.py", "statemachine.py", "deps.py", "board_fs.py", "device_settings.py"]

# Installed as main.py so the board boots straight into it.
LISTENER_FILE: str = "listener.py"

# The boot script, written to /main.py by every install and by the custom-image install. One file for
# every kind of board: a stock board has listener.py pushed beside it, a frozen image has the listener
# in flash, and `import listener` finds either. A frozen module cannot be /main.py -- MicroPython runs
# that file from the filesystem -- so this is the one piece of boot code that stays a file.
MAIN_FILE: str = "main.py"
BOOT_SCRIPT: bytes = b"import listener\nlistener.main()\n"

# Flow dependencies (2026-10-07, docs/working-notes/flow-dependencies-scoping.md). Replaces
# VENDOR_FILES: vendored libraries are no longer pushed to every board at runtime install. Deploy
# installs the ones a flow imports into the board's /lib (device-runtime/src/deps.py), and removes
# them once no flow needs them.
#
# One entry per library:
#   name     -- what the board's index and the DEP_PUT/DEPLOY messages call it. Kept equal to the
#               module name, so the editor can map an `import x` in a compiled flow straight to it.
#   files    -- (path relative to device-runtime/src/vendor/, file name on the board). Every file
#               name, minus .py, is a module the library provides.
#   requires -- other libraries this one imports. The editor installs those too.
# Served to the editor as JSON at /api/dependencies (backend dependencies.py), which also checks
# this list (names, files present, requires known, no cycles).
DEPENDENCIES: list[dict] = [
    {"name": "threadsafe_event", "files": [("threadsafe_event/threadsafe_event.py", "threadsafe_event.py")], "requires": []},
    # mqtt_as's own __init__.py lands flat as mqtt_as.py: generated code does `import mqtt_as`.
    {"name": "mqtt_as", "files": [("mqtt_as/__init__.py", "mqtt_as.py")], "requires": []},
    {"name": "delay_ms", "files": [("primitives_events/delay_ms.py", "delay_ms.py")], "requires": []},
    {"name": "events", "files": [("primitives_events/events.py", "events.py")], "requires": ["delay_ms"]},
    # AADC / Encoder (2026-10-11, adc/encoder nodes) -- same upstream repo as events/delay_ms, MIT.
    {"name": "aadc", "files": [("primitives_aadc/aadc.py", "aadc.py")], "requires": []},
    {"name": "encoder", "files": [("primitives_encoder/encoder.py", "encoder.py")], "requires": []},
    {"name": "st7789py", "files": [("st7789py_mpy/st7789py.py", "st7789py.py")], "requires": []},
    # ST7796 (320x480) panels: Thingstudio's own start-up sequence on st7789py's ST77xx base.
    {"name": "st7796py", "files": [("st7796py/st7796py.py", "st7796py.py")], "requires": ["st7789py"]},
    {"name": "ssd1306", "files": [("ssd1306/ssd1306.py", "ssd1306.py")], "requires": []},
    {"name": "bme280_float", "files": [("bme280/bme280_float.py", "bme280_float.py")], "requires": []},
    # Thingstudio's own shared WiFi station bring-up (2026-10-19): one idempotent call for built-in network
    # nodes and packages, replacing the compiler-side "wifi-sta" statement dedup across that boundary.
    {"name": "ts_wifi", "files": [("thingstudio_wifi/ts_wifi.py", "ts_wifi.py")], "requires": []},
    # Thingstudio's shared MQTT client (2026-10-19): one client per broker, per-node subscription registry, and
    # reconnection/resubscribe for the mqtt_publish/mqtt_subscribe packages.
    {"name": "ts_mqtt", "files": [("thingstudio_mqtt/ts_mqtt.py", "ts_mqtt.py")], "requires": ["mqtt_as"]},
    # Thingstudio's Home Assistant MQTT discovery library (2026-11-29, Home Assistant into core): one module shared by
    # the ha_* packages. It never imports ts_mqtt -- ha_device hands it the flow's client -- so no `requires`.
    {"name": "ts_ha", "files": [("thingstudio_ha/ts_ha.py", "ts_ha.py")], "requires": []},
    # Thingstudio's SIMCom AT modem (2026-12-18, SIM800L on the LILYGO T-Call): one modem per UART, owning it, for the
    # sms packages and later a cellular network. The chip is a setting (its _CHIPS table).
    {"name": "ts_modem", "files": [("thingstudio_modem/ts_modem.py", "ts_modem.py")], "requires": []},
    # ThingStudio's sound (2026-12-25, the synth node; Freenove ESP32-S3 4.0" first): the MIDI a note-playing node takes,
    # and a speaker over I2S with its codec (a row in ts_audio's _CHIPS). Separate, so a buzzer node can use ts_midi alone.
    {"name": "ts_midi", "files": [("thingstudio_audio/ts_midi.py", "ts_midi.py")], "requires": []},
    {"name": "ts_audio", "files": [("thingstudio_audio/ts_audio.py", "ts_audio.py")], "requires": ["ts_midi"]},
    # micropython-lib's LoRa driver (2026-12-19, vendor/lora/README.md, MIT): the asyncio API and the SX126x driver,
    # as the package `lora/`. Only ts_lora imports it.
    {"name": "lora", "files": [("lora/__init__.py", "lora/__init__.py"), ("lora/modem.py", "lora/modem.py"),
                               ("lora/async_modem.py", "lora/async_modem.py"), ("lora/sx126x.py", "lora/sx126x.py")],
     "requires": []},
    # Thingstudio's LoRa radio (2026-12-19, Heltec V3 first): one radio per CS pin, owning it; a datagram transport
    # with the band's airtime guard (decisions/radio-links.md). The link layer will sit on it.
    {"name": "ts_lora", "files": [("thingstudio_lora/ts_lora.py", "ts_lora.py")], "requires": ["lora"]},
    # micropython-lib's cbor2 (2026-12-19, vendor/cbor2/README.md, MIT): the body of a link frame. Only ts_link uses it.
    {"name": "cbor2", "files": [("cbor2/__init__.py", "cbor2/__init__.py"), ("cbor2/_decoder.py", "cbor2/_decoder.py"),
                                ("cbor2/_encoder.py", "cbor2/_encoder.py")], "requires": []},
    # Thingstudio's link layer (2026-12-19, interfaces/link-frame/SPEC.md): a whole msg between ThingStudio boards over
    # a datagram transport, signed, with replay protection and a message budget. LoRa (ts_lora) first.
    {"name": "ts_link", "files": [("thingstudio_link/ts_link.py", "ts_link.py")], "requires": ["cbor2"]},
    # Thingstudio's shared HTTP server (2026-10-20): one server per port for the http_in package, with per-node
    # queues and the compile-time route table.
    {"name": "ts_http_server", "files": [("thingstudio_http/ts_http_server.py", "ts_http_server.py")], "requires": []},
    # Thingstudio's shared Bluetooth LE radio (2026-11-03): one radio per deploy on MicroPython's `bluetooth`
    # module, shared scanning with per-node filters and queues, and advertising, for the ble_* packages.
    # A package (runtime 15.0.0): the core, plus the server and the client, each loaded only by the nodes that use it.
    {"name": "ts_ble", "files": [("thingstudio_ble/ts_ble/__init__.py", "ts_ble/__init__.py"),
                                 ("thingstudio_ble/ts_ble/server.py", "ts_ble/server.py"),
                                 ("thingstudio_ble/ts_ble/central.py", "ts_ble/central.py")], "requires": []},
    # FT6336U capacitive touch controller (Thingstudio's own small driver).
    {"name": "ft6336u", "files": [("ft6336u/ft6336u.py", "ft6336u.py")], "requires": []},
    # Thingstudio's own GUI subsystem (gui-layout-widget-system-scoping.md, phase 4): a library, not part of the
    # runtime, so flows without a GUI never carry it.
    {"name": "thingstudio_gui", "files": [("thingstudio_gui/gui.py", "thingstudio_gui.py")], "requires": []},
    # One library per widget type, so a flow carries only the widgets it uses. They draw through the surface
    # they're given and import nothing from thingstudio_gui.
    {"name": "tsgui_label", "files": [("thingstudio_gui/label.py", "tsgui_label.py")], "requires": []},
    {"name": "tsgui_readout", "files": [("thingstudio_gui/readout.py", "tsgui_readout.py")], "requires": []},
    {"name": "tsgui_bar", "files": [("thingstudio_gui/bar.py", "tsgui_bar.py")], "requires": []},
    {"name": "tsgui_trend", "files": [("thingstudio_gui/trend.py", "tsgui_trend.py")], "requires": []},
    {"name": "tsgui_led", "files": [("thingstudio_gui/led.py", "tsgui_led.py")], "requires": []},
    {"name": "tsgui_button", "files": [("thingstudio_gui/button.py", "tsgui_button.py")], "requires": []},
    {"name": "tsgui_pagedots", "files": [("thingstudio_gui/pagedots.py", "tsgui_pagedots.py")], "requires": []},
]

# GUI fonts (2026-10-07, docs/working-notes/gui-font-pipeline-scoping.md): a prebuilt set, one library per
# (charset, size), so a flow carries only the fonts its generated code imports. tools/build_fonts.py reads
# these three tables, converts tools/fonts/<source> with font_to_py into vendor/fonts/font_<id>.py, and writes
# the editor's metrics/bitmap JSON (editor/src/gui/fonts/<id>.json). Font data loaded from a .mpy stays in
# RAM, so keep the set small. Atkinson Hyperlegible (SIL OFL 1.1), chosen by Mike from a look test.
FONT_SOURCES: dict[str, str] = {
    "body": "AtkinsonHyperlegible-Regular.ttf",
    "digits": "AtkinsonHyperlegible-Bold.ttf",
    "seg7": "DSEG7Classic-Bold.ttf",  # a seven-segment look, for clocks (SIL OFL 1.1, tools/fonts/DSEG-LICENSE.txt)
}
FONT_CHARSETS: dict[str, str] = {
    "body": "".join(chr(c) for c in range(32, 127)) + "\u00b0\u00b1\u00b5",  # printable ASCII + degree, plus-minus, micro
    "digits": "0123456789.-+:% ",
    "seg7": "0123456789:.- ",
}
FONT_SIZES: dict[str, list[int]] = {
    "body": [12, 16, 20, 24],
    "digits": [16, 24, 32, 48, 64],
    "seg7": [48, 64, 96],
}


def font_ids() -> list[str]:
    """Every font id in the set, e.g. "font_body16"."""
    return [f"font_{cs}{size}" for cs in sorted(FONT_SIZES) for size in FONT_SIZES[cs]]


DEPENDENCIES += [{"name": fid, "files": [(f"fonts/{fid}.py", f"{fid}.py")], "requires": []} for fid in font_ids()]

# What runtimes before 7.0.0 pushed into the board's root (the old VENDOR_FILES). The root comes
# before /lib on sys.path, so a stale root copy would silently win over the library Deploy installs.
# A runtime install deletes these (and their .mpy twins). A fixed historical list: new libraries
# never go to the root.
LEGACY_ROOT_FILES: list[str] = [
    "threadsafe_event.py", "mqtt_as.py", "events.py", "delay_ms.py", "st7789py.py", "ssd1306.py", "bme280_float.py",
]
