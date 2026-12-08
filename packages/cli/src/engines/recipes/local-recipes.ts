import { validationError } from "../../core/errors.js";
import {
  compositeForegroundOverBackdrop,
  compositeFramedImage,
  imageFileToDataUri,
  renderStudioBackdrop,
  renderTreeToPng,
} from "./render.js";
import { h, type MakeRecipeOptions, type RecipeMeta, type SatoriNode } from "./types.js";

export interface LocalRecipeHandler {
  meta: RecipeMeta;
  render(opts: MakeRecipeOptions): Promise<Buffer>;
}

function fontStack(opts: MakeRecipeOptions, primary: string): string {
  return opts.font ? `CustomFont, ${primary}` : primary;
}

function pickFontSize(text: string, shortSize: number, medSize: number, longSize: number): number {
  const len = text.trim().length;
  if (len <= 28) return shortSize;
  if (len <= 56) return medSize;
  return longSize;
}

function parseAccent(accent: string | undefined, fallback: string): string {
  if (!accent) return fallback;
  const clean = accent.trim();
  if (/^#[0-9a-fA-F]{3,6}$/.test(clean)) return clean;
  if (/^[0-9a-fA-F]{3,6}$/.test(clean)) return `#${clean}`;
  return fallback;
}

async function buildBrandMark(
  brand: string,
  logoPath: string | undefined,
  accent: string,
  darkSurface: boolean,
  size = 38,
): Promise<SatoriNode> {
  if (logoPath) {
    const uri = await imageFileToDataUri(logoPath, {
      width: size * 2,
      height: size * 2,
      fit: "contain",
    });
    return h(
      "div",
      {
        style: {
          display: "flex",
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.24),
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          background: darkSurface ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)",
        },
      },
      h("img", { src: uri, width: size, height: size, style: { objectFit: "contain" } }),
    );
  }
  const initial = (brand.trim()[0] ?? "I").toUpperCase();
  return h(
    "div",
    {
      style: {
        display: "flex",
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.26),
        background: accent,
        color: "#ffffff",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.round(size * 0.5),
        fontWeight: 700,
        fontFamily: "Inter",
      },
    },
    initial,
  );
}

// ============================================================================
// 1. og-ambient - Floating dark glass dashboard card over optical ambient glow
// ============================================================================
const ogAmbient: LocalRecipeHandler = {
  meta: {
    id: "og-ambient",
    name: "Ambient Dark Glass OG",
    category: "og",
    mode: "local",
    width: 1200,
    height: 630,
    aspect: "1.90:1",
    summary: "Floating translucent obsidian card over soft multi-orb optical glow.",
    requiresApiKey: false,
    example:
      'imgcli make og-ambient --brand "Acme" --title "Ship deterministic visuals from your terminal" --subtitle "Zero headless browser. Pixel-exact typography." --tag "v2.0 Release" -o og.webp',
    params: [
      { flag: "--title <text>", required: true, description: "Primary headline" },
      { flag: "--brand <text>", description: "Brand or project name", defaultValue: "Imgcli" },
      { flag: "--subtitle <text>", description: "Concise supporting line" },
      { flag: "--tag <text>", description: "Top-right pill label", defaultValue: "OPEN SOURCE" },
      { flag: "--footer <text>", description: "Bottom-left URL or command" },
      { flag: "--accent <hex>", description: "Glow & badge accent hex", defaultValue: "#7c3aed" },
      {
        flag: "--bg <preset|hex>",
        description: "obsidian | aurora | mesh-violet | #hex",
        defaultValue: "obsidian",
      },
      { flag: "--logo <path>", description: "Optional brand logo PNG/SVG" },
    ],
  },
  async render(opts) {
    const W = 1200;
    const H = 630;
    const brand = opts.brand ?? opts.runtimeConfig.projectConfig.brand ?? "Imgcli";
    const title = opts.title ?? "Ship sharper visuals from your terminal.";
    const subtitle =
      opts.subtitle ?? "Deterministic layouts, crisp typography, zero browser overhead.";
    const tag = opts.tag ?? "RELEASE";
    const footer = opts.footer ?? `${brand.toLowerCase().replace(/\s+/g, "")}.dev`;
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      "#7c3aed",
    );

    const backdrop = await renderStudioBackdrop(W, H, opts.bg ?? "obsidian", accent);
    const mark = await buildBrandMark(brand, opts.logo, accent, true, 40);
    const titleSize = pickFontSize(title, 62, 52, 42);

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          width: W,
          height: H,
          padding: 46,
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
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
            boxSizing: "border-box",
            borderRadius: 24,
            background: "rgba(13, 15, 22, 0.86)",
            border: "1.5px solid rgba(255, 255, 255, 0.14)",
            padding: "44px 52px",
            boxShadow: "0 28px 80px rgba(0, 0, 0, 0.55)",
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
              width: "100%",
            },
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 14 } },
            mark,
            h(
              "span",
              {
                style: {
                  fontSize: 24,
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
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
                fontFamily: "JetBrains Mono",
                fontSize: 15,
                fontWeight: 500,
                color: "#d4d8e8",
              },
            },
            h("div", { style: { width: 8, height: 8, borderRadius: 999, background: accent } }),
            tag,
          ),
        ),
        // Headline + Subtitle
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 18, maxWidth: 960 } },
          h(
            "div",
            {
              style: {
                fontSize: titleSize,
                fontWeight: 700,
                lineHeight: 1.08,
                letterSpacing: "-0.035em",
                color: "#ffffff",
              },
            },
            title,
          ),
          subtitle
            ? h(
                "div",
                {
                  style: {
                    fontSize: 24,
                    fontWeight: 400,
                    lineHeight: 1.4,
                    color: "#a1a8be",
                    maxWidth: 840,
                  },
                },
                subtitle,
              )
            : null,
        ),
        // Footer bar
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 22,
              borderTop: "1px solid rgba(255, 255, 255, 0.1)",
              fontFamily: "JetBrains Mono",
              fontSize: 17,
              color: "#8c93ab",
            },
          },
          h("span", null, footer),
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 10, color: "#e2e6f3" } },
            h("div", { style: { width: 8, height: 8, borderRadius: 999, background: accent } }),
            h("span", null, "Built with Imgcli"),
          ),
        ),
      ),
    );

    const fg = await renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
    return compositeForegroundOverBackdrop(backdrop, fg);
  },
};

