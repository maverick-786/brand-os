# Brand OS — Master Orchestrator (11-Pipeline Suite)

The single entry point for running **Brand Management, Content Creation, Social Media Management, SEO/Google Business Profile, Digital Ads, and n8n Automation** end-to-end across all 11 `maverick-786/*-pipeline` repositories.

## What It Solves
1. **Single Source of Truth (`brand-context.json`):** Define brand DNA, voice, banned AI clichés, colors, personas, offers, WhatsApp Business, and Google Business Profile once — shared across every pipeline.
2. **Cross-Pipeline Handoff Folders:** Standardized `01-research/` → `02-brand/` → `03-copy/` → `04-assets/` → `05-distribution/` → `06-ads/` → `07-gbp/` structure.
3. **Ready-to-Import Ops Templates:** Includes `templates/content-calendar.csv` (Airtable/Sheets/Notion) and `templates/n8n-content-ops-starter.json` (importable n8n workflow).
4. **Live Portfolio Dashboard:** Check stages, cached skills, `skills.lock.json` integrity, and GitHub Actions CI across all 11 repos in one command.

## Quickstart

```bash
# 1. Initialize a new brand workspace
python3 scripts/brand_os.py init --brand "Kora Brew Coffee" --niche "Specialty Coffee Cafe" --region "Bengaluru, India"

# 2. Generate a chained multi-pipeline runbook
python3 scripts/brand_os.py run --brand kora-brew-coffee --workflow launch
# Supported workflows: launch | weekly-content | paid-ads | local-gbp

# 3. Inspect portfolio health across all 11 sibling pipeline repos
python3 scripts/brand_os.py dashboard
```
