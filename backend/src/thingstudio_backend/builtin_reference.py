# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/builtin_reference.py
#
# The built-in processor and board definitions, read from the install, and the example custom nodes a new user starts
# with.
#
# Until 2026-12-21 every built-in was also written into ~/.thingstudio/processors/ and boards/ on every start,
# replacing same-named files, so a user's folder couldn't hold a version of its own. Now those folders are the user's
# alone, and a file there named like a built-in replaces it (interfaces/package-index/SPEC.md §12). The copies older
# releases left are removed once (remove_old_copies()).
#
# Runs at backend start. A failure here is logged and ignored: it must never stop the editor from starting.
#
# Source: editor/src/definitions/ in a dev checkout, _assets/definitions/ in a packaged install (assets.py).

from __future__ import annotations

import logging
from pathlib import Path

from .assets import asset_dirs
from .persisted_store import DefinitionFile, PersistedStore, read_definition_folder

log = logging.getLogger(__name__)

KINDS = ("processors", "boards")

# Written by builds before 2026-10-25 beside the copies. Nothing reads it.
_LEGACY_COPIES_FILE = ".builtin-copies"

# Says the old copies have been dealt with, so a same-named file found later is the user's own and stays.
MIGRATED_FILE = ".builtin-definitions-moved"
_MIGRATED_TEXT = (
    "ThingStudio no longer copies its built-in boards and processors into this folder.\n"
    "This file records that the old copies were removed. Without it, the next start removes every file in boards/ and\n"
    "processors/ that has a built-in's name, your own included.\n"
)


def default_definitions_dir() -> Path:
    """editor/src/definitions in a dev checkout, _assets/definitions in a packaged install (assets.py)."""
    return asset_dirs().definitions


def effective_definitions(store: PersistedStore, kind: str, source_dir: Path | None = None) -> list[DefinitionFile]:
    """The definition in use for each id, by id: SPEC §12's order, whole files. For the backend's own needs (which
    chips can be flashed); the editor merges for itself, because only it validates the fields (definitions.ts)."""
    installed = store.list_definitions(kind)
    ordered = [
        *(d for d in installed if d.add_on is None or d.add_on.over_builtins),
        *read_definition_folder((source_dir or default_definitions_dir()) / kind),
        *(d for d in installed if d.add_on is not None and not d.add_on.over_builtins),
    ]
    used: dict[str, DefinitionFile] = {}
    for d in ordered:
        if d.valid:
            used.setdefault(d.name, d)
    return [used[name] for name in sorted(used)]


def remove_old_copies(data_dir: Path, source_dir: Path | None = None) -> list[str]:
    """Once per data folder: removes the files in <data_dir>/<kind>/ named like a built-in, which older releases wrote
    there. Returns the "<kind>/<file>" paths removed. Raises OSError when it can't record that it has run, before
    removing anything: running twice would delete a file the user has since made."""
    marker = data_dir / MIGRATED_FILE
    if marker.exists():
        return []
    source_dir = source_dir or default_definitions_dir()
    if not all((source_dir / kind).is_dir() for kind in KINDS):
        raise OSError(f"built-in definitions not found at {source_dir}")
    for kind in KINDS:
        (data_dir / kind).mkdir(parents=True, exist_ok=True)
    marker.write_text(_MIGRATED_TEXT, encoding="utf-8")
    removed: list[str] = []
    for kind in KINDS:
        names = [_LEGACY_COPIES_FILE, *sorted(p.name for p in (source_dir / kind).glob("*.json"))]
        for name in names:
            copy = data_dir / kind / name
            if not copy.is_file():
                continue
            try:
                copy.unlink()
            except OSError as exc:
                log.warning("couldn't remove %s (%s): it replaces the built-in until you delete it", copy, exc)
                continue
            if name != _LEGACY_COPIES_FILE:
                removed.append(f"{kind}/{name}")
    return removed


def migrate_definitions(data_dir: Path, source_dir: Path | None = None) -> None:
    """remove_old_copies, logging instead of raising."""
    try:
        removed = remove_old_copies(data_dir, source_dir)
    except OSError as exc:
        log.warning("couldn't remove the old copies of the built-in boards and processors in %s: %s", data_dir, exc)
        return
    if removed:
        log.info("built-in boards and processors now load from the install; removed the old copies: %s", ", ".join(removed))


# -- example custom nodes ------------------------------------------------------
#
# Two small custom node packages (example_nodes/, shipped inside this Python
# package) copied into ~/.thingstudio/custom-nodes/ the first time the backend
# runs, so a new user has real, readable examples in the palette (Mike,
# 2026-09-30). Only when that folder doesn't exist yet: once it does, it's the
# user's, and a deleted example stays deleted.

EXAMPLE_NODES_DIR = Path(__file__).resolve().parent / "example_nodes"


def copy_example_custom_nodes(data_dir: Path, source_dir: Path = EXAMPLE_NODES_DIR) -> list[str]:
    """Creates <data_dir>/custom-nodes/ holding the example packages, unless
    that folder already exists. Returns the file names copied. Raises OSError
    on failure; the caller decides whether that's fatal."""
    out = data_dir / "custom-nodes"
    if out.exists():
        return []
    files = sorted(p for p in source_dir.glob("*.node.*") if p.suffix in (".json", ".py"))
    if not files:
        raise OSError(f"example custom nodes not found at {source_dir}")
    out.mkdir(parents=True)
    for src in files:
        (out / src.name).write_bytes(src.read_bytes())
    return [p.name for p in files]


def seed_example_custom_nodes(data_dir: Path, source_dir: Path = EXAMPLE_NODES_DIR) -> None:
    """copy_example_custom_nodes, logging instead of raising."""
    try:
        copied = copy_example_custom_nodes(data_dir, source_dir)
    except OSError as exc:
        log.warning("could not copy the example custom nodes into %s: %s", data_dir / "custom-nodes", exc)
        return
    if copied:
        log.info("copied example custom nodes into %s: %s", data_dir / "custom-nodes", ", ".join(copied))
