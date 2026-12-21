# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/persisted_store.py
#
# The backend's own filesystem ownership of `~/.thingstudio`
# (docs/working-notes/local-persistence-scoping.md, Decision 1: "a small
# addition on top of [the backend] -- `pathlib.Path.home() / '.thingstudio'`,
# created on first use"). This module is where that note's explicitly
# undecided "internal layout" question gets answered, alongside
# docs/working-notes/outstanding-items/backend-persisted-data-protocol.md's
# shape decision (HTTP admin API, confirmed with Mike 2026-09-07).
#
# Layout, v1:
#   ~/.thingstudio/
#     flows/<name>.flow.json          -- one file per saved flow
#     custom-nodes/<name>.node.json   -- descriptor half of a package
#     custom-nodes/<name>.node.py     -- implementation half, same base name
#                                         (custom-node-authoring-scoping.md
#                                         Decision 3/4's two-file package
#                                         format, mirrored here unchanged)
#     custom-nodes/<bundle>/          -- a bundle: packages that belong
#                                         together, plus lib/ (2026-11-24,
#                                         interfaces/node-descriptor/SPEC.md
#                                         §3.1). Read-only here.
#     libraries/                      -- the user's own libraries
#                                         (interfaces/library-format/SPEC.md;
#                                         user_libraries.py). Read-only here.
#     presets/<type>/<name>.json      -- named per-node-kind property
#                                         bundles (added 2026-09-22, see the
#                                         "Presets" section further down)
#     packages/<index id>/<package>/  -- installed add-ons (2026-12-21,
#                                         interfaces/package-index/SPEC.md
#                                         §7.5). package_manager.py writes
#                                         them; read here, after the user's
#                                         own files (§12, addon.py).
#     processors/<id>.json            -- hand-written processor and board
#     boards/<id>.json                   definitions (added 2026-09-23, MVP
#                                         item 4, see "Definitions" below).
#                                         Read-only here: people write them
#                                         with a text editor.
#
# Deliberately flat, no subdirectories/nesting -- design doc §6 imagines a
# project directory of many flow files (a fleet of devices), but nothing
# forces that shape into this module yet and it's not decided anywhere.
# Flat names are a subset of nested names, so adding nesting later is
# additive, not a redesign (CLAUDE.md's "don't paint into a dead end"
# read the other way: the cheap version here doesn't foreclose the
# expensive one). Not decided: on-disk format versioning for custom node
# packages (local-persistence-scoping.md's own "what this note doesn't
# decide" already named this) -- flow files carry their own
# `formatVersion` field already (flow-file.ts) and this module treats
# their content as opaque text, so that versioning story is unaffected by
# anything here.
#
# WiFi/MQTT-broker credentials: superseded 2026-09-13
# (docs/working-notes/outstanding-items/credential-storage-design.md) --
# they now DO get special handling, in their own store below, keyed by
# name rather than by flow/config-node id. A flow's `thingstudio/config/
# wifi` and `thingstudio/config/mqtt-broker` configs hold only a
# `credentialName` reference now; the real secret values live here:
#
#   ~/.thingstudio/
#     credentials/wifi/<name>.json          -- { "ssid": ..., "password": ... }
#     credentials/mqtt-broker/<name>.json   -- { "broker": ..., "port": ...,
#                                                 "username": ..., "password": ... }
#
# Same opaque-JSON-blob treatment as flows (below): this module never
# knows or validates which keys a credential bundle actually holds, same
# "backend stays thin" reasoning as the rest of this file. There's still
# no encryption-at-rest -- reading a credential back returns the real
# secret in plaintext, same risk profile every other file in
# `~/.thingstudio` already has (posture-1 auth is a Host-allowlist only;
# see credential-storage-design.md's own "named security trade-off" for
# why this isn't a new regression).
#
# Presets: added 2026-09-22 (docs/working-notes/outstanding-items/
# presets-design.md, confirmed with Mike 2026-09-22) -- MVP item 4 ("sensible
# defaults per chip family") and road-to-mvp.md's own "things like board and
# processor definitions should be human editable files in the thingstudio
# config folder... spi setup should be saveable with a name" ask. Named,
# per-node-kind bundles of property values:
#
#   ~/.thingstudio/
#     presets/<type>/<name>.json    -- <type> is a node kind string (e.g.
#                                        "display_spi"), an OPEN namespace
#                                        unlike credentials' fixed
#                                        wifi/mqtt-broker tuple: presets
#                                        cover whichever node kinds are
#                                        complex enough to deserve one, no
#                                        backend code change needed to add
#                                        a new type later.
#
# Same opaque-JSON-blob treatment as flows/credentials -- this module never
# knows or validates which keys a given preset type's bundle holds (that's
# editor-side, same "backend stays thin" split as everywhere else in this
# file).
#
# One deliberate departure from the credentials pattern above:
# credentials are validated for JSON syntax only at write time
# (write_credential), because nothing expects a human to hand-edit a
# credential file directly. Presets are explicitly meant to be hand-edited
# outside the app (Mike's own "human editable files" framing) -- so a
# broken hand-edit has to be caught and flagged loudly at *list* time too,
# not just fail later when someone tries to load it. list_presets()
# therefore eagerly parses every file on disk and returns a `valid`/`error`
# flag per entry (see `PresetInfo` below); read_preset() re-validates for
# the same reason (a file can be edited-broken between a list and a read
# call). v1 scope is per-node presets only, no board/processor auto-seeding
# (board-processor-reference-data.md remains its own, separately-scoped,
# not-yet-built item -- this module only supplies the storage mechanism a
# future board-preset type could sit on top of).
#
# This module never parses a flow file's *schema* -- only enough to catch
# obviously-corrupt writes (valid JSON) before they land on disk. Full
# validation (formatVersion, node/edge/config shape) stays
# editor-side (flow-file.ts's parseFlowFile) -- duplicating that logic in
# Python here would be two schemas to keep in sync for a backend whose
# whole design point is staying thin (it doesn't decode CBOR either, for
# the same reason -- ws_relay.py's header comment).
#
# Custom node descriptors get the same opaque-JSON-text treatment; a
# node's .node.py implementation is stored and returned as plain text and
# never executed here or anywhere else in the backend -- matching
# custom-node-authoring-scoping.md Decision 5's "must never execute
# either file's content" constraint, extended to this, the one other
# place besides the editor that now touches these files.
#
# Fault handling (CLAUDE.md priority): every write is temp-file-then-
# `os.replace`, so a crash or disk-full mid-write can never leave a
# truncated/corrupt file in place of a previously-good one -- the OS-level
# rename is atomic on every platform this project targets. Every public
# method raises `PersistedStoreError` (never lets a bare `OSError`/
# `ValueError` escape) with a `NODE_ERROR`-prefixed message naming the
# operation, matching serial_relay.py/ws_relay.py's existing structured-
# error convention -- callers (the HTTP routes) turn that straight into a
# JSON error response, never a 500 with a bare traceback.

