---
name: imgcli
description: Premium Visual Assets CLI for AI Agents. Create deterministic images (OG cards, browser mockups, comparisons, banners, palette-locked AI editorial art), spring-physics motion graphics & videos (MP4, WebM, GIF, zero-ffmpeg animated WebP, Remotion TSX export), commercial stock photos, WebP/AVIF budgets, 7-file favicons, and static broken-ref audits.
---

# Imgcli — Premium Visual Assets Skill for AI Agents

Use `imgcli` whenever a project, launch, README, or blog needs **images, motion graphics, or videos** — deterministic local visuals, spring-physics MP4/GIF/WebP motion clips, Remotion TSX scaffolds, verified commercial stock photography, style-locked brand illustrations, favicons, or image optimization.

**Golden rules:**
1. **Prefer deterministic Visual Recipes (`imgcli make`) for anything with text or UI frames** (OG cards, screenshot mockups, release cards, GitHub banners, pull-quote cards). They render locally in ~200ms with zero API keys, bundled OFL typography, and zero AI text typos.
2. **Never fabricate external image URLs.** Always write verified local files with `imgcli make`, `imgcli stock get`, or `imgcli gen`.
3. **Every command outputs structured JSON automatically** when piped or run by an agent (non-TTY), or when passing `--json`. Use the returned `width`, `height`, and `blurDataURL` directly in JSX/HTML/Astro markup, and convert filesystem `path` (e.g. `public/images/hero.webp`) to its web-root URL (`/images/hero.webp`) for `<img src="...">`.
4. **Never put API keys in `imgcli.json`.** Use environment variables (`OPENAI_API_KEY`, `GEMINI_API_KEY`/`GOOGLE_API_KEY`, `OPENROUTER_API_KEY`, `PEXELS_API_KEY`, `UNSPLASH_ACCESS_KEY`), `.env.local`, or `imgcli config set`.

---

## Decision Tree: Which Command to Run?

- **Need a launch video, terminal typing demo, KPI count-up clip, changelog animation, animated browser reveal, or a starter Remotion `.tsx` component?**
  → Run **`imgcli motions --json`** and render deterministically with **`imgcli motion <template>`** (zero headless Chrome, outputs `.mp4`/`.webm`/`.gif` via `ffmpeg` or zero-dependency animated `.webp` via `sharp`, plus optional `--poster` and `--export-remotion <file.tsx>`).
- **Need an OG image, GitHub README banner, changelog/release card, testimonial quote card, browser screenshot mockup, or before/after comparison?**
  → Run **`imgcli recipes --local --json`** and render deterministically with **`imgcli make <recipe>`** (zero API keys, zero browser, pixel-exact text).
- **Need a curated editorial illustration, isometric architecture diagram, tactile 3D icon, or paper-cut explainer with deterministic palette flattening or vector title overlay?**
  → Use **`imgcli make art-warm-ink|art-isometric-tech|art-clay-object|art-cutaway-diagram`** (BYOK AI key + built-in style anchors + deterministic `sharp` post-processing).
- **Need a real commercial photograph** (hero background, workspace, lifestyle, architecture)?
  → Use **`imgcli stock get`** (zero API keys via Openverse commercial/modifiable filter; upgrades to Pexels/Unsplash when keys are set).
- **Need custom free-form generation or reference-guided editing?**
  → Lock project style once with **`imgcli init`**, generate 1 anchor image with **`imgcli gen`**, then chain `--ref <anchor>`.
- **Already have a local PNG/JPEG/SVG** needing resizing, WebP/AVIF `--max-kb`, `blurDataURL`, `--flatten` palette quantization, or flat solid-backdrop `--strip-bg`?
  → Use **`imgcli prep`**.
- **Need `favicon.ico`, Apple Touch Icon, and PWA icons?**
  → Use **`imgcli prep favicon`**.
- **Finishing a site build or PR?**
  → Run **`imgcli prep audit <publicDir> --max-kb 300 --check-refs <srcDir>`**.

---

## Standard Workflows

### 0. Spring-Physics Motion Graphics & Videos (Zero Headless Chrome)

