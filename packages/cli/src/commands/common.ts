import type { Command } from "commander";
import {
  type GenProviderName,
  GenProviderSchema,
  type StockProviderName,
  StockProviderSchema,
} from "../core/config.js";
import { validationError } from "../core/errors.js";
import type { RasterFormat } from "../core/media.js";
import type { OutputOptions } from "../core/output.js";
import type { FitMode } from "../engines/prep/transform.js";
import type { StockOrientation } from "../engines/stock/index.js";

export function getOutputOptions(command: Command): OutputOptions {
  const globals = command.optsWithGlobals<OutputOptions>();
  return {
    json: Boolean(globals.json),
    human: Boolean(globals.human),
    quiet: Boolean(globals.quiet),
  };
}

export function parsePositiveIntOption(value: string, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw validationError(`Invalid ${label} "${value}". Expected a positive integer.`);
  }
  return parsed;
}

export function parseQualityOption(value: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
    throw validationError(`Invalid --quality "${value}". Expected an integer between 1 and 100.`);
  }
  return parsed;
}

export function parseOptionalThreshold(
  value: boolean | string | undefined,
  flagName: string,
): boolean | number | undefined {
  if (value === undefined || value === false) {
    return undefined;
  }
  if (value === true || value === "true") {
    return true;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 255) {
    throw validationError(`Invalid ${flagName} "${value}". Expected a number between 0 and 255.`);
  }
  return parsed;
}

export function parseRasterFormatOption(value: string | undefined): RasterFormat | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "jpg") {
    return "jpeg";
  }
  if (
    normalized === "webp" ||
    normalized === "avif" ||
    normalized === "png" ||
    normalized === "jpeg"
  ) {
    return normalized;
  }
  throw validationError(
    `Unsupported --format "${value}".`,
    "Supported raster formats: webp, avif, png, jpeg.",
  );
}

export function parseFitOption(value: string | undefined): FitMode | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (
    normalized === "cover" ||
    normalized === "contain" ||
    normalized === "inside" ||
    normalized === "fill"
  ) {
    return normalized;
  }
  throw validationError(
    `Unsupported --fit "${value}".`,
    "Supported fit modes: cover, contain, inside, fill.",
  );
}

export function parseStockProviderOption(value: string | undefined): StockProviderName | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = StockProviderSchema.safeParse(value.trim().toLowerCase());
  if (!parsed.success) {
    throw validationError(
      `Unsupported stock --provider "${value}".`,
      "Supported stock providers: openverse, pexels, unsplash.",
    );
  }
  return parsed.data;
}

export function parseGenProviderOption(value: string | undefined): GenProviderName | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = GenProviderSchema.safeParse(value.trim().toLowerCase());
  if (!parsed.success) {
    throw validationError(
      `Unsupported --provider "${value}".`,
      "Supported image generation providers: openai, gemini, openrouter.",
    );
  }
  return parsed.data;
}

export function parseOrientationOption(value: string | undefined): StockOrientation | undefined {
  if (!value) {
    return undefined;
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "landscape" || normalized === "portrait" || normalized === "square") {
    return normalized;
  }
  throw validationError(
    `Unsupported --orientation "${value}".`,
    "Supported orientations: landscape, portrait, square.",
  );
}

export function collectRepeatable(value: string, previous: string[] = []): string[] {
  return [...previous, value];
}

export function collectCommaList(value: string, previous: string[] = []): string[] {
  const parts = value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  return [...previous, ...parts];
}
