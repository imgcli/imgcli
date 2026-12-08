import { validationError } from "../../core/errors.js";
import { imageFileToDataUri, renderStudioBackdrop } from "../recipes/render.js";
import { h, type SatoriNode } from "../recipes/types.js";
import { clamp, easeOutCubic, easeOutExpo, interpolate, spring } from "./easing.js";
import { backdropPngToRgba } from "./encode.js";
import type { MakeMotionOptions, MotionTemplateMeta } from "./types.js";

export interface MotionPreparedContext {
  width: number;
  height: number;
  fps: number;
  totalFrames: number;
  backdropRgba?: Buffer;
  screenshotDataUri?: string;
}

export interface MotionTemplateHandler {
  meta: MotionTemplateMeta;
  prepare(
    opts: MakeMotionOptions,
    dims: { width: number; height: number; fps: number; totalFrames: number },
  ): Promise<MotionPreparedContext>;
  renderFrame(frame: number, ctx: MotionPreparedContext, opts: MakeMotionOptions): SatoriNode;
}

function parseAccent(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const clean = raw.trim();
  if (/^#[0-9a-fA-F]{3,6}$/.test(clean)) return clean;
  if (/^[0-9a-fA-F]{3,6}$/.test(clean)) return `#${clean}`;
  return fallback;
}

function fontStack(opts: MakeMotionOptions, base: string): string {
  return opts.font ? `CustomFont, ${base}` : base;
}

function formatAnimatedStat(raw: string, progress: number): string {
  const match = raw.trim().match(/^([^0-9.-]*)(-?\d+(?:\.\d+)?)(.*)$/);
  if (!match) return raw.trim();
  const prefix = match[1] ?? "";
  const numStr = match[2] ?? "0";
  const suffix = match[3] ?? "";
  const target = Number(numStr);
  if (!Number.isFinite(target)) return raw.trim();
  const decimals = numStr.includes(".") ? (numStr.split(".")[1]?.length ?? 0) : 0;
  const current = target * clamp(progress, 0, 1);
  const formatted = decimals > 0 ? current.toFixed(decimals) : String(Math.round(current));
  return `${prefix}${formatted}${suffix}`;
}

function pickTitleSize(text: string, shortSz: number, medSz: number, longSz: number): number {
  const len = text.trim().length;
  if (len <= 28) return shortSz;
  if (len <= 52) return medSz;
  return longSz;
}

// ============================================================================
// 1. motion-launch - Kinetic Product Launch Title Reveal
// ============================================================================
const motionLaunch: MotionTemplateHandler = {
  meta: {
    id: "motion-launch",
    name: "Kinetic Product Launch Reveal",
    category: "launch",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4,
    summary:
      "Spring-animated dark glass launch video with kinetic typography, glowing CLI install pill, and bottom progress sweep.",
    example:
      'imgcli motion motion-launch --brand "Imgcli" --title "Premium Visual Assets for AI Agents" --subtitle "Create images, motion graphics, and videos from one CLI." --cmd "npm install -g @imgcli/cli" -o launch.mp4',
    params: [
      { flag: "--title <text>", required: true, description: "Primary kinetic headline" },
      { flag: "--brand <text>", description: "Brand or project name", defaultValue: "Imgcli" },
      { flag: "--subtitle <text>", description: "Concise supporting subtitle" },
      { flag: "--tag <text>", description: "Top-right pill label", defaultValue: "LAUNCH" },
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
  },
  async prepare(opts, dims) {
    const accent = parseAccent(opts.accent, "#7c3aed");
    const png = await renderStudioBackdrop(dims.width, dims.height, opts.bg ?? "obsidian", accent);
    const backdropRgba = await backdropPngToRgba(png, dims.width, dims.height);
    return { ...dims, backdropRgba };
  },
  renderFrame(frame, ctx, opts) {
    const brand = opts.brand?.trim() || "Imgcli";
    const title = opts.title?.trim() || "Premium Visual Assets for AI Agents";
    const subtitle =
      opts.subtitle?.trim() ||
      "Create deterministic images, motion graphics, and videos from one CLI.";
    const tag = opts.tag?.trim() || "OPEN SOURCE · MIT";
    const cmd = opts.cmd?.trim() || "npm install -g @imgcli/cli";
    const accent = parseAccent(opts.accent, "#7c3aed");
    const sans = fontStack(opts, "Inter");
    const mono = fontStack(opts, "JetBrains Mono");

    const cardIn = spring({ frame, fps: ctx.fps, delayFrames: 0, damping: 22, stiffness: 150 });
    const headIn = spring({ frame, fps: ctx.fps, delayFrames: 6, damping: 20, stiffness: 160 });
    const titleIn = spring({ frame, fps: ctx.fps, delayFrames: 12, damping: 22, stiffness: 145 });
    const subIn = spring({ frame, fps: ctx.fps, delayFrames: 22, damping: 22, stiffness: 145 });
    const cmdIn = spring({ frame, fps: ctx.fps, delayFrames: 32, damping: 18, stiffness: 170 });

    const progressPct = interpolate(frame, [0, ctx.totalFrames - 1], [0, 100], easeOutCubic);
    const cursorOn = Math.floor(frame / 12) % 2 === 0;
    const titleSize = pickTitleSize(title, 64, 54, 46);

    return h(
      "div",
      {
        style: {
          display: "flex",
          width: ctx.width,
          height: ctx.height,
          padding: 46,
          boxSizing: "border-box",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: sans,
        },
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            padding: "52px 58px 42px",
            boxSizing: "border-box",
            borderRadius: 24,
            background: "rgba(11, 13, 20, 0.78)",
            border: "1px solid rgba(255,255,255,0.12)",
            opacity: clamp(cardIn, 0, 1),
            transform: `translateY(${Math.round((1 - cardIn) * 20)}px)`,
          },
        },
        // Top bar
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              opacity: clamp(headIn, 0, 1),
              transform: `translateY(${Math.round((1 - headIn) * 14)}px)`,
            },
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 14 } },
            h(
              "div",
              {
                style: {
                  display: "flex",
                  width: 36,
                  height: 36,
                  borderRadius: 9,
                  background: accent,
                  color: "#ffffff",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 18,
                  fontWeight: 700,
                },
              },
              brand[0]?.toUpperCase() ?? "I",
            ),
            h(
              "span",
              {
                style: {
                  fontSize: 22,
                  fontWeight: 600,
                  color: "#f8fafc",
                  letterSpacing: "-0.02em",
                },
              },
              brand,
            ),
          ),
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "8px 16px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.14)",
                fontFamily: mono,
                fontSize: 13,
                color: "#d4d8e8",
                letterSpacing: "0.06em",
              },
            },
            h("div", {
              style: {
                width: 8,
                height: 8,
                borderRadius: 999,
                background: accent,
              },
            }),
            tag,
          ),
        ),
        // Center hero copy
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 18, maxWidth: 960 } },
          h(
            "div",
            {
              style: {
                fontSize: titleSize,
                fontWeight: 700,
                lineHeight: 1.07,
                letterSpacing: "-0.035em",
                color: "#ffffff",
                opacity: clamp(titleIn, 0, 1),
                transform: `translateY(${Math.round((1 - titleIn) * 28)}px)`,
              },
            },
            title,
          ),
          h(
            "div",
            {
              style: {
                fontSize: 24,
                lineHeight: 1.42,
                color: "#a1a8c0",
                maxWidth: 820,
                opacity: clamp(subIn, 0, 1),
                transform: `translateY(${Math.round((1 - subIn) * 18)}px)`,
              },
            },
            subtitle,
          ),
        ),
        // Bottom command pill + hairline sweep
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 22 } },
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                opacity: clamp(cmdIn, 0, 1),
                transform: `translateY(${Math.round((1 - cmdIn) * 16)}px)`,
              },
            },
            h(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "13px 20px",
                  borderRadius: 12,
                  background: "rgba(255,255,255,0.06)",
                  border: "1px solid rgba(255,255,255,0.14)",
                  fontFamily: mono,
                  fontSize: 19,
                  color: "#f1f5f9",
                },
              },
              h("span", { style: { color: accent, fontWeight: 700 } }, "$"),
              h("span", {}, cmd),
              h("div", {
                style: {
                  width: 9,
                  height: 20,
                  borderRadius: 2,
                  background: accent,
                  opacity: cursorOn ? 0.95 : 0.15,
                },
              }),
            ),
            h(
              "span",
              { style: { fontFamily: mono, fontSize: 14, color: "#7f87a3" } },
              opts.footer?.trim() || "imgcli.com",
            ),
          ),
          h(
            "div",
            {
              style: {
                display: "flex",
                width: "100%",
                height: 3,
                borderRadius: 999,
                background: "rgba(255,255,255,0.08)",
                overflow: "hidden",
              },
            },
            h("div", {
              style: {
                width: `${progressPct.toFixed(1)}%`,
                height: "100%",
                background: accent,
                borderRadius: 999,
              },
            }),
          ),
        ),
      ),
    );
  },
};

