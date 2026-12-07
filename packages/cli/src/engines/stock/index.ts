import path from "node:path";
import { upsertAttribution } from "../../core/attributions.js";
import type { RuntimeConfig, StockProviderName } from "../../core/config.js";
import { EXIT_AUTH, ImgcliError, runtimeError, validationError } from "../../core/errors.js";
import { downloadImageSafely } from "../../core/http.js";
import {
  inferRasterFormat,
  loadSharp,
  parseAspectRatio,
  type RasterFormat,
} from "../../core/media.js";
import { type PrepResult, prepBuffer } from "../prep/transform.js";
import {
  getOpenverseById,
  type StockCandidate,
  type StockOrientation,
  searchOpenverse,
} from "./openverse.js";
import { getPexelsById, searchPexels } from "./pexels.js";
import { getUnsplashById, resolveUnsplashDownloadUrl, searchUnsplash } from "./unsplash.js";

export type { StockCandidate, StockOrientation };

const PREFIXED_ID_REGEX = /^(openverse|pexels|unsplash):(.+)$/i;

export function parsePrefixedStockId(
  value: string,
): { provider: StockProviderName; rawId: string } | undefined {
  const match = PREFIXED_ID_REGEX.exec(value.trim());
  const provider = match?.[1]?.toLowerCase() as StockProviderName | undefined;
  const rawId = match?.[2]?.trim();
  if (!provider || !rawId) {
    return undefined;
  }
  return { provider, rawId };
}

export interface StockSearchOptions {
  provider?: StockProviderName;
  orientation?: StockOrientation;
  minWidth?: number;
  limit?: number;
  runtimeConfig: RuntimeConfig;
}

export async function searchStock(
  query: string,
  options: StockSearchOptions,
): Promise<{
  provider: StockProviderName;
  query: string;
  count: number;
  results: StockCandidate[];
  warnings: string[];
}> {
  const trimmed = query.trim();
  if (!trimmed) {
    throw validationError("Search query cannot be empty.");
  }

  const provider = options.provider ?? options.runtimeConfig.detectStockProvider();
  const warnings: string[] = [];

  if (!options.provider && provider === "openverse") {
    warnings.push(
      "Using Openverse (zero-key fallback). Set free PEXELS_API_KEY or UNSPLASH_ACCESS_KEY for higher-craft modern photography.",
    );
  }

  if (provider === "pexels") {
    const res = await searchPexels(trimmed, {
      apiKey: options.runtimeConfig.getApiKey("pexels"),
      baseUrl: options.runtimeConfig.getBaseUrl("pexels"),
      orientation: options.orientation,
      minWidth: options.minWidth,
      limit: options.limit,
    });
    return {
      provider,
      query: trimmed,
      count: res.results.length,
      results: res.results,
      warnings: [...warnings, ...res.warnings],
    };
  }

  if (provider === "unsplash") {
    const res = await searchUnsplash(trimmed, {
      apiKey: options.runtimeConfig.getApiKey("unsplash"),
      baseUrl: options.runtimeConfig.getBaseUrl("unsplash"),
      appName: options.runtimeConfig.getEnv("UNSPLASH_APP_NAME"),
      orientation: options.orientation,
      minWidth: options.minWidth,
      limit: options.limit,
    });
    return {
      provider,
      query: trimmed,
      count: res.results.length,
      results: res.results,
      warnings: [...warnings, ...res.warnings],
    };
  }

  const res = await searchOpenverse(trimmed, {
    baseUrl: options.runtimeConfig.getBaseUrl("openverse"),
    orientation: options.orientation,
    minWidth: options.minWidth,
    limit: options.limit,
  });
  return {
    provider: "openverse",
    query: trimmed,
    count: res.results.length,
    results: res.results,
    warnings: [...warnings, ...res.warnings],
  };
}

export interface StockGetOptions {
  queryOrId?: string;
  id?: string;
  output?: string;
  provider?: StockProviderName;
  orientation?: StockOrientation;
  minWidth?: number;
  pick?: number;
  aspect?: string;
  width?: number;
  height?: number;
  format?: RasterFormat;
  quality?: number;
  maxKb?: number;
  noBlur?: boolean;
  attributionsFile?: string;
  noAttributions?: boolean;
  runtimeConfig: RuntimeConfig;
}

