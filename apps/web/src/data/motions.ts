export interface MotionParamDoc {
  flag: string;
  required?: boolean;
  description: string;
  defaultValue?: string;
}

export interface MotionEntry {
  id: string;
  name: string;
  category: "launch" | "terminal" | "metrics" | "changelog" | "mockup";
  dimensions: string;
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  video: string;
  poster: string;
  alt: string;
  summary: string;
  command: string;
  seoTitle: string;
  seoH1: string;
  seoDescription: string;
  useCases: string[];
  params: MotionParamDoc[];
  ciSnippet: string;
  remotionSnippet: string;
  relatedIds: string[];
}

export const MOTION_TEMPLATES: MotionEntry[] = [
  {
    id: "motion-launch",
    name: "Kinetic Product Launch Reveal",
    category: "launch",
    dimensions: "1280×720",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4,
    video: "/motion/motion-launch.mp4",
    poster: "/motion/motion-launch.webp",
    alt: "Kinetic dark glass product launch video rendered by imgcli motion motion-launch showing spring-animated typography and CLI install pill",
    summary:
      "Spring-animated dark glass launch video with kinetic typography, glowing CLI install pill, and bottom progress sweep.",
    command:
      'imgcli motion motion-launch --brand "Imgcli" --title "Premium Visual Assets for AI Agents" --subtitle "Create images, motion graphics, and videos with your AI agent." --cmd "npm install -g @imgcli/cli" -o launch.mp4',
    seoTitle: "Kinetic Product Launch Video CLI (MP4 & Remotion) — motion-launch — Imgcli",
    seoH1: "Kinetic Product Launch Video CLI",
    seoDescription:
      "Render smooth 1280×720 H.264 MP4, WebM, GIF, or zero-ffmpeg animated WebP product launch videos in ~2 seconds locally from one CLI command — with optional Remotion TSX export.",
    useCases: [
      "Generate crisp 4-second Product Hunt, X/Twitter, and Hacker News launch clips without After Effects or Premiere.",
      "Let Claude Code or Codex build a matching launch video automatically whenever you tag a release.",
      "Export clean Remotion React source (`--export-remotion Launch.tsx`) to customize scenes inside an existing Remotion studio.",
    ],
    params: [
      { flag: "--title <text>", required: true, description: "Primary kinetic headline" },
      { flag: "--brand <text>", description: "Brand or project name", defaultValue: "Imgcli" },
      { flag: "--subtitle <text>", description: "Concise supporting subtitle" },
      {
        flag: "--tag <text>",
        description: "Top-right pill label",
        defaultValue: "OPEN SOURCE · MIT",
      },
      {
        flag: "--cmd <text>",
        description: "Install or quickstart command pill",
        defaultValue: "npm install -g @imgcli/cli",
      },
      {
        flag: "--bg <preset|hex>",
        description: "obsidian | aurora | mesh-violet | #hex",
        defaultValue: "obsidian",
      },
      {
        flag: "--accent <hex>",
        description: "Glow & progress accent hex",
        defaultValue: "#7c3aed",
      },
    ],
    ciSnippet: `# Render H.264 MP4 + crisp WebP poster + editable Remotion component
imgcli motion motion-launch \\
  --brand "Acme" \\
  --title "Ship Faster with AI Agents" \\
  --cmd "npm install -g @acme/cli" \\
  --poster public/videos/launch-poster.webp \\
  --export-remotion src/remotion/Launch.tsx \\
  -o public/videos/launch.mp4`,
    remotionSnippet: `imgcli motion motion-launch --title "Launch v2.0" --export-remotion src/remotion/Launch.tsx -o launch.mp4`,
    relatedIds: ["motion-terminal", "motion-metrics", "motion-changelog"],
  },
  {
    id: "motion-terminal",
    name: "Animated Terminal Typing Demo",
    category: "terminal",
    dimensions: "1280×720",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4.5,
    video: "/motion/motion-terminal.mp4",
    poster: "/motion/motion-terminal.webp",
    alt: "Animated macOS terminal typing demo video rendered by imgcli motion motion-terminal with green status lines",
    summary:
      "Realistic character-by-character CLI typing animation inside a studio terminal window with sequential green-dot output lines.",
    command:
      'imgcli motion motion-terminal --title "Ship images & MP4 clips from one CLI" --cmd \'imgcli motion motion-launch --title "v1.0" -o launch.mp4\' --output-text "Loaded bundled OFL fonts|Rendered 96 frames (108 KB MP4) in 1.9s|Exported Remotion TSX" -o terminal.mp4',
    seoTitle: "Animated CLI Terminal Demo Video & GIF Generator — motion-terminal — Imgcli",
    seoH1: "Animated CLI Terminal Demo Generator",
    seoDescription:
      "Turn any shell command and output into a smooth 1280×720 typing demo MP4, GIF, or animated WebP straight from the terminal — no screen recording required.",
    useCases: [
      "Create crystal-clear terminal typing GIFs and MP4 loops for GitHub READMEs and developer docs.",
      "Replace shaky asciinema or QuickTime screen recordings with pixel-sharp, deterministic typography.",
      "Auto-regenerate CLI demo clips in CI whenever flags or commands change.",
    ],
    params: [
      { flag: "--title <text>", required: true, description: "Headline above terminal window" },
      {
        flag: "--cmd <text>",
        description: "Command typed character by character",
        defaultValue: 'imgcli make og-ambient --title "Launch v1.0" -o og.webp',
      },
      {
        flag: "--output-text <a|b|c>",
        description: "Pipe-separated output lines revealed after typing",
      },
      { flag: "--brand <text>", description: "Brand label", defaultValue: "Imgcli" },
      { flag: "--tag <text>", description: "Terminal tab title", defaultValue: "zsh · 120x36" },
      {
        flag: "--accent <hex>",
        description: "Prompt & cursor highlight hex",
        defaultValue: "#22c55e",
      },
    ],
    ciSnippet: `# Generate both an MP4 for docs and a lightweight GIF for GitHub README
imgcli motion motion-terminal \\
  --title "Audit every static image in CI" \\
  --cmd "npx @imgcli/cli prep audit public --max-kb 250 --check-refs src" \\
  --output-text "Audited 24 images (418 KB)|0 broken refs, 0 errors" \\
  -o .github/demo.gif`,
    remotionSnippet: `imgcli motion motion-terminal --title "CLI Quickstart" --export-remotion src/remotion/TerminalDemo.tsx -o demo.mp4`,
    relatedIds: ["motion-launch", "motion-changelog", "motion-browser"],
  },
  {
    id: "motion-metrics",
    name: "Animated KPI Bento Counter",
    category: "metrics",
    dimensions: "1280×720",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4,
    video: "/motion/motion-metrics.mp4",
    poster: "/motion/motion-metrics.webp",
    alt: "Animated 2x2 KPI bento metric counter motion graphics video rendered by imgcli motion motion-metrics",
    summary:
      "Split studio composition with staggered 2×2 metric cards, smooth animated count-up numbers, and progress bars.",
    command:
      'imgcli motion motion-metrics --brand "Imgcli" --title "Zero headless Chrome. Studio speed." --stats "182ms|OG card render,19|Built-in recipes,0|Browser binaries,100%|MIT open source" -o metrics.mp4',
    seoTitle: "Animated KPI Counter & Stats Video Generator CLI — motion-metrics — Imgcli",
    seoH1: "Animated KPI & Benchmark Counter Video CLI",
    seoDescription:
      "Generate animated 2×2 Bento metric count-up videos with smooth spring progress bars from benchmark JSON or CLI arguments in ~2 seconds.",
    useCases: [
      "Animate benchmark improvements, latency wins, and growth metrics for social launch threads.",
      "Pipe live CI metrics directly into an MP4 recap video on every major version release.",
      "Preserves prefixes and units (`ms`, `%`, `KB`, `$`, `+`) automatically while animating count-ups.",
    ],
    params: [
      { flag: "--title <text>", required: true, description: "Left-column headline" },
      {
        flag: "--stats <v|label,...>",
        description: "Up to 4 comma-separated `Value|Label` metric cards",
      },
      { flag: "--brand <text>", description: "Brand label", defaultValue: "Imgcli" },
      { flag: "--subtitle <text>", description: "Left-column supporting copy" },
      { flag: "--accent <hex>", description: "Bar & highlight hex", defaultValue: "#6366f1" },
    ],
    ciSnippet: `imgcli motion motion-metrics \\
  --brand "Pulse" \\
  --title "Q4 Edge Performance" \\
  --stats "34ms|Median TTFB,99.99%|Uptime,312|Global PoPs,-78%|Asset weight" \\
  -o public/videos/q4-metrics.mp4`,
    remotionSnippet: `imgcli motion motion-metrics --title "Benchmarks" --export-remotion src/remotion/Metrics.tsx -o metrics.mp4`,
    relatedIds: ["motion-launch", "motion-changelog", "motion-browser"],
  },
  {
    id: "motion-changelog",
    name: "Release Changelog Kinetic Video",
    category: "changelog",
    dimensions: "1280×720",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4.5,
    video: "/motion/motion-changelog.mp4",
    poster: "/motion/motion-changelog.webp",
    alt: "Animated release changelog video rendered by imgcli motion motion-changelog showing v1.0.0 badge and staggered feature rows",
    summary:
      "Structured 16:9 product release video where the version badge stamps in and changelog highlights reveal sequentially.",
    command:
      'imgcli motion motion-changelog --brand "Imgcli" --release "v1.0.0" --title "Images, Motion Graphics & Remotion Export" --bullets "14 visual image recipes|5 spring-physics motion templates|Remotion TSX export & SKILL.md" -o release.mp4',
    seoTitle: "Release Changelog Video Generator CLI (GitHub Actions) — motion-changelog — Imgcli",
    seoH1: "Release Changelog Video Generator CLI",
    seoDescription:
      "Automatically render animated 16:9 release announcement videos with version badges and staggered feature highlights inside GitHub Actions or AI agent loops.",
    useCases: [
      "Attach a polished 4.5-second release announcement MP4 to every GitHub Release or Discord announcement.",
      "Turn 3–4 changelog bullets into a native-autoplaying X/LinkedIn video post automatically.",
      "Keep every minor and major version visually consistent across your product timeline.",
    ],
    params: [
      { flag: "--title <text>", required: true, description: "Release headline" },
      { flag: "--release <ver>", description: "Version badge string", defaultValue: "v1.0.0" },
      { flag: "--bullets <a|b|c>", description: "Pipe-separated release highlights (up to 4)" },
      { flag: "--brand <text>", description: "Product name", defaultValue: "Imgcli" },
      { flag: "--footer <text>", description: "Footer URL", defaultValue: "imgcli.com/motion" },
      { flag: "--accent <hex>", description: "Highlight accent hex", defaultValue: "#7c3aed" },
    ],
    ciSnippet: `# Run inside .github/workflows/release.yml using $GITHUB_REF_NAME
imgcli motion motion-changelog \\
  --brand "Imgcli" \\
  --release "$GITHUB_REF_NAME" \\
  --title "Spring Motion Engine" \\
  --bullets "Zero headless Chrome|MP4, WebM, GIF & animated WebP|One-flag Remotion TSX export" \\
  -o release-$GITHUB_REF_NAME.mp4`,
    remotionSnippet: `imgcli motion motion-changelog --release "v1.0.0" --title "Release" --export-remotion src/remotion/Changelog.tsx -o release.mp4`,
    relatedIds: ["motion-launch", "motion-terminal", "motion-metrics"],
  },
  {
    id: "motion-browser",
    name: "Animated Browser Screenshot Reveal",
    category: "mockup",
    dimensions: "1280×720",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4,
    video: "/motion/motion-browser.mp4",
    poster: "/motion/motion-browser.webp",
    alt: "Animated browser screenshot launch video rendered by imgcli motion motion-browser showing spring-lifted dark chrome over aurora backdrop",
    summary:
      "Turns any static UI screenshot into a silky 30fps studio launch video with spring-lifted browser chrome and smooth floating reveal.",
    command:
      'imgcli motion motion-browser --input screen.png --url "pulse.imgcli.com/overview" --title "Turn raw UI screenshots into launch videos" --bg aurora -o browser-reveal.mp4',
    seoTitle: "Animated Browser Mockup Video CLI (Screenshot to MP4) — motion-browser — Imgcli",
    seoH1: "Screenshot to Browser Mockup Video CLI",
    seoDescription:
      "Animate any raw PNG/WebP UI screenshot inside spring-lifted macOS browser chrome over optical studio backdrops and export 1280×720 MP4 or animated WebP in seconds.",
    useCases: [
      "Upgrade static landing page screenshots into subtle auto-playing hero motion clips (~150 KB MP4).",
      "Chain Playwright screenshots directly into animated UI feature reveal clips during CI builds.",
      "Choose dark or light browser chrome (`--theme`) and 5 studio gradient backdrops (`--bg`).",
    ],
    params: [
      {
        flag: "--input <path>",
        required: true,
        description: "Raw UI screenshot PNG, WebP, or JPEG",
      },
      { flag: "--url <text>", description: "Browser address bar URL", defaultValue: "imgcli.com" },
      { flag: "--title <text>", description: "Studio headline above browser window" },
      { flag: "--subtitle <text>", description: "Supporting caption above browser window" },
      {
        flag: "--bg <preset|hex>",
        description: "aurora | obsidian | warm-stone | mesh-violet | #hex",
        defaultValue: "aurora",
      },
      { flag: "--theme <dark|light>", description: "Browser chrome theme", defaultValue: "dark" },
    ],
    ciSnippet: `npx playwright screenshot https://app.example.com screen.png --viewport-size=1440,900
imgcli motion motion-browser \\
  --input screen.png \\
  --url "app.example.com" \\
  --title "Live Production Telemetry" \\
  --bg aurora \\
  --poster public/videos/ui-poster.webp \\
  -o public/videos/ui-reveal.mp4`,
    remotionSnippet: `imgcli motion motion-browser --input screen.png --title "UI Reveal" --export-remotion src/remotion/BrowserReveal.tsx -o reveal.mp4`,
    relatedIds: ["motion-launch", "motion-terminal", "motion-metrics"],
  },
];
