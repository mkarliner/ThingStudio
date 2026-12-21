# SPDX-License-Identifier: Apache-2.0
"""Tests for tools/build_llms_txt.py. Standard library only.

    python3 tools/test_build_llms_txt.py
"""

import re
import tempfile
import unittest
from pathlib import Path

import build_llms_txt as b

SITE = "https://docs.thingstudio.net/"


class Catalog(unittest.TestCase):
    def test_section_anchor(self):
        page = "# GUI\n\n## gui readout\n\n## Buttons\n\n## Modals in the flow file\n"
        self.assertEqual(b.section_anchor(page, "readout"), "#gui-readout")
        self.assertEqual(b.section_anchor(page, "button"), "#buttons")
        self.assertEqual(b.section_anchor(page, "modal"), "#modals-in-the-flow-file")
        self.assertEqual(b.section_anchor(page, "navigator"), "")


class AbsoluteLinks(unittest.TestCase):
    def fix(self, text, page="nodes/index.md"):
        return b.absolute_links(text, page, SITE)

    def test_sibling_page(self):
        self.assertEqual(self.fix("[ble advertise](ble-advertise.md)"),
                         "[ble advertise](https://docs.thingstudio.net/nodes/ble-advertise/)")

    def test_parent_and_anchor(self):
        self.assertEqual(self.fix("[x](../faq.md#where)"), "[x](https://docs.thingstudio.net/faq/#where)")

    def test_from_root_page(self):
        self.assertEqual(self.fix("[x](nodes/gpio-out.md)", "nodes-catalog.md"),
                         "[x](https://docs.thingstudio.net/nodes/gpio-out/)")

    def test_index_page(self):
        self.assertEqual(self.fix("[x](index.md)", "faq.md"), "[x](https://docs.thingstudio.net/)")

    def test_image(self):
        self.assertEqual(self.fix("![a](img/pins.png)"), "![a](https://docs.thingstudio.net/nodes/img/pins.png)")

    def test_left_alone(self):
        for t in ("[a](https://example.com/x.md)", "[a](#wiring)", "[a](mailto:x@y.z)", "[a](/abs/)"):
            self.assertEqual(self.fix(t), t)

    def test_code_block_untouched(self):
        t = "```\n[a](b.md)\n```"
        self.assertEqual(self.fix(t), t)


class MarkdownCopies(unittest.TestCase):
    def test_md_url(self):
        self.assertEqual(b.page_md_url(SITE, "nodes/ble-advertise.md"), SITE + "nodes/ble-advertise/index.md")
        self.assertEqual(b.page_md_url(SITE, "index.md"), SITE + "index.md")
        self.assertEqual(b.page_md_url(SITE, "nodes/index.md"), SITE + "nodes/index.md")

    def test_md_file(self):
        out = Path("/s")
        self.assertEqual(b.page_md_file(out, "faq.md"), out / "faq" / "index.md")
        self.assertEqual(b.page_md_file(out, "index.md"), out / "index.md")
        self.assertEqual(b.page_md_file(out, "nodes/index.md"), out / "nodes" / "index.md")


