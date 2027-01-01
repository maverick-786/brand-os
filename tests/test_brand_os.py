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


if __name__ == "__main__":
    unittest.main()
