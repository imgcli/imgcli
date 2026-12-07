import { readFile } from "node:fs/promises";
import path from "node:path";
import type satoriFn from "satori";
import { runtimeError, validationError } from "../../core/errors.js";
import { loadSharp, parseHexColor } from "../../core/media.js";
import { fileExists } from "../../core/paths.js";
import { loadRecipeFonts } from "./fonts.js";
import type { SatoriNode } from "./types.js";

type SatoriDefault = typeof satoriFn;
let cachedSatori: SatoriDefault | undefined;

async function loadSatori(): Promise<SatoriDefault> {
  if (cachedSatori) {
    return cachedSatori;
  }
  try {
    const mod = await import("satori");
    cachedSatori = mod.default;
    return cachedSatori;
  } catch (error) {
    throw runtimeError(
      `Failed to load satori layout engine: ${error instanceof Error ? error.message : String(error)}`,
      undefined,
      "SATORI_LOAD_FAILED",
      error,
    );
  }
}

export async function renderTreeToPng(
  tree: SatoriNode,
  options: { width: number; height: number; customFont?: string },
): Promise<Buffer> {
  const [satori, sharp, fonts] = await Promise.all([
    loadSatori(),
    loadSharp(),
    loadRecipeFonts(options.customFont),
  ]);

  // Satori accepts plain element objects matching ReactElement shape
  const svg = await satori(tree as unknown as Parameters<SatoriDefault>[0], {
    width: options.width,
    height: options.height,
    fonts,
  });

  return sharp(Buffer.from(svg), { density: 144 })
    .resize(options.width, options.height, { fit: "fill" })
    .png({ compressionLevel: 1 })
    .toBuffer();
}

export async function imageFileToDataUri(
  filePath: string,
  resize?: { width: number; height: number; fit?: "cover" | "contain"; position?: string },
): Promise<string> {
  const resolved = path.resolve(filePath);
  if (!(await fileExists(resolved))) {
    throw validationError(`Image file does not exist: ${resolved}`, undefined, "FILE_NOT_FOUND");
  }
  const sharp = await loadSharp();
  const raw = await readFile(resolved);
  let pipeline = sharp(raw).rotate();
  if (resize) {
    pipeline = pipeline.resize(resize.width, resize.height, {
      fit: resize.fit ?? "cover",
      position: resize.position ?? "top",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    });
  }
  const png = await pipeline.png({ compressionLevel: 6 }).toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}

export type StudioBackdropPreset =
  | "obsidian"
  | "aurora"
  | "warm-stone"
  | "mesh-violet"
  | "clean-light";

interface OrbSpec {
  cx: number;
  cy: number;
  r: number;
  color: string;
  opacity: number;
}

/**
 * Generates a rich, smooth studio gradient backdrop using Gaussian-blurred radial orbs
 * composited in sharp (avoiding harsh CSS banding and producing true optical ambient glow).
 */