// ============================================================================
// 2. og-editorial - Swiss Archival Paper & Instrument Serif Editorial OG
// ============================================================================
const ogEditorial: LocalRecipeHandler = {
  meta: {
    id: "og-editorial",
    name: "Swiss Editorial Paper OG",
    category: "og",
    mode: "local",
    width: 1200,
    height: 630,
    aspect: "1.90:1",
    summary:
      "Warm archival paper canvas with Instrument Serif display typography and hairline grid.",
    requiresApiKey: false,
    example:
      'imgcli make og-editorial --brand "Field Notes" --title "Designing calm developer tools for the AI era" --tag "ESSAY · NO. 14" --footer "fieldnotes.dev" -o og-editorial.webp',
    params: [
      { flag: "--title <text>", required: true, description: "Editorial display headline" },
      {
        flag: "--brand <text>",
        description: "Publication or brand name",
        defaultValue: "Editorial",
      },
      { flag: "--subtitle <text>", description: "Concise deck / summary line" },
      {
        flag: "--tag <text>",
        description: "Top-right edition or date label",
        defaultValue: "ISSUE 01",
      },
      { flag: "--footer <text>", description: "Bottom-left URL or author" },
      { flag: "--accent <hex>", description: "Accent rule/badge hex", defaultValue: "#c2410c" },
      { flag: "--bg <hex>", description: "Paper tone hex", defaultValue: "#f6f2ea" },
    ],
  },
  async render(opts) {
    const W = 1200;
    const H = 630;
    const brand = opts.brand ?? opts.runtimeConfig.projectConfig.brand ?? "Editorial";
    const title = opts.title ?? "Designing calm software that respects attention.";
    const subtitle = opts.subtitle ?? "";
    const tag = opts.tag ?? "DISPATCH · 2026";
    const footer = opts.footer ?? "imgcli.com";
    const paper =
      opts.bg && /^#?[0-9a-fA-F]{6}$/.test(opts.bg)
        ? opts.bg.startsWith("#")
          ? opts.bg
          : `#${opts.bg}`
        : "#f6f2ea";
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      "#b45309",
    );
    const titleSize = pickFontSize(title, 86, 72, 58);

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          width: W,
          height: H,
          background: paper,
          padding: 36,
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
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
            boxSizing: "border-box",
            border: "1.5px solid #181715",
            padding: "36px 48px",
          },
        },
        // Top editorial masthead rule
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: 20,
              borderBottom: "1px solid rgba(24, 23, 21, 0.2)",
              fontFamily: "JetBrains Mono",
              fontSize: 15,
              letterSpacing: "0.08em",
              color: "#4d4942",
            },
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 10 } },
            h("div", { style: { width: 10, height: 10, background: accent } }),
            brand.toUpperCase(),
          ),
          h("span", null, tag.toUpperCase()),
        ),
        // Giant Instrument Serif center title
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 18, maxWidth: 980 } },
          h(
            "div",
            {
              style: {
                fontFamily: opts.font ? "CustomFont, Instrument Serif" : "Instrument Serif",
                fontSize: titleSize,
                fontWeight: 400,
                lineHeight: 1.02,
                letterSpacing: "-0.02em",
                color: "#151412",
              },
            },
            title,
          ),
          subtitle
            ? h(
                "div",
                {
                  style: {
                    fontSize: 22,
                    fontWeight: 400,
                    lineHeight: 1.45,
                    color: "#57524a",
                    maxWidth: 820,
                  },
                },
                subtitle,
              )
            : null,
        ),
        // Bottom archival strip
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 20,
              borderTop: "1px solid rgba(24, 23, 21, 0.2)",
            },
          },
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                padding: "8px 18px",
                background: "#181715",
                color: paper,
                fontFamily: "JetBrains Mono",
                fontSize: 15,
                borderRadius: 4,
              },
            },
            footer,
          ),
          h(
            "div",
            {
              style: {
                display: "flex",
                fontFamily: "Instrument Serif",
                fontStyle: "italic",
                fontSize: 24,
                color: "#4d4942",
              },
            },
            brand,
          ),
        ),
      ),
    );

    return renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
  },
};

