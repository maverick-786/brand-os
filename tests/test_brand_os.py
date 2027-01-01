"""Verification tests for Brand OS master orchestrator."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import brand_os  # noqa: E402


class TestBrandOS(unittest.TestCase):
    def test_templates_are_valid(self) -> None:
        ctx = json.loads((ROOT / "templates/brand-context.template.json").read_text(encoding="utf-8"))
        self.assertIn("google_business_profile", ctx["channels"])
        self.assertIn("whatsapp_business", ctx["channels"])

        n8n = json.loads((ROOT / "templates/n8n-content-ops-starter.json").read_text(encoding="utf-8"))
        self.assertGreaterEqual(len(n8n["nodes"]), 5)

        csv_text = (ROOT / "templates/content-calendar.csv").read_text(encoding="utf-8")
        self.assertIn("Google Business Profile", csv_text)
        self.assertIn("WhatsApp Business", csv_text)

    def test_init_run_and_dashboard_cli(self) -> None:
        slug = "unit-test-brand"
        test_dir = ROOT / "brands" / slug
        if test_dir.exists():
            shutil.rmtree(test_dir)
        try:
            p1 = subprocess.run(
                [sys.executable, str(ROOT / "scripts/brand_os.py"), "init", "--brand", "Unit Test Brand", "--niche", "D2C", "--region", "India"],
                capture_output=True, text=True, check=False,
            )
            self.assertEqual(p1.returncode, 0, p1.stderr)
            self.assertTrue((test_dir / "brand-context.json").exists())
            self.assertTrue((test_dir / "05-distribution/content-calendar.csv").exists())
            self.assertTrue((test_dir / "05-distribution/n8n-content-ops.json").exists())

            for wf in brand_os.WORKFLOWS:
                p2 = subprocess.run(
                    [sys.executable, str(ROOT / "scripts/brand_os.py"), "run", "--brand", slug, "--workflow", wf],
                    capture_output=True, text=True, check=False,
                )
                self.assertEqual(p2.returncode, 0, p2.stderr)
                self.assertTrue((test_dir / "runs" / f"{wf}-runbook.md").exists())

            p3 = subprocess.run(
                [sys.executable, str(ROOT / "scripts/brand_os.py"), "dashboard"],
                capture_output=True, text=True, check=False,
            )
            self.assertEqual(p3.returncode, 0, p3.stderr)
            self.assertIn("TOTALS:", p3.stdout)
        finally:
            if test_dir.exists():
                shutil.rmtree(test_dir)

    def test_brand_bridge_and_reel_factory_templates(self) -> None:
        import brand_bridge  # noqa: E402

        rules = json.loads((ROOT / "templates/platform-rules.json").read_text(encoding="utf-8"))
        self.assertEqual(rules["fps"], 30)
        self.assertEqual(rules["platforms"]["meta"]["max_hashtags"], 5)
        self.assertEqual(rules["platforms"]["linkedin"]["reel"]["height"], 1350)

        catalog = json.loads((ROOT / "templates/reel-styles-catalog.json").read_text(encoding="utf-8"))
        self.assertEqual(len(catalog["animation_styles"]), 18)
        self.assertGreaterEqual(len(catalog["reel_templates"]), 4)

        for slug in ("nia-hyderabad", "the-weekender-edit", "tya-club", "hermes-cakes-and-more"):
            ctx = json.loads((ROOT / "templates/brands" / f"{slug}.brand-context.json").read_text(encoding="utf-8"))
            self.assertEqual(ctx["slug"], slug)
            yaml_text = brand_bridge.dump_brand_yaml(ctx)
            roundtrip = brand_bridge.parse_brand_yaml(yaml_text)
            self.assertEqual(roundtrip["slug"], slug)
            self.assertEqual(roundtrip["reel_factory"]["fps"], 30)

        # Platform word checks
        cta = "Visit as our guest: www.hyderabad.networkinaction.info"
        self.assertEqual(brand_bridge.check_words("meta", f"Great morning.\n{cta}\n#a #b #c #d #e", cta=cta), [])
        bad_meta = brand_bridge.check_words("meta", "#1 #2 #3 #4 #5 #6", cta=cta)
        self.assertTrue(any("hashtags" in e for e in bad_meta))
        self.assertTrue(any("missing required CTA" in e for e in bad_meta))
        bad_li = brand_bridge.check_words("linkedin", "Check link in bio now!", never_say=["chapter"])
        self.assertTrue(any("link in bio" in e for e in bad_li))


if __name__ == "__main__":
    unittest.main()
