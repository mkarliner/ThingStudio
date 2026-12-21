# SPDX-License-Identifier: Apache-2.0
# backend/src/thingstudio_backend/json_schema.py
#
# Checks a value against the published package-index schemas (interfaces/package-index/*.schema.json), so the rules
# live in those files and nowhere else. Only the JSON Schema keywords they use are implemented, and any other keyword
# raises: a schema that grows one fails the tests instead of being half-checked. Not a general validator; a library
# would be a new dependency for two small schemas.

from __future__ import annotations

import re
from typing import Any

_ANNOTATIONS = {"$schema", "$id", "$comment", "$defs", "title", "description"}
_CHECKED = {
    "$ref", "type", "required", "properties", "additionalProperties", "propertyNames", "items", "minItems",
    "uniqueItems", "pattern", "minLength", "maxLength", "minimum", "maximum",
}
_TYPES: dict[str, tuple[type, str]] = {
    "object": (dict, "an object"),
    "array": (list, "a list"),
    "string": (str, "text"),
    "boolean": (bool, "true or false"),
    "integer": (int, "a whole number"),
}


class SchemaUnsupported(Exception):
    """The schema uses something this checker doesn't implement: our bug, not the checked file's."""


def _matches(pattern: str, text: str) -> bool:
    # JSON Schema patterns are ECMAScript: `$` is the very end. Python's also matches before a final newline, which
    # would let "vl53l0x\n" through as a folder name.
    if pattern.endswith("$") and not pattern.endswith("\\$"):
        pattern = pattern[:-1] + r"\Z"
    return re.search(pattern, text) is not None


class Schemas:
    """A set of schema files that may refer to each other, by file name."""

    def __init__(self, files: dict[str, dict]) -> None:
        self.files = files

    def _resolve(self, ref: str, file: str) -> tuple[Any, str]:
        name, _, pointer = ref.partition("#")
        file = name or file
        node: Any = self.files[file]
        for part in pointer.strip("/").split("/") if pointer.strip("/") else []:
            node = node[part]
        return node, file

    def problem(self, value: Any, ref: str) -> str | None:
        """What's wrong with `value` against the schema at `ref` ("index.schema.json#/$defs/package"), in a few
        words naming the field, or None when it's valid."""
        schema, file = self._resolve(ref, "")
        found = self._check(value, schema, file, "")
        if found is None:
            return None
        where, what = found
        return f"{where} {what}".strip()

    def _check(self, value: Any, schema: dict, file: str, where: str) -> tuple[str, str] | None:
        unknown = set(schema) - _ANNOTATIONS - _CHECKED
        if unknown:
            raise SchemaUnsupported(f"{file} uses {', '.join(sorted(unknown))}")
        if "$ref" in schema:
            target, target_file = self._resolve(schema["$ref"], file)
            found = self._check(value, target, target_file, where)
            if found:
                return found
        if "type" in schema:
            kind, words = _TYPES[schema["type"]]
            if not isinstance(value, kind) or (isinstance(value, bool) and kind is not bool):
                return where, f"must be {words}"
        if isinstance(value, str):
            return self._check_text(value, schema, where)
        if isinstance(value, dict):
            return self._check_object(value, schema, file, where)
        if isinstance(value, list):
            return self._check_list(value, schema, file, where)
        if isinstance(value, int) and not isinstance(value, bool):
            if "minimum" in schema and value < schema["minimum"]:
                return where, f"must be at least {schema['minimum']}"
            if "maximum" in schema and value > schema["maximum"]:
                return where, f"must be at most {schema['maximum']}"
        return None

    def _check_text(self, value: str, schema: dict, where: str) -> tuple[str, str] | None:
        if len(value) < schema.get("minLength", 0):
            return where, "is empty"
        if "maxLength" in schema and len(value) > schema["maxLength"]:
            return where, f"is longer than {schema['maxLength']} characters"
        if "pattern" in schema and not _matches(schema["pattern"], value):
            return where, f"can't be {value[:60]!r}"
        return None

    def _check_object(self, value: dict, schema: dict, file: str, where: str) -> tuple[str, str] | None:
        def inside(key: str) -> str:
            return f"{where}.{key}" if where else key

        for key in schema.get("required", []):
            if key not in value:
                return inside(key), "is missing"
        properties = schema.get("properties", {})
        for key, item in value.items():
            if "propertyNames" in schema and self._check(key, schema["propertyNames"], file, inside(key)):
                return inside(key[:60]), "isn't a valid name"
            rule = properties.get(key, schema.get("additionalProperties"))
            if isinstance(rule, dict):
                found = self._check(item, rule, file, inside(key))
                if found:
                    return found
            elif rule is not None:
                raise SchemaUnsupported(f"{file} uses additionalProperties: {rule!r}")
        return None

    def _check_list(self, value: list, schema: dict, file: str, where: str) -> tuple[str, str] | None:
        if len(value) < schema.get("minItems", 0):
            return where, "is empty"
        if schema.get("uniqueItems") and any(item in value[:i] for i, item in enumerate(value)):
            return where, "lists something twice"
        if "items" in schema:
            for i, item in enumerate(value):
                found = self._check(item, schema["items"], file, f"{where}[{i}]")
                if found:
                    return found
        return None
