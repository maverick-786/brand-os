#!/usr/bin/env python3
"""Brand OS — Master Orchestrator across all 11 Brand, Content, Social & Ads pipelines.

Zero-dependency Python 3 CLI for:
  - init:      Initialize a new brand workspace with shared brand-context.json,
               handoff folders, Airtable/Sheets content-calendar.csv, and starter n8n JSON.
  - run:       Chain the relevant pipelines for a target workflow (launch, weekly-content,
               paid-ads, local-gbp) using the brand's single-source-of-truth context.
  - dashboard: Inspect portfolio health, cached skills, lockfiles, and CI status across
               all 11 sibling pipeline repositories.
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
WORKSPACE_PARENT = ROOT.parent
TEMPLATES_DIR = ROOT / "templates"
BRANDS_DIR = ROOT / "brands"

PIPELINE_REPOS: list[str] = [
    "research-pipeline",
    "marketing-pipeline",
    "writing-pipeline",
    "website-design-pipeline",
    "graphics-pipeline",
    "video-pipeline",
    "animation-pipeline",
    "social-media-pipeline",
    "seo-pipeline",
    "ads-pipeline",
    "n8n-pipeline",
]

HANDOFF_DIRS: list[str] = [
    "01-research",
    "02-brand",
    "03-copy",
    "04-assets",
    "05-distribution",
    "06-ads",
    "07-gbp",
    "runs",
]

WORKFLOWS: dict[str, dict[str, Any]] = {
    "launch": {
        "label": "0-to-1 Full Brand Launch (Setup -> Creative -> Social -> GBP -> Ads -> n8n)",
        "chain": [
            ("research-pipeline", "competitor-intel", "01-research/competitor-dossier.md"),
            ("marketing-pipeline", "brand-setup", "02-brand/positioning-and-offer.md"),
            ("writing-pipeline", "brand-voice", "03-copy/voice-and-launch-copy.md"),
            ("website-design-pipeline", "landing", "04-assets/website-brief.md"),
            ("graphics-pipeline", "brand-kit", "04-assets/brand-kit-spec.md"),
            ("video-pipeline", "shorts", "04-assets/launch-reel-plan.md"),
            ("animation-pipeline", "web-ui", "04-assets/motion-spec.md"),
            ("social-media-pipeline", "multi-platform", "05-distribution/launch-calendar.md"),
            ("seo-pipeline", "local-gbp", "07-gbp/gbp-and-seo-plan.md"),
            ("ads-pipeline", "paid-social", "06-ads/launch-ad-angles.md"),
            ("n8n-pipeline", "content-ops", "05-distribution/n8n-ops-checklist.md"),
        ],
    },
    "weekly-content": {
        "label": "Weekly Organic Content Sprint (Research -> Copy -> Graphics/Video -> Social -> n8n)",
        "chain": [
            ("research-pipeline", "audience-trends", "01-research/weekly-outliers.md"),
            ("writing-pipeline", "social-copy", "03-copy/weekly-posts-humanized.md"),
            ("graphics-pipeline", "social-carousels", "04-assets/weekly-carousels.md"),
            ("video-pipeline", "shorts", "04-assets/weekly-reels.md"),
            ("social-media-pipeline", "multi-platform", "05-distribution/weekly-schedule.md"),
            ("seo-pipeline", "youtube-social-seo", "05-distribution/hashtags-and-search.md"),
            ("n8n-pipeline", "content-ops", "05-distribution/auto-publish-check.md"),
        ],
    },
    "paid-ads": {
        "label": "Paid Social & UGC 15s Ad Sprint (Intel -> Copy -> Video/Graphics -> Policy/ROAS)",
        "chain": [
            ("research-pipeline", "competitor-intel", "01-research/ad-library-teardown.md"),
            ("writing-pipeline", "scripts-hooks", "03-copy/ad-hooks-and-scripts.md"),
            ("graphics-pipeline", "ai-product-shots", "04-assets/static-ad-variants.md"),
            ("video-pipeline", "shorts", "04-assets/ugc-15s-edits.md"),
            ("ads-pipeline", "ugc-video-ads", "06-ads/campaign-and-policy-qa.md"),
            ("n8n-pipeline", "social-reporting", "06-ads/roas-reporting-loop.md"),
        ],
    },
    "local-gbp": {
        "label": "Local Business & Google Business Profile Growth (GBP -> Reviews -> Local Content)",
        "chain": [
            ("seo-pipeline", "local-gbp", "07-gbp/gbp-audit-and-setup.md"),
            ("graphics-pipeline", "social-carousels", "04-assets/gbp-photos-and-offers.md"),
            ("writing-pipeline", "social-copy", "07-gbp/weekly-posts-and-review-replies.md"),
            ("social-media-pipeline", "instagram", "05-distribution/local-social-crosspost.md"),
            ("n8n-pipeline", "social-reporting", "07-gbp/monthly-gbp-report.md"),
        ],
    },
}


def slugify(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "brand"


def cmd_init(args: argparse.Namespace) -> int:
    slug = slugify(args.brand)
    brand_dir = BRANDS_DIR / slug
    brand_dir.mkdir(parents=True, exist_ok=True)
    for sub in HANDOFF_DIRS:
        (brand_dir / sub).mkdir(exist_ok=True)

    tmpl = (TEMPLATES_DIR / "brand-context.template.json").read_text(encoding="utf-8")
    ctx_text = (
        tmpl.replace("{{BRAND_NAME}}", args.brand)
        .replace("{{SLUG}}", slug)
        .replace("{{NICHE}}", args.niche)
        .replace("{{REGION}}", args.region)
    )
    ctx_path = brand_dir / "brand-context.json"
    ctx_path.write_text(ctx_text, encoding="utf-8")

    cal_dest = brand_dir / "05-distribution" / "content-calendar.csv"
    if not cal_dest.exists():
        shutil.copy2(TEMPLATES_DIR / "content-calendar.csv", cal_dest)

    n8n_dest = brand_dir / "05-distribution" / "n8n-content-ops.json"
    if not n8n_dest.exists():
        shutil.copy2(TEMPLATES_DIR / "n8n-content-ops-starter.json", n8n_dest)

    print(f"Initialized Brand OS workspace: {brand_dir}")
    print(f"  - Shared context:   {ctx_path.relative_to(ROOT)}")
    print(f"  - Content calendar: {cal_dest.relative_to(ROOT)}")
    print(f"  - n8n starter flow: {n8n_dest.relative_to(ROOT)}")
    print(f"  - Handoff folders:  {', '.join(HANDOFF_DIRS)}")
    return 0


def cmd_run(args: argparse.Namespace) -> int:
    brand_dir = BRANDS_DIR / args.brand
    ctx_path = brand_dir / "brand-context.json"
    if not ctx_path.exists():
        print(f"Error: brand '{args.brand}' not found at {ctx_path}. Run `init` first.", file=sys.stderr)
        return 1

    ctx = json.loads(ctx_path.read_text(encoding="utf-8"))
    wf = WORKFLOWS[args.workflow]
    lines: list[str] = [
        f"# Brand OS Runbook — {ctx['brand_name']} (`{args.workflow}`)",
        "",
        f"- **Workflow:** {wf['label']}",
        f"- **Niche / Region:** {ctx['niche']} · {ctx['region']}",
        f"- **Brand Context:** `brands/{args.brand}/brand-context.json`",
        f"- **Voice Tone:** {', '.join(ctx['identity']['brand_voice']['tone'])}",
        f"- **Banned AI Cliches:** {', '.join(ctx['identity']['brand_voice']['banned_ai_cliches'])}",
        f"- **North Star KPI:** {ctx['kpis']['north_star_metric']}",
        "",
        "## Chained Pipeline Execution Sequence",
        "",
    ]

    for idx, (repo_name, track, handoff_file) in enumerate(wf["chain"], 1):
        repo_path = WORKSPACE_PARENT / repo_name
        present = repo_path.exists()
        status = "READY" if present else "CLONE_NEEDED"
        lines.append(f"### Step {idx}: `{repo_name}` (`--type {track}`) [{status}]")
        lines.append(f"- **Handoff Output:** `brands/{args.brand}/{handoff_file}`")
        lines.append(
            f"- **CLI Command:** `python3 ../{repo_name}/scripts/pipeline.py plan --project \"{ctx['brand_name']}\" --type {track}`"
        )
        lines.append(f"- **Antigravity Skill:** `{repo_name}`")
        if present and (repo_path / "pipeline.json").exists():
            manifest = json.loads((repo_path / "pipeline.json").read_text(encoding="utf-8"))
            gates = [g for st in manifest["stages"] for g in st["exit_gate"]][:3]
            lines.append("- **Key Exit Gates:**")
            for g in gates:
                lines.append(f"  - [ ] {g}")
        lines.append("")

    out_path = brand_dir / "runs" / f"{args.workflow}-runbook.md"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated chained runbook: {out_path.relative_to(ROOT)} ({len(wf['chain'])} pipelines chained)")
    return 0


def cmd_dashboard(_args: argparse.Namespace) -> int:
    print("Brand OS — 11-Pipeline Portfolio Health Dashboard")
    print("=" * 92)
    print(f"{'Pipeline':26s} | {'Stages':6s} | {'Paths':5s} | {'Cached':6s} | {'Lockfile':8s} | {'CI':4s}")
    print("-" * 92)
    totals = {"stages": 0, "paths": 0, "cached": 0, "locked": 0, "ci": 0}
    for name in PIPELINE_REPOS:
        d = WORKSPACE_PARENT / name
        if not (d / "pipeline.json").exists():
            print(f"{name:26s} | MISSING")
            continue
        data = json.loads((d / "pipeline.json").read_text(encoding="utf-8"))
        stages = len(data["stages"])
        paths = sum(len(sk["skill_paths"]) for st in data["stages"] for sk in st["skills"])
        cached = len(list((d / ".skills-cache").rglob("*.md"))) if (d / ".skills-cache").exists() else 0
        locked = (d / "skills.lock.json").exists()
        ci = (d / ".github/workflows/ci.yml").exists()
        totals["stages"] += stages
        totals["paths"] += paths
        totals["cached"] += cached
        totals["locked"] += int(locked)
        totals["ci"] += int(ci)
        print(
            f"{name:26s} | {stages:6d} | {paths:5d} | {cached:6d} | "
            f"{'YES' if locked else 'NO':8s} | {'YES' if ci else 'NO':4s}"
        )
    print("-" * 92)
    print(
        f"TOTALS: {len(PIPELINE_REPOS)} pipelines | stages={totals['stages']} | "
        f"paths={totals['paths']} | cached={totals['cached']} | "
        f"lockfiles={totals['locked']}/{len(PIPELINE_REPOS)} | CI={totals['ci']}/{len(PIPELINE_REPOS)}"
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Brand OS Master Orchestrator CLI")
    sub = parser.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init", help="Initialize a new brand workspace with shared context & templates")
    p_init.add_argument("--brand", required=True, help="Brand name")
    p_init.add_argument("--niche", required=True, help="Industry / niche")
    p_init.add_argument("--region", default="India", help="Primary market / region (default: India)")

    p_run = sub.add_parser("run", help="Generate a chained cross-pipeline execution runbook for a brand")
    p_run.add_argument("--brand", required=True, help="Brand slug (directory name under brands/)")
    p_run.add_argument("--workflow", choices=sorted(WORKFLOWS.keys()), default="launch")

    sub.add_parser("dashboard", help="Show live health across all 11 sibling pipeline repos")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    return {"init": cmd_init, "run": cmd_run, "dashboard": cmd_dashboard}[args.command](args)


if __name__ == "__main__":
    raise SystemExit(main())
