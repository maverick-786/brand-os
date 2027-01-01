#!/usr/bin/env python3
"""Two-way schema bridge between Brand OS (brand-context.json) and Reel Factory (brand.yaml).

Also enforces Reel Factory's exact Meta/LinkedIn platform word limits upstream so Brand OS
generates compliant captions before handing off to Reel Factory for rendering.
"""
from __future__ import annotations

import argparse
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
RULES_PATH = ROOT / "templates" / "platform-rules.json"
HASHTAG_RE = re.compile(r"(?<!\w)#\w+")


def _yaml_scalar(value: object) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    s = str(value)
    if not s or any(ch in s for ch in ":{}[],#&*!|>%'\"@`") or s.startswith((" ", "\t")) or s.endswith((" ", "\t")):
        return "'" + s.replace("'", "''") + "'"
    return s


def dump_brand_yaml(ctx: dict) -> str:
    """Serialize a Brand OS brand-context.json dict to Reel Factory brand.yaml."""
    identity = ctx.get("identity") or {}
    voice = identity.get("brand_voice") or {}
    visual = identity.get("visual_tokens") or {}
    rf = ctx.get("reel_factory") or {}

    palette = visual.get("palette") or [
        visual.get("primary_hex", "#1C1917"),
        visual.get("secondary_hex", "#FAF8F5"),
        visual.get("accent_hex", "#C2410C"),
    ]
    fonts = visual.get("fonts") or []
    taglines = identity.get("taglines") or ([identity["one_liner"]] if identity.get("one_liner") else [])
    never = list(dict.fromkeys((voice.get("never_say") or []) + (voice.get("banned_ai_cliches") or [])))
    caption_rules = list(voice.get("caption_rules") or [])
    if voice.get("cta") and not any(voice["cta"] in r for r in caption_rules):
        caption_rules.append(f"CTA (once, last line before hashtags): {voice['cta']}")

    fps_raw = rf.get("fps", 30)
    try:
        fps_val = int(fps_raw)
    except (TypeError, ValueError):
        fps_val = 30
    lines = [
        f"slug: {_yaml_scalar(ctx.get('slug', 'my-brand'))}",
        f"name: {_yaml_scalar(ctx.get('brand_name', 'Untitled Brand'))}",
        f"category: {_yaml_scalar(ctx.get('niche', ''))}",
        f"logo_sha256: {_yaml_scalar(visual.get('logo_sha256', ''))}",
        f"fps: {fps_val}",
        "colours:",
    ]
    for c in palette:
        lines.append(f"- {_yaml_scalar(c)}")

    if fonts:
        lines.append("fonts:")
        for f in fonts:
            lines.append(f"- {_yaml_scalar(f)}")
    else:
        lines.append("fonts: []")

    logo = visual.get("logo") or {"corner": "top-left", "max_width_pct": 18.0, "margin_pct": 4.0, "show": "all", "shadow": True}
    lines.append("logo:")
    for k, v in logo.items():
        lines.append(f"  {k}: {_yaml_scalar(v)}")

    text_cfg = rf.get("text") or {"max_chars_per_line": 28, "safe_margin_pct": 8.0}
    lines.append("text:")
    for k, v in text_cfg.items():
        lines.append(f"  {k}: {_yaml_scalar(v)}")

    if never:
        lines.append("never:")
        for n in never:
            lines.append(f"- {_yaml_scalar(n)}")
    else:
        lines.append("never: []")

    if taglines:
        lines.append("taglines:")
        for t in taglines:
            lines.append(f"- {_yaml_scalar(t)}")
    else:
        lines.append("taglines: []")

    if caption_rules:
        lines.append("caption_rules:")
        for r in caption_rules:
            lines.append(f"- {_yaml_scalar(r)}")
    else:
        lines.append("caption_rules: []")

    return "\n".join(lines) + "\n"


