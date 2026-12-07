import path from "node:path";
import type sharpNamespace from "sharp";
import { runtimeError, validationError } from "./errors.js";

export type RasterFormat = "png" | "webp" | "avif" | "jpeg";

type SharpFn = typeof sharpNamespace;
let cachedSharp: SharpFn | undefined;

/**
 * Lazily imports sharp so commands that do not process pixels (--help, config, skill, init)
 * never fail if native binaries are missing in a constrained environment.
 */
export async function loadSharp(): Promise<SharpFn> {
  if (cachedSharp) {
    return cachedSharp;
  }
  try {
    const mod = await import("sharp");
    cachedSharp = mod.default;
    return cachedSharp;
  } catch (error) {
    throw runtimeError(
      `Failed to load sharp image engine: ${error instanceof Error ? error.message : String(error)}`,
      "Reinstall @imgcli/cli without --omit=optional on Node >= 20.19.0 so prebuilt sharp binaries are installed.",
      "SHARP_LOAD_FAILED",
      error,
    );
  }
}

export interface AspectInfo {
  label: string;
  widthRatio: number;
  heightRatio: number;
  openaiSize: "1024x1024" | "1536x1024" | "1024x1536";
  providerAspectRatio: string;
}

const STANDARD_PROVIDER_RATIOS: Array<{ label: string; ratio: number }> = [
  { label: "1:1", ratio: 1 },
  { label: "16:9", ratio: 16 / 9 },
  { label: "9:16", ratio: 9 / 16 },
  { label: "4:3", ratio: 4 / 3 },
  { label: "3:4", ratio: 3 / 4 },
  { label: "3:2", ratio: 3 / 2 },
  { label: "2:3", ratio: 2 / 3 },
  { label: "21:9", ratio: 21 / 9 },
  { label: "5:4", ratio: 5 / 4 },
  { label: "4:5", ratio: 4 / 5 },
];

export function closestProviderAspectRatio(widthRatio: number, heightRatio: number): string {
  const target = widthRatio / heightRatio;
  let best = "1:1";
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const candidate of STANDARD_PROVIDER_RATIOS) {
    const diff = Math.abs(Math.log(target / candidate.ratio));
    if (diff < bestDiff) {
      bestDiff = diff;
      best = candidate.label;
    }
  }
  return best;
}

const KNOWN_ASPECTS: Record<string, AspectInfo> = {
  "1:1": {
    label: "1:1",
    widthRatio: 1,
    heightRatio: 1,
    openaiSize: "1024x1024",
    providerAspectRatio: "1:1",
  },
  "16:9": {
    label: "16:9",
    widthRatio: 16,
    heightRatio: 9,
    openaiSize: "1536x1024",
    providerAspectRatio: "16:9",
  },
  "3:2": {
    label: "3:2",
    widthRatio: 3,
    heightRatio: 2,
    openaiSize: "1536x1024",
    providerAspectRatio: "3:2",
  },
  "4:3": {
    label: "4:3",
    widthRatio: 4,
    heightRatio: 3,
    openaiSize: "1536x1024",
    providerAspectRatio: "4:3",
  },
  "21:9": {
    label: "21:9",
    widthRatio: 21,
    heightRatio: 9,
    openaiSize: "1536x1024",
    providerAspectRatio: "21:9",
  },
  "9:16": {
    label: "9:16",
    widthRatio: 9,
    heightRatio: 16,
    openaiSize: "1024x1536",
    providerAspectRatio: "9:16",
  },
  "2:3": {
    label: "2:3",
    widthRatio: 2,
    heightRatio: 3,
    openaiSize: "1024x1536",
    providerAspectRatio: "2:3",
  },
  "3:4": {
    label: "3:4",
    widthRatio: 3,
    heightRatio: 4,
    openaiSize: "1024x1536",
    providerAspectRatio: "3:4",
  },
  "5:4": {
    label: "5:4",
    widthRatio: 5,
    heightRatio: 4,
    openaiSize: "1536x1024",
    providerAspectRatio: "5:4",
  },
  "4:5": {
    label: "4:5",
    widthRatio: 4,
    heightRatio: 5,
    openaiSize: "1024x1536",
    providerAspectRatio: "4:5",
  },
};

export function parseAspectRatio(input: string): AspectInfo {
  const normalized = input.trim();
  const known = KNOWN_ASPECTS[normalized];
  if (known) {
    return known;
  }
  const match = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(normalized);
  if (!match) {
    throw validationError(
      `Invalid aspect ratio "${input}".`,
      "Use W:H format such as 16:9, 1:1, 4:3, 3:2, or 9:16.",
    );
  }
  const w = Number(match[1]);
  const h = Number(match[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    throw validationError(`Aspect ratio "${input}" must use positive numbers.`);
  }
  const openaiSize = Math.abs(w - h) < 0.05 ? "1024x1024" : w > h ? "1536x1024" : "1024x1536";
  return {
    label: normalized,
    widthRatio: w,
    heightRatio: h,
    openaiSize,
    providerAspectRatio: closestProviderAspectRatio(w, h),
  };
}

export function inferRasterFormat(filePath: string, explicit?: string): RasterFormat {
  const raw = (explicit ?? path.extname(filePath).replace(/^\./, "")).toLowerCase();
  if (raw === "svg") {
    throw validationError(
      `Cannot encode raster image as ".svg" (${filePath}).`,
      "Specify a raster extension or --format webp|avif|png|jpeg.",
      "UNSUPPORTED_OUTPUT_FORMAT",
    );
  }
  if (raw === "jpg" || raw === "jpeg") return "jpeg";
  if (raw === "webp") return "webp";
  if (raw === "avif") return "avif";
  if (raw === "png" || raw === "") return "png";
  throw validationError(
    `Unsupported raster format "${raw}".`,
    "Supported raster formats: webp, avif, png, jpeg.",
  );
}

export function simplifyRatio(width: number, height: number): string {
  if (width <= 0 || height <= 0) {
    return "0:0";
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(Math.round(width), Math.round(height));
  const rw = Math.round(width) / d;
  const rh = Math.round(height) / d;
  if (rw <= 21 && rh <= 21) {
    return `${rw}:${rh}`;
  }
  return `${(width / height).toFixed(2)}:1`;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function parseHexColor(hex: string): { r: number; g: number; b: number } {
  const clean = hex.trim().replace(/^#/, "");
  const expanded =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => `${c}${c}`)
          .join("")
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(expanded)) {
    throw validationError(`Invalid hex color "${hex}".`, "Use #RRGGBB or #RGB, e.g. #6366f1.");
  }
  return {
    r: Number.parseInt(expanded.slice(0, 2), 16),
    g: Number.parseInt(expanded.slice(2, 4), 16),
    b: Number.parseInt(expanded.slice(4, 6), 16),
  };
}

export function mimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".avif") return "image/avif";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".gif") return "image/gif";
  return "application/octet-stream";
}
