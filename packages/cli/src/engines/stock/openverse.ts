import { runtimeError, validationError } from "../../core/errors.js";
import { fetchWithRetry } from "../../core/http.js";
import { simplifyRatio } from "../../core/media.js";

export type StockOrientation = "landscape" | "portrait" | "square";

export interface StockCandidate {
  id: string; // prefixed: openverse:<id> | pexels:<id> | unsplash:<id>
  rawId: string;
  provider: "openverse" | "pexels" | "unsplash";
  title: string;
  tags: string[];
  width: number;
  height: number;
  aspectRatio: string;
  source: string;
  license: string;
  licenseUrl?: string;
  author: string;
  authorUrl?: string;
  sourceUrl?: string;
  thumbnailUrl?: string;
  downloadUrl: string;
  downloadLocation?: string; // Unsplash API required ping URL
  hotlinkUrl?: string; // Unsplash urls.regular
  requiresAttribution: boolean;
  isShareAlike?: boolean;
}

const ALLOWED_OPENVERSE_LICENSES = new Set(["cc0", "pdm", "by", "by-sa"]);
const BOOSTED_SOURCES = new Set(["stocksnap", "wordpress", "rawpixel"]);
const PENALIZED_SOURCES = new Set(["thingiverse", "brooklynmuseum", "met", "clevelandmuseum"]);
const BLOCKED_EXTENSIONS = /\.(?:svg|tif|tiff|gif)(?:\?|$)/i;

interface OpenverseRawItem {
  id: string;
  title?: string;
  url?: string;
  thumbnail?: string;
  foreign_landing_url?: string;
  creator?: string;
  creator_url?: string;
  license?: string;
  license_version?: string;
  license_url?: string;
  source?: string;
  width?: number | null;
  height?: number | null;
  tags?: Array<{ name?: string }>;
}

interface OpenverseSearchResponse {
  result_count?: number;
  results?: OpenverseRawItem[];
}

function mapOrientationToOpenverse(orientation?: StockOrientation): string | undefined {
  if (orientation === "landscape") return "wide";
  if (orientation === "portrait") return "tall";
  if (orientation === "square") return "square";
  return undefined;
}

function normalizeOpenverseItem(item: OpenverseRawItem): StockCandidate | undefined {
  const licenseLower = (item.license ?? "").toLowerCase().trim();
  if (!ALLOWED_OPENVERSE_LICENSES.has(licenseLower)) {
    return undefined;
  }
  if (!item.url || BLOCKED_EXTENSIONS.test(item.url)) {
    return undefined;
  }

  const width = typeof item.width === "number" && item.width > 0 ? item.width : 0;
  const height = typeof item.height === "number" && item.height > 0 ? item.height : 0;
  const licenseLabel =
    licenseLower === "cc0"
      ? "CC0 1.0"
      : licenseLower === "pdm"
        ? "Public Domain"
        : `CC ${licenseLower.toUpperCase()}${item.license_version ? ` ${item.license_version}` : ""}`;

  return {
    id: `openverse:${item.id}`,
    rawId: item.id,
    provider: "openverse",
    title: item.title?.trim() || "Untitled",
    tags: (item.tags ?? [])
      .map((t) => t.name?.trim())
      .filter((t): t is string => Boolean(t))
      .slice(0, 8),
    width,
    height,
    aspectRatio: width > 0 && height > 0 ? simplifyRatio(width, height) : "unknown",
    source: item.source ?? "openverse",
    license: licenseLabel,
    licenseUrl: item.license_url,
    author: item.creator?.trim() || "Unknown",
    authorUrl: item.creator_url,
    sourceUrl: item.foreign_landing_url,
    thumbnailUrl: item.thumbnail,
    downloadUrl: item.url,
    requiresAttribution: licenseLower !== "cc0" && licenseLower !== "pdm",
    isShareAlike: licenseLower === "by-sa",
  };
}