export async function renderStudioBackdrop(
  width: number,
  height: number,
  presetOrHex = "obsidian",
  accentHex?: string,
): Promise<Buffer> {
  const sharp = await loadSharp();

  const accent =
    accentHex && /^#?[0-9a-fA-F]{3,6}$/.test(accentHex)
      ? accentHex.startsWith("#")
        ? accentHex
        : `#${accentHex}`
      : undefined;

  let baseHex = "#090a0f";
  let orbs: OrbSpec[] = [];
  let dotColor = "rgba(255,255,255,0.06)";

  if (presetOrHex === "aurora") {
    baseHex = "#080b14";
    orbs = [
      {
        cx: width * 0.2,
        cy: height * 0.18,
        r: width * 0.34,
        color: accent ?? "#6366f1",
        opacity: 0.42,
      },
      { cx: width * 0.82, cy: height * 0.25, r: width * 0.3, color: "#06b6d4", opacity: 0.34 },
      { cx: width * 0.52, cy: height * 0.88, r: width * 0.38, color: "#ec4899", opacity: 0.26 },
    ];
  } else if (presetOrHex === "warm-stone") {
    baseHex = "#ede7dd";
    dotColor = "rgba(20,19,17,0.06)";
    orbs = [
      { cx: width * 0.18, cy: height * 0.2, r: width * 0.38, color: "#ffffff", opacity: 0.7 },
      {
        cx: width * 0.82,
        cy: height * 0.8,
        r: width * 0.35,
        color: accent ?? "#d6b892",
        opacity: 0.45,
      },
    ];
  } else if (presetOrHex === "mesh-violet") {
    baseHex = "#0d0917";
    orbs = [
      {
        cx: width * 0.25,
        cy: height * 0.25,
        r: width * 0.36,
        color: accent ?? "#7c3aed",
        opacity: 0.48,
      },
      { cx: width * 0.78, cy: height * 0.72, r: width * 0.34, color: "#f97316", opacity: 0.28 },
      { cx: width * 0.75, cy: height * 0.15, r: width * 0.25, color: "#3b82f6", opacity: 0.28 },
    ];
  } else if (presetOrHex === "clean-light") {
    baseHex = "#f5f6f9";
    dotColor = "rgba(17,18,24,0.05)";
    orbs = [
      { cx: width * 0.5, cy: height * 0.08, r: width * 0.45, color: "#ffffff", opacity: 0.85 },
      {
        cx: width * 0.85,
        cy: height * 0.85,
        r: width * 0.32,
        color: accent ?? "#c7d2fe",
        opacity: 0.32,
      },
    ];
  } else if (presetOrHex === "obsidian") {
    baseHex = "#090a0f";
    orbs = [
      {
        cx: width * 0.22,
        cy: height * 0.2,
        r: width * 0.32,
        color: accent ?? "#7c3aed",
        opacity: 0.36,
      },
      { cx: width * 0.78, cy: height * 0.78, r: width * 0.34, color: "#0ea5e9", opacity: 0.26 },
      { cx: width * 0.5, cy: height * 0.9, r: width * 0.3, color: "#f59e0b", opacity: 0.22 },
    ];
  } else {
    // Custom hex color
    const rgb = parseHexColor(presetOrHex);
    const luma = 0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b;
    baseHex = presetOrHex.startsWith("#") ? presetOrHex : `#${presetOrHex}`;
    dotColor = luma > 140 ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)";
    if (accent) {
      orbs = [
        { cx: width * 0.75, cy: height * 0.22, r: width * 0.32, color: accent, opacity: 0.28 },
      ];
    }
  }

  const orbSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" fill="${baseHex}"/>
    ${orbs.map((o) => `<circle cx="${Math.round(o.cx)}" cy="${Math.round(o.cy)}" r="${Math.round(o.r)}" fill="${o.color}" fill-opacity="${o.opacity}"/>`).join("\n")}
  </svg>`;

  const blurredBg = await sharp(Buffer.from(orbSvg))
    .blur(70)
    .png({ compressionLevel: 1 })
    .toBuffer();

  // Subtle geometric dot pattern overlay for studio crispness
  const gridSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <pattern id="dots" width="28" height="28" patternUnits="userSpaceOnUse">
        <circle cx="2" cy="2" r="1.1" fill="${dotColor}"/>
      </pattern>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#dots)"/>
  </svg>`;

  return sharp(blurredBg)
    .composite([{ input: Buffer.from(gridSvg) }])
    .png({ compressionLevel: 1 })
    .toBuffer();
}

export async function compositeForegroundOverBackdrop(
  backdropPng: Buffer,
  foregroundPng: Buffer,
): Promise<Buffer> {
  const sharp = await loadSharp();
  return sharp(backdropPng)
    .composite([{ input: foregroundPng }])
    .png({ compressionLevel: 1 })
    .toBuffer();
}

/**
 * Composites a local screenshot inside a crisp rounded frame with realistic soft drop shadow
 * onto a base canvas buffer.
 */
export async function compositeFramedImage(
  baseCanvas: Buffer,
  imagePath: string,
  rect: { x: number; y: number; width: number; height: number; radius?: number; shadow?: boolean },
): Promise<Buffer> {
  const sharp = await loadSharp();
  const resolved = path.resolve(imagePath);
  if (!(await fileExists(resolved))) {
    throw validationError(`Input image does not exist: ${resolved}`, undefined, "FILE_NOT_FOUND");
  }

  const raw = await readFile(resolved);
  const radius = rect.radius ?? 14;
  const resized = await sharp(raw)
    .rotate()
    .resize(rect.width, rect.height, { fit: "cover", position: "top" })
    .ensureAlpha()
    .png({ compressionLevel: 1 })
    .toBuffer();

  const maskSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${rect.width}" height="${rect.height}">
    <rect x="0" y="0" width="${rect.width}" height="${rect.height}" rx="${radius}" ry="${radius}" fill="#ffffff"/>
  </svg>`;

  const rounded = await sharp(resized)
    .composite([{ input: Buffer.from(maskSvg), blend: "dest-in" }])
    .png({ compressionLevel: 1 })
    .toBuffer();

  const layers: Array<{ input: Buffer; left: number; top: number }> = [];

  if (rect.shadow !== false) {
    const pad = 48;
    const shadowSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${rect.width + pad * 2}" height="${rect.height + pad * 2}">
      <rect x="${pad}" y="${pad + 14}" width="${rect.width}" height="${rect.height}" rx="${radius}" ry="${radius}" fill="rgba(0,0,0,0.48)"/>
    </svg>`;
    const blurredShadow = await sharp(Buffer.from(shadowSvg))
      .blur(24)
      .png({ compressionLevel: 1 })
      .toBuffer();
    layers.push({
      input: blurredShadow,
      left: Math.max(0, rect.x - pad),
      top: Math.max(0, rect.y - pad),
    });
  }

  layers.push({ input: rounded, left: rect.x, top: rect.y });

  return sharp(baseCanvas).composite(layers).png({ compressionLevel: 1 }).toBuffer();
}
