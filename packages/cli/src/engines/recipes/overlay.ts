import { loadSharp } from "../../core/media.js";
import { compositeForegroundOverBackdrop, renderTreeToPng } from "./render.js";
import { h } from "./types.js";

export interface OverlayOptions {
  title: string;
  subtitle?: string;
  tag?: string;
  theme?: "dark" | "light";
  accent?: string;
  customFont?: string;
}

/**
 * Composites crisp deterministic typography into the bottom safe zone of an AI-generated
 * visual so headlines, labels, and captions have zero spelling or glyph distortions.
 */
export async function applySafeZoneOverlay(
  baseImageBuffer: Buffer,
  options: OverlayOptions,
): Promise<Buffer> {
  const sharp = await loadSharp();
  const meta = await sharp(baseImageBuffer).rotate().metadata();
  const width = meta.width ?? 1200;
  const height = meta.height ?? 675;
  const dark = (options.theme ?? "dark") !== "light";
  const accent = options.accent ?? (dark ? "#a78bfa" : "#181715");

  const pad = Math.round(Math.min(width, height) * 0.045);
  const titleFont = Math.max(24, Math.min(48, Math.round(width * 0.032)));
  const subFont = Math.max(15, Math.min(22, Math.round(width * 0.017)));

  const tree = h(
    "div",
    {
      style: {
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-end",
        width,
        height,
        padding: pad,
        boxSizing: "border-box",
        fontFamily: options.customFont ? "CustomFont, Inter" : "Inter",
      },
    },
    h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          gap: 8,
          width: "100%",
          boxSizing: "border-box",
          borderRadius: 16,
          padding: `${Math.round(pad * 0.65)}px ${Math.round(pad * 0.85)}px`,
          background: dark ? "rgba(11, 12, 18, 0.84)" : "rgba(250, 248, 243, 0.9)",
          border: dark
            ? "1.5px solid rgba(255, 255, 255, 0.16)"
            : "1.5px solid rgba(24, 23, 21, 0.18)",
        },
      },
      options.tag
        ? h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontFamily: "JetBrains Mono",
                fontSize: Math.max(12, Math.round(subFont * 0.8)),
                color: accent,
                letterSpacing: "0.06em",
              },
            },
            options.tag.toUpperCase(),
          )
        : null,
      h(
        "div",
        {
          style: {
            fontSize: titleFont,
            fontWeight: 700,
            lineHeight: 1.12,
            letterSpacing: "-0.025em",
            color: dark ? "#ffffff" : "#151412",
          },
        },
        options.title,
      ),
      options.subtitle
        ? h(
            "div",
            {
              style: {
                fontSize: subFont,
                lineHeight: 1.38,
                color: dark ? "#b4bacf" : "#524e47",
              },
            },
            options.subtitle,
          )
        : null,
    ),
  );

  const normalizedBase = await sharp(baseImageBuffer)
    .rotate()
    .png({ compressionLevel: 1 })
    .toBuffer();
  const overlayPng = await renderTreeToPng(tree, {
    width,
    height,
    customFont: options.customFont,
  });

  return compositeForegroundOverBackdrop(normalizedBase, overlayPng);
}