function scoreOpenverseCandidate(
  item: StockCandidate,
  options: { orientation?: StockOrientation; minWidth?: number },
): number {
  let score = 50;
  const srcLower = item.source.toLowerCase();
  if (BOOSTED_SOURCES.has(srcLower)) score += 30;
  if (PENALIZED_SOURCES.has(srcLower)) score -= 25;
  if (!item.requiresAttribution) score += 15;
  if (item.isShareAlike) score -= 10;

  if (item.width >= (options.minWidth ?? 800)) {
    score += 20;
    if (item.width >= 1600) score += 10;
  } else if (item.width > 0) {
    score -= 30;
  }

  if (options.orientation && item.width > 0 && item.height > 0) {
    const ratio = item.width / item.height;
    if (options.orientation === "landscape" && ratio > 1.15) score += 15;
    if (options.orientation === "portrait" && ratio < 0.88) score += 15;
    if (options.orientation === "square" && ratio >= 0.88 && ratio <= 1.15) score += 15;
  }

  return score;
}

export async function searchOpenverse(
  query: string,
  options: {
    baseUrl: string;
    orientation?: StockOrientation;
    minWidth?: number;
    limit?: number;
  },
): Promise<{ results: StockCandidate[]; warnings: string[] }> {
  const params = new URLSearchParams({
    q: query,
    license_type: "commercial,modification",
    mature: "false",
    filter_dead: "true",
    category: "photograph",
    size: "large,medium",
    page_size: "20",
  });
  const aspectParam = mapOrientationToOpenverse(options.orientation);
  if (aspectParam) {
    params.set("aspect_ratio", aspectParam);
  }

  const response = await fetchWithRetry(`${options.baseUrl}/images/?${params.toString()}`, {
    headers: { Accept: "application/json" },
  });

  const warnings: string[] = [];
  if (response.status === 429) {
    const retryAfter = response.headers.get("retry-after");
    throw runtimeError(
      `Openverse rate limit reached (HTTP 429${retryAfter ? `, retry after ${retryAfter}s` : ""}).`,
      "Configure a free PEXELS_API_KEY or UNSPLASH_ACCESS_KEY for higher limits.",
      "RATE_LIMITED",
    );
  }
  if (!response.ok) {
    throw runtimeError(
      `Openverse search failed (HTTP ${response.status}).`,
      "Retry or configure PEXELS_API_KEY / UNSPLASH_ACCESS_KEY.",
      "OPENVERSE_SEARCH_FAILED",
    );
  }

  const payload = (await response.json()) as OpenverseSearchResponse;
  const rawItems = Array.isArray(payload.results) ? payload.results : [];
  const minWidth = options.minWidth ?? 800;

  const normalized = rawItems
    .map(normalizeOpenverseItem)
    .filter((item): item is StockCandidate => Boolean(item));

  const meetingMinWidth = normalized.filter((item) => item.width === 0 || item.width >= minWidth);
  const pool = meetingMinWidth.length > 0 ? meetingMinWidth : normalized;
  if (meetingMinWidth.length === 0 && normalized.length > 0) {
    warnings.push(`No Openverse results met --min-width ${minWidth}; showing closest matches.`);
  }

  pool.sort((a, b) => scoreOpenverseCandidate(b, options) - scoreOpenverseCandidate(a, options));

  return {
    results: pool.slice(0, Math.max(1, Math.min(options.limit ?? 10, 20))),
    warnings,
  };
}

export async function getOpenverseById(
  rawId: string,
  options: { baseUrl: string },
): Promise<StockCandidate> {
  const response = await fetchWithRetry(`${options.baseUrl}/images/${encodeURIComponent(rawId)}/`, {
    headers: { Accept: "application/json" },
  });
  if (response.status === 404) {
    throw validationError(`Openverse image "${rawId}" was not found.`, undefined, "NOT_FOUND");
  }
  if (response.status === 429) {
    throw runtimeError(
      "Openverse rate limit reached (HTTP 429).",
      "Configure PEXELS_API_KEY or UNSPLASH_ACCESS_KEY for higher limits.",
      "RATE_LIMITED",
    );
  }
  if (!response.ok) {
    throw runtimeError(
      `Openverse lookup failed (HTTP ${response.status}).`,
      undefined,
      "OPENVERSE_ERROR",
    );
  }
  const item = (await response.json()) as OpenverseRawItem;
  const normalized = normalizeOpenverseItem(item);
  if (!normalized) {
    throw validationError(
      `Openverse image "${rawId}" does not have a commercial + modification license (CC0/PDM/BY/BY-SA) or is not a supported raster format.`,
      "Choose another image that permits commercial modification.",
      "INCOMPATIBLE_LICENSE",
    );
  }
  return normalized;
}