from __future__ import annotations

import hashlib
import json
import os
import re
import tempfile
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from .addon import AddOn
from .user_libraries import LibrarySource

_NAME_RE = re.compile(r"^[A-Za-z0-9_-]{1,100}$")

# Fixed set, not free-form -- matches config-types.ts's own CONFIG_TYPES
# keys (minus the "thingstudio/config/" prefix, which is editor-internal
# and not part of this module's own naming). Kept as a tuple rather than
# derived from anything editor-side; this module doesn't import editor
# code and isn't going to start now for two literal strings.
# "board" (2026-09-24, WiFi transport): credentials/board/<hostname>.json -- { "password": ... }, the
# password tcp_relay.py answers a board's challenge with. Named by the board's hostname.
# "link" (2026-12-19, radio links): credentials/link/<name>.json -- { "secret": ... }, the shared secret every board on
# a link signs its frames with (interfaces/link-frame/SPEC.md). Never in a flow file.
_CREDENTIAL_TYPES = ("wifi", "mqtt-broker", "board", "link")


class PersistedStoreError(Exception):
    """Raised for any invalid name, missing file, or filesystem failure.
    Always carries a NODE_ERROR-prefixed message naming the operation."""


class PersistedStoreNotFoundError(PersistedStoreError):
    """Specifically: the named flow/custom-node doesn't exist. Split out
    from the base error so HTTP routes can map it to 404 rather than 400/500
    without string-matching the message."""


