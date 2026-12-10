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


class BuiltFile(unittest.TestCase):
    def test_no_relative_links_in_real_docs(self):
        with tempfile.TemporaryDirectory() as d:
            b.build(b.ROOT, Path(d))
            full = (Path(d) / "llms-full.txt").read_text(encoding="utf-8")
        bad = sorted({m for m in re.findall(r"\]\(([^)\s]+)", full)
                      if not re.match(r"^(https?:|mailto:|#)", m)})
        self.assertEqual(bad, [], "relative links left in llms-full.txt")


if __name__ == "__main__":
    unittest.main()
