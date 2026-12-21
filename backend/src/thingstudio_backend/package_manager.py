# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/package_manager.py
#
# Lists, installs, updates and removes add-ons (interfaces/package-index/SPEC.md §7), for the admin API. What is
# installed is what is in ~/.thingstudio/packages/<index id>/, one folder per add-on, described by its own
# package.json; there is no other record (§7.7).
#
# A change is prepared beside the target and put in place with renames, so a failure at any step leaves what was
# installed as it was, and a process killed between two renames is put right by clean_up() at the next start.
#
# usable() is what the loaders ask (persisted_store.py): the installed add-ons this App can use, in SPEC §12's order.

from __future__ import annotations

import hashlib
import logging
import secrets
import shutil
import threading
import time
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

from . import package_zip, signed_fetch
from .addon import AddOn
from .package_index import (
    CONFIGURED_INDEXES,
    ID_RE,
    ConfiguredIndex,
    Entry,
    IndexState,
    Fetcher,
    PackageRefused,
    Rules,
    Version,
    choose_index,
    compatibility,
    load_index_keys,
    load_rules,
    version_key,
)

logger = logging.getLogger(__name__)

# The dialog asks on every open. Only a fetched index is remembered: after a failure the next open asks again.
CACHE_S = 300.0

_INDEX_TIMEOUT_S, _INDEX_TOTAL_S = 4.0, 15.0
_ZIP_TIMEOUT_S, _ZIP_TOTAL_S = 15.0, 180.0


class PackageNotFound(Exception):
    """No such index, add-on or version, or nothing installed to remove: a wrong request, not a refusal."""


@dataclass(frozen=True)
class Installed:
    """One folder in packages/<index id>/. `manifest` is None when its package.json is missing or invalid; `problem`
    says why the add-on can't be used by this App, that included. A loader skips one with a problem."""

    index_id: str
    id: str
    path: Path
    manifest: dict | None
    problem: PackageRefused | None

    def public(self) -> dict:
        manifest = self.manifest or {}
        return {
            "version": manifest.get("version"),
            "contains": manifest.get("contains", []),
            "hasCode": manifest.get("hasCode"),
            "problem": self.problem.public() if self.problem else None,
        }


def packages_dir(base_dir: Path) -> Path:
    return base_dir / "packages"


def _old(target: Path) -> Path:
    return target.with_name(f".old-{target.name}")


def _delete(path: Path) -> None:
    if path.is_dir() and not path.is_symlink():
        shutil.rmtree(path)
    else:
        path.unlink()


def _fetch_index_file(url: str, max_bytes: int) -> bytes:
    return signed_fetch.fetch(url, max_bytes, timeout=_INDEX_TIMEOUT_S, total=_INDEX_TOTAL_S)


def _fetch_zip(url: str, max_bytes: int) -> bytes:
    return signed_fetch.fetch(url, max_bytes, timeout=_ZIP_TIMEOUT_S, total=_ZIP_TOTAL_S)