export interface StockGetResult extends PrepResult {
  id: string;
  provider: StockProviderName;
  title: string;
  source: string;
  license: string;
  author: string;
  sourceUrl?: string;
  hotlinkUrl?: string;
  attribution: {
    required: boolean;
    text: string;
    file?: string;
  };
}

async function fetchCandidateBuffer(
  candidate: StockCandidate,
  runtimeConfig: RuntimeConfig,
): Promise<Buffer> {
  const sharp = await loadSharp();
  let targetUrl = candidate.downloadUrl;
  if (candidate.provider === "unsplash" && candidate.downloadLocation) {
    const apiKey = runtimeConfig.getApiKey("unsplash");
    if (apiKey) {
      targetUrl = await resolveUnsplashDownloadUrl(candidate.downloadLocation, apiKey);
    }
  }
  const { buffer } = await downloadImageSafely(targetUrl, {
    allowedOrigin: runtimeConfig.getBaseUrl(candidate.provider),
  });
  // Full decode verification with sharp stats() (catches truncated/corrupt JPEGs, not just headers)
  const meta = await sharp(buffer).metadata();
  if (!meta.width || !meta.height) {
    throw runtimeError("Downloaded file could not be decoded as a valid image.");
  }
  await sharp(buffer).stats();
  return buffer;
}