// ============================================================================
// 3. og-terminal - Developer CLI Launch & Command Output Card
// ============================================================================
const ogTerminal: LocalRecipeHandler = {
  meta: {
    id: "og-terminal",
    name: "Developer Terminal OG",
    category: "og",
    mode: "local",
    width: 1200,
    height: 630,
    aspect: "1.90:1",
    summary:
      "Matte obsidian developer card featuring a crisp terminal command & structured output.",
    requiresApiKey: false,
    example:
      'imgcli make og-terminal --brand "Imgcli" --title "Visual recipes for AI coding agents" --cmd "imgcli make og-ambient --title Hello -o og.webp" --output-text "✓ og.webp (1200x630 webp, 24.8 KB, 180ms)" -o og-terminal.webp',
    params: [
      { flag: "--title <text>", required: true, description: "Headline above terminal" },
      {
        flag: "--cmd <text>",
        description: "Shell command shown after `$`",
        defaultValue: "npx @imgcli/cli make og-ambient",
      },
      { flag: "--output-text <text>", description: "Terminal output lines (separate with `|`)" },
      { flag: "--brand <text>", description: "Brand name", defaultValue: "Imgcli" },
      { flag: "--tag <text>", description: "Window tab label", defaultValue: "zsh · 120x36" },
      { flag: "--accent <hex>", description: "Prompt highlight hex", defaultValue: "#22c55e" },
    ],
  },
  async render(opts) {
    const W = 1200;
    const H = 630;
    const brand = opts.brand ?? opts.runtimeConfig.projectConfig.brand ?? "Imgcli";
    const title = opts.title ?? "One CLI command. Production visuals.";
    const cmd = opts.cmd ?? 'imgcli make og-ambient --title "Launch Day" -o og.webp';
    const outputLines = (
      opts.outputText ??
      "• Rendering deterministic Satori + sharp pipeline...|✓ public/og.webp  1200x630 webp  24.6 KB  (184ms)|✓ blurDataURL ready (118 B)"
    )
      .split("|")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 4);
    const tag = opts.tag ?? "zsh";
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      "#22c55e",
    );
    const backdrop = await renderStudioBackdrop(W, H, opts.bg ?? "obsidian", accent);
    const mark = await buildBrandMark(brand, opts.logo, accent, true, 34);

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: W,
          height: H,
          padding: "44px 54px",
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
        },
      },
      // Top header
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: 14 } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 12 } },
          mark,
          h("span", { style: { fontSize: 22, fontWeight: 600, color: "#e5e7eb" } }, brand),
        ),
        h(
          "div",
          {
            style: {
              fontSize: pickFontSize(title, 52, 44, 36),
              fontWeight: 700,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              color: "#ffffff",
              maxWidth: 1020,
            },
          },
          title,
        ),
      ),
      // Floating terminal window
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            width: "100%",
            borderRadius: 18,
            background: "#11131b",
            border: "1.5px solid rgba(255,255,255,0.14)",
            boxShadow: "0 24px 64px rgba(0,0,0,0.6)",
            overflow: "hidden",
          },
        },
        // Window bar
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "14px 20px",
              background: "#171a24",
              borderBottom: "1px solid rgba(255,255,255,0.08)",
            },
          },
          h(
            "div",
            { style: { display: "flex", gap: 8 } },
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#3f4456" },
            }),
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#3f4456" },
            }),
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#3f4456" },
            }),
          ),
          h(
            "span",
            { style: { fontFamily: "JetBrains Mono", fontSize: 14, color: "#8c93ab" } },
            `${brand.toLowerCase()} - ${tag}`,
          ),
          h("div", { style: { width: 48 } }),
        ),
        // Body
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              gap: 14,
              padding: "26px 28px 30px",
              fontFamily: "JetBrains Mono",
              fontSize: 19,
              lineHeight: 1.5,
            },
          },
          h(
            "div",
            { style: { display: "flex", gap: 12, color: "#ffffff" } },
            h("span", { style: { color: accent, fontWeight: 500 } }, "$"),
            h("span", null, cmd),
          ),
          ...outputLines.map((line) => {
            const isOk = line.startsWith("✓") || line.toLowerCase().startsWith("[ok]");
            const isBullet = line.startsWith("•");
            const cleanLine = line.replace(/^(?:✓|\[ok\]|•)\s*/i, "");
            return h(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  color: isOk ? "#86efac" : "#9aa1b8",
                  fontSize: 17,
                },
              },
              isOk
                ? h("div", {
                    style: {
                      width: 9,
                      height: 9,
                      borderRadius: 999,
                      background: "#4ade80",
                      flexShrink: 0,
                    },
                  })
                : isBullet
                  ? h("div", {
                      style: {
                        width: 7,
                        height: 7,
                        borderRadius: 999,
                        background: "#64748b",
                        flexShrink: 0,
                      },
                    })
                  : null,
              h("span", null, cleanLine),
            );
          }),
        ),
      ),
    );

    const fg = await renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
    return compositeForegroundOverBackdrop(backdrop, fg);
  },
};

