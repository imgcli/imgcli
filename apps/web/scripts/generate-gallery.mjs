import { execFile } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, "..");
const repoRoot = path.resolve(webRoot, "../..");
const cliEntry = path.join(repoRoot, "packages/cli/dist/cli.js");
const galleryDir = path.join(webRoot, "public/gallery");
const tmpDir = path.join(os.tmpdir(), "imgcli-gallery-gen");

async function runImgcli(args) {
  const { stdout } = await execFileAsync(process.execPath, [cliEntry, ...args], {
    cwd: repoRoot,
    env: { ...process.env, IMGCLI_OUTPUT: "human" },
  });
  process.stdout.write(stdout);
}

await mkdir(galleryDir, { recursive: true });
await mkdir(tmpDir, { recursive: true });

// 1. Build a crisp original sample web-app UI screenshot (used as --input for shot-browser)
const rawUiSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1440" height="900" viewBox="0 0 1440 900">
  <rect width="1440" height="900" fill="#0b0d14"/>
  <rect x="0" y="0" width="260" height="900" fill="#10131d"/>
  <line x1="260" y1="0" x2="260" y2="900" stroke="#1f2436" stroke-width="2"/>
  <circle cx="48" cy="52" r="14" fill="#7c3aed"/>
  <text x="76" y="59" fill="#f8fafc" font-family="Helvetica, Arial, sans-serif" font-size="22" font-weight="700">Pulse Analytics</text>
  <rect x="28" y="108" width="204" height="42" rx="10" fill="#1c2033"/>
  <text x="48" y="135" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="16" font-weight="600">Overview</text>
  <text x="48" y="185" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="16">Edge Latency</text>
  <text x="48" y="229" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="16">Asset Budgets</text>
  <text x="48" y="273" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="16">Deployments</text>

  <text x="316" y="72" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="32" font-weight="700">Production Asset Performance</text>
  <text x="316" y="104" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="17">Last 24 hours across 312 global Cloudflare edge PoPs</text>

  <rect x="316" y="142" width="332" height="148" rx="16" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="344" y="184" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="15">Median Image Weight</text>
  <text x="344" y="240" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700">34.2 KB</text>
  <text x="536" y="240" fill="#34d399" font-family="Menlo, monospace" font-size="17">-78%</text>

  <rect x="676" y="142" width="332" height="148" rx="16" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="704" y="184" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="15">Broken Image Refs</text>
  <text x="704" y="240" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700">0</text>
  <text x="760" y="240" fill="#34d399" font-family="Menlo, monospace" font-size="17">audited</text>

  <rect x="1036" y="142" width="348" height="148" rx="16" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="1064" y="184" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="15">Recipe Render Time</text>
  <text x="1064" y="240" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700">182ms</text>
  <text x="1220" y="240" fill="#a78bfa" font-family="Menlo, monospace" font-size="17">local</text>

  <rect x="316" y="322" width="1068" height="516" rx="18" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="352" y="372" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="600">Bandwidth Saved per Build (WebP + AVIF Budgets)</text>
  <path d="M356 760 L480 680 L620 698 L760 560 L900 510 L1060 448 L1220 422 L1344 396" fill="none" stroke="#7c3aed" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M356 760 L480 680 L620 698 L760 560 L900 510 L1060 448 L1220 422 L1344 396 L1344 790 L356 790 Z" fill="#7c3aed" fill-opacity="0.14"/>
  <line x1="356" y1="790" x2="1344" y2="790" stroke="#262d45" stroke-width="1.5"/>
  <line x1="356" y1="640" x2="1344" y2="640" stroke="#1c2135" stroke-width="1"/>
  <line x1="356" y1="490" x2="1344" y2="490" stroke="#1c2135" stroke-width="1"/>
