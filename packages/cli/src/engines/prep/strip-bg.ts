import { validationError } from "../../core/errors.js";
import { loadSharp, rgbToHex } from "../../core/media.js";

export interface BorderAnalysis {
  r: number;
  g: number;
  b: number;
  hex: string;
  stdDev: number;
  meanAlpha: number;
  transparentBorderRatio: number;
  isSolidCandidate: boolean;
}

export function analyzeBorderPixels(
  rgba: Uint8Array,
  width: number,
  height: number,
): BorderAnalysis {
  const samples: Array<[number, number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 64));
  const stepY = Math.max(1, Math.floor(height / 64));

  const pushAt = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    samples.push([rgba[idx] ?? 0, rgba[idx + 1] ?? 0, rgba[idx + 2] ?? 0, rgba[idx + 3] ?? 255]);
  };

  for (let x = 0; x < width; x += stepX) {
    pushAt(x, 0);
    pushAt(x, height - 1);
  }
  for (let y = 0; y < height; y += stepY) {
    pushAt(0, y);
    pushAt(width - 1, y);
  }

  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumA = 0;
  let transparentCount = 0;
  for (const [r, g, b, a] of samples) {
    sumR += r;
    sumG += g;
    sumB += b;
    sumA += a;
    if (a < 32) {
      transparentCount += 1;
    }
  }
  const n = Math.max(1, samples.length);
  const meanR = sumR / n;
  const meanG = sumG / n;
  const meanB = sumB / n;
  const meanAlpha = sumA / n;
  const transparentBorderRatio = transparentCount / n;

  let varSum = 0;
  for (const [r, g, b] of samples) {
    const dr = r - meanR;
    const dg = g - meanG;
    const db = b - meanB;
    varSum += dr * dr + dg * dg + db * db;
  }
  const stdDev = Math.sqrt(varSum / n);
  const hex = rgbToHex(meanR, meanG, meanB);

  return {
    r: Math.round(meanR),
    g: Math.round(meanG),
    b: Math.round(meanB),
    hex,
    stdDev: Number(stdDev.toFixed(2)),
    meanAlpha: Number(meanAlpha.toFixed(1)),
    transparentBorderRatio: Number(transparentBorderRatio.toFixed(4)),
    isSolidCandidate: meanAlpha > 230 && stdDev < 28,
  };
}

export interface StripBgOptions {
  tolerance?: number;
  feather?: number;
  force?: boolean;
}

export interface StripBgResult {
  buffer: Buffer;
  skipped: boolean;
  border: BorderAnalysis;
  removedRatio: number;
  warnings: string[];
}

export async function stripSolidBackground(
  inputBuffer: Buffer,
  options: StripBgOptions = {},
): Promise<StripBgResult> {
  const sharp = await loadSharp();
  const tolerance = options.tolerance ?? 28;
  const feather = options.feather ?? 18;
  const force = Boolean(options.force);

  const { data, info } = await sharp(inputBuffer)
    .rotate()
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const out = data;
  const border = analyzeBorderPixels(out, width, height);

  // Idempotent skip when corners/edges are already transparent
  if (border.transparentBorderRatio > 0.5 || border.meanAlpha < 128) {
    return {
      buffer: inputBuffer,
      skipped: true,
      border,
      removedRatio: 0,
      warnings: ["already_transparent: border pixels are already transparent; skipped --strip-bg."],
    };
  }

  if (!border.isSolidCandidate && !force) {
    throw validationError(
      `Background is not a uniform solid color (border stdDev=${border.stdDev}, sample=${border.hex}).`,
      "--strip-bg only removes flat solid backdrops (icons, stickers, flat illustrations). Use `imgcli gen --transparent` for generated assets, or pass --strip-bg-force to override.",
      "STRIP_BG_NON_SOLID",
    );
  }

  const visited = new Uint8Array(width * height);
  const bgMask = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const hardLimitSq = tolerance * tolerance * 3;
  const softLimit = Math.sqrt((tolerance + feather) * (tolerance + feather) * 3);
  const hardLimit = Math.sqrt(hardLimitSq);

  const colorDistSq = (pixelIdx: number): number => {
    const offset = pixelIdx * 4;
    const dr = (out[offset] ?? 0) - border.r;
    const dg = (out[offset + 1] ?? 0) - border.g;
    const db = (out[offset + 2] ?? 0) - border.b;
    return dr * dr + dg * dg + db * db;
  };

  const enqueueIfBg = (x: number, y: number) => {
    const pIdx = y * width + x;
    if (visited[pIdx]) return;
    if (colorDistSq(pIdx) <= hardLimitSq) {
      visited[pIdx] = 1;
      bgMask[pIdx] = 1;
      queue[tail] = pIdx;
      tail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    enqueueIfBg(0, y);
    enqueueIfBg(width - 1, y);
  }

  let removedCount = 0;
  while (head < tail) {
    const current = queue[head] ?? 0;
    head += 1;
    out[current * 4 + 3] = 0;
    removedCount += 1;

    const x = current % width;
    const y = (current - x) / width;
    if (x > 0) enqueueIfBg(x - 1, y);
    if (x + 1 < width) enqueueIfBg(x + 1, y);
    if (y > 0) enqueueIfBg(x, y - 1);
    if (y + 1 < height) enqueueIfBg(x, y + 1);
  }

  const removedRatio = Number((removedCount / Math.max(1, width * height)).toFixed(4));
  if (!force && (removedRatio < 0.01 || removedRatio > 0.98)) {
    throw validationError(
      `--strip-bg sanity check rejected cutout (removed ${Math.round(removedRatio * 100)}% of image).`,
      "The backdrop may be non-uniform or match the subject too closely. Adjust --strip-bg <tolerance> or pass --strip-bg-force.",
      "STRIP_BG_NON_SOLID",
    );
  }

  // Soft 1px edge feathering + gentle color decontamination against border color
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const pIdx = y * width + x;
      if (bgMask[pIdx]) continue;
      const touchesBg =
        (x > 0 && bgMask[pIdx - 1] === 1) ||
        (x + 1 < width && bgMask[pIdx + 1] === 1) ||
        (y > 0 && bgMask[pIdx - width] === 1) ||
        (y + 1 < height && bgMask[pIdx + width] === 1);
      if (!touchesBg) continue;

      const dist = Math.sqrt(colorDistSq(pIdx));
      if (dist < softLimit) {
        const alphaFactor = Math.max(
          0,
          Math.min(1, (dist - hardLimit) / Math.max(1, softLimit - hardLimit)),
        );
        const offset = pIdx * 4;
        const origAlpha = out[offset + 3] ?? 255;
        out[offset + 3] = Math.round(origAlpha * alphaFactor);
        if (alphaFactor > 0.15 && alphaFactor < 0.95) {
          out[offset] = Math.max(
            0,
            Math.min(
              255,
              Math.round(((out[offset] ?? 0) - border.r * (1 - alphaFactor)) / alphaFactor),
            ),
          );
          out[offset + 1] = Math.max(
            0,
            Math.min(
              255,
              Math.round(((out[offset + 1] ?? 0) - border.g * (1 - alphaFactor)) / alphaFactor),
            ),
          );
          out[offset + 2] = Math.max(
            0,
            Math.min(
              255,
              Math.round(((out[offset + 2] ?? 0) - border.b * (1 - alphaFactor)) / alphaFactor),
            ),
          );
        }
      }
    }
  }

  const pngBuffer = await sharp(out, {
    raw: { width, height, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toBuffer();

  return {
    buffer: pngBuffer,
    skipped: false,
    border,
    removedRatio,
    warnings: [],
  };
}
