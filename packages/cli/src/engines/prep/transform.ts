import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { OutputInfo } from "sharp";
import { validationError } from "../../core/errors.js";
import {
  inferRasterFormat,
  loadSharp,
  parseAspectRatio,
  type RasterFormat,
  simplifyRatio,
} from "../../core/media.js";
import { fileExists, writeFileAtomic } from "../../core/paths.js";
import { flattenToPalette } from "../recipes/flatten.js";
import { stripSolidBackground } from "./strip-bg.js";

export type FitMode = "cover" | "contain" | "inside" | "fill";

export interface CropRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface PrepOptions {
  width?: number;
  height?: number;
  fit?: FitMode;
  crop?: CropRect;
  aspect?: string;
  trim?: boolean | number;
  stripBg?: boolean | number;
  stripBgForce?: boolean;
  flattenPalette?: string[];
  format?: RasterFormat;
  quality?: number;
  maxKb?: number;
  noBlur?: boolean;
}

export interface PrepResult {
  input?: string;
  path: string;
  format: RasterFormat;
  width: number;
  height: number;
  aspectRatio: string;
  inputBytes: number;
  bytes: number;
  savingsPercent: number;
  quality: number;
  budgetMet: boolean;
  blurDataURL?: string;
  warnings: string[];
}