// ============================================================================
// 4. og-bento - Split Metric & Feature Bento Grid OG
// ============================================================================
const ogBento: LocalRecipeHandler = {
  meta: {
    id: "og-bento",
    name: "Metric Bento Grid OG",
    category: "og",
    mode: "local",
    width: 1200,
    height: 630,
    aspect: "1.90:1",
    summary: "High-contrast split layout pairing a headline with a 2x2 stat or feature bento grid.",
    requiresApiKey: false,
    example:
      'imgcli make og-bento --brand "Imgcli" --title "Zero-browser visual engine" --subtitle "Built for CI, CLIs, and AI coding agents." --stats "180ms|Local render,0|API keys needed,14|Visual recipes,MIT|Open source" -o og-bento.webp',
    params: [
      { flag: "--title <text>", required: true, description: "Left-column headline" },
      { flag: "--stats <k|v,...>", description: "Up to 4 comma-separated `Value|Label` cards" },
      { flag: "--brand <text>", description: "Brand name", defaultValue: "Imgcli" },
      { flag: "--subtitle <text>", description: "Left-column supporting copy" },
      { flag: "--theme <dark|light>", description: "Color theme", defaultValue: "dark" },
      { flag: "--accent <hex>", description: "Card highlight dot hex", defaultValue: "#6366f1" },
    ],
  },
  async render(opts) {
    const W = 1200;
    const H = 630;
    const dark = (opts.theme ?? "dark") !== "light";
    const brand = opts.brand ?? opts.runtimeConfig.projectConfig.brand ?? "Imgcli";
    const title = opts.title ?? "Engineered for visual precision.";
    const subtitle =
      opts.subtitle ?? "Deterministic layouts and pixel-exact output straight from your terminal.";
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      "#6366f1",
    );
    const rawStats =
      opts.stats ?? "180ms|Local render,0|External APIs,14|Built-in recipes,MIT|Open source";
    const statItems = rawStats
      .split(",")
      .map((pair) => {
        const [val, label] = pair.split("|").map((s) => s.trim());
        return { value: val || "-", label: label || "" };
      })
      .slice(0, 4);
    while (statItems.length < 4) {
      statItems.push({ value: "-", label: "" });
    }

    const mark = await buildBrandMark(brand, opts.logo, accent, dark, 36);
    const bg = dark ? "#0a0b10" : "#f6f7fa";
    const cardBg = dark ? "#12141e" : "#ffffff";
    const border = dark ? "#242838" : "#e2e5ee";
    const fg = dark ? "#f8fafc" : "#111218";
    const muted = dark ? "#9aa1b8" : "#55596b";

    const renderCell = (item: { value: string; label: string }) =>
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            flex: 1,
            height: 248,
            boxSizing: "border-box",
            borderRadius: 20,
            background: cardBg,
            border: `1.5px solid ${border}`,
            padding: "28px 26px",
          },
        },
        h("div", { style: { width: 10, height: 10, borderRadius: 999, background: accent } }),
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 6 } },
          h(
            "div",
            {
              style: {
                fontSize: item.value.length > 7 ? 38 : 48,
                fontWeight: 700,
                letterSpacing: "-0.03em",
                color: fg,
                lineHeight: 1.05,
              },
            },
            item.value,
          ),
          h("div", { style: { fontSize: 17, color: muted } }, item.label),
        ),
      );

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          width: W,
          height: H,
          background: bg,
          padding: 52,
          boxSizing: "border-box",
          gap: 44,
          fontFamily: fontStack(opts, "Inter"),
        },
      },
      // Left narrative
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: 500,
            height: "100%",
          },
        },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 12 } },
          mark,
          h("span", { style: { fontSize: 22, fontWeight: 600, color: fg } }, brand),
        ),
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 18 } },
          h(
            "div",
            {
              style: {
                fontSize: pickFontSize(title, 54, 46, 38),
                fontWeight: 700,
                lineHeight: 1.08,
                letterSpacing: "-0.035em",
                color: fg,
              },
            },
            title,
          ),
          h("div", { style: { fontSize: 21, lineHeight: 1.45, color: muted } }, subtitle),
        ),
        h(
          "div",
          { style: { fontFamily: "JetBrains Mono", fontSize: 16, color: muted } },
          opts.footer ?? "imgcli.com",
        ),
      ),
      // Right 2x2 Bento
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            flex: 1,
            gap: 18,
            justifyContent: "center",
          },
        },
        h(
          "div",
          { style: { display: "flex", gap: 18 } },
          renderCell(statItems[0] ?? { value: "-", label: "" }),
          renderCell(statItems[1] ?? { value: "-", label: "" }),
        ),
        h(
          "div",
          { style: { display: "flex", gap: 18 } },
          renderCell(statItems[2] ?? { value: "-", label: "" }),
          renderCell(statItems[3] ?? { value: "-", label: "" }),
        ),
      ),
    );

    return renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
  },
};

// ============================================================================
// 5. og-minimal - Monochrome Typographic Swiss OG (Dark or Light)
// ============================================================================
const ogMinimal: LocalRecipeHandler = {
  meta: {
    id: "og-minimal",
    name: "Monochrome Typographic OG",
    category: "og",
    mode: "local",
    width: 1200,
    height: 630,
    aspect: "1.90:1",
    summary: "High-contrast monochrome display typography over subtle geometric dot grid.",
    requiresApiKey: false,
    example:
      'imgcli make og-minimal --theme light --brand "Imgcli" --title "Less glue. More craft." --tag "DOCS" --footer "imgcli.com/docs" -o og-minimal.webp',
    params: [
      { flag: "--title <text>", required: true, description: "Primary headline" },
      { flag: "--brand <text>", description: "Brand name", defaultValue: "Imgcli" },
      { flag: "--subtitle <text>", description: "Optional concise subtitle" },
      { flag: "--theme <dark|light>", description: "dark or light palette", defaultValue: "dark" },
      { flag: "--tag <text>", description: "Top-right badge" },
      { flag: "--footer <text>", description: "Bottom-left URL or handle" },
    ],
  },
  async render(opts) {
    const W = 1200;
    const H = 630;
    const dark = (opts.theme ?? "dark") !== "light";
    const brand = opts.brand ?? opts.runtimeConfig.projectConfig.brand ?? "Imgcli";
    const title = opts.title ?? "Clarity over clutter.";
    const subtitle = opts.subtitle ?? "";
    const tag = opts.tag ?? "DOCUMENTATION";
    const footer = opts.footer ?? "imgcli.com";
    const bgHex = dark ? "#09090b" : "#ffffff";
    const fg = dark ? "#fafafa" : "#09090b";
    const muted = dark ? "#8e92a4" : "#525563";
    const border = dark ? "#27272a" : "#e4e4e7";

    const backdrop = await renderStudioBackdrop(W, H, bgHex);
    const mark = await buildBrandMark(
      brand,
      opts.logo,
      fg === "#fafafa" ? "#27272a" : "#18181b",
      dark,
      38,
    );

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: W,
          height: H,
          padding: "56px 68px",
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
        },
      },
      h(
        "div",
        { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: 14 } },
          mark,
          h("span", { style: { fontSize: 24, fontWeight: 600, color: fg } }, brand),
        ),
        h(
          "div",
          {
            style: {
              padding: "6px 14px",
              borderRadius: 6,
              border: `1.5px solid ${border}`,
              fontFamily: "JetBrains Mono",
              fontSize: 14,
              color: muted,
            },
          },
          tag,
        ),
      ),
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: 18, maxWidth: 1020 } },
        h(
          "div",
          {
            style: {
              fontSize: pickFontSize(title, 74, 60, 48),
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: "-0.04em",
              color: fg,
            },
          },
          title,
        ),
        subtitle
          ? h("div", { style: { fontSize: 25, color: muted, lineHeight: 1.4 } }, subtitle)
          : null,
      ),
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: 24,
            borderTop: `1.5px solid ${border}`,
            fontFamily: "JetBrains Mono",
            fontSize: 17,
            color: muted,
          },
        },
        h("span", null, footer),
        h(
          "svg",
          { width: 22, height: 22, viewBox: "0 0 24 24", fill: "none" },
          h("path", {
            d: "M5 12h14M13 6l6 6-6 6",
            stroke: fg,
            strokeWidth: 2,
            strokeLinecap: "round",
            strokeLinejoin: "round",
          }),
        ),
      ),
    );

    const fgPng = await renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
    return compositeForegroundOverBackdrop(backdrop, fgPng);
  },
};