// ============================================================================
// 2. motion-terminal - Animated CLI Typing & Output Demo
// ============================================================================
const motionTerminal: MotionTemplateHandler = {
  meta: {
    id: "motion-terminal",
    name: "Animated Terminal Typing Demo",
    category: "terminal",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4.5,
    summary:
      "Realistic character-by-character CLI typing demo inside a studio terminal window with sequential green-dot output lines.",
    example:
      'imgcli motion motion-terminal --title "Render visuals straight from your terminal" --cmd "imgcli make og-ambient --title Launch -o og.webp" --output-text "Rendered og-ambient (1200x630 webp, 18.8 KB)|Audited public/ (0 errors, 0 warnings)" -o terminal.mp4',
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
      { flag: "--tag <text>", description: "Terminal tab title", defaultValue: "zsh · imgcli" },
      { flag: "--accent <hex>", description: "Prompt & cursor hex", defaultValue: "#22c55e" },
    ],
  },
  async prepare(opts, dims) {
    const accent = parseAccent(opts.accent, "#22c55e");
    const png = await renderStudioBackdrop(dims.width, dims.height, opts.bg ?? "obsidian", accent);
    const backdropRgba = await backdropPngToRgba(png, dims.width, dims.height);
    return { ...dims, backdropRgba };
  },
  renderFrame(frame, ctx, opts) {
    const brand = opts.brand?.trim() || "Imgcli";
    const title = opts.title?.trim() || "Render visuals straight from your terminal";
    const cmd = opts.cmd?.trim() || 'imgcli make og-ambient --title "Launch v1.0" -o og.webp';
    const outputs = (
      opts.outputText?.trim() ||
      "Loaded bundled OFL fonts (Inter, Instrument Serif, JetBrains Mono)|Rendered og-ambient (1200x630 webp, 18.8 KB) in 182ms|Audited public/ (0 broken refs, 0 errors)"
    )
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const tag = opts.tag?.trim() || "zsh · 120x36";
    const accent = parseAccent(opts.accent, "#22c55e");
    const sans = fontStack(opts, "Inter");
    const mono = fontStack(opts, "JetBrains Mono");

    const topIn = spring({ frame, fps: ctx.fps, delayFrames: 0, damping: 22, stiffness: 160 });
    const winIn = spring({ frame, fps: ctx.fps, delayFrames: 6, damping: 20, stiffness: 150 });

    const typeStart = 16;
    const typeEnd = Math.min(
      Math.round(ctx.totalFrames * 0.52),
      typeStart + Math.max(24, cmd.length),
    );
    const typedCount = Math.round(interpolate(frame, [typeStart, typeEnd], [0, cmd.length]));
    const typedCmd = cmd.slice(0, typedCount);
    const typingDone = frame >= typeEnd + 4;
    const cursorOn = !typingDone || Math.floor(frame / 10) % 2 === 0;

    const badgeIn = spring({
      frame,
      fps: ctx.fps,
      delayFrames: typeEnd + 8 + outputs.length * 10,
      damping: 18,
      stiffness: 170,
    });

    return h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          width: ctx.width,
          height: ctx.height,
          padding: "48px 64px 52px",
          boxSizing: "border-box",
          justifyContent: "space-between",
          fontFamily: sans,
        },
      },
      // Top heading
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            gap: 10,
            opacity: clamp(topIn, 0, 1),
            transform: `translateY(${Math.round((1 - topIn) * 16)}px)`,
          },
        },
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontFamily: mono,
              fontSize: 14,
              color: accent,
              letterSpacing: "0.08em",
            },
          },
          h("div", { style: { width: 8, height: 8, borderRadius: 999, background: accent } }),
          brand.toUpperCase(),
        ),
        h(
          "div",
          {
            style: {
              fontSize: pickTitleSize(title, 44, 38, 34),
              fontWeight: 700,
              letterSpacing: "-0.03em",
              lineHeight: 1.12,
              color: "#ffffff",
            },
          },
          title,
        ),
      ),
      // Terminal window
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            width: "100%",
            height: 468,
            borderRadius: 18,
            background: "#0d1017",
            border: "1px solid rgba(255,255,255,0.13)",
            overflow: "hidden",
            opacity: clamp(winIn, 0, 1),
            transform: `translateY(${Math.round((1 - winIn) * 28)}px)`,
          },
        },
        // Window titlebar
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 20px",
              boxSizing: "border-box",
              background: "rgba(255,255,255,0.03)",
              borderBottom: "1px solid rgba(255,255,255,0.08)",
            },
          },
          h(
            "div",
            { style: { display: "flex", gap: 8 } },
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#ef4444" },
            }),
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#f59e0b" },
            }),
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#22c55e" },
            }),
          ),
          h("span", { style: { fontFamily: mono, fontSize: 13, color: "#8088a3" } }, tag),
          h("div", { style: { width: 52 } }),
        ),
        // Terminal content
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              flex: 1,
              padding: "28px 32px 26px",
              boxSizing: "border-box",
              fontFamily: mono,
            },
          },
          h(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: 22 } },
            // Typed command line
            h(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                  fontSize: 21,
                  lineHeight: 1.45,
                  color: "#f8fafc",
                },
              },
              h("span", { style: { color: accent, fontWeight: 700 } }, "$"),
              h("span", {}, typedCmd),
              !typingDone
                ? h("div", {
                    style: {
                      width: 11,
                      height: 24,
                      borderRadius: 2,
                      background: accent,
                      opacity: cursorOn ? 1 : 0.2,
                    },
                  })
                : h("div", { style: { width: 1, height: 1 } }),
            ),
            // Sequential outputs
            h(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 15, marginTop: 6 } },
              ...outputs.map((line, idx) => {
                const lineIn = spring({
                  frame,
                  fps: ctx.fps,
                  delayFrames: typeEnd + 6 + idx * 10,
                  damping: 20,
                  stiffness: 180,
                });
                return h(
                  "div",
                  {
                    style: {
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      fontSize: 18,
                      color: "#c5cbe0",
                      opacity: clamp(lineIn, 0, 1),
                      transform: `translateX(${Math.round((1 - lineIn) * -18)}px)`,
                    },
                  },
                  h("div", {
                    style: {
                      width: 9,
                      height: 9,
                      borderRadius: 999,
                      background: accent,
                      flexShrink: 0,
                    },
                  }),
                  h("span", {}, line),
                );
              }),
            ),
          ),
          // Status footer pill inside terminal
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                paddingTop: 16,
                borderTop: "1px solid rgba(255,255,255,0.07)",
                opacity: clamp(badgeIn, 0, 1),
                transform: `translateY(${Math.round((1 - badgeIn) * 10)}px)`,
              },
            },
            h(
              "span",
              { style: { fontSize: 14, color: "#7c849f" } },
              "exit code 0 · deterministic output",
            ),
            h(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "6px 14px",
                  borderRadius: 999,
                  background: "rgba(34, 197, 94, 0.14)",
                  border: "1px solid rgba(34, 197, 94, 0.35)",
                  fontSize: 13,
                  color: "#86efac",
                },
              },
              h("div", {
                style: { width: 7, height: 7, borderRadius: 999, background: "#22c55e" },
              }),
              "READY TO SHIP",
            ),
          ),
        ),
      ),
    );
  },
};