export function parseCropString(raw: string): CropRect {
  const parts = raw.split(",").map((p) => Number(p.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    throw validationError(
      `Invalid crop rectangle "${raw}".`,
      "Use x,y,width,height in pixels, e.g. --crop 0,0,800,600.",
    );
  }
  const [left, top, width, height] = parts as [number, number, number, number];
  if (width <= 0 || height <= 0) {
    throw validationError("Crop width and height must be positive integers.");
  }
  return {
    left: Math.round(left),
    top: Math.round(top),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function computeSvgDensity(
  svgBuffer: Buffer,
  targetWidth?: number,
  targetHeight?: number,
): number {
  const head = svgBuffer.subarray(0, 4096).toString("utf8");
  const svgTag = /<svg\b[^>]*>/i.exec(head)?.[0] ?? head;
  let srcW = 0;
  let srcH = 0;

  // librsvg uses explicit pixel/unitless width & height attributes at 72 DPI before falling back to viewBox
  const wMatch = /\bwidth=["']([0-9.]+)(?:px)?["']/i.exec(svgTag);
  const hMatch = /\bheight=["']([0-9.]+)(?:px)?["']/i.exec(svgTag);
  if (wMatch?.[1]) srcW = Number(wMatch[1]) || 0;
  if (hMatch?.[1]) srcH = Number(hMatch[1]) || 0;

  if (srcW <= 0 || srcH <= 0) {
    const vbMatch = /viewBox=["']\s*[-0-9.]+\s+[-0-9.]+\s+([0-9.]+)\s+([0-9.]+)\s*["']/i.exec(
      svgTag,
    );
    if (vbMatch?.[1] && vbMatch[2]) {
      srcW = srcW || Number(vbMatch[1]) || 100;
      srcH = srcH || Number(vbMatch[2]) || 100;
    }
  }

  const desiredMax = Math.max(targetWidth ?? 0, targetHeight ?? 0, 512);
  const srcMax = Math.max(1, srcW || 100, srcH || 100);
  const scale = desiredMax / srcMax;
  const rawDensity = Math.round(72 * Math.max(1, scale * 1.5));
  return Math.max(72, Math.min(2400, rawDensity));
}

function isSvgBuffer(buf: Buffer): boolean {
  const head = buf
    .subarray(0, 4096)
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (!head.startsWith("<")) {
    return false;
  }
  return /<svg(?:\s|>)/i.test(head);
}

export async function generateBlurDataUrl(buffer: Buffer): Promise<string> {
  const sharp = await loadSharp();
  const meta = await sharp(buffer).metadata();
  const srcW = meta.width ?? 10;
  const srcH = meta.height ?? 10;
  const isPortrait = srcH > srcW;

  const resizeOpts = isPortrait
    ? { height: Math.min(16, Math.max(1, srcH)), width: undefined }
    : { width: Math.min(10, Math.max(1, srcW)), height: undefined };

  const tiny = await sharp(buffer)
    .resize({
      ...resizeOpts,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 20, effort: 4 })
    .toBuffer();

  return `data:image/webp;base64,${tiny.toString("base64")}`;
}

async function encodeRaster(
  baseBuffer: Buffer,
  format: RasterFormat,
  quality: number,
  palette = false,
): Promise<{ data: Buffer; info: OutputInfo }> {
  const sharp = await loadSharp();
  const instance = sharp(baseBuffer);
  if (format === "webp") {
    return instance.webp({ quality, effort: 4 }).toBuffer({ resolveWithObject: true });
  }
  if (format === "avif") {
    return instance.avif({ quality, effort: 4 }).toBuffer({ resolveWithObject: true });
  }
  if (format === "jpeg") {
    return instance
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
  }
  return instance
    .png({
      compressionLevel: 9,
      palette,
      quality: palette ? quality : undefined,
    })
    .toBuffer({ resolveWithObject: true });
}

export async function prepBuffer(
  inputBuffer: Buffer,
  outputPath: string,
  options: PrepOptions & { inputLabel?: string } = {},
): Promise<PrepResult> {
  const sharp = await loadSharp();
  const resolvedOutput = path.resolve(outputPath);
  const format = inferRasterFormat(resolvedOutput, options.format);
  const warnings: string[] = [];

  if (options.stripBg !== undefined && options.stripBg !== false && format === "jpeg") {
    throw validationError(
      "--strip-bg cannot be combined with JPEG output because JPEG does not support transparency.",
      "Use a .webp or .png output path or pass --format webp|png.",
      "INCOMPATIBLE_FORMAT",
    );
  }

  let workingBuffer = inputBuffer;
  const sharpInputOpts = isSvgBuffer(workingBuffer)
    ? { density: computeSvgDensity(workingBuffer, options.width, options.height) }
    : undefined;

  if (sharpInputOpts) {
    // Pre-rasterize SVG cleanly at computed density before subsequent pixel ops
    try {
      workingBuffer = await sharp(workingBuffer, sharpInputOpts)
        .png({ compressionLevel: 1 })
        .toBuffer();
    } catch (error) {
      throw validationError(
        `Failed to decode SVG input: ${error instanceof Error ? error.message : String(error)}`,
        undefined,
        "INVALID_IMAGE",
      );
    }
  } else {
    // Apply EXIF auto-orientation once and preserve lossless PNG buffer for multi-step transforms
    try {
      workingBuffer = await sharp(workingBuffer).rotate().png({ compressionLevel: 1 }).toBuffer();
    } catch (error) {
      throw validationError(
        `Failed to decode input image: ${error instanceof Error ? error.message : String(error)}`,
        "Verify the file is a valid PNG, JPEG, WebP, AVIF, TIFF, or SVG image.",
        "INVALID_IMAGE",
      );
    }
  }

  if (options.stripBg !== undefined && options.stripBg !== false) {
    const tolerance = typeof options.stripBg === "number" ? options.stripBg : 28;
    const stripped = await stripSolidBackground(workingBuffer, {
      tolerance,
      force: options.stripBgForce,
    });
    workingBuffer = stripped.buffer;
    warnings.push(...stripped.warnings);
  }

  if (options.flattenPalette && options.flattenPalette.length >= 2) {
    workingBuffer = await flattenToPalette(workingBuffer, { palette: options.flattenPalette });
  }

  let pipeline = sharp(workingBuffer);

  if (options.trim !== undefined && options.trim !== false) {
    const threshold = typeof options.trim === "number" ? options.trim : 10;
    pipeline = pipeline.trim({ threshold });
  }

  if (options.crop) {
    pipeline = pipeline.extract(options.crop);
  }

  if (options.aspect) {
    let interim: { data: Buffer; info: OutputInfo };
    try {
      interim = await pipeline.png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
    } catch (error) {
      throw validationError(
        `Failed to apply crop/trim transform: ${error instanceof Error ? error.message : String(error)}`,
        "Ensure --crop coordinates fit inside the image dimensions.",
        "INVALID_TRANSFORM",
      );
    }
    const aspectInfo = parseAspectRatio(options.aspect);
    const targetRatio = aspectInfo.widthRatio / aspectInfo.heightRatio;
    const srcW = interim.info.width;
    const srcH = interim.info.height;
    const srcRatio = srcW / srcH;

    let cropW = srcW;
    let cropH = srcH;
    if (srcRatio > targetRatio) {
      cropW = Math.max(1, Math.round(srcH * targetRatio));
    } else if (srcRatio < targetRatio) {
      cropH = Math.max(1, Math.round(srcW / targetRatio));
    }
    const cropped = await sharp(interim.data)
      .resize(cropW, cropH, {
        fit: "cover",
        position: "attention",
      })
      .png({ compressionLevel: 1 })
      .toBuffer();
    pipeline = sharp(cropped);
  }

  if (options.width || options.height) {
    pipeline = pipeline.resize({
      width: options.width,
      height: options.height,
      fit: options.fit ?? "inside",
      withoutEnlargement: false,
    });
  }

  let preparedBuffer: Buffer;
  try {
    preparedBuffer = await pipeline.png({ compressionLevel: 1 }).toBuffer();
  } catch (error) {
    throw validationError(
      `Failed to transform image: ${error instanceof Error ? error.message : String(error)}`,
      "Check --crop, --trim, and resize dimensions against the source image.",
      "INVALID_TRANSFORM",
    );
  }
  const initialQuality = options.quality ?? (format === "avif" ? 65 : 85);

  let chosen = await encodeRaster(preparedBuffer, format, initialQuality);
  let usedQuality = initialQuality;
  let budgetMet = true;

  if (options.maxKb && options.maxKb > 0) {
    const targetBytes = Math.round(options.maxKb * 1024);
    if (chosen.data.byteLength > targetBytes) {
      const usePalette = format === "png";
      let low = Math.min(20, initialQuality);
      let high = Math.min(95, initialQuality);
      let best = chosen;
      let bestQ = usedQuality;

      // Bounded binary search (max 6 steps per SPEC §2.3)
      for (let step = 0; step < 6 && low <= high; step += 1) {
        const mid = Math.floor((low + high) / 2);
        const candidate = await encodeRaster(preparedBuffer, format, mid, usePalette);
        if (candidate.data.byteLength <= targetBytes) {
          best = candidate;
          bestQ = mid;
          low = mid + 4;
        } else {
          if (candidate.data.byteLength < best.data.byteLength) {
            best = candidate;
            bestQ = mid;
          }
          high = mid - 4;
        }
      }

      chosen = best;
      usedQuality = bestQ;
      if (chosen.data.byteLength > targetBytes) {
        budgetMet = false;
        warnings.push(
          `MAX_KB_UNREACHABLE: compressed to ${Math.round(chosen.data.byteLength / 1024)} KB (target ${options.maxKb} KB). Reduce --width or switch to --format webp|avif.`,
        );
      }
    }
  }

  const blurDataURL = options.noBlur ? undefined : await generateBlurDataUrl(chosen.data);
  await writeFileAtomic(resolvedOutput, chosen.data);

  const inputBytes = inputBuffer.byteLength;
  const bytes = chosen.data.byteLength;
  const savingsPercent =
    inputBytes > 0 ? Number((((inputBytes - bytes) / inputBytes) * 100).toFixed(1)) : 0;

  return {
    ...(options.inputLabel ? { input: options.inputLabel } : {}),
    path: resolvedOutput,
    format,
    width: chosen.info.width,
    height: chosen.info.height,
    aspectRatio: simplifyRatio(chosen.info.width, chosen.info.height),
    inputBytes,
    bytes,
    savingsPercent,
    quality: usedQuality,
    budgetMet,
    ...(blurDataURL ? { blurDataURL } : {}),
    warnings,
  };
}

export async function prepFile(
  inputPath: string,
  outputPath: string,
  options: PrepOptions = {},
): Promise<PrepResult> {
  const resolvedInput = path.resolve(inputPath);
  if (!(await fileExists(resolvedInput))) {
    throw validationError(
      `Input file does not exist: ${resolvedInput}`,
      undefined,
      "FILE_NOT_FOUND",
    );
  }
  const inputStat = await stat(resolvedInput);
  if (inputStat.isDirectory()) {
    throw validationError(
      `Input path "${resolvedInput}" is a directory, not a file.`,
      "Use --out-dir <dir> to batch-process a directory of images.",
      "IS_DIRECTORY",
    );
  }
  const inputBuffer = await readFile(resolvedInput);
  return prepBuffer(inputBuffer, outputPath, { ...options, inputLabel: resolvedInput });
}

const BATCH_RASTER_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif", ".tiff"]);
const BATCH_SKIP_EXTS = new Set([".svg", ".ico"]);

export interface PrepBatchResult {
  count: number;
  files: PrepResult[];
  skipped: Array<{ file: string; reason: string }>;
  warnings: string[];
}

export async function prepBatch(
  inputDirOrFile: string,
  outDir: string,
  options: PrepOptions = {},
): Promise<PrepBatchResult> {
  const resolved = path.resolve(inputDirOrFile);
  if (!(await fileExists(resolved))) {
    throw validationError(`Input path does not exist: ${resolved}`, undefined, "FILE_NOT_FOUND");
  }
  const info = await stat(resolved);
  const filesToProcess: string[] = [];
  const skipped: Array<{ file: string; reason: string }> = [];
  const warnings: string[] = [];

  if (info.isDirectory()) {
    const entries = await readdir(resolved, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      const full = path.join(resolved, entry.name);
      if (BATCH_SKIP_EXTS.has(ext)) {
        skipped.push({ file: full, reason: `Skipped vector/icon file (${ext}) in batch mode` });
      } else if (BATCH_RASTER_EXTS.has(ext)) {
        filesToProcess.push(full);
      }
    }
    filesToProcess.sort();
  } else {
    filesToProcess.push(resolved);
  }

  if (skipped.length > 0) {
    warnings.push(
      `Skipped ${skipped.length} .svg/.ico file(s) in batch mode to avoid overwriting vector/icon originals.`,
    );
  }

  if (filesToProcess.length === 0) {
    throw validationError(
      `No supported raster image files found in ${resolved}.`,
      "Batch mode processes .png, .jpg, .jpeg, .webp, .avif, and .tiff files.",
    );
  }

  const results: PrepResult[] = [];
  for (const file of filesToProcess) {
    const ext = options.format ? `.${options.format}` : path.extname(file);
    const outName = `${path.basename(file, path.extname(file))}${ext}`;
    const target = path.join(path.resolve(outDir), outName);
    const res = await prepFile(file, target, options);
    results.push(res);
    warnings.push(...res.warnings);
  }

  return {
    count: results.length,
    files: results,
    skipped,
    warnings,
  };
}