class BuiltFile(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory()
        cls.out = Path(cls.tmp.name)
        b.build(b.ROOT, cls.out)

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def read(self, name):
        return (self.out / name).read_text(encoding="utf-8")

    def test_no_relative_links_in_real_docs(self):
        for name in ("llms-full.txt", "llms-authoring.txt"):
            bad = sorted({m for m in re.findall(r"\]\(([^)\s]+)", self.read(name))
                          if not re.match(r"^(https?:|mailto:|#)", m)})
            self.assertEqual(bad, [], f"relative links left in {name}")

    def test_llms_txt_links_md_files_that_exist(self):
        text = self.read("llms.txt")
        links = re.findall(r"\]\(([^)\s]+)\)", text) + re.findall(r"(https://docs\.thingstudio\.net/\S+\.md)\b", text)
        pages = [u.split("#")[0] for u in links if u.startswith(SITE) and not u.endswith(".txt")]
        self.assertTrue(pages)
        for url in pages:
            self.assertTrue(url.startswith(SITE) and url.endswith(".md"), url)
            self.assertTrue((self.out / url[len(SITE):]).is_file(), f"{url} is not in the build")
        for url in links:
            if url.endswith(".txt"):
                self.assertTrue((self.out / url[len(SITE):]).is_file(), f"{url} is not in the build")

    def test_authoring_file_first_and_small(self):
        index = self.read("llms.txt")
        first = re.search(r"\]\(([^)\s]+)\)", index).group(1)
        self.assertEqual(first, SITE + "llms-authoring.txt")
        size = (self.out / "llms-authoring.txt").stat().st_size
        self.assertLess(size, 100_000, f"llms-authoring.txt is {size} bytes")
        text = self.read("llms-authoring.txt")
        self.assertIn("Source: " + SITE + "ai-authoring/", text)
        self.assertIn("Source: " + SITE + "nodes-catalog/", text)

    def test_nodes_section_has_every_catalog_type(self):
        text = self.read("llms.txt")
        nodes = text.split("## Nodes", 1)[1].split("\n## ", 1)[0]
        catalog = (b.ROOT / "docs" / "user-guide" / "nodes-catalog.md").read_text(encoding="utf-8")
        types = re.findall(r"^Type: `([^`]+)`", catalog, re.M)
        self.assertGreater(len(types), 50)
        for t in types:
            full = t if "/" in t else "thingstudio/" + t
            self.assertIn(f"- `{full}`", nodes, full)
        self.assertIn("[ThingStudioExtras](https://github.com/mkarliner/ThingStudioExtras)", nodes)
        self.assertIn("- `thingstudio/bme280` [bme280](" + SITE + "nodes/bme280/index.md) (source): ", nodes)
        self.assertIn("- `thingstudio/gui_readout` [readout](" + SITE + "nodes/gui/index.md#gui-readout) (sink): ", nodes)
        for line in nodes.splitlines():
            if line.startswith("- `"):
                self.assertRegex(line, r"\): \S", f"no one-liner: {line}")

    def test_pages_listed_once_and_node_pages_only_in_nodes(self):
        text = self.read("llms.txt")
        self.assertEqual(text.count("\n## Pages\n"), 1)
        rest = text.split("\n## Pages\n", 1)[1]
        self.assertNotIn(SITE + "nodes/", rest)
        self.assertNotIn("## Node reference", text)
        self.assertLess(text.index("## Nodes"), text.index("## Pages"))

    def test_md_copy_has_absolute_links(self):
        text = self.read("nodes/index.md")
        self.assertIn("](https://docs.thingstudio.net/nodes/ble-advertise/)", text)

    def test_redirects_for_node_pages(self):
        stub = self.read("ble-advertise/index.html")
        target = SITE + "nodes/ble-advertise/"
        self.assertIn(f'rel="canonical" href="{target}"', stub)
        self.assertIn('http-equiv="refresh" content="1; url=../nodes/ble-advertise/"', stub)
        self.assertIn('<a href="../nodes/ble-advertise/">', stub)
        self.assertIn('name="robots" content="noindex"', stub)
        self.assertFalse((self.out / "index" / "index.html").exists(), "nodes/index.md got a redirect")
        self.assertNotIn("ble-advertise/index.html", self.read("llms.txt"))


class Redirects(unittest.TestCase):
    def test_real_page_is_not_overwritten(self):
        with tempfile.TemporaryDirectory() as d:
            docs = Path(d) / "docs"
            (docs / "nodes").mkdir(parents=True)
            for name in ("timer", "faq", "index"):
                (docs / "nodes" / f"{name}.md").write_text("# x\n", encoding="utf-8")
            (docs / "faq.md").write_text("# faq\n", encoding="utf-8")
            out = Path(d) / "site"
            (out / "timer").mkdir(parents=True)
            (out / "timer" / "index.html").write_text("real", encoding="utf-8")
            self.assertEqual(b.write_redirects(docs, out, SITE), [])
            self.assertEqual((out / "timer" / "index.html").read_text(encoding="utf-8"), "real")
            self.assertFalse((out / "faq" / "index.html").exists())

    def test_a_page_left_out_of_the_site_gets_no_redirect(self):
        with tempfile.TemporaryDirectory() as tmp:
            docs, out = Path(tmp) / "docs", Path(tmp) / "site"
            (docs / "nodes").mkdir(parents=True)
            for name in ("timer", "lora"):
                (docs / "nodes" / f"{name}.md").write_text("# x\n", encoding="utf-8")
            mkdocs = Path(tmp) / "mkdocs.yml"
            mkdocs.write_text("docs_dir: docs\nexclude_docs: |\n  nodes/lora.md\nnav:\n", encoding="utf-8")
            self.assertEqual(b.write_redirects(docs, out, SITE, b.read_excluded(mkdocs)), ["timer"])


if __name__ == "__main__":
    unittest.main()
