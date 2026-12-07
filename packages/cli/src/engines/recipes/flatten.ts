import { validationError } from "../../core/errors.js";
import { loadSharp, parseHexColor } from "../../core/media.js";

export interface FlattenPaletteOptions {
  /** Exact target hex palette (at least 2 colors, typically 3: [background, lightFill, ink]) */
  palette: string[];
  /** Edge anti-alias preservation threshold (0.25-0.46, default 0.37) */
  edgeZone?: number;
}

/**
 * Deterministically flattens a raster image onto an exact brand/editorial hex palette
 * while preserving silky 1px anti-aliased transitions strictly between adjacent swatches.
 * Eliminates muddy AI gradients, vignette drift, and off-palette compression halos.
 */
export async function flattenToPalette(
  inputBuffer: Buffer,
  options: FlattenPaletteOptions,
): Promise<Buffer> {
  if (options.palette.length < 2) {
    throw validationError(
      "Palette flattening requires at least 2 hex colors.",
      'Example: ["#e8dfd3", "#faf7f2", "#181715"]',
    );
  }

  const swatches = options.palette.map((hex) => parseHexColor(hex));
  const edgeThreshold = Math.max(0.2, Math.min(0.47, options.edgeZone ?? 0.37));
  const sharp = await loadSharp();

  const { data, info } = await sharp(inputBuffer)
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const totalPixels = info.width * info.height;
  const out = Buffer.allocUnsafe(totalPixels * 4);
  const swatchCount = swatches.length;

  for (let p = 0; p < totalPixels; p += 1) {
    const idx = p * 4;
    const r = data[idx] ?? 0;
    const g = data[idx + 1] ?? 0;
    const b = data[idx + 2] ?? 0;
    const a = data[idx + 3] ?? 255;

    if (a < 8) {
      out[idx] = 0;
      out[idx + 1] = 0;
      out[idx + 2] = 0;
      out[idx + 3] = 0;
      continue;
    }

    let bestIdx = 0;
    let secondIdx = 1;
    let bestDist = Number.POSITIVE_INFINITY;
    let secondDist = Number.POSITIVE_INFINITY;

    for (let s = 0; s < swatchCount; s += 1) {
      const c = swatches[s];
      if (!c) continue;
      const dr = r - c.r;
      const dg = g - c.g;
      const db = b - c.b;
      // Weighted perceptual RGB distance (fast Rec.709 approximation)
      const dist = Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db);
      if (dist < bestDist) {
        secondDist = bestDist;
        secondIdx = bestIdx;
        bestDist = dist;
        bestIdx = s;
      } else if (dist < secondDist) {
        secondDist = dist;
        secondIdx = s;
      }
    }

    const fallbackSwatch = swatches[0] ?? { r: 0, g: 0, b: 0 };
    const c1 = swatches[bestIdx] ?? fallbackSwatch;
    const c2 = swatches[secondIdx] ?? c1;
    const sum = bestDist + secondDist;
    const ratio = sum > 0.001 ? bestDist / sum : 0;

    if (ratio <= edgeThreshold) {
      // Snap cleanly to exact target hex (eliminates background vignette/gradient drift)
      out[idx] = c1.r;
      out[idx + 1] = c1.g;
      out[idx + 2] = c1.b;
      out[idx + 3] = a;
    } else {
      // Smooth anti-aliased blend strictly along the straight line between c1 and c2
      const blend = Math.min(
        0.5,
        ((ratio - edgeThreshold) / Math.max(0.01, 0.5 - edgeThreshold)) * 0.5,
      );
      out[idx] = Math.round(c1.r + (c2.r - c1.r) * blend);
      out[idx + 1] = Math.round(c1.g + (c2.g - c1.g) * blend);
      out[idx + 2] = Math.round(c1.b + (c2.b - c1.b) * blend);
      out[idx + 3] = a;
    }
  }

  return sharp(out, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png({ compressionLevel: 6 })
    .toBuffer();
}