// ============================================================================
// 6. shot-browser - Studio Browser Window Screenshot Mockup
// ============================================================================
const shotBrowser: LocalRecipeHandler = {
  meta: {
    id: "shot-browser",
    name: "Studio Browser Mockup",
    category: "mockup",
    mode: "local",
    width: 1600,
    height: 1000,
    aspect: "16:10",
    summary:
      "Frames any raw screenshot inside a crisp browser window with multi-layer drop shadow and studio backdrop.",
    requiresApiKey: false,
    example:
      'imgcli make shot-browser --input raw-screen.png --url "imgcli.com/recipes" --bg aurora --title "Visual Recipe Gallery" -o mockup.webp',
    params: [
      { flag: "--input <path>", required: true, description: "Raw screenshot PNG/WebP/JPEG" },
      { flag: "--url <text>", description: "Address bar label", defaultValue: "imgcli.com" },
      {
        flag: "--bg <preset|hex>",
        description: "obsidian | aurora | warm-stone | mesh-violet | clean-light | #hex",
        defaultValue: "aurora",
      },
      { flag: "--title <text>", description: "Optional studio header title above browser" },
      { flag: "--subtitle <text>", description: "Optional subtitle above browser" },
      { flag: "--theme <dark|light>", description: "Browser chrome theme", defaultValue: "dark" },
      { flag: "--accent <hex>", description: "Backdrop accent hex" },
    ],
  },
  async render(opts) {
    if (!opts.input) {
      throw validationError(
        "`shot-browser` requires --input <screenshotPath>.",
        'Example: imgcli make shot-browser --input screen.png --url "app.example.com" -o mockup.webp',
      );
    }
    const W = 1600;
    const H = 1000;
    const bgPreset = opts.bg ?? "aurora";
    const lightBg = bgPreset === "warm-stone" || bgPreset === "clean-light";
    const chromeDark = (opts.theme ?? (lightBg ? "light" : "dark")) !== "light";
    const url = opts.url ?? "app.imgcli.com";
    const hasHeader = Boolean(opts.title);

    const backdrop = await renderStudioBackdrop(W, H, bgPreset, opts.accent);

    const frameX = 110;
    const frameW = W - frameX * 2; // 1380
    const chromeH = 48;
    const frameY = hasHeader ? 168 : 76;
    const frameH = H - frameY - 68;
    const shotH = frameH - chromeH;

    // Step 1: Render header (optional) + browser window chrome shell via Satori
    const chromeBg = chromeDark ? "#181b25" : "#f3f4f6";
    const chromeBorder = chromeDark ? "rgba(255,255,255,0.14)" : "rgba(17,18,24,0.12)";
    const urlBg = chromeDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)";
    const urlColor = chromeDark ? "#a1a8be" : "#525563";
    const titleColor = lightBg ? "#111218" : "#ffffff";
    const subColor = lightBg ? "#525563" : "#a1a8be";

    const shellTree = h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          width: W,
          height: H,
          fontFamily: fontStack(opts, "Inter"),
        },
      },
      hasHeader
        ? h(
            "div",
            {
              style: {
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                height: frameY,
                padding: "0 120px",
                gap: 8,
              },
            },
            h(
              "div",
              {
                style: {
                  fontSize: 42,
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  color: titleColor,
                },
              },
              opts.title ?? "",
            ),
            opts.subtitle
              ? h("div", { style: { fontSize: 20, color: subColor } }, opts.subtitle)
              : null,
          )
        : h("div", { style: { display: "flex", height: frameY } }),
      // Browser window outer container
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            marginLeft: frameX,
            width: frameW,
            height: frameH,
            borderRadius: 18,
            border: `1.5px solid ${chromeBorder}`,
            background: chromeBg,
            boxShadow: "0 36px 90px rgba(0, 0, 0, 0.52)",
            overflow: "hidden",
          },
        },
        // Chrome bar
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              height: chromeH,
              padding: "0 20px",
              borderBottom: `1px solid ${chromeBorder}`,
            },
          },
          h(
            "div",
            { style: { display: "flex", gap: 8, alignItems: "center" } },
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#ff5f56" },
            }),
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#ffbd2e" },
            }),
            h("div", {
              style: { width: 12, height: 12, borderRadius: 999, background: "#27c93f" },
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
                minWidth: 320,
                borderRadius: 8,
                background: urlBg,
                fontFamily: "JetBrains Mono",
                fontSize: 14,
                color: urlColor,
              },
            },
            url,
          ),
          h("div", { style: { width: 52 } }),
        ),
        // Placeholder content region (screenshot composited accurately below)
        h("div", {
          style: { display: "flex", flex: 1, background: chromeDark ? "#0b0c10" : "#ffffff" },
        }),
      ),
    );

    const shellPng = await renderTreeToPng(shellTree, {
      width: W,
      height: H,
      customFont: opts.font,
    });
    const withShell = await compositeForegroundOverBackdrop(backdrop, shellPng);

    return compositeFramedImage(withShell, opts.input, {
      x: frameX + 2,
      y: frameY + chromeH + 1,
      width: frameW - 4,
      height: shotH - 3,
      radius: 14,
      shadow: false,
    });
  },
};