</svg>`;

const rawUiSvgPath = path.join(tmpDir, "raw-ui.svg");
const rawUiPngPath = path.join(tmpDir, "raw-ui.png");
await writeFile(rawUiSvgPath, rawUiSvg);
await runImgcli(["prep", rawUiSvgPath, "-o", rawUiPngPath, "--width", "1440", "--height", "900", "--no-blur"]);

// 2. Build a noisy/vignetted raw editorial sketch -> flatten via `imgcli prep --flatten` to prove real Before/After!
const rawSketchSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="900" viewBox="0 0 900 900">
  <defs>
    <radialGradient id="vignette" cx="50%" cy="46%" r="65%">
      <stop offset="0%" stop-color="#f2ece2"/>
      <stop offset="65%" stop-color="#e3d8c9"/>
      <stop offset="100%" stop-color="#cabba7"/>
    </radialGradient>
    <linearGradient id="cloudGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff"/>
      <stop offset="100%" stop-color="#ebe5da"/>
    </linearGradient>
    <filter id="softGlow"><feGaussianBlur stdDeviation="5"/></filter>
  </defs>
  <rect width="900" height="900" fill="url(#vignette)"/>
  <ellipse cx="450" cy="656" rx="220" ry="26" fill="#9a8d7d" fill-opacity="0.35" filter="url(#softGlow)"/>
  <path d="M236 530 C222 405 322 318 432 330 C526 340 606 410 598 528 C588 572 258 574 236 530 Z" fill="url(#cloudGrad)" stroke="#2b2824" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="448" y="388" width="212" height="236" rx="22" transform="rotate(7 554 506)" fill="url(#cloudGrad)" stroke="#2b2824" stroke-width="18" stroke-linejoin="round"/>
  <path d="M342 468 L412 398 L482 468" fill="none" stroke="#2b2824" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M412 406 L412 586" fill="none" stroke="#2b2824" stroke-width="18" stroke-linecap="round"/>
  <circle cx="556" cy="482" r="34" fill="#d9cebe" stroke="#2b2824" stroke-width="16"/>
  <path d="M500 564 L610 564" fill="none" stroke="#2b2824" stroke-width="16" stroke-linecap="round"/>
</svg>`;

const rawSketchSvgPath = path.join(tmpDir, "raw-sketch.svg");
const rawSketchPngPath = path.join(tmpDir, "raw-sketch.png");
const flatSketchPngPath = path.join(tmpDir, "flat-sketch.png");
await writeFile(rawSketchSvgPath, rawSketchSvg);
await runImgcli(["prep", rawSketchSvgPath, "-o", rawSketchPngPath, "--width", "900", "--height", "900", "--no-blur"]);
await runImgcli([
  "prep",
  rawSketchPngPath,
  "-o",
  flatSketchPngPath,
  "--flatten",
  "#e6ddd1,#faf7f1,#181715",
  "--no-blur",
]);
await runImgcli([
  "prep",
  flatSketchPngPath,
  "-o",
  path.join(galleryDir, "art-warm-ink.webp"),
  "--max-kb",
  "120",
  "--no-blur",
]);

const logoLight = path.join(repoRoot, "brand/imgcli-logo-violet-light.svg");
const logoDark = path.join(repoRoot, "brand/imgcli-violet.svg");

// 3. Render ALL 10 local recipes directly via `imgcli make` into apps/web/public/gallery/
await runImgcli([
  "make",
  "og-ambient",
  "--brand",
  "Imgcli",
  "--logo",
  logoLight,
  "--title",
  "Designer-grade visuals from one CLI command.",
  "--subtitle",
  "Deterministic OG cards, browser mockups, and palette-locked AI art.",
  "--tag",
  "VISUAL RECIPES",
  "--footer",
  "npm install -g @imgcli/cli",
  "--bg",
  "obsidian",
  "--accent",
  "#7c3aed",
  "-o",
  path.join(galleryDir, "og-ambient.webp"),
  "--max-kb",
  "140",
  "--no-blur",
]);

// Also dogfood the site's own canonical /og.png!
await runImgcli([
  "make",
  "og-ambient",
  "--brand",
  "Imgcli",
  "--logo",
  logoLight,
  "--title",
  "Visual Recipe Engine for AI Coding Agents.",
  "--subtitle",
  "Deterministic OG cards, browser mockups, banners & palette-locked art.",
  "--tag",
  "@imgcli/cli v1.0",
  "--footer",
  "https://imgcli.com",
  "--bg",
  "obsidian",
  "--accent",
  "#7c3aed",
  "-o",
  path.join(webRoot, "public/og.png"),
  "--no-blur",
]);

await runImgcli([
  "make",
  "og-editorial",
  "--brand",
  "Field Notes",
  "--title",
  "Designing calm tools for autonomous coding agents.",
  "--subtitle",
  "Why deterministic visual recipes beat raw LLM prompt roulette.",
  "--tag",
  "ESSAY · NO. 14",
  "--footer",
  "imgcli.com/recipes",
  "-o",
  path.join(galleryDir, "og-editorial.webp"),
  "--max-kb",
  "120",
  "--no-blur",
]);