// ============================================================================
// 3. motion-metrics - Animated KPI Counter & 2x2 Bento Stats
// ============================================================================
const motionMetrics: MotionTemplateHandler = {
  meta: {
    id: "motion-metrics",
    name: "Animated KPI Bento Counter",
    category: "metrics",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4,
    summary:
      "Split studio composition with staggered 2x2 metric cards, smooth animated count-up numbers, and progress bars.",
    example:
      'imgcli motion motion-metrics --brand "Imgcli" --title "Built for speed and zero bloat." --stats "182ms|Local render,19|Visual recipes,0|Browser deps,100%|MIT open source" -o metrics.mp4',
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
  },
  async prepare(opts, dims) {
    const accent = parseAccent(opts.accent, "#6366f1");
    const png = await renderStudioBackdrop(dims.width, dims.height, opts.bg ?? "obsidian", accent);
    const backdropRgba = await backdropPngToRgba(png, dims.width, dims.height);
    return { ...dims, backdropRgba };
  },
  renderFrame(frame, ctx, opts) {
    const brand = opts.brand?.trim() || "Imgcli";
    const title = opts.title?.trim() || "Built for speed and zero bloat.";
    const subtitle =
      opts.subtitle?.trim() || "Deterministic images, motion graphics, and audits from one CLI.";
    const accent = parseAccent(opts.accent, "#6366f1");
    const sans = fontStack(opts, "Inter");
    const mono = fontStack(opts, "JetBrains Mono");

    const parsedStats = (
      opts.stats?.trim() ||
      "182ms|Local render,19|Visual recipes,0|Headless Chrome,100%|MIT open source"
    )
      .split(",")
      .map((pair) => {
        const [val, label] = pair.split("|").map((s) => s.trim());
        return { val: val || "0", label: label || "Metric" };
      })
      .slice(0, 4);

    const leftIn = spring({ frame, fps: ctx.fps, delayFrames: 0, damping: 22, stiffness: 150 });
    const barFills = [86, 94, 72, 100];

    return h(
      "div",
      {
        style: {
          display: "flex",
          width: ctx.width,
          height: ctx.height,
          padding: 58,
          boxSizing: "border-box",
          gap: 48,
          alignItems: "center",
          fontFamily: sans,
        },
      },
      // Left column
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            width: 440,
            gap: 20,
            opacity: clamp(leftIn, 0, 1),
            transform: `translateY(${Math.round((1 - leftIn) * 24)}px)`,
          },
        },
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontFamily: mono,
              fontSize: 13,
              color: "#a5b4fc",
              letterSpacing: "0.08em",
            },
          },
          h("div", { style: { width: 8, height: 8, borderRadius: 999, background: accent } }),
          `${brand.toUpperCase()} · BENCHMARKS`,
        ),
        h(
          "div",
          {
            style: {
              fontSize: pickTitleSize(title, 52, 44, 38),
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: "#ffffff",
            },
          },
          title,
        ),
        h("div", { style: { fontSize: 20, lineHeight: 1.5, color: "#9ba3bc" } }, subtitle),
      ),
      // Right 2x2 bento grid
      h(
        "div",
        {
          style: {
            display: "flex",
            flexWrap: "wrap",
            width: 676,
            gap: 20,
          },
        },
        ...parsedStats.map((stat, idx) => {
          const cardIn = spring({
            frame,
            fps: ctx.fps,
            delayFrames: 10 + idx * 8,
            damping: 20,
            stiffness: 160,
          });
          const countT = interpolate(frame, [14 + idx * 8, 56 + idx * 8], [0, 1], easeOutExpo);
          const displayVal = formatAnimatedStat(stat.val, countT);
          const fillPct = Math.round((barFills[idx] ?? 85) * countT);

          return h(
            "div",
            {
              style: {
                display: "flex",
                flexDirection: "column",
                justifyContent: "space-between",
                width: 328,
                height: 248,
                padding: "28px 30px",
                boxSizing: "border-box",
                borderRadius: 20,
                background: "rgba(15, 18, 28, 0.84)",
                border: "1px solid rgba(255,255,255,0.11)",
                opacity: clamp(cardIn, 0, 1),
                transform: `translateY(${Math.round((1 - cardIn) * 28)}px)`,
              },
            },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
              h(
                "span",
                { style: { fontFamily: mono, fontSize: 13, color: "#7f87a3" } },
                `0${idx + 1}`,
              ),
              h("div", {
                style: { width: 10, height: 10, borderRadius: 999, background: accent },
              }),
            ),
            h(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 6 } },
              h(
                "div",
                {
                  style: {
                    fontSize: 52,
                    fontWeight: 700,
                    letterSpacing: "-0.03em",
                    lineHeight: 1.05,
                    color: "#ffffff",
                  },
                },
                displayVal,
              ),
              h("div", { style: { fontSize: 17, color: "#a5adc6" } }, stat.label),
            ),
            h(
              "div",
              {
                style: {
                  display: "flex",
                  width: "100%",
                  height: 5,
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.08)",
                  overflow: "hidden",
                },
              },
              h("div", {
                style: {
                  width: `${fillPct}%`,
                  height: "100%",
                  borderRadius: 999,
                  background: accent,
                },
              }),
            ),
          );
        }),
      ),
    );
  },
};