// ============================================================================
// 7. shot-compare - Side-by-Side Before / After Studio Comparison Card
// ============================================================================
const shotCompare: LocalRecipeHandler = {
  meta: {
    id: "shot-compare",
    name: "Before / After Comparison Card",
    category: "mockup",
    mode: "local",
    width: 1600,
    height: 1000,
    aspect: "16:10",
    summary:
      "Side-by-side studio comparison card highlighting Before vs After visuals with crisp labels.",
    requiresApiKey: false,
    example:
      'imgcli make shot-compare --before raw.png --after polished.png --title "Deterministic Palette Flattening" --before-label "Raw AI Output" --after-label "Imgcli Flattened" -o compare.webp',
    params: [
      { flag: "--before <path>", required: true, description: "Left image path" },
      { flag: "--after <path>", required: true, description: "Right image path" },
      { flag: "--title <text>", description: "Top heading", defaultValue: "Before & After" },
      { flag: "--subtitle <text>", description: "Supporting caption" },
      { flag: "--before-label <text>", description: "Left badge label", defaultValue: "Before" },
      { flag: "--after-label <text>", description: "Right badge label", defaultValue: "After" },
      {
        flag: "--bg <preset|hex>",
        description: "Studio backdrop preset or hex",
        defaultValue: "obsidian",
      },
      {
        flag: "--accent <hex>",
        description: "Right-hand highlight accent",
        defaultValue: "#7c3aed",
      },
    ],
  },
  async render(opts) {
    if (!opts.before || !opts.after) {
      throw validationError(
        "`shot-compare` requires both --before <path> and --after <path>.",
        "Example: imgcli make shot-compare --before old.png --after new.png -o compare.webp",
      );
    }
    const W = 1600;
    const H = 1000;
    const bgPreset = opts.bg ?? "obsidian";
    const lightBg = bgPreset === "warm-stone" || bgPreset === "clean-light";
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      "#7c3aed",
    );
    const title = opts.title ?? "Before & After";
    const subtitle = opts.subtitle ?? "";
    const beforeLabel = opts.beforeLabel ?? "Before";
    const afterLabel = opts.afterLabel ?? "After";

    const backdrop = await renderStudioBackdrop(W, H, bgPreset, accent);
    const padX = 76;
    const gap = 36;
    const cardW = Math.floor((W - padX * 2 - gap) / 2); // 706
    const headerH = subtitle ? 168 : 136;
    const labelBarH = 52;
    const cardH = H - headerH - 64;
    const imgH = cardH - labelBarH - 24;

    const fg = lightBg ? "#111218" : "#ffffff";
    const muted = lightBg ? "#525563" : "#9aa1b8";
    const panelBg = lightBg ? "rgba(255,255,255,0.85)" : "rgba(17,19,27,0.85)";
    const panelBorder = lightBg ? "rgba(17,18,24,0.12)" : "rgba(255,255,255,0.12)";

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          width: W,
          height: H,
          padding: `0 ${padX}px`,
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
        },
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            height: headerH,
            gap: 8,
          },
        },
        h(
          "div",
          { style: { fontSize: 44, fontWeight: 700, letterSpacing: "-0.03em", color: fg } },
          title,
        ),
        subtitle ? h("div", { style: { fontSize: 20, color: muted } }, subtitle) : null,
      ),
      h(
        "div",
        { style: { display: "flex", gap, width: "100%", height: cardH } },
        // Left frame
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              width: cardW,
              height: cardH,
              boxSizing: "border-box",
              borderRadius: 20,
              background: panelBg,
              border: `1.5px solid ${panelBorder}`,
              padding: 12,
              gap: 12,
            },
          },
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: labelBarH - 12,
                padding: "0 10px",
              },
            },
            h(
              "span",
              {
                style: {
                  fontFamily: "JetBrains Mono",
                  fontSize: 16,
                  fontWeight: 500,
                  color: muted,
                },
              },
              beforeLabel,
            ),
            h(
              "span",
              { style: { fontFamily: "JetBrains Mono", fontSize: 13, color: muted } },
              "01",
            ),
          ),
        ),
        // Right frame (accent-highlighted)
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              width: cardW,
              height: cardH,
              boxSizing: "border-box",
              borderRadius: 20,
              background: panelBg,
              border: `1.5px solid ${accent}`,
              padding: 12,
              gap: 12,
            },
          },
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                height: labelBarH - 12,
                padding: "0 10px",
              },
            },
            h(
              "div",
              { style: { display: "flex", alignItems: "center", gap: 8 } },
              h("div", { style: { width: 8, height: 8, borderRadius: 999, background: accent } }),
              h(
                "span",
                {
                  style: {
                    fontFamily: "JetBrains Mono",
                    fontSize: 16,
                    fontWeight: 600,
                    color: fg,
                  },
                },
                afterLabel,
              ),
            ),
            h(
              "span",
              { style: { fontFamily: "JetBrains Mono", fontSize: 13, color: accent } },
              "02",
            ),
          ),
        ),
      ),
    );

    const shellPng = await renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
    const withShell = await compositeForegroundOverBackdrop(backdrop, shellPng);

    const imgTop = headerH + labelBarH + 12;
    const imgW = cardW - 24;
    const withLeft = await compositeFramedImage(withShell, opts.before, {
      x: padX + 12,
      y: imgTop,
      width: imgW,
      height: imgH,
      radius: 12,
      shadow: false,
    });
    return compositeFramedImage(withLeft, opts.after, {
      x: padX + cardW + gap + 12,
      y: imgTop,
      width: imgW,
      height: imgH,
      radius: 12,
      shadow: false,
    });
  },
};

