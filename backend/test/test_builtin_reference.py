# SPDX-License-Identifier: Apache-2.0
# backend/test/test_builtin_reference.py

import json
import logging

from thingstudio_backend import builtin_reference
from thingstudio_backend.builtin_reference import (
    EXAMPLE_NODES_DIR,
    MIGRATED_FILE,
    copy_example_custom_nodes,
    default_definitions_dir,
    effective_definitions,
    migrate_definitions,
    remove_old_copies,
    seed_example_custom_nodes,
)
from thingstudio_backend.persisted_store import PersistedStore


def _source(tmp_path):
    src = tmp_path / "src"
    for kind in ("boards", "processors"):
        (src / kind).mkdir(parents=True, exist_ok=True)
    (src / "boards" / "a.json").write_text('{"v": 1}')
    (src / "processors" / "chip.json").write_text('{"c": 1}')
    return src


# -- the old copies, removed once (package-index SPEC §12) -----------------------


def test_the_first_start_removes_the_old_copies_and_nothing_else(tmp_path) -> None:
    src, data = _source(tmp_path), tmp_path / "data"
    (data / "boards").mkdir(parents=True)
    (data / "processors").mkdir()
    (data / "boards" / "a.json").write_text('{"v": 0}')  # an older release's copy: the content doesn't matter
    (data / "boards" / "mine.json").write_text('{"v": 99}')
    (data / "boards" / ".builtin-copies").write_text("{}")
    (data / "processors" / "chip.json").write_text('{"c": 1}')
    assert remove_old_copies(data, src) == ["processors/chip.json", "boards/a.json"]
    assert [p.name for p in (data / "boards").iterdir()] == ["mine.json"]


def test_a_users_own_override_survives_every_later_start(tmp_path) -> None:
    src, data = _source(tmp_path), tmp_path / "data"
    migrate_definitions(data, src)
    assert (data / "boards").is_dir() and (data / "processors").is_dir()  # there to save files in
    (data / "boards" / "a.json").write_text('{"mine": true}')
    for _ in range(2):
        migrate_definitions(data, src)
    assert (data / "boards" / "a.json").read_text() == '{"mine": true}'


def test_nothing_is_removed_when_that_cannot_be_recorded(tmp_path, caplog) -> None:
    # Removing without the record would remove the user's own override at the next start.
    src, data = _source(tmp_path), tmp_path / "data"
    (data / "boards").mkdir(parents=True)
    (data / "boards" / "a.json").write_text("{}")
    real = builtin_reference.Path.write_text

    def refuse(self, *a, **kw):
        if self.name == MIGRATED_FILE:
            raise OSError("No space left on device")
        return real(self, *a, **kw)

    builtin_reference.Path.write_text = refuse
    try:
        migrate_definitions(data, src)
    finally:
        builtin_reference.Path.write_text = real
    assert (data / "boards" / "a.json").exists()
    assert "No space left on device" in caplog.text


def test_a_missing_install_is_logged_and_not_recorded(tmp_path, caplog) -> None:
    migrate_definitions(tmp_path / "data", tmp_path / "nowhere")
    assert "built-in definitions not found" in caplog.text
    assert not (tmp_path / "data").exists()


# -- the definition in use, for the backend ---------------------------------------


def test_the_install_supplies_every_built_in(tmp_path) -> None:
    store = PersistedStore(tmp_path)
    for kind in ("boards", "processors"):
        built_in = sorted(p.stem for p in (default_definitions_dir() / kind).glob("*.json"))
        assert built_in and [d.name for d in effective_definitions(store, kind)] == built_in


def test_a_users_file_replaces_the_built_in_unless_it_is_broken(tmp_path) -> None:
    src, store = _source(tmp_path), PersistedStore(tmp_path / "data")
    (store.boards_dir).mkdir(parents=True)
    (store.boards_dir / "a.json").write_text('{"mine": true}')
    assert [d.data for d in effective_definitions(store, "boards", src)] == [{"mine": True}]
    (store.boards_dir / "a.json").write_text("{")
    assert [d.data for d in effective_definitions(store, "boards", src)] == [{"v": 1}]


# -- example custom nodes (2026-09-30) -------------------------------------------


def test_first_run_copies_the_example_packages(tmp_path) -> None:
    copied = copy_example_custom_nodes(tmp_path)
    assert copied == [
        "dht22.node.json",
        "dht22.node.py",
        "doubler.node.json",
        "doubler.node.py",
        "lsm6ds3.node.json",
        "lsm6ds3.node.py",
        "lsm6ds3_int.node.json",
        "lsm6ds3_int.node.py",
        "rm68090.node.json",
        "rm68090.node.py",
        "roster.node.json",
        "roster.node.py",
    ]
    for name in copied:
        assert (tmp_path / "custom-nodes" / name).read_bytes() == (EXAMPLE_NODES_DIR / name).read_bytes()
    # Every descriptor has its implementation beside it, and parses.
    for descriptor in EXAMPLE_NODES_DIR.glob("*.node.json"):
        json.loads(descriptor.read_text())
        assert descriptor.with_name(descriptor.name.replace(".node.json", ".node.py")).is_file()


def test_an_existing_folder_is_never_touched_so_a_deleted_example_stays_deleted(tmp_path) -> None:
    copy_example_custom_nodes(tmp_path)
    (tmp_path / "custom-nodes" / "doubler.node.json").unlink()
    (tmp_path / "custom-nodes" / "doubler.node.py").unlink()
    assert copy_example_custom_nodes(tmp_path) == []
    assert not (tmp_path / "custom-nodes" / "doubler.node.json").exists()


def test_an_empty_existing_folder_gets_no_examples(tmp_path) -> None:
    (tmp_path / "custom-nodes").mkdir()
    assert copy_example_custom_nodes(tmp_path) == []
    assert list((tmp_path / "custom-nodes").iterdir()) == []


def test_seeding_logs_instead_of_raising(tmp_path, caplog) -> None:
    with caplog.at_level(logging.WARNING):
        seed_example_custom_nodes(tmp_path, source_dir=tmp_path / "missing")
    assert "could not copy the example custom nodes" in caplog.text
    assert not (tmp_path / "custom-nodes").exists()
