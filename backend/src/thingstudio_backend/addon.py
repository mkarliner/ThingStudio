# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/addon.py
#
# One installed add-on as the loaders see it (interfaces/package-index/SPEC.md §7.6, §12). package_manager.py makes
# these; persisted_store.py reads their folders. Its own module so neither has to know the other.

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class AddOn:
    index_id: str
    id: str
    name: str  # "VL53L0X distance sensor"
    label: str  # "Extras vl53l0x 1.0.0": how messages, the Board menu and the palette name it
    path: Path
    contains: tuple[str, ...]
    # True when the add-on's index comes before the built-ins (§12): its boards, processors and presets replace what a
    # later source has. False: it only adds, and a clash with anything earlier is refused.
    over_builtins: bool = True

    def folder(self, kind: str) -> Path | None:
        """Where its files of one content kind ("boards", "custom-nodes", ...) are, or None when it has none."""
        return self.path / kind if kind in self.contains else None

    def examples(self) -> dict[str, Path]:
        """Its example flows by name, in name order."""
        folder = self.folder("examples")
        if folder is None or not folder.is_dir():
            return {}
        return {p.name[: -len(".flow.json")]: p for p in sorted(folder.glob("*.flow.json"))}
