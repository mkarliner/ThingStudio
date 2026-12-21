# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/package_index.py
#
# The add-on indexes the App installs from (interfaces/package-index/SPEC.md): fetch one, decide whether to believe
# it, and work out what it offers this App. What an accepted index looks like and every refusal is the spec's; the
# comments here only say what the spec doesn't.
#
# Nothing here installs anything: package_zip.py checks and unpacks a zip, package_manager.py puts it in place.

from __future__ import annotations

import json
import logging
import re
from collections import Counter
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path

from . import signed_fetch
from .assets import AssetDirs, asset_dirs
from .json_schema import Schemas

logger = logging.getLogger(__name__)

MAX_INDEX_BYTES = 1024 * 1024  # SPEC §7.2's MB, as its 10 MB and 50 MB are
ID_RE = re.compile(r"[a-z0-9]([a-z0-9-]{0,62}[a-z0-9])?")  # with fullmatch: SPEC §2's rule and length

# SPEC §5.1. A version that declares any other kind can't be used.
KINDS = frozenset({"boards", "processors", "custom-nodes", "libraries", "presets", "examples"})

# (url, most bytes wanted) -> the bytes, or the first max + 1 of more; OSError on failure (signed_fetch.fetch).
Fetcher = Callable[[str, int], bytes]


@dataclass(frozen=True)
class ConfiguredIndex:
    id: str
    name: str  # for messages when there is no index to read its name from
    url: str
    label: str = ""  # short name in front of an add-on's own ("Extras vl53l0x 1.0.0"); empty: `name`
    over_builtins: bool = False  # placed before the built-ins in SPEC §12's order; any further index goes after them


# The indexes this App installs from, in order of precedence (SPEC §12). A second one needs an entry here, its keys
# file in package-index/keys/, and an entry in the editor's cli/add-on-folders.ts (a test compares the two).
CONFIGURED_INDEXES: tuple[ConfiguredIndex, ...] = (
    ConfiguredIndex(
        "thingstudio-extras", "ThingStudio Extras", "https://mkarliner.github.io/ThingStudioExtras/index.json",
        label="Extras", over_builtins=True,
    ),
)


class PackageRefused(Exception):
    """One of SPEC §8's refusals: a code for logs and tests, and the line the user reads."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message

    def public(self) -> dict:
        return {"code": self.code, "message": self.message}


@dataclass(frozen=True)
class Version:
    version: str
    requires: dict[str, str]
    contains: tuple[str, ...]
    has_code: bool
    url: str
    sha256: str
    size: int
    problem: PackageRefused | None  # why this App can't use it (SPEC §4.2, §9)


@dataclass(frozen=True)
class Entry:
    id: str
    name: str
    summary: str
    docs: str
    versions: tuple[Version, ...]  # newest first, whatever order the index has them in

    @property
    def offered(self) -> Version | None:
        """The newest listed version this App can use (SPEC §4.3)."""
        return next((v for v in self.versions if v.problem is None), None)


@dataclass(frozen=True)
class Index:
    id: str
    name: str
    serial: int
    entries: dict[str, Entry]
    refused: dict[str, PackageRefused]  # by package id, or "#n" (from 1) for an entry without a usable one


@dataclass(frozen=True)
class Rules:
    """What this App checks an index against: the schemas and its own spec versions, both shipped with it."""

    schemas: Schemas
    specs: dict[str, str]


def load_rules(dirs: AssetDirs | None = None) -> Rules:
    """Raises OSError or ValueError when the install is missing its copies; the caller reports it."""
    folder = (dirs or asset_dirs()).interfaces
    names = ("index.schema.json", "package.schema.json")
    schemas = {n: json.loads((folder / "package-index" / n).read_text(encoding="utf-8")) for n in names}
    specs = json.loads((folder / "versions.json").read_text(encoding="utf-8"))["specs"]
    return Rules(Schemas(schemas), specs)


def load_index_keys(index_id: str, dirs: AssetDirs | None = None) -> dict[str, bytes]:
    """The keys that may sign this index, and no other's (SPEC §3.4)."""
    return signed_fetch.load_keys((dirs or asset_dirs()).index_keys / f"{index_id}.json", f"add-on index {index_id}")


def version_key(version: str) -> tuple[int, ...]:
    """`X.Y.Z` as numbers, so 1.10.0 is newer than 1.9.3."""
    return tuple(int(part) for part in version.split("."))


