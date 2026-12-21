# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/package_zip.py
#
# Checks an add-on's zip and unpacks it (interfaces/package-index/SPEC.md §5 to §7.3). The signed index vouches for
# which bytes arrived; everything about what is in them is checked here: every entry before anything is written, the
# sizes as they are written, then the unpacked folder. The caller gives a folder of its own and deletes it on failure.
#
# What the files say isn't checked: a bad board or node is its loader's to report (§7.4).

from __future__ import annotations

import io
import json
import re
import stat
import unicodedata
import zipfile
from pathlib import Path

from .package_index import KINDS, Entry, PackageRefused, Rules, Version, version_key

MAX_ENTRIES = 2_000
MAX_UNPACKED_BYTES = 50 * 1024 * 1024
MAX_RATIO = 100
_BLOCK = 64 * 1024

_JUNK = {"__MACOSX", ".DS_Store", "__pycache__"}
_ENCRYPTED_FLAGS = 0x1 | 0x40 | 0x2000  # encrypted, strong encryption, masked directory
_TOP_FILES_RE = re.compile(r"package\.json|README\.md|LICENSE.*|NOTICE.*|THIRD-PARTY\.md", re.S)


def _refuse(entry: Entry, version: Version, code: str, what: str) -> PackageRefused:
    return PackageRefused(code, f"{entry.id} {version.version}{what} Nothing was installed.")


def unpack(body: bytes, dest: Path, entry: Entry, version: Version, rules: Rules) -> dict:
    """Unpacks the zip's one top-level folder as `dest` (which must not exist) and returns its package.json. Raises
    PackageRefused, or OSError when the disk refuses; either way `dest` may be left part-written."""
    try:
        with zipfile.ZipFile(io.BytesIO(body)) as archive:
            files = _check_entries(archive, entry, version)
            dest.mkdir(parents=True)
            _write(archive, files, dest, entry, version)
    except (PackageRefused, OSError):
        raise
    # zipfile and each decompressor have errors of their own. The hash matched, so this is what the publisher built,
    # not a bad download.
    except Exception as exc:  # noqa: BLE001
        raise _refuse(entry, version, "layout", f": the zip can't be read ({exc}).") from exc
    return _check_tree(dest, entry, version, rules)


# -- before writing: the central directory -----------------------------------------------------------------------


def _check_entries(archive: zipfile.ZipFile, entry: Entry, version: Version) -> list[tuple[zipfile.ZipInfo, tuple[str, ...]]]:
    """Every entry against §7.2 and §7.3; the ones to write, each with its path inside the package folder."""

    def refuse(code: str, what: str) -> PackageRefused:
        return _refuse(entry, version, code, f": the zip {what}.")

    infos = archive.infolist()
    if len(infos) > MAX_ENTRIES:
        raise refuse("too-many-entries", f"has {len(infos)} entries, over the {MAX_ENTRIES} allowed")
    out: list[tuple[zipfile.ZipInfo, tuple[str, ...]]] = []
    names: set[str] = set()
    # Folded path -> (path as spelled, is a folder), folders named only by their files included: `Examples/a` and
    # `examples/b` are one folder on a Mac and two elsewhere.
    seen: dict[str, tuple[str, bool]] = {}
    for info in infos:
        # orig_filename: ZipInfo.filename is already altered (cut at a NUL, and on Windows `\` made `/`).
        name = info.orig_filename
        if name.startswith("/"):
            raise refuse("path-absolute", f"has an absolute path ({name})")
        is_folder = name.endswith("/")
        parts = tuple((name[:-1] if is_folder else name).split("/"))
        if ".." in parts:
            raise refuse("path-outside", f"has a path outside its folder ({name})")
        if "\\" in name or "\0" in name or any(p in ("", ".") or re.match(r"[A-Za-z]:", p) for p in parts):
            raise refuse("path-invalid", f"has an invalid path ({name!r})")
        kind = stat.S_IFMT(info.external_attr >> 16)
        if kind not in (0, stat.S_IFDIR if is_folder else stat.S_IFREG):
            what = "a symlink" if kind == stat.S_IFLNK else "something that isn't a file or a folder"
            raise refuse("not-regular", f"has {what} ({name})")
        if info.flag_bits & _ENCRYPTED_FLAGS:
            raise refuse("encrypted", f"has an encrypted file ({name})")
        if _JUNK & set(parts):
            raise refuse("junk-entry", f"has {name}, which doesn't belong in an add-on")
        if parts[0] != entry.id or (len(parts) == 1 and not is_folder):
            raise refuse("layout", f"has {name} outside the folder {entry.id}/")
        if name in names:
            raise refuse("duplicate-name", f"has {name} twice")
        names.add(name)
        for depth in range(1, len(parts) + 1):
            path = "/".join(parts[:depth])
            here = (path, is_folder or depth < len(parts))
            before = seen.setdefault(unicodedata.normalize("NFC", path).casefold(), here)
            if before != here:
                raise refuse("duplicate-name", f"has both {before[0]} and {path}, one name on some computers")
        out.append((info, parts[1:]))
    return out