// ============================================================================
// 8. banner-repo - 2:1 GitHub Repository Social Preview & README Hero Banner
// ============================================================================
const bannerRepo: LocalRecipeHandler = {
  meta: {
    id: "banner-repo",
    name: "GitHub Repository Banner",
    category: "banner",
    mode: "local",
    width: 1280,
    height: 640,
    aspect: "2:1",
    summary:
      "2:1 open-source README hero & GitHub social preview banner with install command pill.",
    requiresApiKey: false,
    example:
      'imgcli make banner-repo --brand "imgcli/imgcli" --title "Visual Recipe Engine for AI Coding Agents" --cmd "npm install -g @imgcli/cli" --tag "MIT · TypeScript · Zero Backend" -o banner.webp',
    params: [
      { flag: "--title <text>", required: true, description: "Primary project value prop" },
      {
        flag: "--brand <text>",
        description: "Repo slug or project name",
        defaultValue: "imgcli/imgcli",
      },
      { flag: "--subtitle <text>", description: "Secondary description" },
      {
        flag: "--cmd <text>",
        description: "Install or quickstart command pill",
        defaultValue: "npm install -g @imgcli/cli",
      },
      {
        flag: "--tag <text>",
        description: "Metadata badge string",
        defaultValue: "MIT · Open Source",
      },
      {
        flag: "--bg <preset|hex>",
        description: "Studio backdrop preset or hex",
        defaultValue: "mesh-violet",
      },
      { flag: "--accent <hex>", description: "Highlight accent hex", defaultValue: "#7c3aed" },
      { flag: "--logo <path>", description: "Optional project logo" },
    ],
  },
  async render(opts) {
    const W = 1280;
    const H = 640;
    const brand = opts.brand ?? opts.runtimeConfig.projectConfig.brand ?? "imgcli/imgcli";
    const title = opts.title ?? "Visual Recipe Engine for AI Coding Agents";
    const subtitle =
      opts.subtitle ?? "Deterministic OG cards, browser mockups, and palette-locked AI visuals.";
    const cmd = opts.cmd ?? "npm install -g @imgcli/cli";
    const tag = opts.tag ?? "MIT · Node ≥ 20.19 · Zero Backend";
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      "#7c3aed",
    );

    const backdrop = await renderStudioBackdrop(W, H, opts.bg ?? "mesh-violet", accent);
    const mark = await buildBrandMark(brand, opts.logo, accent, true, 52);

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          width: W,
          height: H,
          padding: 44,
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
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
            boxSizing: "border-box",
            borderRadius: 24,
            background: "rgba(11, 12, 18, 0.88)",
            border: "1.5px solid rgba(255,255,255,0.14)",
            padding: "48px 56px",
          },
        },
        h(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 16 } },
            mark,
            h(
              "span",
              {
                style: {
                  fontFamily: "JetBrains Mono",
                  fontSize: 24,
                  fontWeight: 500,
                  color: "#f8fafc",
                },
              },
              brand,
            ),
          ),
          h(
            "div",
            {
              style: {
                padding: "8px 16px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                fontFamily: "JetBrains Mono",
                fontSize: 15,
                color: "#c5cbe0",
              },
            },
            tag,
          ),
        ),
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 16, maxWidth: 1020 } },
          h(
            "div",
            {
              style: {
                fontSize: pickFontSize(title, 62, 52, 44),
                fontWeight: 700,
                lineHeight: 1.08,
                letterSpacing: "-0.035em",
                color: "#ffffff",
              },
            },
            title,
          ),
          h("div", { style: { fontSize: 23, color: "#9ea5bc", lineHeight: 1.4 } }, subtitle),
        ),
        h(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "14px 24px",
                borderRadius: 12,
                background: "#161925",
                border: `1.5px solid ${accent}`,
                fontFamily: "JetBrains Mono",
                fontSize: 20,
                color: "#ffffff",
              },
            },
            h("span", { style: { color: accent } }, "$"),
            cmd,
          ),
          h(
            "span",
            { style: { fontFamily: "JetBrains Mono", fontSize: 18, color: "#9ea5bc" } },
            opts.footer ?? "imgcli.com",
          ),
        ),
      ),
    );

    const fg = await renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
    return compositeForegroundOverBackdrop(backdrop, fg);
  },
};

// ============================================================================
// 9. card-changelog - 16:9 Release / Launch Announcement Card
// ============================================================================
const cardChangelog: LocalRecipeHandler = {
  meta: {
    id: "card-changelog",
    name: "Release Changelog Card",
    category: "card",
    mode: "local",
    width: 1200,
    height: 675,
    aspect: "16:9",
    summary:
      "Structured 16:9 release announcement card with version badge and crisp bullet highlights.",
    requiresApiKey: false,
    example:
      'imgcli make card-changelog --brand "Imgcli" --release "v1.0.0" --title "Visual Recipe Engine" --bullets "10 zero-key local OG & mockup recipes|Pure sharp 3-color palette flattener|Agent-first JSON & SKILL.md" -o release.webp',
    params: [
      { flag: "--title <text>", required: true, description: "Release headline" },
      { flag: "--release <ver>", description: "Version badge", defaultValue: "v1.0.0" },
      { flag: "--bullets <a|b|c>", description: "Pipe-separated release highlights (up to 4)" },
      { flag: "--brand <text>", description: "Product name", defaultValue: "Imgcli" },
      { flag: "--footer <text>", description: "Footer link", defaultValue: "imgcli.com/changelog" },
      { flag: "--accent <hex>", description: "Accent hex", defaultValue: "#7c3aed" },
    ],
  },
  async render(opts) {
    const W = 1200;
    const H = 675;
    const brand = opts.brand ?? opts.runtimeConfig.projectConfig.brand ?? "Imgcli";
    const version = opts.version ?? "v1.0.0";
    const title = opts.title ?? "Introducing Visual Recipes";
    const bullets = (
      opts.bullets ??
      "10 deterministic local OG, banner, and mockup recipes|Pure TypeScript + sharp 3-color palette flattener|Built-in OFL typography with zero browser dependencies"
    )
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      "#7c3aed",
    );

    const backdrop = await renderStudioBackdrop(W, H, opts.bg ?? "obsidian", accent);
    const mark = await buildBrandMark(brand, opts.logo, accent, true, 38);

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          width: W,
          height: H,
          padding: 44,
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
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
            boxSizing: "border-box",
            borderRadius: 24,
            background: "rgba(13, 15, 22, 0.88)",
            border: "1.5px solid rgba(255,255,255,0.14)",
            padding: "44px 52px",
          },
        },
        // Header row
        h(
          "div",
          { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 14 } },
            mark,
            h("span", { style: { fontSize: 22, fontWeight: 600, color: "#f8fafc" } }, brand),
          ),
          h(
            "div",
            {
              style: {
                padding: "8px 18px",
                borderRadius: 999,
                background: accent,
                color: "#ffffff",
                fontFamily: "JetBrains Mono",
                fontSize: 16,
                fontWeight: 500,
              },
            },
            version,
          ),
        ),
        // Title + Bullets
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", gap: 24 } },
          h(
            "div",
            {
              style: {
                fontSize: pickFontSize(title, 54, 46, 38),
                fontWeight: 700,
                lineHeight: 1.1,
                letterSpacing: "-0.03em",
                color: "#ffffff",
              },
            },
            title,
          ),
          h(
            "div",
            { style: { display: "flex", flexDirection: "column", gap: 14 } },
            ...bullets.map((item) =>
              h(
                "div",
                {
                  style: {
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    fontSize: 22,
                    color: "#cbd1e4",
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
                h("span", null, item),
              ),
            ),
          ),
        ),
        // Footer
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 20,
              borderTop: "1px solid rgba(255,255,255,0.1)",
              fontFamily: "JetBrains Mono",
              fontSize: 16,
              color: "#8c93ab",
            },
          },
          h("span", null, opts.footer ?? "imgcli.com"),
          h("span", null, "CHANGELOG"),
        ),
      ),
    );

    const fg = await renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
    return compositeForegroundOverBackdrop(backdrop, fg);
  },
};