def compatibility(name: str, version: str, requires: dict, contains: Sequence[str], specs: dict) -> PackageRefused | None:
    """Why this App can't use a version, or None (SPEC §4.2, §9). The same question for an index entry and for an
    installed add-on's own package.json, which an App upgrade can change the answer to."""
    for kind in contains:
        if kind not in KINDS:
            return PackageRefused("unknown-contains", f'{name} {version} contains "{kind}", which this App can\'t install.')
    for spec in requires:
        if spec not in specs:
            return PackageRefused("unknown-spec", f'{name} {version} needs "{spec}", which this App doesn\'t have.')
    for spec, needed in requires.items():
        (major, minor), (our_major, our_minor) = version_key(needed), version_key(specs[spec])
        if major != our_major or minor > our_minor:
            return PackageRefused("spec-too-new", f"{name} {version} needs {spec} {needed}; this App has {specs[spec]}.")
    return None


# -- one index ---------------------------------------------------------------------------------------------------


def read_index(
    configured: ConfiguredIndex, body: bytes, sig: bytes, keys: dict[str, bytes], floor: int | None, rules: Rules
) -> Index:
    """The index in `body`, if it's to be believed; else PackageRefused with the reason (SPEC §1's order). `floor` is
    the highest serial accepted before."""
    name = configured.name

    def refuse(code: str, message: str) -> PackageRefused:
        return PackageRefused(code, message)

    if len(body) > MAX_INDEX_BYTES or len(sig) > MAX_INDEX_BYTES:
        raise refuse("index-too-large", f"{name}: the index is larger than 1 MB; not used.")
    try:
        signed_fetch.check_signature(body, sig, keys)
    except signed_fetch.SignatureRefused as exc:
        if exc.code == "unknown-key":
            message = f'{name}: signed by key "{exc.key_id}", which this App doesn\'t know; not used.'
        elif exc.key_id is None:
            message = f"{name}: the index's signature file can't be read; not used."
        else:
            message = f"{name}: the index's signature doesn't match (key {exc.key_id}); not used."
        raise refuse(exc.code, message) from exc
    try:
        data = json.loads(body.decode("utf-8"))
    except (ValueError, RecursionError) as exc:
        raise refuse("index-invalid", f"{name}: the index isn't valid (not JSON); not used.") from exc
    if not isinstance(data, dict):
        raise refuse("index-invalid", f"{name}: the index isn't valid (not an object); not used.")
    # Each of these three looks at one field, and only when it can be read; a wrong type is the schema's to report.
    serial = data.get("serial")
    if floor is not None and isinstance(serial, int) and serial < floor:
        raise refuse("serial-older", f"{name}: the index is older (serial {serial}) than one already seen ({floor}); not used.")
    if isinstance(data.get("id"), str) and data["id"] != configured.id:
        raise refuse("id-mismatch", f'The index at {configured.url} says it is "{data["id"]}", not "{configured.id}"; not used.')
    fmt = data.get("formatVersion")
    if isinstance(fmt, str) and re.fullmatch(r"[0-9]+\.[0-9]+", fmt):
        if version_key(fmt)[0] != version_key(rules.specs["package-index"])[0]:
            raise refuse("format-major", f"{name} needs a newer ThingStudio (index format {fmt}).")
    problem = rules.schemas.problem(data, "index.schema.json")
    if problem:
        raise refuse("index-invalid", f"{name}: the index isn't valid ({problem}); not used.")

    entries, refused = _read_entries(data["name"], data["packages"], rules)
    return Index(data["id"], data["name"], data["serial"], entries, refused)


def _read_entries(index_name: str, packages: list, rules: Rules) -> tuple[dict[str, Entry], dict[str, PackageRefused]]:
    """Each entry on its own: a bad one refuses that add-on and the rest are listed (SPEC §1, step 3)."""
    ids = [p["id"] if isinstance(p.get("id"), str) and ID_RE.fullmatch(p["id"]) else None for p in packages]
    count = Counter(i for i in ids if i is not None)
    entries: dict[str, Entry] = {}
    refused: dict[str, PackageRefused] = {}
    for position, (raw, package_id) in enumerate(zip(packages, ids), start=1):
        if package_id is not None and count[package_id] > 1:
            times = "twice" if count[package_id] == 2 else f"{count[package_id]} times"
            refused[package_id] = PackageRefused("duplicate-id", f"{index_name} lists {package_id} {times}; skipped.")
            continue
        try:
            entry = _read_entry(index_name, position, package_id, raw, rules)
        except PackageRefused as exc:
            refused[package_id or f"#{position}"] = exc
        else:
            entries[entry.id] = entry
    return entries, refused