# -- writing, counted as it goes ---------------------------------------------------------------------------------


def _write(archive: zipfile.ZipFile, files: list, dest: Path, entry: Entry, version: Version) -> None:
    total = 0
    for info, parts in files:
        path = dest.joinpath(*parts)
        if info.orig_filename.endswith("/"):
            path.mkdir(parents=True, exist_ok=True)
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        written = 0
        with archive.open(info) as source, path.open("xb") as out:
            while block := source.read(_BLOCK):
                written += len(block)
                total += len(block)
                if written > MAX_RATIO * info.compress_size:
                    raise _refuse(
                        entry, version, "ratio",
                        f": {'/'.join(parts)} unpacks to over {MAX_RATIO} times its size in the zip.",
                    )
                if total > MAX_UNPACKED_BYTES:
                    raise _refuse(entry, version, "unpacked-too-large", ": the zip unpacks past 50 MB.")
                out.write(block)


# -- after writing: the folder -----------------------------------------------------------------------------------


def _check_tree(folder: Path, entry: Entry, version: Version, rules: Rules) -> dict:
    kinds: set[str] = set()
    for item in sorted(folder.iterdir()):
        if item.is_dir() and item.name in KINDS:
            kinds.add(item.name)
        elif item.is_dir() or not _TOP_FILES_RE.fullmatch(item.name):
            shown = item.name + ("/" if item.is_dir() else "")
            raise _refuse(entry, version, "layout", f": the zip has {shown}, which doesn't belong at its top level.")
    for kind in sorted(kinds - set(version.contains)):
        raise _refuse(entry, version, "contains-mismatch", f": the zip has {kind}/, which contains doesn't declare.")
    for kind in sorted(set(version.contains) - kinds):
        raise _refuse(entry, version, "contains-mismatch", f": contains declares {kind}, but the zip has no {kind}/.")

    code = next((p for p in sorted(folder.rglob("*")) if p.name.lower().endswith((".py", ".mpy"))), None)
    has_code = _refuse(entry, version, "has-code-mismatch", f" says it has no code but carries {code.name}.") if code else None
    if has_code and not version.has_code:
        raise has_code

    try:
        manifest = read_manifest(folder, rules)
    except PackageRefused as exc:
        raise _refuse(entry, version, exc.code or "manifest-invalid", f": {exc.message}") from exc
    if has_code and not manifest["hasCode"]:
        raise has_code
    for field, ours, theirs in (
        ("id", manifest["id"], entry.id),
        ("version", manifest["version"], version.version),
        ("contains", sorted(manifest["contains"]), sorted(version.contains)),
        ("requires", manifest["requires"], version.requires),
    ):
        if ours != theirs:
            said = f"says {field} {ours}" if isinstance(ours, str) else f"has a different {field} from the index"
            raise _refuse(entry, version, "manifest-mismatch", f": package.json {said}.")
    return manifest


def read_manifest(folder: Path, rules: Rules) -> dict:
    """A package folder's package.json, valid (SPEC §6); else PackageRefused whose message says only what's wrong with
    it. Used for a zip just unpacked and for what is already installed."""
    try:
        data = json.loads((folder / "package.json").read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise PackageRefused("no-manifest", "there is no package.json.") from exc
    except (OSError, ValueError, RecursionError) as exc:
        raise PackageRefused("manifest-invalid", "package.json can't be read.") from exc
    problem = rules.schemas.problem(data, "package.schema.json")
    if problem:
        raise PackageRefused("manifest-invalid", f"package.json isn't valid ({problem}).")
    if version_key(data["formatVersion"])[0] != version_key(rules.specs["package-index"])[0]:
        raise PackageRefused("manifest-invalid", f"package.json is in format {data['formatVersion']}, for another ThingStudio.")
    return data