// ============================================================================
// 4. motion-changelog - Sequential Release Changelog Reveal
// ============================================================================
const motionChangelog: MotionTemplateHandler = {
  meta: {
    id: "motion-changelog",
    name: "Release Changelog Kinetic Video",
    category: "changelog",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4.5,
    summary:
      "Structured 16:9 product release video where the version badge stamps in and changelog highlights reveal sequentially.",
    example:
      'imgcli motion motion-changelog --brand "Imgcli" --release "v1.0.0" --title "Images & Motion Graphics CLI" --bullets "14 visual image recipes|5 spring-physics motion templates|Remotion TSX export & SKILL.md" -o release.mp4',
    params: [
      { flag: "--title <text>", required: true, description: "Release headline" },
      { flag: "--release <ver>", description: "Version badge string", defaultValue: "v1.0.0" },
      { flag: "--bullets <a|b|c>", description: "Pipe-separated release highlights (up to 4)" },
      { flag: "--brand <text>", description: "Product name", defaultValue: "Imgcli" },
      { flag: "--footer <text>", description: "Footer URL", defaultValue: "imgcli.com" },
      { flag: "--accent <hex>", description: "Highlight hex", defaultValue: "#7c3aed" },
    ],
  },
  async prepare(opts, dims) {
    const accent = parseAccent(opts.accent, "#7c3aed");
    const png = await renderStudioBackdrop(
      dims.width,
      dims.height,
      opts.bg ?? "mesh-violet",
      accent,
    );
    const backdropRgba = await backdropPngToRgba(png, dims.width, dims.height);
    return { ...dims, backdropRgba };
  },
  renderFrame(frame, ctx, opts) {
    const brand = opts.brand?.trim() || "Imgcli";
    const release = opts.release?.trim() || "v1.0.0";
    const title = opts.title?.trim() || "Images & Motion Graphics Engine";
    const bullets = (
      opts.bullets?.trim() ||
      "14 visual image recipes (10 offline zero-key + 4 BYOK AI art)|5 spring-physics motion templates (MP4, WebM, GIF, animated WebP)|Remotion TSX export + Claude Code / Codex / Cursor SKILL.md"
    )
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const footer = opts.footer?.trim() || "imgcli.com/motion";
    const accent = parseAccent(opts.accent, "#7c3aed");
    const sans = fontStack(opts, "Inter");
    const mono = fontStack(opts, "JetBrains Mono");

    const badgeIn = spring({ frame, fps: ctx.fps, delayFrames: 2, damping: 16, stiffness: 190 });
    const titleIn = spring({ frame, fps: ctx.fps, delayFrames: 10, damping: 22, stiffness: 155 });
    const footIn = spring({ frame, fps: ctx.fps, delayFrames: 55, damping: 22, stiffness: 140 });

    return h(
      "div",
      {
        style: {
          display: "flex",
          width: ctx.width,
          height: ctx.height,
          padding: 48,
          boxSizing: "border-box",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: sans,
        },
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            padding: "48px 56px",
            boxSizing: "border-box",
            borderRadius: 24,
            background: "rgba(11, 13, 21, 0.82)",
            border: "1px solid rgba(255,255,255,0.12)",
          },
        },
        // Header row
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 16 } },
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: 14,
                opacity: clamp(badgeIn, 0, 1),
                transform: `translateY(${Math.round((1 - badgeIn) * 14)}px)`,
              },
            },
            h(
              "span",
              {
                style: {
                  padding: "7px 16px",
                  borderRadius: 999,
                  background: accent,
                  color: "#ffffff",
                  fontFamily: mono,
                  fontSize: 15,
                  fontWeight: 700,
                },
              },
              release,
            ),
            h(
              "span",
              {
                style: {
                  fontFamily: mono,
                  fontSize: 15,
                  color: "#a4acc4",
                  letterSpacing: "0.06em",
                },
              },
              `${brand.toUpperCase()} RELEASE`,
            ),
          ),
          h(
            "div",
            {
              style: {
                fontSize: pickTitleSize(title, 50, 44, 38),
                fontWeight: 700,
                letterSpacing: "-0.03em",
                lineHeight: 1.1,
                color: "#ffffff",
                opacity: clamp(titleIn, 0, 1),
                transform: `translateY(${Math.round((1 - titleIn) * 22)}px)`,
              },
            },
            title,
          ),
        ),
        // Bullet cards staggered
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 14 } },
          ...bullets.map((item, idx) => {
            const rowIn = spring({
              frame,
              fps: ctx.fps,
              delayFrames: 22 + idx * 12,
              damping: 20,
              stiffness: 165,
            });
            return h(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  gap: 16,
                  padding: "18px 22px",
                  boxSizing: "border-box",
                  borderRadius: 14,
                  background: "rgba(255,255,255,0.05)",
                  border: "1px solid rgba(255,255,255,0.09)",
                  opacity: clamp(rowIn, 0, 1),
                  transform: `translateX(${Math.round((1 - rowIn) * -32)}px)`,
                },
              },
              h("div", {
                style: {
                  width: 12,
                  height: 12,
                  borderRadius: 999,
                  background: accent,
                  flexShrink: 0,
                },
              }),
              h(
                "span",
                { style: { fontSize: 21, color: "#eef2ff", fontWeight: 500, lineHeight: 1.35 } },
                item,
              ),
            );
          }),
        ),
        // Footer
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontFamily: mono,
              fontSize: 14,
              color: "#8088a3",
              opacity: clamp(footIn, 0, 1),
            },
          },
          h("span", {}, footer),
          h("span", {}, "npx @imgcli/cli"),
        ),
      ),
    );
  },
};

