export interface GuideMeta {
  slug: string;
  href: string;
  tag: string;
  title: string;
  shortTitle: string;
  description: string;
  readTime: string;
  primaryQuery: string;
}

export const GUIDES: GuideMeta[] = [
  {
    slug: "motion-graphics-cli-remotion",
    href: "/guides/motion-graphics-cli-remotion",
    tag: "Motion & Remotion",
    title: "Create Programmatic Motion Graphics & Remotion Components from the CLI",
    shortTitle: "Motion Graphics & Remotion CLI",
    description:
      "Render 1280×720 spring-physics launch videos, terminal demos, KPI counters, and export editable Remotion TSX components from one zero-browser CLI.",
    readTime: "4 min",
    primaryQuery: "remotion templates cli motion graphics ai agent",
  },
  {
    slug: "og-image-cli",
    href: "/guides/og-image-cli",
    tag: "Open Graph",
    title: "Generate Open Graph Images from the CLI Without Puppeteer",
    shortTitle: "OG Image CLI (No Puppeteer)",
    description:
      "Render deterministic 1200×630 Open Graph PNG and WebP cards locally in ~180ms using Satori, bundled OFL fonts, and sharp, with zero headless Chrome in CI.",
    readTime: "4 min",
    primaryQuery: "og image generator cli without puppeteer",
  },
  {
    slug: "screenshot-mockup-cli",
    href: "/guides/screenshot-mockup-cli",
    tag: "Mockups & Launches",
    title: "Turn Raw UI Screenshots into Browser Mockups & Before/After Cards in the Terminal",
    shortTitle: "Browser Mockup & Diff CLI",
    description:
      "Automate crisp browser window frames, drop shadows, studio gradients, and side-by-side Before/After comparison images straight from CLI or GitHub Actions.",
    readTime: "4 min",
    primaryQuery: "browser screenshot mockup cli",
  },
  {
    slug: "favicon-generator-cli",
    href: "/guides/favicon-generator-cli",
    tag: "Favicons & PWA",
    title: "Generate a Complete 7-File Favicon Suite & Web App Manifest from One CLI Command",
    shortTitle: "7-File Favicon Suite CLI",
    description:
      "Convert any SVG or PNG brand mark into multi-size favicon.ico, 16px/32px PNGs, Apple Touch Icon, 192px/512px PWA icons, and maskable icons offline.",
    readTime: "3 min",
    primaryQuery: "favicon generator cli",
  },
  {
    slug: "webp-avif-cli-budget",
    href: "/guides/webp-avif-cli-budget",
    tag: "Performance & CI",
    title: "Batch Optimize WebP & AVIF Under a Strict KB Budget and Audit Broken Image Refs in CI",
    shortTitle: "WebP/AVIF Budgets & CI Audit",
    description:
      "Enforce hard --max-kb image weight budgets with binary-search quality fitting, 3-color palette flattening, and static broken-image detection in CI.",
    readTime: "5 min",
    primaryQuery: "webp avif cli batch optimize max kb",
  },
  {
    slug: "ai-coding-agent-images",
    href: "/guides/ai-coding-agent-images",
    tag: "AI Agents",
    title: "Deterministic Image Workflows for Claude Code, Codex, and Cursor",
    shortTitle: "AI Coding Agent Image Workflow",
    description:
      "Stop AI coding agents from inventing broken image URLs or crude inline SVGs. Wire SKILL.md + structured JSON CLI fulfillment for visuals, stock, and audits.",
    readTime: "5 min",
    primaryQuery: "ai coding agent image workflow claude code cursor",
  },
];