// ============================================================================
// 10. card-quote - 16:9 Editorial Pull-Quote / Testimonial Card
// ============================================================================
const cardQuote: LocalRecipeHandler = {
  meta: {
    id: "card-quote",
    name: "Editorial Pull-Quote Card",
    category: "card",
    mode: "local",
    width: 1200,
    height: 675,
    aspect: "16:9",
    summary: "Refined Instrument Serif testimonial or pull-quote card with optional avatar.",
    requiresApiKey: false,
    example:
      'imgcli make card-quote --quote "Our coding agent now ships crisp OG cards and mockups on every PR without touching Figma." --author "Alex Chen" --role "Staff Engineer, Acme" --theme light -o quote.webp',
    params: [
      { flag: "--quote <text>", required: true, description: "Quote copy (or pass --title)" },
      { flag: "--author <text>", description: "Author name", defaultValue: "Alex Chen" },
      {
        flag: "--role <text>",
        description: "Author role / company",
        defaultValue: "Product Engineer",
      },
      { flag: "--avatar <path>", description: "Optional author avatar image" },
      {
        flag: "--theme <light|dark>",
        description: "Archival paper light or deep ink dark",
        defaultValue: "light",
      },
      { flag: "--accent <hex>", description: "Quote mark accent hex", defaultValue: "#b45309" },
    ],
  },
  async render(opts) {
    const W = 1200;
    const H = 675;
    const dark = (opts.theme ?? "light") === "dark";
    const quote = opts.quote ?? opts.title ?? "Good developer tools turn taste into defaults.";
    const author = opts.author ?? "Ricky";
    const role = opts.role ?? "Imgcli";
    const accent = parseAccent(
      opts.accent ?? opts.runtimeConfig.projectConfig.palette?.[1],
      dark ? "#a78bfa" : "#b45309",
    );
    const bg = dark ? "#0d0e14" : "#f7f4ed";
    const fg = dark ? "#f5f5f7" : "#151412";
    const muted = dark ? "#989fb3" : "#5e5950";
    const border = dark ? "#252836" : "rgba(21,20,18,0.16)";

    let avatarUri: string | undefined;
    if (opts.avatar) {
      avatarUri = await imageFileToDataUri(opts.avatar, {
        width: 128,
        height: 128,
        fit: "cover",
        position: "center",
      });
    }

    const quoteSize = pickFontSize(quote, 56, 48, 40);

    const tree = h(
      "div",
      {
        style: {
          display: "flex",
          width: W,
          height: H,
          background: bg,
          padding: 46,
          boxSizing: "border-box",
          fontFamily: fontStack(opts, "Inter"),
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
            boxSizing: "border-box",
            border: `1.5px solid ${border}`,
            borderRadius: 20,
            padding: "46px 56px",
          },
        },
        h(
          "div",
          {
            style: {
              fontFamily: "Instrument Serif",
              fontSize: 96,
              lineHeight: 0.7,
              color: accent,
              height: 44,
            },
          },
          "“",
        ),
        h(
          "div",
          {
            style: {
              fontFamily: opts.font ? "CustomFont, Instrument Serif" : "Instrument Serif",
              fontSize: quoteSize,
              lineHeight: 1.16,
              letterSpacing: "-0.015em",
              color: fg,
              maxWidth: 980,
            },
          },
          quote,
        ),
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: 24,
              borderTop: `1px solid ${border}`,
            },
          },
          h(
            "div",
            { style: { display: "flex", alignItems: "center", gap: 16 } },
            avatarUri
              ? h("img", {
                  src: avatarUri,
                  width: 52,
                  height: 52,
                  style: { borderRadius: 999, objectFit: "cover" },
                })
              : h(
                  "div",
                  {
                    style: {
                      display: "flex",
                      width: 48,
                      height: 48,
                      borderRadius: 999,
                      background: accent,
                      color: "#ffffff",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 20,
                      fontWeight: 700,
                    },
                  },
                  (author[0] ?? "A").toUpperCase(),
                ),
            h(
              "div",
              { style: { display: "flex", flexDirection: "column", gap: 2 } },
              h("span", { style: { fontSize: 20, fontWeight: 600, color: fg } }, author),
              h("span", { style: { fontSize: 16, color: muted } }, role),
            ),
          ),
          h(
            "span",
            { style: { fontFamily: "JetBrains Mono", fontSize: 15, color: muted } },
            opts.footer ?? "imgcli.com",
          ),
        ),
      ),
    );

    return renderTreeToPng(tree, { width: W, height: H, customFont: opts.font });
  },
};

export const LOCAL_RECIPES: LocalRecipeHandler[] = [
  ogAmbient,
  ogEditorial,
  ogTerminal,
  ogBento,
  ogMinimal,
  shotBrowser,
  shotCompare,
  bannerRepo,
  cardChangelog,
  cardQuote,
];
