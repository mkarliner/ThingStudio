#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Writes llms.txt and llms-full.txt for the docs site (the llmstxt.org convention, so an AI assistant can find and read
the docs). Run after `mkdocs build`; the files go in the site directory.

  llms.txt            for AI readers, not people: a summary; llms-authoring.txt and llms-full.txt; a Nodes section,
                      one line per node and config type from nodes-catalog.md (type, page, kind, what it's for);
                      then a link to every other page's Markdown, grouped as the nav groups them
  llms-full.txt       the text of every page in nav order, each under its URL
  llms-authoring.txt  ai-authoring.md then nodes-catalog.md: what an assistant needs to write a flow, small enough
                      for a local model or a chat's web fetch (llms-full.txt is ~110k tokens)
  <page>/index.md     each page's Markdown beside its HTML, links made absolute, so a reader gets the text without
                      ~4,200 lines of navigation
  <name>/index.html   a redirect from each node's old root-level URL (/ble-advertise/) to /nodes/<name>/, which
                      assistants that read an older llms-full.txt still hand out. Not in llms.txt, the sitemap or
                      search (MkDocs writes those from the nav and pages, before this runs).

Reads mkdocs.yml's `nav` (a plain line parse: sections are `- Name:` lines, pages are `- Title: path.md`) and the
pages in docs/user-guide/. Standard library only. `--check` reads the nav and fails if a page it names is missing.
"""
from __future__ import annotations

import argparse
import posixpath
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SUMMARY = (
    "Thingstudio is a node-and-wire visual editor for microcontrollers. You build a flow on a canvas; it compiles to "
    "MicroPython and runs on the board. To write flows without the editor, read llms-authoring.txt first: the page "
    "'Writing flows with an AI assistant' (ai-authoring) and the node catalog in one file. Check each flow with the "
    "thingstudio-compile command, or open it in the editor and press Compile."
)


def read_nav(mkdocs_yml: Path) -> list[tuple[str, list[tuple[str, str]]]]:
    """[(section, [(title, path)])]. Top-level pages sit in a section named ''."""
    lines = mkdocs_yml.read_text(encoding="utf-8").splitlines()
    try:
        start = next(i for i, l in enumerate(lines) if l.startswith("nav:"))
    except StopIteration:
        raise SystemExit("mkdocs.yml has no nav:")
    sections: list[tuple[str, list[tuple[str, str]]]] = []
    current: tuple[str, list[tuple[str, str]]] | None = None
    for line in lines[start + 1 :]:
        if line and not line.startswith(" "):
            break
        m = re.match(r"^( *)- (.+?):\s*(\S+\.md)?\s*$", line)
        if not m:
            continue
        indent, title, path = len(m.group(1)), m.group(2), m.group(3)
        if path is None:  # a section heading
            current = (title, [])
            sections.append(current)
        elif indent <= 2:  # a top-level page
            if current is None or current[0] != "":
                current = ("", [])
                sections.append(current)
            current[1].append((title, path))
        else:
            if current is None:
                current = ("", [])
                sections.append(current)
            current[1].append((title, path))
    return [s for s in sections if s[1]]


def page_url(site_url: str, path: str) -> str:
    p = path[:-3] if path.endswith(".md") else path
    if p == "index":
        return site_url
    if p.endswith("/index"):
        p = p[: -len("index")]
        return site_url + p
    return site_url + p + "/"


def page_md_url(site_url: str, path: str) -> str:
    """The URL of a page's Markdown copy, index.md beside its HTML."""
    return page_url(site_url, path) + "index.md"


def page_md_file(out_dir: Path, path: str) -> Path:
    """Where a page's Markdown copy goes in the built site: the folder its index.html is in."""
    p = path[:-3] if path.endswith(".md") else path
    if p == "index" or p.endswith("/index"):
        p = p[: -len("index")]
    else:
        p = p + "/"
    return out_dir / p / "index.md"


# Pages in llms-authoring.txt, in this order.
AUTHORING = ("ai-authoring.md", "nodes-catalog.md")

REDIRECT = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Moved to {url}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="{url}">
<meta http-equiv="refresh" content="1; url={rel}">
<script src="../js/goatcounter.js"></script>
</head>
<body>
<p>This page has moved to <a href="{rel}">{url}</a>.</p>
</body>
</html>
"""


def read_excluded(mkdocs: Path) -> set[str]:
    """The pages mkdocs.yml's `exclude_docs: |` block leaves out of the site."""
    m = re.search(r"^exclude_docs: \|\n((?:  .*\n)*)", mkdocs.read_text(encoding="utf-8"), re.M)
    return {line.strip() for line in m.group(1).splitlines()} if m else set()


def write_redirects(docs: Path, out_dir: Path, site_url: str, excluded: set[str] = frozenset()) -> list[str]:
    """A redirect page at /<name>/ for each node page, nodes/<name>.md, unless a real page is already there. It loads
    the GoatCounter script and waits a second, so a visit still counts under the old path (the marketing repo's weekly
    check watches those)."""
    written = []
    for page in sorted((docs / "nodes").glob("*.md")):
        name = page.stem
        if f"nodes/{page.name}" in excluded:
            continue  # not published: a redirect would lead to a 404
        if name == "index" or (docs / f"{name}.md").exists() or (docs / name).is_dir():
            continue
        target = out_dir / name / "index.html"
        if target.exists():  # a real page MkDocs built: never overwrite it
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        # Relative refresh and link, so the offline copy the backend serves at /docs/ stays offline.
        target.write_text(REDIRECT.format(url=f"{site_url}nodes/{name}/", rel=f"../nodes/{name}/"), encoding="utf-8")
        written.append(name)
    return written


# Only the `](target)` half: link text can hold an image (`[![a](x)](x)`) or start on the line before.
_LINK = re.compile(r"(\]\()([^)\s]+)(\s+\"[^\"]*\")?\)")


def absolute_links(text: str, page_path: str, site_url: str) -> str:
    """Rewrites a page's relative Markdown links as absolute URLs. llms-full.txt puts every page in one flat file,
    so a link such as `(ble-advertise.md)` from nodes/index.md loses its folder, and an assistant reading it resolves
    it against the site root: a 404 (seen in GoatCounter, 2026-12-10). Links to other pages become their page URL;
    other files (images) become their URL beside the page. Absolute URLs, mailto: and #anchors stay as they are."""
    page_dir = posixpath.dirname(page_path)

    def fix(m: re.Match[str]) -> str:
        target = m.group(2)
        if re.match(r"^[a-z][a-z0-9+.-]*:", target, re.I) or target.startswith(("#", "/")):
            return m.group(0)
        path, _, anchor = target.partition("#")
        resolved = posixpath.normpath(posixpath.join(page_dir, path)) if path else page_path
        if resolved.startswith("../"):
            return m.group(0)  # outside the docs: leave it for the docs lint to report
        url = page_url(site_url, resolved) if resolved.endswith(".md") else site_url + resolved
        return f"{m.group(1)}{url}{'#' + anchor if anchor else ''}{m.group(3) or ''})"

    out: list[str] = []
    in_code = False
    for line in text.split("\n"):
        if line.lstrip().startswith("```"):
            in_code = not in_code
        out.append(line if in_code else _LINK.sub(fix, line))
    return "\n".join(out)


def first_sentence(text: str, limit: int = 160) -> str:
    """The first prose sentence of a page, for the link's note."""
    para: list[str] = []
    in_code = False
    for line in text.splitlines():
        if line.startswith("```"):
            in_code = not in_code
            continue
        if in_code or line.startswith("#") or line.startswith("<!--") or line.startswith("|") or line.startswith("!"):
            if para:
                break
            continue
        if not line.strip():
            if para:
                break
            continue
        para.append(line.strip())
    s = " ".join(para)
    s = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", s).replace("`", "")
    m = re.match(r"(.+?[.!?])(\s|$)", s)
    out = m.group(1) if m else s
    return (out[: limit - 1] + "…") if len(out) > limit else out


# Config types with no page of their own (nodes/<name>.md): where they are explained, and a one-line note, since the
# catalog gives configs no description and the page's first sentence is about something else.
CONFIG_PAGES = {
    "gui-theme": ("nodes/gui.md#themes", "Colours for the flow's GUI screens: a preset, and any colour roles changed."),
    "mqtt-broker": ("nodes/mqtt-publish.md", "The flow's MQTT broker, by credential name; the mqtt and ha nodes use it."),
    "wifi": ("ai-authoring.md#config-nodes-and-credentials", "The flow's WiFi network, by credential name; every node "
             "that uses the network joins it."),
}


def slug(heading: str) -> str:
    """MkDocs' default heading id: lower case, punctuation dropped, spaces to hyphens."""
    s = re.sub(r"[^\w\s-]", "", heading.strip().lower())
    return re.sub(r"[\s]+", "-", s)


def section_anchor(page_text: str, name: str) -> str:
    """The `## ` heading of a shared page (gui.md) that covers the catalog entry `name`, as '#id', or ''."""
    want = name.lower()
    for line in page_text.splitlines():
        if line.startswith("## "):
            words = re.findall(r"[a-z0-9]+", line[3:].lower())
            if any(w == want or w.startswith(want) for w in words):
                return "#" + slug(line[3:])
    return ""


def read_catalog(docs: Path) -> list[tuple[str, list[dict[str, str]]]]:
    """nodes-catalog.md (generated by the compiler) as [(group, [entry])]. An entry has name, type (as written in a
    flow file), kind, description, page (a docs path, maybe with an anchor) and, for a config, fields."""
    groups: list[tuple[str, list[dict[str, str]]]] = []
    entry: dict[str, str] | None = None
    for line in (docs / "nodes-catalog.md").read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            groups.append((line[3:].strip(), []))
            entry = None
        elif line.startswith("### ") and groups:
            entry = {"name": line[4:].strip(), "type": "", "kind": "", "description": "", "page": "", "fields": ""}
            groups[-1][1].append(entry)
        elif entry is None:
            continue
        elif line.startswith("Type: "):
            m = re.match(r"Type: `([^`]+)`(?:\. Kind: ([^.]+)\.)?", line)
            if m:
                t = m.group(1)
                entry["type"] = t if "/" in t else "thingstudio/" + t
                entry["kind"] = m.group(2) or ("config, one per flow" if "one per flow" in line else "config")
        elif line.startswith("Properties explained: "):
            m = re.search(r"\]\(([^)]+)\)", line)
            if m:
                entry["page"] = m.group(1)
        elif line.startswith("- `") and entry["type"].startswith("thingstudio/config/"):
            m = re.match(r"- `([^`]+)`", line)
            entry["fields"] = (entry["fields"] + ", " if entry["fields"] else "") + f"`{m.group(1)}`"
        elif line.strip() and not entry["description"] and not entry["type"]:
            entry["description"] = line.strip()
    for _, entries in groups:
        for e in entries:
            if e["type"].startswith("thingstudio/config/") and not e["page"]:
                tail = e["type"].rsplit("/", 1)[1]
                if tail in CONFIG_PAGES:
                    e["page"], e["description"] = CONFIG_PAGES[tail]
                elif (docs / "nodes" / f"{tail}.md").is_file():
                    e["page"] = f"nodes/{tail}.md"
            if e["page"] and not e["description"]:
                path = e["page"].split("#")[0]
                if (docs / path).is_file():
                    e["description"] = first_sentence((docs / path).read_text(encoding="utf-8"))
    return [(g, [e for e in es if e["type"]]) for g, es in groups if any(e["type"] for e in es)]


def nodes_section(docs: Path, site: str) -> list[str]:
    """llms.txt's Nodes section: every node and config type a flow file can use, one line each, from the catalog."""
    out = [
        "## Nodes", "",
        f"Every node and config a flow file can use, by palette group. The backticked type is what a node's `type` "
        f"holds; the link is the node's page (what it does, what each property means). Exact property names, types "
        f"and defaults are in the node catalog: {page_md_url(site, 'nodes-catalog.md')}. What all nodes share (pins, "
        f"buses, status): {page_md_url(site, 'nodes/index.md')}", "",
    ]
    pages: dict[str, str] = {}
    shared: dict[str, int] = {}
    catalog = read_catalog(docs)
    for _, entries in catalog:
        for e in entries:
            if e["page"]:
                shared[e["page"].split("#")[0]] = shared.get(e["page"].split("#")[0], 0) + 1
    for group, entries in catalog:
        out += [f"### {group}", ""]
        for e in entries:
            line = f"- `{e['type']}`"
            if e["page"]:
                path, _, anchor = e["page"].partition("#")
                if not anchor and shared.get(path, 0) > 1 and (docs / path).is_file():
                    if path not in pages:
                        pages[path] = (docs / path).read_text(encoding="utf-8")
                    anchor = section_anchor(pages[path], e["name"]).lstrip("#")
                line += f" [{e['name']}]({page_md_url(site, path)}{'#' + anchor if anchor else ''})"
            else:
                line += f" {e['name']}"
            line += f" ({e['kind']})" if e["kind"] else ""
            if e["description"]:
                line += f": {e['description']}"
            if e["fields"]:
                line += f" Fields: {e['fields']}."
            out.append(line)
        out.append("")
    out += [
        "### More nodes: ThingStudioExtras", "",
        "- [ThingStudioExtras](https://github.com/mkarliner/ThingStudioExtras) (plain text: "
        "https://raw.githubusercontent.com/mkarliner/ThingStudioExtras/main/README.md): optional custom node sets that "
        "don't ship with ThingStudio, installed as add-ons with Tools → Add-ons… in ThingStudio App, and worked examples "
        "for writing your own. The README lists the sets. ThingStudio Web has no add-ons or custom nodes.", "",
    ]
    return out


def approx_ktokens(text: str) -> int:
    """A rough token count in thousands, at four bytes a token, for the sizes llms.txt quotes."""
    return max(1, round(len(text.encode("utf-8")) / 4000))


def site_url_of(mkdocs_yml: Path) -> str:
    m = re.search(r"^site_url:\s*(\S+)", mkdocs_yml.read_text(encoding="utf-8"), re.M)
    url = m.group(1) if m else "/"
    return url if url.endswith("/") else url + "/"


def build(root: Path, out_dir: Path) -> list[str]:
    mkdocs_yml = root / "mkdocs.yml"
    docs = root / "docs" / "user-guide"
    site = site_url_of(mkdocs_yml)
    nav = read_nav(mkdocs_yml)
    missing = [p for _, pages in nav for _, p in pages if not (docs / p).is_file()]
    if missing:
        raise SystemExit("nav names pages that do not exist: " + ", ".join(missing))

    index = [
        "# Thingstudio", "", f"> {SUMMARY}", "",
        "## Start here to write a flow", "",
        f"- [Authoring guide and node catalog]({site}llms-authoring.txt): everything needed to write a flow file, "
        f"in one file of about {{authoring}}k tokens. Read this first.",
        f"- [Everything]({site}llms-full.txt): every page in one file, about {{full}}k tokens.", "",
    ]
    index += nodes_section(docs, site)
    # The rest of the nav, without the node pages (the Nodes section has them). Top-level pages are gathered under
    # one "Pages" heading, wherever they sit in the nav.
    top: list[str] = []
    rest: list[str] = []
    full = ["# Thingstudio documentation", "", f"> {SUMMARY}", ""]
    authoring = ["# Thingstudio: writing flows with an AI assistant", "", f"> {SUMMARY}", ""]
    out_dir.mkdir(parents=True, exist_ok=True)
    for section, pages in nav:
        if section and not all(p.startswith("nodes/") for _, p in pages):
            rest += [f"## {section}", ""]
        for title, path in pages:
            text = (docs / path).read_text(encoding="utf-8")
            note = first_sentence(text)
            absolute = absolute_links(text, path, site).rstrip()
            if not path.startswith("nodes/"):
                (rest if section else top).append(f"- [{title}]({page_md_url(site, path)})" + (f": {note}" if note else ""))
            full += ["", "---", "", f"Source: {page_url(site, path)}", "", absolute, ""]
            md = page_md_file(out_dir, path)
            md.parent.mkdir(parents=True, exist_ok=True)
            md.write_text(absolute + "\n", encoding="utf-8")
        if section and rest and rest[-1] != "":
            rest.append("")
    index += ["## Pages", ""] + top + [""] + rest
    for path in AUTHORING:
        text = absolute_links((docs / path).read_text(encoding="utf-8"), path, site).rstrip()
        authoring += ["", "---", "", f"Source: {page_url(site, path)}", "", text, ""]

    full_text = "\n".join(full).rstrip() + "\n"
    authoring_text = "\n".join(authoring).rstrip() + "\n"
    tokens = {"authoring": approx_ktokens(authoring_text), "full": approx_ktokens(full_text)}
    index_text = "\n".join(index).rstrip() + "\n"
    for key, value in tokens.items():
        index_text = index_text.replace("{" + key + "}", str(value), 1)
    (out_dir / "llms.txt").write_text(index_text, encoding="utf-8")
    (out_dir / "llms-full.txt").write_text(full_text, encoding="utf-8")
    (out_dir / "llms-authoring.txt").write_text(authoring_text, encoding="utf-8")
    write_redirects(docs, out_dir, site, read_excluded(root / "mkdocs.yml"))
    return [p for _, pages in nav for _, p in pages]


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--root", type=Path, default=ROOT, help="repo root (default: this repo)")
    ap.add_argument("--out", type=Path, default=None, help="output directory (default: <root>/site)")
    ap.add_argument("--check", action="store_true", help="only check that every page in the nav exists")
    args = ap.parse_args()
    out = args.out or (args.root / "site")
    if args.check:
        nav = read_nav(args.root / "mkdocs.yml")
        missing = [p for _, pages in nav for _, p in pages if not (args.root / "docs" / "user-guide" / p).is_file()]
        if missing:
            print("nav names pages that do not exist: " + ", ".join(missing), file=sys.stderr)
            return 1
        print(f"nav ok: {sum(len(p) for _, p in nav)} pages")
        return 0
    pages = build(args.root, out)
    print(f"wrote llms.txt, llms-full.txt, llms-authoring.txt, each page's index.md and the node redirects to {out} "
          f"({len(pages)} pages)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
