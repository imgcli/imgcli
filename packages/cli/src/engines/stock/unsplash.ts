import { authError, runtimeError, validationError } from "../../core/errors.js";
import { fetchWithRetry } from "../../core/http.js";
import { simplifyRatio } from "../../core/media.js";
import type { StockCandidate, StockOrientation } from "./openverse.js";

interface UnsplashPhoto {
  id: string;
  width: number;
  height: number;
  description?: string | null;
  alt_description?: string | null;
  urls: {
    raw?: string;
    full?: string;
    regular?: string;
    small?: string;
    thumb?: string;
  };
  links: {
    html?: string;
    download_location: string;
  };
  user: {
    name?: string;
    links?: { html?: string };
  };
  tags?: Array<{ title?: string }>;
}

interface UnsplashSearchResponse {
  results?: UnsplashPhoto[];
}

function withUnsplashUtm(rawUrl: string | undefined, appName: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set("utm_source", appName);
    parsed.searchParams.set("utm_medium", "referral");
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function normalizeUnsplashPhoto(photo: UnsplashPhoto, appName: string): StockCandidate {
  return {
    id: `unsplash:${photo.id}`,
    rawId: photo.id,
    provider: "unsplash",
    title:
      photo.alt_description?.trim() || photo.description?.trim() || `Unsplash Photo ${photo.id}`,
    tags: (photo.tags ?? [])
      .map((t) => t.title?.trim())
      .filter((t): t is string => Boolean(t))
      .slice(0, 8),
    width: photo.width,
    height: photo.height,
    aspectRatio: simplifyRatio(photo.width, photo.height),
    source: "unsplash",
    license: "Unsplash License",
    licenseUrl: withUnsplashUtm("https://unsplash.com/license", appName),
    author: photo.user?.name?.trim() || "Unsplash Photographer",
    authorUrl: withUnsplashUtm(photo.user?.links?.html, appName),
    sourceUrl: withUnsplashUtm(photo.links?.html, appName),
    thumbnailUrl: photo.urls.small ?? photo.urls.thumb,
    downloadUrl: photo.urls.regular ?? photo.urls.full ?? "",
    downloadLocation: photo.links.download_location,
    hotlinkUrl: photo.urls.regular,
    requiresAttribution: true,
  };
}

export async function searchUnsplash(
  query: string,
  options: {
    apiKey?: string;
    baseUrl: string;
    appName?: string;
    orientation?: StockOrientation;
    minWidth?: number;
    limit?: number;
  },
): Promise<{ results: StockCandidate[]; warnings: string[] }> {
  if (!options.apiKey) {
    throw authError(
      "UNSPLASH_ACCESS_KEY is required when using --provider unsplash.",
      "Set UNSPLASH_ACCESS_KEY or run `imgcli config set unsplash.apiKey <key>`.",
    );
  }
  const appName = options.appName?.trim() || "imgcli";
  const params = new URLSearchParams({
    query,
    per_page: "20",
  });
  if (options.orientation) {
    // Unsplash API requires "squarish" instead of "square"
    params.set("orientation", options.orientation === "square" ? "squarish" : options.orientation);
  }

  const response = await fetchWithRetry(`${options.baseUrl}/search/photos?${params.toString()}`, {
    headers: {
      Authorization: `Client-ID ${options.apiKey}`,
      "Accept-Version": "v1",
      Accept: "application/json",
    },
  });

  if (response.status === 401 || response.status === 403) {
    throw authError(
      `Unsplash authentication failed (HTTP ${response.status}).`,
      "Verify UNSPLASH_ACCESS_KEY.",
      "INVALID_AUTH",
    );
  }
  if (response.status === 429) {
    throw runtimeError(
      "Unsplash API rate limit reached (HTTP 429).",
      "Wait for the hourly reset or switch to --provider pexels or --provider openverse.",
      "RATE_LIMITED",
    );
  }
  if (!response.ok) {
    throw runtimeError(
      `Unsplash search failed (HTTP ${response.status}).`,
      undefined,
      "UNSPLASH_ERROR",
    );
  }

  const warnings: string[] = [];
  const remainingHeader = response.headers.get("x-ratelimit-remaining");
  if (remainingHeader !== null) {
    const remaining = Number(remainingHeader);
    if (Number.isFinite(remaining) && remaining <= 5) {
      warnings.push(`Unsplash API quota low: ${remaining} request(s) remaining this hour.`);
    }
  }

  const payload = (await response.json()) as UnsplashSearchResponse;
  const photos = (payload.results ?? []).map((p) => normalizeUnsplashPhoto(p, appName));
  const minWidth = options.minWidth ?? 800;
  const filtered = photos.filter((p) => p.width >= minWidth);
  const pool = filtered.length > 0 ? filtered : photos;
  if (filtered.length === 0 && photos.length > 0) {
    warnings.push(`No Unsplash results met --min-width ${minWidth}; showing closest matches.`);
  }

  return {
    results: pool.slice(0, Math.max(1, Math.min(options.limit ?? 10, 20))),
    warnings,
  };
}

export async function getUnsplashById(
  rawId: string,
  options: { apiKey?: string; baseUrl: string; appName?: string },
): Promise<StockCandidate> {
  if (!options.apiKey) {
    throw authError(
      "UNSPLASH_ACCESS_KEY is required to fetch unsplash:<id>.",
      "Set UNSPLASH_ACCESS_KEY or run `imgcli config set unsplash.apiKey <key>`.",
    );
  }
  const appName = options.appName?.trim() || "imgcli";
  const response = await fetchWithRetry(`${options.baseUrl}/photos/${encodeURIComponent(rawId)}`, {
    headers: {
      Authorization: `Client-ID ${options.apiKey}`,
      "Accept-Version": "v1",
      Accept: "application/json",
    },
  });
  if (response.status === 401 || response.status === 403) {
    throw authError(
      `Unsplash authentication failed (HTTP ${response.status}).`,
      undefined,
      "INVALID_AUTH",
    );
  }
  if (response.status === 404) {
    throw validationError(`Unsplash photo "${rawId}" was not found.`, undefined, "NOT_FOUND");
  }
  if (response.status === 429) {
    throw runtimeError("Unsplash API rate limit reached (HTTP 429).", undefined, "RATE_LIMITED");
  }
  if (!response.ok) {
    throw runtimeError(
      `Unsplash lookup failed (HTTP ${response.status}).`,
      undefined,
      "UNSPLASH_ERROR",
    );
  }
  const photo = (await response.json()) as UnsplashPhoto;
  return normalizeUnsplashPhoto(photo, appName);
}

/**
 * Per Unsplash API guidelines, downloads must trigger links.download_location
 * with the Client-ID Authorization header (preserving dynamic ixid query param).
 */
export async function resolveUnsplashDownloadUrl(
  downloadLocation: string,
  apiKey: string,
): Promise<string> {
  const response = await fetchWithRetry(downloadLocation, {
    headers: {
      Authorization: `Client-ID ${apiKey}`,
      "Accept-Version": "v1",
      Accept: "application/json",
    },
  });
  if (response.status === 401 || response.status === 403) {
    throw authError(
      `Unsplash download_location callback rejected credentials (HTTP ${response.status}).`,
      undefined,
      "INVALID_AUTH",
    );
  }
  if (!response.ok) {
    throw runtimeError(
      `Unsplash download_location callback failed (HTTP ${response.status}).`,
      undefined,
      "UNSPLASH_DOWNLOAD_FAILED",
    );
  }
  const data = (await response.json()) as { url?: string };
  if (!data.url) {
    throw runtimeError(
      "Unsplash download_location returned no image URL.",
      undefined,
      "UNSPLASH_DOWNLOAD_FAILED",
    );
  }
  return data.url;
}