class PackageManager:
    """`base_dir` is ~/.thingstudio. The rest is for tests: the indexes to use, one fetcher in place of the network
    for index and zips alike, the keys for an index id, and the rules shipped with the App. There is no way to skip
    the signature (SPEC §3.4)."""

    def __init__(
        self,
        base_dir: Path,
        *,
        indexes: Sequence[ConfiguredIndex] = CONFIGURED_INDEXES,
        fetcher: Fetcher | None = None,
        keys: Callable[[str], dict[str, bytes]] = load_index_keys,
        rules: Rules | None = None,
    ) -> None:
        self.dir = packages_dir(base_dir)
        self.indexes: dict[str, ConfiguredIndex] = {}
        for configured in indexes:
            if configured.id in self.indexes:
                raise ValueError(f"two add-on indexes are configured with the id {configured.id!r}")
            self.indexes[configured.id] = configured
        self._fetch_index = fetcher or _fetch_index_file
        self._fetch_zip = fetcher or _fetch_zip
        self._keys = keys
        self._rules = rules
        self._memo: dict[str, tuple[float, IndexState]] = {}
        self._index_lock = threading.Lock()  # one fetch of an index at a time; the second caller gets the memo
        self._folder_lock = threading.Lock()  # held for renames and scans only, never while downloading

    def _loaded_rules(self) -> Rules:
        # Read when first needed, so a broken install still starts and says so in the dialog.
        if self._rules is None:
            self._rules = load_rules()
        return self._rules

    # -- listing ---------------------------------------------------------------------------------------------------

    def state(self, index_id: str) -> IndexState:
        configured = self._configured(index_id)
        with self._index_lock:
            now = time.monotonic()
            memo = self._memo.get(index_id)
            if memo is not None and now - memo[0] < CACHE_S:
                return memo[1]
            state = choose_index(
                configured, self.dir / index_id / ".index",
                keys=self._keys(index_id), rules=self._loaded_rules(), fetcher=self._fetch_index,
            )
            if state.source == "fetched":
                self._memo[index_id] = (now, state)
            return state

    def installed(self, index_id: str) -> dict[str, Installed]:
        """Every installed add-on of one index, by id, usable or not."""
        self._configured(index_id)
        folder = self.dir / index_id
        with self._folder_lock:
            if not folder.is_dir():
                return {}
            found = sorted(p for p in folder.iterdir() if ID_RE.fullmatch(p.name) and p.is_dir())
            return {p.name: self._read_installed(index_id, p) for p in found}

    def usable(self) -> tuple[list[AddOn], list[str]]:
        """The add-ons to load, in order (indexes as configured, add-ons by id), and one line for each that isn't.
        Reads the folders every time, so an install or a removal shows at the next load. Never raises: a problem with
        add-ons must not take the user's own files with it."""
        found: list[AddOn] = []
        problems: list[str] = []
        for index_id, configured in self.indexes.items():
            try:
                installed = self.installed(index_id)
            except (OSError, ValueError, KeyError) as exc:
                problems.append(f"{configured.name}: couldn't read the installed add-ons ({exc!r}). None are loaded.")
                continue
            for item in installed.values():
                if item.problem is not None or item.manifest is None:
                    problems.append(f"{item.id} is not loaded: {item.problem.message if item.problem else 'no package.json'}")
                    continue
                found.append(AddOn(
                    index_id=index_id, id=item.id, name=item.manifest["name"],
                    label=f"{configured.label or configured.name} {item.id} {item.manifest['version']}",
                    path=item.path, contains=tuple(item.manifest["contains"]), over_builtins=configured.over_builtins,
                ))
        return found, problems

    def _read_installed(self, index_id: str, path: Path) -> Installed:
        rules = self._loaded_rules()
        try:
            manifest = package_zip.read_manifest(path, rules)
        except PackageRefused as exc:
            problem = PackageRefused(exc.code, f"{path.name} isn't usable: {exc.message} Remove it, or install it again.")
            return Installed(index_id, path.name, path, None, problem)
        if manifest["id"] != path.name:
            problem = PackageRefused(
                "manifest-mismatch",
                f"{path.name} isn't usable: package.json says id {manifest['id']}. Remove it, or install it again.",
            )
            return Installed(index_id, path.name, path, None, problem)
        problem = compatibility(path.name, manifest["version"], manifest["requires"], manifest["contains"], rules.specs)
        return Installed(index_id, path.name, path, manifest, problem)

    def list(self) -> dict:
        """The Add-ons dialog's whole content, as JSON."""
        return {"indexes": [self._list_index(index_id) for index_id in self.indexes]}

    def _list_index(self, index_id: str) -> dict:
        state = self.state(index_id)
        installed = self.installed(index_id)
        index = state.index
        packages = [_entry_json(entry, installed.get(entry.id)) for entry in index.entries.values()] if index else []
        refused = index.refused if index else {}
        for package_id, item in installed.items():
            if index is None:
                standing = "unknown"  # no index to ask, so not "no longer listed"
            elif package_id in index.entries:
                continue
            else:
                standing = "refused" if package_id in refused else "unlisted"
            packages.append(_unlisted_json(item, standing, refused.get(package_id)))
        return {
            "id": index_id,
            "name": index.name if index else state.configured.name,
            "source": state.source,
            "serial": index.serial if index else None,
            "refusal": state.refusal.public() if state.refusal else None,
            "packages": packages,
            "refused": [{"entry": key, **refusal.public()} for key, refusal in refused.items()],
        }

    # -- changing --------------------------------------------------------------------------------------------------

    def install(self, index_id: str, package_id: str, version: str) -> dict:
        """Installs, updates, downgrades or repairs, which are all this: check one listed version beside the target,
        then swap it in. Returns the installed add-on as JSON."""
        entry, wanted = self._find(index_id, package_id, version)
        label = f"{entry.id} {wanted.version}"
        try:
            body = self._fetch_zip(wanted.url, wanted.size)
        except OSError as exc:
            raise PackageRefused(
                "fetch-failed", f"{label}: couldn't download it ({signed_fetch.why(exc)}). Nothing was installed."
            ) from exc
        if len(body) != wanted.size:
            raise PackageRefused("size-mismatch", f"{label}: the download isn't the size the index says. Nothing was installed.")
        if hashlib.sha256(body).hexdigest() != wanted.sha256:
            raise PackageRefused("hash-mismatch", f"{label}: the download doesn't match the index. Nothing was installed.")

        tmp = self._temporary(index_id, entry.id)
        try:
            package_zip.unpack(body, tmp, entry, wanted, self._loaded_rules())
            with self._folder_lock:
                self._swap_in(tmp, self.dir / index_id / entry.id)
                installed = self._read_installed(index_id, self.dir / index_id / entry.id)
        except OSError as exc:
            raise PackageRefused(
                "write-failed", f"{label}: couldn't write it to disk ({exc}). Nothing was installed."
            ) from exc
        finally:
            if tmp.exists():
                self._discard(tmp)
        logger.info("[add-ons] installed %s from %s", label, index_id)
        return installed.public()

    def remove(self, index_id: str, package_id: str) -> None:
        self._configured(index_id)
        target = self.dir / index_id / package_id
        if not ID_RE.fullmatch(package_id):
            raise PackageNotFound(f"{package_id!r} isn't an add-on id")
        with self._folder_lock:
            if not target.is_dir():
                raise PackageNotFound(f"{package_id} isn't installed")
            # Renamed first: a delete that stops halfway then leaves rubbish for clean_up(), not half an add-on.
            gone = self._temporary(index_id, package_id)
            old = _old(target)
            try:
                if old.exists():
                    _delete(old)  # left by an update; clean_up() would bring it back as the installed version
                target.rename(gone)
            except OSError as exc:
                raise PackageRefused(
                    "write-failed", f"{package_id}: couldn't remove it ({exc}). It is still installed."
                ) from exc
        self._discard(gone)
        logger.info("[add-ons] removed %s", package_id)

    def clean_up(self) -> None:
        """Finishes or undoes whatever a stopped process left behind (SPEC §7.5). Run once, on start. Never raises: a
        folder that can't be tidied must not stop the App."""
        for index_id in self.indexes:
            folder = self.dir / index_id
            try:
                leftovers = sorted(folder.iterdir()) if folder.is_dir() else []
            except OSError as exc:
                logger.warning("[add-ons] couldn't look in %s: %s", folder, exc)
                continue
            for path in leftovers:
                if path.name.startswith(".tmp-"):
                    self._discard(path)
                elif path.name.startswith(".old-"):
                    target = folder / path.name.removeprefix(".old-")
                    if target.exists():
                        self._discard(path)
                        continue
                    try:
                        path.rename(target)
                        logger.warning("[add-ons] an update of %s was interrupted; the previous version is back", target.name)
                    except OSError as exc:
                        logger.warning("[add-ons] couldn't put %s back: %s", target, exc)

    # -- helpers ---------------------------------------------------------------------------------------------------

    def _configured(self, index_id: str) -> ConfiguredIndex:
        try:
            return self.indexes[index_id]
        except KeyError:
            raise PackageNotFound(f"no add-on index {index_id!r}") from None

    def _find(self, index_id: str, package_id: str, version: str) -> tuple[Entry, Version]:
        state = self.state(index_id)
        if state.index is None:
            assert state.refusal is not None
            raise state.refusal
        if package_id in state.index.refused:
            raise state.index.refused[package_id]
        entry = state.index.entries.get(package_id)
        if entry is None:
            raise PackageNotFound(f"{state.index.name} doesn't list {package_id!r}")
        wanted = next((v for v in entry.versions if v.version == version), None)
        if wanted is None:
            raise PackageNotFound(f"{state.index.name} doesn't list {package_id} {version}")
        if wanted.problem is not None:
            raise wanted.problem
        return entry, wanted

    def _temporary(self, index_id: str, package_id: str) -> Path:
        return self.dir / index_id / f".tmp-{package_id}-{secrets.token_hex(4)}"

    @staticmethod
    def _swap_in(tmp: Path, target: Path) -> None:
        old = _old(target)
        if not target.exists():
            tmp.rename(target)
        else:
            if old.exists():
                _delete(old)  # left by an update whose last step failed
            target.rename(old)
            try:
                tmp.rename(target)
            except OSError as exc:
                try:
                    old.rename(target)
                except OSError:
                    raise PackageRefused(
                        "write-failed",
                        f"{target.name}: couldn't put the new version in place ({exc}), or the old one back. Restart "
                        "ThingStudio to get the old one back.",
                    ) from exc  # clean_up() does it
                raise
        if old.exists():
            PackageManager._discard(old)

    @staticmethod
    def _discard(path: Path) -> None:
        try:
            _delete(path)
        except OSError as exc:
            logger.warning("[add-ons] couldn't delete %s (%s); the next start tries again", path, exc)