def _read_entry(index_name: str, position: int, package_id: str | None, raw: dict, rules: Rules) -> Entry:
    problem = rules.schemas.problem(raw, "index.schema.json#/$defs/package")
    if problem or package_id is None:
        who = package_id or f"entry {position}"
        raise PackageRefused("entry-invalid", f"{index_name}: {who} isn't valid ({problem or 'id'}); skipped.")
    counts = Counter(v["version"] for v in raw["versions"])
    for version, n in counts.items():
        if n > 1:
            raise PackageRefused("duplicate-version", f"{package_id} lists {version} {'twice' if n == 2 else f'{n} times'}; skipped.")
    versions = []
    for v in sorted(raw["versions"], key=lambda v: version_key(v["version"]), reverse=True):
        why = compatibility(package_id, v["version"], v["requires"], v["contains"], rules.specs)
        versions.append(
            Version(v["version"], v["requires"], tuple(v["contains"]), v["hasCode"], v["url"], v["sha256"], v["size"], why)
        )
    return Entry(package_id, raw["name"], raw.get("summary", ""), raw.get("docs", ""), tuple(versions))


# -- the saved copy, and which one to show -------------------------------------------------------------------------


@dataclass(frozen=True)
class IndexState:
    """What there is to show for one configured index."""

    configured: ConfiguredIndex
    index: Index | None
    source: str | None  # "fetched", "saved" (the last accepted copy), or None with no index to show
    refusal: PackageRefused | None  # why it isn't the fetched one


def _read_saved(folder: Path, configured: ConfiguredIndex, keys: dict[str, bytes], rules: Rules) -> tuple[Index, bytes, bytes] | None:
    try:
        body, sig = (folder / "index.json").read_bytes(), (folder / "index.json.sig").read_bytes()
    except OSError:
        return None
    try:
        return read_index(configured, body, sig, keys, None, rules), body, sig
    except PackageRefused as exc:
        # Checked again because it sits in the user's home folder, and because this App may have other keys.
        logger.warning("[add-ons] the saved index in %s isn't used: %s", folder, exc)
        return None


def _save(folder: Path, body: bytes, sig: bytes) -> None:
    try:
        folder.mkdir(parents=True, exist_ok=True)
        for name, data in (("index.json", body), ("index.json.sig", sig)):
            tmp = folder / f".{name}.tmp"
            tmp.write_bytes(data)
            tmp.replace(folder / name)
    except OSError as exc:
        logger.warning("[add-ons] couldn't save the index to %s (%s); it is still used this time", folder, exc)


def choose_index(
    configured: ConfiguredIndex, saved_dir: Path, *, keys: dict[str, bytes], rules: Rules, fetcher: Fetcher
) -> IndexState:
    """The index to show now: the fetched one when it's accepted (and then saved), else the saved copy (SPEC §3.4)."""
    if not keys:
        return IndexState(configured, None, None, PackageRefused("no-keys", "Add-ons aren't available yet."))
    saved = _read_saved(saved_dir, configured, keys, rules)
    try:
        try:
            body = fetcher(configured.url, MAX_INDEX_BYTES)
            sig = fetcher(configured.url + ".sig", MAX_INDEX_BYTES)
        except OSError as exc:
            raise PackageRefused(
                "fetch-failed", f"{configured.name}: couldn't fetch the index ({signed_fetch.why(exc)})."
            ) from exc
        index = read_index(configured, body, sig, keys, saved[0].serial if saved else None, rules)
    except PackageRefused as exc:
        shown = f" Showing the copy from serial {saved[0].serial}." if saved else ""
        refusal = PackageRefused(exc.code, exc.message + shown)
        logger.warning("[add-ons] %s", refusal.message)
        return IndexState(configured, saved[0] if saved else None, "saved" if saved else None, refusal)
    for refusal in index.refused.values():
        logger.warning("[add-ons] %s", refusal.message)
    if saved is None or (body, sig) != saved[1:]:
        _save(saved_dir, body, sig)
    return IndexState(configured, index, "fetched", None)