// ============================================================================
// 5. motion-browser - Animated Browser Screenshot Reveal
// ============================================================================
const motionBrowser: MotionTemplateHandler = {
  meta: {
    id: "motion-browser",
    name: "Animated Browser Screenshot Reveal",
    category: "mockup",
    width: 1280,
    height: 720,
    fps: 30,
    durationSec: 4,
    summary:
      "Turns any static UI screenshot into a silky 30fps studio launch video with spring-lifted browser chrome and smooth floating reveal.",
    example:
      'imgcli motion motion-browser --input screen.png --url "app.example.com" --title "Ship polished product clips in seconds" --bg aurora -o browser-reveal.mp4',
    params: [
      { flag: "--input <path>", required: true, description: "Raw UI screenshot PNG/WebP/JPEG" },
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
  },
  async prepare(opts, dims) {
    if (!opts.input) {
      throw validationError(
        "motion-browser requires --input <screenshot.png>.",
        "Pass a local PNG/WebP/JPEG screenshot via --input.",
        "MISSING_REQUIRED_OPTION",
      );
    }
    const accent = parseAccent(opts.accent, "#7c3aed");
    const [png, screenshotDataUri] = await Promise.all([
      renderStudioBackdrop(dims.width, dims.height, opts.bg ?? "aurora", accent),
      imageFileToDataUri(opts.input, {
        width: 1080,
        height: 540,
        fit: "cover",
        position: "top",
      }),
    ]);
    const backdropRgba = await backdropPngToRgba(png, dims.width, dims.height);
    return { ...dims, backdropRgba, screenshotDataUri };
  },
  renderFrame(frame, ctx, opts) {
    const title = opts.title?.trim() || "Turn raw screenshots into studio launch videos";
    const subtitle = opts.subtitle?.trim() || "Zero headless browser · Spring-physics CLI motion";
    const url = opts.url?.trim() || "imgcli.com";
    const isLight = opts.theme === "light";
    const sans = fontStack(opts, "Inter");
    const mono = fontStack(opts, "JetBrains Mono");

    const headIn = spring({ frame, fps: ctx.fps, delayFrames: 0, damping: 22, stiffness: 155 });
    const winIn = spring({ frame, fps: ctx.fps, delayFrames: 8, damping: 19, stiffness: 135 });
    const floatY = Math.sin((frame / Math.max(1, ctx.totalFrames)) * Math.PI * 2) * 5;
    const winY = Math.round((1 - winIn) * 85 + floatY * clamp(winIn, 0, 1));

    const chromeBg = isLight ? "#f4f4f6" : "#11131b";
    const chromeBorder = isLight ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.14)";
    const urlBg = isLight ? "rgba(0,0,0,0.06)" : "rgba(255,255,255,0.07)";
    const urlFg = isLight ? "#525563" : "#9ca3bb";

    return h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          width: ctx.width,
          height: ctx.height,
          padding: "38px 72px 0",
          boxSizing: "border-box",
          alignItems: "center",
          fontFamily: sans,
        },
      },
      // Header above browser
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            marginBottom: 26,
            opacity: clamp(headIn, 0, 1),
            transform: `translateY(${Math.round((1 - headIn) * -14)}px)`,
          },
        },
        h(
          "div",
          {
            style: {
              fontSize: pickTitleSize(title, 36, 32, 28),
              fontWeight: 700,
              letterSpacing: "-0.025em",
              color: "#ffffff",
            },
          },
          title,
        ),
        h("div", { style: { fontSize: 17, color: "rgba(255,255,255,0.72)" } }, subtitle),
      ),
      // Animated browser window
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            width: 1080,
            height: 586,
            borderRadius: "16px 16px 0 0",
            background: chromeBg,
            border: `1px solid ${chromeBorder}`,
            borderBottom: "none",
            overflow: "hidden",
            opacity: clamp(winIn, 0, 1),
            transform: `translateY(${winY}px)`,
          },
        },
        // Browser chrome top bar
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              height: 46,
              padding: "0 18px",
              boxSizing: "border-box",
              borderBottom: `1px solid ${chromeBorder}`,
            },
          },
          h(
            "div",
            { style: { display: "flex", gap: 8 } },
            h("div", {
              style: { width: 11, height: 11, borderRadius: 999, background: "#ef4444" },
            }),
            h("div", {
              style: { width: 11, height: 11, borderRadius: 999, background: "#f59e0b" },
            }),
            h("div", {
              style: { width: 11, height: 11, borderRadius: 999, background: "#22c55e" },
            }),
          ),
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "5px 24px",
                borderRadius: 7,
                background: urlBg,
                fontFamily: mono,
                fontSize: 13,
                color: urlFg,
              },
            },
            url,
          ),
          h("div", { style: { width: 48 } }),
        ),
        // Screenshot canvas
        ctx.screenshotDataUri
          ? h("img", {
              src: ctx.screenshotDataUri,
              width: 1080,
              height: 540,
              style: { width: 1080, height: 540, objectFit: "cover" },
            })
          : h("div", { style: { width: 1080, height: 540, background: "#090b10" } }),
      ),
    );
  },
};

export const MOTION_TEMPLATES: MotionTemplateHandler[] = [
  motionLaunch,
  motionTerminal,
  motionMetrics,
  motionChangelog,
  motionBrowser,
];
