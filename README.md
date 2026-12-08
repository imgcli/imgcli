# Imgcli

**Premium Visual Assets for AI Agents.**
*Create images, motion graphics, and videos with your AI agent.*

Open-source CLI (`@imgcli/cli`) rendering deterministic OG cards, browser screenshot mockups, before/after comparisons, GitHub banners, spring-physics MP4/WebM/GIF/animated WebP motion graphics with Remotion TSX export, and palette-locked AI editorial visuals, with zero headless browser and zero SaaS lock-in. Plus verified commercial stock photos, local WebP/AVIF budgets, 7-file favicons, and static asset audits.

Visual Catalog, Live Motion Demos & Docs: [https://imgcli.com](https://imgcli.com)

## Install

```bash
npm install -g @imgcli/cli
# or run without installing
npx @imgcli/cli motions
npx @imgcli/cli recipes
```

Install the bundled Agent Skill for Claude Code, Codex, Cursor, or `.agents`:

```bash
imgcli skill install --target all --scope project
# or via skills.sh
npx skills add imgcli/imgcli
```

## Quick Start

```bash
# 1. Render 1280x720 spring-physics motion graphics & videos (~2s, zero headless Chrome)
imgcli motions
imgcli motion motion-launch --brand "Acme" --title "Launch v1.0" --cmd "npm i -g acme" -o launch.mp4
imgcli motion motion-terminal --title "Terminal Demo" -o demo.gif --export-remotion Demo.tsx
imgcli motion motion-metrics --title "Studio Speed" --stats "182ms|OG render,0|Browsers" -o metrics.webp
imgcli motion motion-browser --input raw-screen.png --url "acme.dev" --bg aurora -o reveal.mp4

# 2. Render deterministic OG cards, browser mockups & comparisons locally (~180ms, zero keys)
imgcli recipes
imgcli make og-ambient --brand "Acme" --title "Ship sharper visuals" --tag "v1.0" -o public/og.webp
imgcli make og-editorial --brand "Notes" --title "Designing calm tools for agents" -o public/blog-og.webp
imgcli make shot-browser --input raw-screen.png --url "acme.dev" --bg aurora -o public/mockup.webp
imgcli make shot-compare --before old.png --after new.png --title "Palette Flattening" -o compare.webp
imgcli make banner-repo --brand "acme/cli" --title "Fast static builds" --cmd "npm i -g acme" -o banner.webp

# 3. Generate palette-locked AI editorial art with deterministic sharp 3-color flattening (BYOK)
imgcli make art-warm-ink --prompt "automated code review catching a fragile bridge" -o editorial.webp

# 4. Fetch verified commercial stock (zero-key via Openverse) + optimize, favicons & audit
imgcli stock get "minimal workspace" -o public/images/hero.webp --aspect 16:9 --max-kb 180
imgcli prep raw.png -o public/images/card.webp --width 1200 --max-kb 150
imgcli prep favicon logo.svg -o public --bg "#171923"
imgcli prep audit public --max-kb 300 --check-refs src
```

## Commands

- `imgcli motion` / `imgcli motions` - 5 zero-browser spring-physics motion graphics templates (`motion-launch`, `motion-terminal`, `motion-metrics`, `motion-changelog`, `motion-browser`) exporting H.264 `.mp4`, `.webm`, `.gif`, zero-ffmpeg animated `.webp`, poster frames (`--poster`), and standalone Remotion React components (`--export-remotion`).
- `imgcli make` / `imgcli recipes` - 10 zero-key local deterministic Visual Recipes (`satori` + bundled OFL fonts + `sharp`) and 4 BYOK AI art recipes with deterministic 3-color `--flatten` & vector safe-zone overlays.
- `imgcli stock search|get` - Commercial stock search & download (`Openverse` zero-key default, `Pexels`, `Unsplash`) with top-5 dead-link/SSRF failover and idempotent `ATTRIBUTIONS.md` tracking.
- `imgcli gen` - Project style-locked image generation & reference-guided editing (`OpenAI`, `Gemini`, `OpenRouter`).
- `imgcli prep` - Local WebP/AVIF/PNG/JPEG compression, `--max-kb`, `--flatten`, `blurDataURL`, solid-backdrop `--strip-bg`, `prep favicon`, and `prep audit --check-refs`.
- `imgcli init` / `config` / `skill` - Project `imgcli.json` (linked to `https://imgcli.com/schema/imgcli.json`), redacted `0600` credentials, and bundled `SKILL.md`.

## License

MIT - Copyright (c) 2026 Ricky (Imgcli) <https://imgcli.com>
