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
const motionDir = path.join(webRoot, "public/motion");
const tmpDir = path.join(os.tmpdir(), "imgcli-motion-gen");

async function runImgcli(args) {
  const { stdout } = await execFileAsync(process.execPath, [cliEntry, ...args], {
    cwd: repoRoot,
    env: { ...process.env, IMGCLI_OUTPUT: "human" },
  });
  process.stdout.write(stdout);
}

await mkdir(motionDir, { recursive: true });
await mkdir(tmpDir, { recursive: true });

// Generate clean sample dashboard UI PNG for motion-browser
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
  <text x="48" y="273" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="16">Motion Renders</text>
  <text x="316" y="72" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="32" font-weight="700">Visual Pipeline Telemetry</text>
  <text x="316" y="104" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="17">Images, motion graphics, and audits across 312 global PoPs</text>
  <rect x="316" y="142" width="332" height="148" rx="16" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="344" y="184" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="15">Median Image Weight</text>
  <text x="344" y="240" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700">34.2 KB</text>
  <text x="536" y="240" fill="#34d399" font-family="Menlo, monospace" font-size="17">-78%</text>
  <rect x="676" y="142" width="332" height="148" rx="16" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="704" y="184" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="15">Motion Clip Render</text>
  <text x="704" y="240" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700">2.1s</text>
  <text x="820" y="240" fill="#34d399" font-family="Menlo, monospace" font-size="17">30fps</text>
  <rect x="1036" y="142" width="348" height="148" rx="16" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="1064" y="184" fill="#8b92ab" font-family="Helvetica, Arial, sans-serif" font-size="15">Browser Dependencies</text>
  <text x="1064" y="240" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="44" font-weight="700">0 MB</text>
  <text x="1200" y="240" fill="#a78bfa" font-family="Menlo, monospace" font-size="17">local</text>
  <rect x="316" y="322" width="1068" height="516" rx="18" fill="#121624" stroke="#22283d" stroke-width="1.5"/>
  <text x="352" y="372" fill="#ffffff" font-family="Helvetica, Arial, sans-serif" font-size="20" font-weight="600">Agent Visual Asset Throughput (Images + MP4 Motion Clips)</text>
  <path d="M356 760 L480 680 L620 698 L760 560 L900 510 L1060 448 L1220 422 L1344 396" fill="none" stroke="#7c3aed" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M356 760 L480 680 L620 698 L760 560 L900 510 L1060 448 L1220 422 L1344 396 L1344 790 L356 790 Z" fill="#7c3aed" fill-opacity="0.14"/>
  <line x1="356" y1="790" x2="1344" y2="790" stroke="#262d45" stroke-width="1.5"/>
</svg>`;

const rawUiSvgPath = path.join(tmpDir, "raw-ui.svg");
const rawUiPngPath = path.join(tmpDir, "raw-ui.png");
await writeFile(rawUiSvgPath, rawUiSvg);
await runImgcli(["prep", rawUiSvgPath, "-o", rawUiPngPath, "--width", "1440", "--height", "900", "--no-blur"]);

// 1. motion-launch
await runImgcli([
  "motion",
  "motion-launch",
  "--brand",
  "Imgcli",
  "--tag",
  "VISUAL ASSETS CLI",
  "--title",
  "Premium Visual Assets for AI Agents",
  "--subtitle",
  "Create images, motion graphics, and videos with your AI agent.",
  "--cmd",
  "npm install -g @imgcli/cli",
  "--footer",
  "imgcli.com",
  "--bg",
  "obsidian",
  "--accent",
  "#7c3aed",
  "--fps",
  "24",
  "--duration",
  "3.8",
  "--poster",
  path.join(motionDir, "motion-launch.webp"),
  "-o",
  path.join(motionDir, "motion-launch.mp4"),
]);

// 2. motion-terminal
await runImgcli([
  "motion",
  "motion-terminal",
  "--brand",
  "Imgcli",
  "--title",
  "Ship images & MP4 clips from one CLI",
  "--cmd",
  'imgcli motion motion-launch --title "v1.0" -o launch.mp4',
  "--output-text",
  "Loaded bundled OFL fonts (Inter, Instrument Serif, JetBrains Mono)|Rendered 96 frames (1280x720 H.264 MP4, 184 KB) in 2.1s|Exported Remotion component -> LaunchComposition.tsx",
  "--tag",
  "zsh · imgcli",
  "--accent",
  "#22c55e",
  "--fps",
  "24",
  "--duration",
  "4.2",
  "--poster",
  path.join(motionDir, "motion-terminal.webp"),
  "-o",
  path.join(motionDir, "motion-terminal.mp4"),
]);

// 3. motion-metrics
await runImgcli([
  "motion",
  "motion-metrics",
  "--brand",
  "Imgcli",
  "--title",
  "Zero headless Chrome. Studio speed.",
  "--subtitle",
  "Deterministic local image & spring-physics video rendering for CI and AI agents.",
  "--stats",
  "182ms|OG card render,19|Built-in recipes,0|Browser binaries,100%|MIT open source",
  "--accent",
  "#6366f1",
  "--fps",
  "24",
  "--duration",
  "3.8",
  "--poster",
  path.join(motionDir, "motion-metrics.webp"),
  "-o",
  path.join(motionDir, "motion-metrics.mp4"),
]);

// 4. motion-changelog
await runImgcli([
  "motion",
  "motion-changelog",
  "--brand",
  "Imgcli",
  "--release",
  "v1.0.0",
  "--title",
  "Images, Motion Graphics & Remotion Export",
  "--bullets",
  "14 visual image recipes (10 offline local + 4 BYOK AI art)|5 spring-physics motion templates (MP4, WebM, GIF, animated WebP)|Built-in --export-remotion TSX & Claude Code / Codex SKILL.md",
  "--footer",
  "imgcli.com/motion",
  "--accent",
  "#7c3aed",
  "--fps",
  "24",
  "--duration",
  "4.2",
  "--poster",
  path.join(motionDir, "motion-changelog.webp"),
  "-o",
  path.join(motionDir, "motion-changelog.mp4"),
]);

// 5. motion-browser
await runImgcli([
  "motion",
  "motion-browser",
  "--input",
  rawUiPngPath,
  "--url",
  "pulse.imgcli.com/overview",
  "--title",
  "Turn raw UI screenshots into launch videos",
  "--subtitle",
  "Spring-lifted browser chrome · Aurora studio backdrop · H.264 MP4",
  "--bg",
  "aurora",
  "--theme",
  "dark",
  "--fps",
  "24",
  "--duration",
  "3.8",
  "--poster",
  path.join(motionDir, "motion-browser.webp"),
  "-o",
  path.join(motionDir, "motion-browser.mp4"),
]);

// Also regenerate canonical site og.png with the new brand headline!
const logoLight = path.join(repoRoot, "brand/imgcli-logo-violet-light.svg");
await runImgcli([
  "make",
  "og-ambient",
  "--brand",
  "Imgcli",
  "--logo",
  logoLight,
  "--tag",
  "IMAGES · MOTION · VIDEO",
  "--title",
  "Premium Visual Assets for AI Agents",
  "--subtitle",
  "Create images, motion graphics, and videos with your AI agent.",
  "--footer",
  "npm install -g @imgcli/cli",
  "--bg",
  "obsidian",
  "--accent",
  "#7c3aed",
  "--format",
  "png",
  "--no-blur",
  "-o",
  path.join(webRoot, "public/og.png"),
]);

await rm(tmpDir, { recursive: true, force: true });
console.log("All 5 motion videos + posters + updated og.png generated successfully.");