@dataclass(frozen=True)
class CustomNodePackage:
    descriptor: str
    implementation: str
    # Optional compile-time half (<name>.compile.py), opaque Python like the implementation. None when the
    # package ships no hook.
    compile: str | None = None


@dataclass(frozen=True)
class CustomNodeListing:
    """One package in list_custom_node_packages()'s result. `path` is the
    descriptor file, shown to the user in messages. `shadowed_by` is set when
    an earlier folder in the search list has a package with the same name,
    which then wins; None otherwise."""

    name: str
    path: Path
    shadowed_by: Path | None = None
    # The bundle folder name when the package sits in a bundle (node-descriptor SPEC §3.1), else None.
    bundle: str | None = None
    # The add-on it came from (AddOn.label), else None for the user's own.
    add_on: str | None = None


@dataclass(frozen=True)
class CustomNodeBundle:
    """One bundle folder (node-descriptor SPEC §3.1). `problems` is empty for a bundle that loads; otherwise the
    bundle is skipped whole and each problem is one console line's reason."""

    name: str
    path: Path
    packages: tuple[str, ...]
    problems: tuple[str, ...] = ()
    add_on: str | None = None
    # Which folder this is, for library messages and for matching a refused library to its bundle. Not the name alone:
    # an add-on's bundle and the user's hand-installed copy of it have the same name.
    origin: str = ""
    # True when `problems` has more than refused libraries: its lib/ then isn't read at all.
    broken: bool = False


# A bundle folder's name: lowercase letters, digits, '-' and '_', starting with a letter or digit.
_BUNDLE_NAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]*$")


def _bundle_origin(name: str, add_on: AddOn | None) -> str:
    return f"bundle:{name}" if add_on is None else f"bundle:{name} from {add_on.label}"


def display_path(path: Path) -> str:
    """`path` with the home folder shown as `~`, for messages people read."""
    try:
        return "~/" + path.relative_to(Path.home()).as_posix()
    except ValueError:
        return str(path)


@dataclass(frozen=True)
class PresetInfo:
    """One entry in list_presets()'s result. `error` is None exactly when
    `valid` is True -- split into two fields rather than `error: str | None`
    doing double duty, so a caller checking `.valid` doesn't also need to
    remember that null-vs-non-null is the same signal."""

    name: str
    valid: bool
    error: str | None = None
    add_on: str | None = None  # AddOn.label, or None for the user's own


@dataclass(frozen=True)
class DefinitionFile:
    """One file in list_definitions()'s result. `data` is the parsed JSON when
    `valid`, else None and `error` says why. Only JSON syntax (and the file
    name) is checked here; the editor's definitions.ts validates the fields,
    so the rules live in one place."""

    name: str
    valid: bool
    error: str | None = None
    data: object = None
    file: str = ""  # for messages
    add_on: AddOn | None = None  # None for the user's own (and for a built-in, builtin_reference.py)


_DEFINITION_KINDS = ("processors", "boards")


def read_definition_folder(folder: Path, add_on: AddOn | None = None) -> list[DefinitionFile]:
    """Every *.json in one folder of definitions, by name. One with a bad name or bad JSON is listed as invalid with
    the reason, never skipped, so a mistake in a hand-edited file shows up in the editor instead of silently doing
    nothing (same rule as list_presets)."""
    if not folder.is_dir():
        return []
    out: list[DefinitionFile] = []
    for path in sorted(folder.glob("*.json"), key=lambda p: p.stem):
        def bad(why: str, path: Path = path) -> DefinitionFile:
            return DefinitionFile(path.stem, False, why, file=display_path(path), add_on=add_on)

        if not _NAME_RE.match(path.stem):
            out.append(bad(f"file name {path.name!r} must be letters, digits, '_' or '-' only, ending in .json"))
            continue
        try:
            data = json.loads(path.read_bytes().decode("utf-8"))
        except json.JSONDecodeError as exc:
            out.append(bad(f"not valid JSON: {exc}"))
            continue
        except (OSError, UnicodeDecodeError) as exc:
            out.append(bad(f"failed reading file: {exc}"))
            continue
        out.append(DefinitionFile(path.stem, True, data=data, file=display_path(path), add_on=add_on))
    return out


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _validate_credential_type(credential_type: str) -> str:
    if credential_type not in _CREDENTIAL_TYPES:
        raise PersistedStoreError(
            f"NODE_ERROR: invalid credential type {credential_type!r} -- must be one of {_CREDENTIAL_TYPES}"
        )
    return credential_type