export async function getStockImage(options: StockGetOptions): Promise<StockGetResult> {
  const rc = options.runtimeConfig.projectConfig;
  const warnings: string[] = [];

  // Pre-flight validate aspect ratio and output format before making external requests
  if (options.aspect) {
    parseAspectRatio(options.aspect);
  }
  const hasOutputExt = Boolean(options.output && path.extname(options.output));
  const defaultExt = options.format ?? rc.format ?? "webp";
  const preflightFormat = options.format ?? (hasOutputExt ? undefined : rc.format);
  if (options.output) {
    inferRasterFormat(options.output, preflightFormat);
  }

  // Determine exact-ID mode vs search-query mode without heuristic guessing on bare strings
  let explicitPrefixed: { provider: StockProviderName; rawId: string } | undefined;
  if (options.id) {
    explicitPrefixed = parsePrefixedStockId(options.id);
    if (!explicitPrefixed) {
      if (!options.provider) {
        throw validationError(
          `--id "${options.id}" is missing a provider prefix.`,
          'Use "openverse:<id>", "pexels:<id>", "unsplash:<id>", or pass --provider.',
        );
      }
      explicitPrefixed = { provider: options.provider, rawId: options.id.trim() };
    }
  } else if (options.queryOrId) {
    explicitPrefixed = parsePrefixedStockId(options.queryOrId);
  }

  let candidates: StockCandidate[] = [];
  if (explicitPrefixed) {
    const { provider, rawId } = explicitPrefixed;
    if (provider === "pexels") {
      candidates = [
        await getPexelsById(rawId, {
          apiKey: options.runtimeConfig.getApiKey("pexels"),
          baseUrl: options.runtimeConfig.getBaseUrl("pexels"),
        }),
      ];
    } else if (provider === "unsplash") {
      candidates = [
        await getUnsplashById(rawId, {
          apiKey: options.runtimeConfig.getApiKey("unsplash"),
          baseUrl: options.runtimeConfig.getBaseUrl("unsplash"),
          appName: options.runtimeConfig.getEnv("UNSPLASH_APP_NAME"),
        }),
      ];
    } else {
      candidates = [
        await getOpenverseById(rawId, {
          baseUrl: options.runtimeConfig.getBaseUrl("openverse"),
        }),
      ];
    }
  } else {
    const query = options.queryOrId?.trim();
    if (!query) {
      throw validationError(
        "Provide a search query or --id <provider:id>.",
        'Example: imgcli stock get "minimal workspace" -o public/hero.webp',
      );
    }
    const searchRes = await searchStock(query, {
      provider: options.provider,
      orientation: options.orientation,
      minWidth: options.minWidth,
      limit: 20,
      runtimeConfig: options.runtimeConfig,
    });
    warnings.push(...searchRes.warnings);
    const startIdx = Math.max(0, (options.pick ?? 1) - 1);
    candidates = searchRes.results.slice(startIdx, startIdx + 5);
  }

  if (candidates.length === 0) {
    throw validationError(
      "No matching commercial stock images were found.",
      "Broaden the search keywords or lower --min-width.",
      "NO_RESULTS",
    );
  }

  // Try up to 5 candidates sequentially until one downloads & decodes cleanly
  let chosenCandidate: StockCandidate | undefined;
  let downloadedBuffer: Buffer | undefined;
  const failures: string[] = [];

  for (const candidate of candidates) {
    try {
      downloadedBuffer = await fetchCandidateBuffer(candidate, options.runtimeConfig);
      chosenCandidate = candidate;
      break;
    } catch (error) {
      if (error instanceof ImgcliError && error.exitCode === EXIT_AUTH) {
        throw error;
      }
      failures.push(`${candidate.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (!chosenCandidate || !downloadedBuffer) {
    throw runtimeError(
      `Failed to download any valid image from ${candidates.length} candidate(s): ${failures.join("; ")}`,
      "Retry with --pick 6 or switch providers (--provider pexels|unsplash|openverse).",
      "ALL_CANDIDATES_FAILED",
    );
  }

  if (failures.length > 0) {
    warnings.push(
      `Skipped ${failures.length} unavailable upstream candidate(s) and fell back to ${chosenCandidate.id}.`,
    );
  }
  if (chosenCandidate.isShareAlike) {
    warnings.push(
      `Selected image uses ShareAlike (${chosenCandidate.license}); derivative works may require the same license.`,
    );
  }

  const safeStem =
    chosenCandidate.rawId
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .replace(/^_+/, "")
      .slice(0, 16) || "stock";
  const outputPath = options.runtimeConfig.resolveOutputPath(
    options.output,
    `${safeStem}.${defaultExt}`,
  );

  const prepped = await prepBuffer(downloadedBuffer, outputPath, {
    aspect: options.aspect,
    width: options.width,
    height: options.height,
    format: preflightFormat,
    quality: options.quality,
    maxKb: options.maxKb ?? (options.quality ? undefined : rc.maxKb),
    noBlur: options.noBlur,
  });

  const attributionText = `Photo by ${chosenCandidate.author} on ${chosenCandidate.source} (${chosenCandidate.license})`;
  let attributionFile: string | undefined;

  if (chosenCandidate.requiresAttribution && !options.noAttributions) {
    const upserted = await upsertAttribution(
      {
        assetPath: prepped.path,
        source: chosenCandidate.source,
        title: chosenCandidate.title,
        author: chosenCandidate.author,
        authorUrl: chosenCandidate.authorUrl,
        sourceUrl: chosenCandidate.sourceUrl,
        license: chosenCandidate.license,
        licenseUrl: chosenCandidate.licenseUrl,
      },
      {
        attributionsFile: options.attributionsFile,
        cwd: options.runtimeConfig.cwd,
      },
    );
    attributionFile = upserted.filePath;
  }

  return {
    ...prepped,
    id: chosenCandidate.id,
    provider: chosenCandidate.provider,
    title: chosenCandidate.title,
    source: chosenCandidate.source,
    license: chosenCandidate.license,
    author: chosenCandidate.author,
    ...(chosenCandidate.sourceUrl ? { sourceUrl: chosenCandidate.sourceUrl } : {}),
    ...(chosenCandidate.hotlinkUrl ? { hotlinkUrl: chosenCandidate.hotlinkUrl } : {}),
    attribution: {
      required: chosenCandidate.requiresAttribution,
      text: attributionText,
      ...(attributionFile ? { file: attributionFile } : {}),
    },
    warnings: [...warnings, ...prepped.warnings],
  };
}