def parse_brand_yaml(text: str) -> dict:
    """Minimal stdlib parser for Reel Factory brand.yaml -> Brand OS brand-context.json."""
    data: dict = {}
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i]
        if not line.strip() or line.lstrip().startswith("#") or line.startswith(" ") or ":" not in line:
            i += 1
            continue
        key, rest = line.split(":", 1)
        key, rest = key.strip(), rest.strip()
        if rest in ("[]", "{}"):
            data[key] = [] if rest == "[]" else {}
            i += 1
        elif rest:
            if len(rest) >= 2 and rest[0] == rest[-1] and rest[0] in ("'", '"'):
                rest = rest[1:-1].replace("''", "'")
            elif rest.isdigit():
                rest = int(rest)  # type: ignore[assignment]
            elif rest in ("true", "false"):
                rest = rest == "true"  # type: ignore[assignment]
            data[key] = rest
            i += 1
        else:
            block = []
            j = i + 1
            while j < len(lines) and (not lines[j].strip() or lines[j].startswith((" ", "-"))):
                block.append(lines[j])
                j += 1
            if any(b.startswith("- ") for b in block):
                items = []
                for b in block:
                    if b.startswith("- "):
                        v = b[2:].strip()
                        if len(v) >= 2 and v[0] == v[-1] and v[0] in ("'", '"'):
                            v = v[1:-1].replace("''", "'")
                        items.append(v)
                data[key] = items
            else:
                sub = {}
                for b in block:
                    if ":" in b and b.startswith("  ") and not b.startswith("    "):
                        sk, sv = b.strip().split(":", 1)
                        sv = sv.strip().strip("'\"")
                        if sv in ("true", "false"):
                            sub[sk.strip()] = sv == "true"
                        else:
                            try:
                                sub[sk.strip()] = float(sv) if "." in sv else int(sv)
                            except ValueError:
                                sub[sk.strip()] = sv
                data[key] = sub
            i = j

    colours = [c for c in (data.get("colours") or []) if isinstance(c, str) and c.startswith("#")] or ["#1C1917", "#FAF8F5", "#C2410C"]
    taglines = data.get("taglines") or []
    return {
        "schema_version": "1.0.0",
        "brand_name": data.get("name", data.get("slug", "Untitled Brand")),
        "slug": data.get("slug", "my-brand"),
        "niche": data.get("category") or "Brand / Community",
        "region": "India",
        "primary_language": "en",
        "identity": {
            "one_liner": taglines[0] if taglines else "",
            "taglines": taglines,
            "brand_voice": {
                "never_say": data.get("never") or [],
                "caption_rules": data.get("caption_rules") or [],
            },
            "visual_tokens": {
                "primary_hex": colours[0],
                "secondary_hex": colours[1] if len(colours) > 1 else "#FAF8F5",
                "accent_hex": colours[2] if len(colours) > 2 else colours[0],
                "palette": colours,
                "fonts": data.get("fonts") or [],
                "logo": data.get("logo") if isinstance(data.get("logo"), dict) else {},
                "logo_sha256": data.get("logo_sha256", ""),
            },
        },
        "reel_factory": {
            "fps": data.get("fps", 30),
            "default_platform": "both",
            "text": data.get("text") if isinstance(data.get("text"), dict) else {"max_chars_per_line": 28, "safe_margin_pct": 8.0},
        },
    }


def build_voice_md(ctx: dict) -> str:
    voice = (ctx.get("identity") or {}).get("brand_voice") or {}
    lines = [
        f"# {ctx.get('brand_name', 'Brand')} — Voice Guide",
        "",
        f"- **Positioning:** {(ctx.get('identity') or {}).get('one_liner', '')}",
        f"- **Tone:** {', '.join(voice.get('tone') or []) or 'direct, warm'}",
        f"- **Reading level:** {voice.get('reading_level', 'conversational, active voice')}",
    ]
    if voice.get("cta"):
        lines.append(f"- **CTA (once, last line before hashtags):** {voice['cta']}")
    if voice.get("never_say"):
        lines += ["", "## Never Say", *[f"- {x}" for x in voice["never_say"]]]
    if voice.get("banned_ai_cliches"):
        lines += ["", "## Banned AI Cliches", *[f"- {x}" for x in voice["banned_ai_cliches"]]]
    if voice.get("caption_rules"):
        lines += ["", "## Caption Rules", *[f"- {x}" for x in voice["caption_rules"]]]
    return "\n".join(lines) + "\n"