await runImgcli([
  "make",
  "og-terminal",
  "--brand",
  "Imgcli",
  "--logo",
  logoLight,
  "--title",
  "Zero headless browser. ~180ms local render.",
  "--cmd",
  'imgcli make og-ambient --title "Launch Day" -o public/og.webp',
  "--output-text",
  "• Rendering Satori + sharp pipeline...|✓ public/og.webp  1200x630 webp  28.4 KB  (182ms)|✓ blurDataURL ready (116 B)",
  "--tag",
  "zsh · node 24",
  "-o",
  path.join(galleryDir, "og-terminal.webp"),
  "--max-kb",
  "120",
  "--no-blur",
]);

await runImgcli([
  "make",
  "og-bento",
  "--brand",
  "Imgcli",
  "--logo",
  logoLight,
  "--title",
  "Built for CI, CLIs, and coding agents.",
  "--subtitle",
  "Bundled OFL typography, deterministic layouts, strict exit codes.",
  "--stats",
  "180ms|Local render,0|API keys needed,14|Visual recipes,MIT|Open source",
  "--footer",
  "imgcli.com",
  "-o",
  path.join(galleryDir, "og-bento.webp"),
  "--max-kb",
  "120",
  "--no-blur",
]);

await runImgcli([
  "make",
  "og-minimal",
  "--theme",
  "light",
  "--brand",
  "Imgcli",
  "--logo",
  logoDark,
  "--title",
  "Less glue. More visual craft.",
  "--subtitle",
  "Stop shipping hallucinated URLs and broken typography.",
  "--tag",
  "REFERENCE",
  "--footer",
  "imgcli.com/docs",
  "-o",
  path.join(galleryDir, "og-minimal.webp"),
  "--max-kb",
  "100",
  "--no-blur",
]);

await runImgcli([
  "make",
  "shot-browser",
  "--input",
  rawUiPngPath,
  "--url",
  "pulse.imgcli.com/overview",
  "--bg",
  "aurora",
  "--title",
  "Turn raw UI screenshots into launch visuals",
  "--subtitle",
  "One CLI command · multi-layer shadows · studio mesh backdrops",
  "-o",
  path.join(galleryDir, "shot-browser.webp"),
  "--max-kb",
  "160",
  "--no-blur",
]);

await runImgcli([
  "make",
  "shot-compare",
  "--before",
  rawSketchPngPath,
  "--after",
  flatSketchPngPath,
  "--before-label",
  "Raw AI Output (vignette & halos)",
  "--after-label",
  "imgcli --flatten (exact 3-color)",
  "--title",
  "Deterministic 3-Color Palette Flattening",
  "--subtitle",
  "Pure TypeScript + sharp · eliminates muddy gradients while preserving anti-aliased strokes",
  "--bg",
  "obsidian",
  "--accent",
  "#7c3aed",
  "-o",
  path.join(galleryDir, "shot-compare.webp"),
  "--max-kb",
  "160",
  "--no-blur",
]);

await runImgcli([
  "make",
  "banner-repo",
  "--brand",
  "imgcli/imgcli",
  "--logo",
  logoLight,
  "--title",
  "Visual Recipe Engine for Developers & Agents",
  "--subtitle",
  "Deterministic OG cards, browser mockups, banners & palette-locked AI art.",
  "--cmd",
  "npm install -g @imgcli/cli",
  "--tag",
  "MIT · TypeScript · Zero Backend",
  "--footer",
  "imgcli.com",
  "-o",
  path.join(galleryDir, "banner-repo.webp"),
  "--max-kb",
  "140",
  "--no-blur",
]);

await runImgcli([
  "make",
  "card-changelog",
  "--brand",
  "Imgcli",
  "--logo",
  logoLight,
  "--release",
  "v1.0.0",
  "--title",
  "Visual Recipe Engine is here",
  "--bullets",
  "10 zero-key local recipes (OG, browser mockups, compare, banners)|Pure sharp 3-color palette flattener & vector safe-zone overlays|Built-in OFL fonts (Inter, JetBrains Mono, Instrument Serif)",
  "--footer",
  "imgcli.com/recipes",
  "-o",
  path.join(galleryDir, "card-changelog.webp"),
  "--max-kb",
  "130",
  "--no-blur",
]);

await runImgcli([
  "make",
  "card-quote",
  "--quote",
  "Our coding agent now generates launch-ready OG cards and browser mockups straight from the terminal, with zero Figma detours.",
  "--author",
  "Elena Park",
  "--role",
  "Principal Product Engineer",
  "--theme",
  "light",
  "--footer",
  "imgcli.com",
  "-o",
  path.join(galleryDir, "card-quote.webp"),
  "--max-kb",
  "110",
  "--no-blur",
]);

await rm(tmpDir, { recursive: true, force: true });
console.log("Generated all gallery showcase visuals cleanly.");