def _validate_name(name: str, *, kind: str) -> str:
    if not _NAME_RE.match(name):
        raise PersistedStoreError(
            f"NODE_ERROR: invalid {kind} name {name!r} -- must match {_NAME_RE.pattern} "
            "(letters, digits, '_', '-' only, 1-100 characters)"
        )
    return name


def _atomic_write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=path.parent, prefix=f".{path.name}.", suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_name, path)
    except OSError as exc:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise PersistedStoreError(f"NODE_ERROR: failed writing {path.name}: {exc}") from exc


def _validate_json_text(text: str, *, what: str) -> None:
    try:
        json.loads(text)
    except json.JSONDecodeError as exc:
        raise PersistedStoreError(f"NODE_ERROR: {what} is not valid JSON: {exc}") from exc


class PersistedStore:
    """Owns `~/.thingstudio` (or an injected base_dir, for tests -- same
    injectable-dependency pattern serial_relay.py's SerialConnection
    factory already uses in ws_relay.py). Created lazily: no directory is
    created on construction, only on first write, per
    local-persistence-scoping.md Decision 1."""

    def __init__(self, base_dir: Path | None = None) -> None:
        self.base_dir = base_dir if base_dir is not None else Path.home() / ".thingstudio"
        self.flows_dir = self.base_dir / "flows"
        self.custom_nodes_dir = self.base_dir / "custom-nodes"
        # Folders searched for custom node packages, in order; for the same
        # package name, the first folder wins. The user's folder; each
        # add-on's custom-nodes/ follows it (_node_folders()).
        # A folder of built-in node packages shipped with the install would
        # go first (Mike, 2026-09-30: built-ins may move to the package
        # format, but beside the install, not in ~/.thingstudio). Writes and
        # deletes only ever touch custom_nodes_dir.
        self.custom_node_dirs: list[Path] = [self.custom_nodes_dir]
        # The usable add-ons in SPEC §12's order, asked for on every read so
        # installs and removals show at once. None until admin_api.py
        # connects the package manager.
        self.add_ons: Callable[[], list[AddOn]] = list
        self.libraries_dir = self.base_dir / "libraries"
        self.credentials_dir = self.base_dir / "credentials"
        self.presets_dir = self.base_dir / "presets"
        self.processors_dir = self.base_dir / "processors"
        self.boards_dir = self.base_dir / "boards"

    # -- flows --------------------------------------------------------

    def list_flows(self) -> list[str]:
        if not self.flows_dir.is_dir():
            return []
        return sorted(p.name[: -len(".flow.json")] for p in self.flows_dir.glob("*.flow.json"))

    def read_flow(self, name: str) -> str:
        _validate_name(name, kind="flow")
        path = self.flows_dir / f"{name}.flow.json"
        try:
            return path.read_text(encoding="utf-8")
        except FileNotFoundError as exc:
            raise PersistedStoreNotFoundError(f"NODE_ERROR: no saved flow named {name!r}") from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed reading flow {name!r}: {exc}") from exc

    def write_flow(self, name: str, text: str) -> None:
        _validate_name(name, kind="flow")
        _validate_json_text(text, what=f"flow {name!r}")
        _atomic_write(self.flows_dir / f"{name}.flow.json", text)

    def delete_flow(self, name: str) -> None:
        _validate_name(name, kind="flow")
        path = self.flows_dir / f"{name}.flow.json"
        try:
            path.unlink()
        except FileNotFoundError as exc:
            raise PersistedStoreNotFoundError(f"NODE_ERROR: no saved flow named {name!r}") from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed deleting flow {name!r}: {exc}") from exc

    # -- custom node packages ------------------------------------------

    def _node_folders(self) -> list[tuple[Path, AddOn | None]]:
        """Every custom node search folder in load order, with the add-on it belongs to."""
        folders: list[tuple[Path, AddOn | None]] = [(d, None) for d in self.custom_node_dirs]
        for add_on in self.add_ons():
            folder = add_on.folder("custom-nodes")
            if folder is not None:
                folders.append((folder, add_on))
        return folders

    def _bundle_dirs(self, folder: Path) -> list[Path]:
        """A search folder's bundle folders, in name order. Names starting
        with '.' or '_' are ignored (node-descriptor SPEC §3.1)."""
        if not folder.is_dir():
            return []
        return sorted(
            (d for d in folder.iterdir() if d.is_dir() and not d.name.startswith((".", "_"))),
            key=lambda d: d.name,
        )

    def scan_custom_nodes(
        self, library_problems: dict[str, list[str]] | None
    ) -> tuple[list[CustomNodeListing], list[CustomNodeBundle]]:
        """Packages and bundles, in load order (node-descriptor SPEC §3.1):
        per search folder, its top-level packages by name, then its bundles
        by folder name. A bundle with any problem is skipped whole and its
        packages aren't listed. `library_problems` maps a bundle's origin
        to the libraries refused there, which skip that bundle too
        (user_libraries.py decides those)."""
        listings: list[CustomNodeListing] = []
        bundles: list[CustomNodeBundle] = []
        first_seen: dict[str, Path] = {}
        for folder, add_on in self._node_folders():
            if not folder.is_dir():
                continue
            label = add_on.label if add_on else None
            for path in sorted(folder.glob("*.node.json")):
                name = path.name[: -len(".node.json")]
                listings.append(CustomNodeListing(name=name, path=path, shadowed_by=first_seen.get(name), add_on=label))
                first_seen.setdefault(name, path)
            for bundle_dir in self._bundle_dirs(folder):
                names = sorted(p.name[: -len(".node.json")] for p in bundle_dir.glob("*.node.json"))
                problems: list[str] = []
                if not _BUNDLE_NAME_RE.match(bundle_dir.name):
                    problems.append(
                        f"folder name {bundle_dir.name!r} isn't a bundle name -- use lowercase letters, digits, - and _"
                    )
                for name in names:
                    if not _NAME_RE.match(name):
                        problems.append(f"{name}.node.json: package name must be letters, digits, '_' and '-' only")
                    if not (bundle_dir / f"{name}.node.py").is_file():
                        problems.append(f"{name}.node.py is missing: a package needs both files")
                    if name in first_seen:
                        problems.append(f"package {name} is already loaded from {display_path(first_seen[name])}")
                broken = bool(problems)
                origin = _bundle_origin(bundle_dir.name, add_on)
                for library in (library_problems or {}).get(origin, []):
                    problems.append(f"its library {library} was refused")
                bundles.append(CustomNodeBundle(
                    bundle_dir.name, bundle_dir, tuple(names), tuple(problems), add_on=label, origin=origin, broken=broken,
                ))
                if problems:
                    continue
                for name in names:
                    path = bundle_dir / f"{name}.node.json"
                    listings.append(CustomNodeListing(name=name, path=path, bundle=bundle_dir.name, add_on=label))
                    first_seen[name] = path
        return listings, bundles

    def list_custom_node_packages(self, library_problems: dict[str, list[str]] | None = None) -> list[CustomNodeListing]:
        """Every package in every search folder and loadable bundle, in load
        order. A name already found earlier is still listed, marked
        `shadowed_by`, so the editor can say so."""
        return self.scan_custom_nodes(library_problems)[0]

    def list_custom_node_bundles(self, library_problems: dict[str, list[str]] | None = None) -> list[CustomNodeBundle]:
        """Every bundle folder, with the problems that skip it (none for one that loads)."""
        return self.scan_custom_nodes(library_problems)[1]

    def list_custom_nodes(self, library_problems: dict[str, list[str]] | None = None) -> list[str]:
        """Package names, each once, in the order the editor should load them."""
        return [p.name for p in self.list_custom_node_packages(library_problems) if p.shadowed_by is None]

    def library_sources(self) -> list[LibrarySource]:
        """Where user libraries come from, in order (library-format SPEC §1):
        the libraries folder, then each bundle's lib/, bundles by name, then
        each add-on's libraries/. No order of precedence among them: two that
        offer one name are both refused (§4)."""
        sources = [LibrarySource("libraries", self.libraries_dir)]
        for folder, add_on in self._node_folders():
            for bundle_dir in self._bundle_dirs(folder):
                if _BUNDLE_NAME_RE.match(bundle_dir.name) and (bundle_dir / "lib").is_dir():
                    sources.append(LibrarySource(_bundle_origin(bundle_dir.name, add_on), bundle_dir / "lib"))
        for add_on in self.add_ons():
            libraries = add_on.folder("libraries")
            if libraries is not None:
                sources.append(LibrarySource(f"libraries from {add_on.label}", libraries))
        return sources

    def _bundle_holding(self, name: str) -> Path | None:
        """The user's own bundle folder whose package `name` is, when it isn't
        a single package at the top of a search folder. Add-ons don't count:
        the user may have a package of their own by the same name."""
        for folder in self.custom_node_dirs:
            if (folder / f"{name}.node.json").is_file():
                return None
        for folder in self.custom_node_dirs:
            for bundle_dir in self._bundle_dirs(folder):
                if (bundle_dir / f"{name}.node.json").is_file():
                    return bundle_dir
        return None

    def _refuse_bundle_write(self, name: str) -> None:
        bundle_dir = self._bundle_holding(name)
        if bundle_dir is not None:
            raise PersistedStoreError(
                f"NODE_ERROR: custom node {name!r} is part of the bundle {bundle_dir.name!r} -- "
                f"edit its files in {display_path(bundle_dir)} instead"
            )

    def custom_node_folders(self, name: str) -> list[Path]:
        """Every folder (search folder or bundle) with a package `name`, in
        load order. More than one: which one loads depends on which bundles
        were skipped, so ask scan_custom_nodes()."""
        _validate_name(name, kind="custom node")
        return [
            d
            for folder, _add_on in self._node_folders()
            for d in (folder, *self._bundle_dirs(folder))
            if (d / f"{name}.node.json").is_file()
        ]

    def read_custom_node(self, name: str, folder: Path | None = None) -> CustomNodePackage:
        """Package `name` from `folder`, or from the first folder that has it."""
        _validate_name(name, kind="custom node")
        if folder is None:
            folder = next(iter(self.custom_node_folders(name)), self.custom_nodes_dir)
        descriptor_path = folder / f"{name}.node.json"
        impl_path = folder / f"{name}.node.py"
        try:
            descriptor = descriptor_path.read_text(encoding="utf-8")
        except FileNotFoundError as exc:
            raise PersistedStoreNotFoundError(f"NODE_ERROR: no saved custom node named {name!r}") from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed reading custom node {name!r}: {exc}") from exc
        compile_path = folder / f"{name}.compile.py"
        compile_source: str | None = None
        if compile_path.is_file():
            try:
                compile_source = compile_path.read_text(encoding="utf-8")
            except OSError as exc:
                raise PersistedStoreError(f"NODE_ERROR: failed reading custom node {name!r} compile hook: {exc}") from exc
        try:
            implementation = impl_path.read_text(encoding="utf-8")
        except FileNotFoundError as exc:
            # Descriptor exists but the .py half doesn't -- a genuinely
            # corrupt/partial package (e.g. from a failed write before this
            # module took over, or a hand-edited directory), not "doesn't
            # exist": the caller asked for something that's there but broken.
            raise PersistedStoreError(
                f"NODE_ERROR: custom node {name!r} has a descriptor but no implementation file "
                f"({impl_path.name} missing) -- package is incomplete"
            ) from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed reading custom node {name!r}: {exc}") from exc
        return CustomNodePackage(descriptor=descriptor, implementation=implementation, compile=compile_source)

    def write_custom_node(self, name: str, descriptor: str, implementation: str, compile: str | None = None) -> None:
        _validate_name(name, kind="custom node")
        self._refuse_bundle_write(name)
        _validate_json_text(descriptor, what=f"custom node {name!r} descriptor")
        # implementation/compile are opaque Python source text -- never parsed,
        # never executed here (see header); no validation beyond "is a
        # string", already enforced by the HTTP layer before this is called.
        _atomic_write(self.custom_nodes_dir / f"{name}.node.json", descriptor)
        _atomic_write(self.custom_nodes_dir / f"{name}.node.py", implementation)
        if compile is not None:
            _atomic_write(self.custom_nodes_dir / f"{name}.compile.py", compile)

    def delete_custom_node(self, name: str) -> None:
        _validate_name(name, kind="custom node")
        self._refuse_bundle_write(name)
        descriptor_path = self.custom_nodes_dir / f"{name}.node.json"
        impl_path = self.custom_nodes_dir / f"{name}.node.py"
        compile_path = self.custom_nodes_dir / f"{name}.compile.py"
        found = False
        for path in (descriptor_path, impl_path, compile_path):
            try:
                path.unlink()
                found = True
            except FileNotFoundError:
                continue
            except OSError as exc:
                raise PersistedStoreError(f"NODE_ERROR: failed deleting custom node {name!r}: {exc}") from exc
        if not found:
            raise PersistedStoreNotFoundError(f"NODE_ERROR: no saved custom node named {name!r}")

    # -- WiFi/MQTT-broker credentials -----------------------------------
    # Opaque JSON blob per name, same treatment as flows above -- this
    # module never parses or validates a credential bundle's own keys
    # (ssid/password, or broker/port/username/password); that's
    # admin_api.py's/the editor's business, same "backend doesn't know
    # flow schema" split flows already use.

    def list_credentials(self, credential_type: str) -> list[str]:
        _validate_credential_type(credential_type)
        d = self.credentials_dir / credential_type
        if not d.is_dir():
            return []
        return sorted(p.stem for p in d.glob("*.json"))

    def read_credential(self, credential_type: str, name: str) -> str:
        _validate_credential_type(credential_type)
        _validate_name(name, kind="credential")
        path = self.credentials_dir / credential_type / f"{name}.json"
        try:
            return path.read_text(encoding="utf-8")
        except FileNotFoundError as exc:
            raise PersistedStoreNotFoundError(
                f"NODE_ERROR: no saved {credential_type} credential named {name!r}"
            ) from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed reading {credential_type} credential {name!r}: {exc}") from exc

    def write_credential(self, credential_type: str, name: str, text: str) -> None:
        _validate_credential_type(credential_type)
        _validate_name(name, kind="credential")
        _validate_json_text(text, what=f"{credential_type} credential {name!r}")
        _atomic_write(self.credentials_dir / credential_type / f"{name}.json", text)

    def delete_credential(self, credential_type: str, name: str) -> None:
        _validate_credential_type(credential_type)
        _validate_name(name, kind="credential")
        path = self.credentials_dir / credential_type / f"{name}.json"
        try:
            path.unlink()
        except FileNotFoundError as exc:
            raise PersistedStoreNotFoundError(
                f"NODE_ERROR: no saved {credential_type} credential named {name!r}"
            ) from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed deleting {credential_type} credential {name!r}: {exc}") from exc

    # -- per-node presets --------------------------------------------------
    # docs/working-notes/outstanding-items/presets-design.md. Preset `type`
    # is an open namespace (any string passing _validate_name, same charset
    # as a name) rather than credentials' fixed _CREDENTIAL_TYPES tuple --
    # see this file's header for why. Eager JSON validity checking at list
    # (and read) time is the one real behavioral departure from the
    # credentials methods just above; everything else mirrors them.

    # Add-ons' presets are listed and read after the user's (package-index
    # SPEC §12), per file. Saving and deleting only ever touch the user's
    # folder, so saving under an add-on's name makes the user's own copy.

    def _preset_folders(self) -> list[tuple[Path, AddOn | None]]:
        folders: list[tuple[Path, AddOn | None]] = [(self.presets_dir, None)]
        for add_on in self.add_ons():
            folder = add_on.folder("presets")
            if folder is not None:
                folders.append((folder, add_on))
        return folders

    def list_presets(self, preset_type: str) -> list[PresetInfo]:
        _validate_name(preset_type, kind="preset type")
        infos: dict[str, PresetInfo] = {}
        for folder, add_on in self._preset_folders():
            label = add_on.label if add_on else None
            for path in sorted((folder / preset_type).glob("*.json"), key=lambda p: p.stem):
                if path.stem in infos:
                    continue
                error = None
                try:
                    json.loads(path.read_text(encoding="utf-8"))
                except json.JSONDecodeError as exc:
                    error = f"not valid JSON: {exc}"
                except (OSError, UnicodeDecodeError) as exc:
                    error = f"failed reading file: {exc}"
                infos[path.stem] = PresetInfo(name=path.stem, valid=error is None, error=error, add_on=label)
        return list(infos.values())

    def preset_replacements(self) -> list[str]:
        """One line per add-on preset that another file of the same type and name is used instead of (SPEC §12)."""
        lines: list[str] = []
        held: dict[tuple[str, str], AddOn | None] = {}
        for folder, add_on in self._preset_folders():
            for path in sorted(folder.glob("*/*.json")):
                key = (path.parent.name, path.stem)
                if add_on is None or key not in held:
                    held[key] = add_on
                    continue
                kind, name = key
                holder = held[key]
                if not add_on.over_builtins:
                    who = f"{name} from {holder.label}" if holder else f"your presets/{kind}/{name}.json"
                    lines.append(f"{kind} preset {name} from {add_on.label} is not loaded: {who} has the same name")
                elif holder is None:
                    lines.append(f"your presets/{kind}/{name}.json replaces {name} from {add_on.label}")
                else:
                    lines.append(f"{kind} preset {name} from {holder.label} replaces {name} from {add_on.label}")
        return lines

    def read_preset(self, preset_type: str, name: str) -> str:
        _validate_name(preset_type, kind="preset type")
        _validate_name(name, kind="preset")
        paths = [folder / preset_type / f"{name}.json" for folder, _add_on in self._preset_folders()]
        path = next((p for p in paths if p.is_file()), paths[0])
        try:
            text = path.read_text(encoding="utf-8")
        except FileNotFoundError as exc:
            raise PersistedStoreNotFoundError(f"NODE_ERROR: no saved {preset_type} preset named {name!r}") from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed reading {preset_type} preset {name!r}: {exc}") from exc
        # Re-validated here, not just at write time (unlike credentials) --
        # presets are meant to be hand-edited outside the app, and a file
        # broken since the last list_presets() call must fail loudly and
        # specifically here rather than handing back unparseable text.
        _validate_json_text(text, what=f"{preset_type} preset {name!r} (hand-edited file may have a syntax error)")
        return text

    def write_preset(self, preset_type: str, name: str, text: str) -> None:
        _validate_name(preset_type, kind="preset type")
        _validate_name(name, kind="preset")
        _validate_json_text(text, what=f"{preset_type} preset {name!r}")
        _atomic_write(self.presets_dir / preset_type / f"{name}.json", text)

    def delete_preset(self, preset_type: str, name: str) -> None:
        _validate_name(preset_type, kind="preset type")
        _validate_name(name, kind="preset")
        path = self.presets_dir / preset_type / f"{name}.json"
        try:
            path.unlink()
        except FileNotFoundError as exc:
            raise PersistedStoreNotFoundError(f"NODE_ERROR: no saved {preset_type} preset named {name!r}") from exc
        except OSError as exc:
            raise PersistedStoreError(f"NODE_ERROR: failed deleting {preset_type} preset {name!r}: {exc}") from exc

    # -- processor and board definitions -----------------------------------
    # docs/working-notes/decisions/chip-board-definitions.md. Read-only: the
    # files are written by hand, or come with an add-on. The built-ins aren't
    # here: they load from the install (builtin_reference.py).

    def list_definitions(self, kind: str) -> list[DefinitionFile]:
        """The user's files, then each add-on's, in SPEC §12's order. Every
        one is listed, same-named ones too: the editor picks and reports."""
        if kind not in _DEFINITION_KINDS:
            raise PersistedStoreError(f"NODE_ERROR: invalid definition kind {kind!r} -- must be one of {_DEFINITION_KINDS}")
        out = read_definition_folder(self.base_dir / kind)
        for add_on in self.add_ons():
            folder = add_on.folder(kind)
            if folder is not None:
                out.extend(read_definition_folder(folder, add_on))
        return out

    # -- example flows -----------------------------------------------------
    # Add-ons' only. Each add-on's are a group of their own, so none clash.

    def read_example(self, index_id: str, package_id: str, name: str) -> str:
        for add_on in self.add_ons():
            if (add_on.index_id, add_on.id) == (index_id, package_id):
                # Looked up in the listing, never built from the name, so a name can't reach another file.
                path = add_on.examples().get(name)
                if path is None:
                    break
                try:
                    return path.read_text(encoding="utf-8")
                except (OSError, UnicodeDecodeError) as exc:
                    raise PersistedStoreError(
                        f"NODE_ERROR: failed reading example {name!r} from {add_on.label}: {exc}"
                    ) from exc
        raise PersistedStoreNotFoundError(f"NODE_ERROR: no example {name!r} in the add-on {package_id!r}")