def check_words(platform: str, text: str, cta: str = "", never_say: list[str] | None = None) -> list[str]:
    """Validate caption copy against Reel Factory's shared platform-rules.json."""
    rules = json.loads(RULES_PATH.read_text())["platforms"]
    if platform not in rules:
        return [f"Unknown platform: {platform}"]
    cfg = rules[platform]
    issues: list[str] = []
    if len(text) > cfg["max_chars"]:
        issues.append(f"{cfg['label']}: {len(text):,} chars exceeds limit of {cfg['max_chars']:,}")
    if cfg.get("max_hashtags") is not None:
        n_tags = len(HASHTAG_RE.findall(text))
        if n_tags > cfg["max_hashtags"]:
            issues.append(f"{cfg['label']}: {n_tags} hashtags exceeds limit of {cfg['max_hashtags']}")
    for phrase in cfg.get("forbidden_phrases") or []:
        if re.search(rf"\b{re.escape(phrase)}\b", text, re.I):
            issues.append(f'{cfg["label"]}: remove forbidden phrase "{phrase}"')
    if cta:
        count = text.count(cta)
        if count == 0:
            issues.append(f'{cfg["label"]}: missing required CTA "{cta}"')
        elif count > 1:
            issues.append(f'{cfg["label"]}: CTA appears {count} times (must appear once)')
    for term in never_say or []:
        if term and re.search(rf"\b{re.escape(term)}\b", text, re.I):
            issues.append(f'{cfg["label"]}: contains disallowed term "{term}"')
    return issues


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Brand OS <-> Reel Factory schema bridge")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_to = sub.add_parser("to-rf", help="Convert brand-context.json -> brand.yaml + ai/voice.md")
    p_to.add_argument("--in", dest="inp", required=True)
    p_to.add_argument("--out", required=True, help="Target Reel Factory brand directory")

    p_from = sub.add_parser("from-rf", help="Convert Reel Factory brand.yaml -> brand-context.json")
    p_from.add_argument("--in", dest="inp", required=True)
    p_from.add_argument("--out", required=True)

    p_chk = sub.add_parser("check-words", help="Validate copy against Meta/LinkedIn rules")
    p_chk.add_argument("--platform", choices=["meta", "linkedin"], required=True)
    p_chk.add_argument("--file", required=True)
    p_chk.add_argument("--cta", default="")

    args = parser.parse_args(argv)
    if args.cmd == "to-rf":
        ctx = json.loads(pathlib.Path(args.inp).read_text())
        out_dir = pathlib.Path(args.out)
        (out_dir / "ai").mkdir(parents=True, exist_ok=True)
        (out_dir / "brand.yaml").write_text(dump_brand_yaml(ctx))
        (out_dir / "ai" / "voice.md").write_text(build_voice_md(ctx))
        print(f"Wrote {out_dir / 'brand.yaml'} and {out_dir / 'ai' / 'voice.md'}")
        return 0
    if args.cmd == "from-rf":
        ctx = parse_brand_yaml(pathlib.Path(args.inp).read_text())
        out_path = pathlib.Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(ctx, indent=2) + "\n")
        print(f"Wrote {out_path}")
        return 0
    if args.cmd == "check-words":
        text = pathlib.Path(args.file).read_text()
        issues = check_words(args.platform, text, cta=args.cta)
        if issues:
            for item in issues:
                print(f"FAIL: {item}")
            return 1
        print(f"PASS: {args.platform} copy conforms to platform-rules.json")
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