```bash
# Discover all 5 motion templates or inspect exact flags
imgcli motions --json
imgcli motions info motion-launch --json

# Render a 1280x720 H.264 MP4 launch clip + poster frame + editable Remotion component
imgcli motion motion-launch \
  --brand "Acme" \
  --title "Premium Visual Assets for AI Agents" \
  --subtitle "Create images, motion graphics, and videos with your AI agent." \
  --cmd "npm install -g @acme/cli" \
  --poster public/motion/launch.webp \
  --export-remotion src/remotion/Launch.tsx \
  -o public/motion/launch.mp4 --json

# Render a CLI typing demo GIF/MP4 or zero-ffmpeg animated WebP
imgcli motion motion-terminal \
  --title "Ship visuals straight from your terminal" \
  --cmd "imgcli make og-ambient --title Hello -o og.webp" \
  -o public/motion/demo.webp --json
```

### 1. Zero-Key Visual Recipes (OG, Mockups, Banners, Cards)

```bash
# Discover all 14 built-in recipes or inspect exact parameters
imgcli recipes --json
imgcli recipes info og-ambient --json

# Ambient dark glass OG card (1200x630)
imgcli make og-ambient \
  --brand "Acme" \
  --title "Ship deterministic visuals from your terminal" \
  --subtitle "Zero headless browser. Bundled typography." \
  --tag "v1.0" -o public/og.webp --json

# Swiss editorial archival paper OG card (Instrument Serif)
imgcli make og-editorial \
  --brand "Field Notes" \
  --title "Designing calm software for coding agents" \
  --tag "ESSAY · NO. 14" -o public/blog-og.webp --json

# Frame a raw UI screenshot inside a studio browser window
imgcli make shot-browser \
  --input raw-screen.png --url "acme.dev/dashboard" --bg aurora \
  --title "Live Analytics" -o public/images/mockup.webp --json

# Side-by-side Before / After comparison card
imgcli make shot-compare \
  --before old.png --after new.png \
  --before-label "Before" --after-label "After" \
  --title "Latency Cut by 68%" -o public/images/compare.webp --json

# 2:1 GitHub README banner & 16:9 release changelog card
imgcli make banner-repo --brand "acme/cli" --title "Fast static builds" --cmd "npm i -g acme" -o banner.webp
imgcli make card-changelog --brand "Acme" --release "v2.0.0" --title "Edge Engine" --bullets "3x faster|Zero config|MIT" -o release.webp
```

### 2. Palette-Locked AI Art Recipes (BYOK)

```bash
# Warm paper + black ink editorial metaphor illustration (auto 3-color sharp palette flattening)
imgcli make art-warm-ink \
  --prompt "automated code review catching a fragile bridge" \
  -o public/images/editorial.webp --json

# Layered cutaway diagram with deterministic vector headline overlaid in safe zone
imgcli make art-cutaway-diagram \
  --prompt "cross-section of browser rendering pipeline layers" \
  --overlay-title "How Static Assets Reach the Edge" \
  -o public/images/pipeline.webp --json
```

### 3. Real Commercial Stock Photo (Zero-Key Ready)

```bash
imgcli stock get "minimal modern desk" \
  -o public/images/hero.webp \
  --aspect 16:9 --width 1600 --max-kb 180 --json
```

### 4. Local Optimization, Palette Flattening, Favicons & Audit

```bash
# Optimize & enforce file-size budget (also works in-place when input === output)
imgcli prep raw-banner.png -o public/images/banner.webp --aspect 16:9 --width 1600 --max-kb 180 --json

# Deterministically quantize any illustration onto an exact 3-color brand palette
imgcli prep raw-sketch.png -o public/images/sketch.webp --flatten "#e6ddd1,#faf7f1,#181715" --json

# Remove flat solid background from a sticker/icon/flat illustration (NOT for complex photos)
imgcli prep sticker.png -o public/images/sticker.webp --strip-bg --trim --json

# Generate 7-file favicon + PWA suite
imgcli prep favicon logo.svg -o public --bg "#171923" --json

# Pre-ship asset & broken reference audit (exits 1 on any error)
imgcli prep audit public --max-kb 300 --check-refs src --json
```

---

## Exit Codes & Diagnostics

| Code | Meaning | Agent Action |
| :--- | :--- | :--- |
| `0` | Success | Consume `data` and inspect any `warnings` |
| `1` | Runtime / network / rate limit (`429`/`402`) / `prep audit` errors | Inspect `error.code` or `data.issues`; retry or fix broken refs |
| `2` | Validation / bad flags / unknown recipe / missing file / `STRIP_BG_NON_SOLID` | Fix arguments or input image before retrying |
| `3` | Missing API key or `401`/`403` authentication failure | Run `imgcli config doctor --json` or use a zero-key `--local` recipe |