# -- JSON for the dialog -------------------------------------------------------------------------------------------


def _version_json(version: Version) -> dict:
    return {
        "version": version.version,
        "contains": list(version.contains),
        "hasCode": version.has_code,
        "size": version.size,
        "problem": version.problem.public() if version.problem else None,
    }


def _entry_json(entry: Entry, installed: Installed | None) -> dict:
    offered = entry.offered
    has = installed.manifest["version"] if installed and installed.manifest else None
    return {
        "id": entry.id,
        "name": entry.name,
        "summary": entry.summary,
        "docs": entry.docs,
        "standing": "listed",
        "problem": None if offered else entry.versions[0].problem.public(),
        "offered": offered.version if offered else None,
        "versions": [_version_json(v) for v in entry.versions],
        "installed": installed.public() if installed else None,
        "updateAvailable": bool(offered and has and version_key(offered.version) > version_key(has)),
    }


def _unlisted_json(installed: Installed, standing: str, refusal: PackageRefused | None) -> dict:
    manifest = installed.manifest or {}
    return {
        "id": installed.id,
        "name": manifest.get("name", installed.id),
        "summary": manifest.get("summary", ""),
        "docs": manifest.get("docs", ""),
        "standing": standing,
        "problem": refusal.public() if refusal else None,
        "offered": None,
        "versions": [],
        "installed": installed.public(),
        "updateAvailable": False,
    }
