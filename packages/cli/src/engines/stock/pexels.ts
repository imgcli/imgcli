import { authError, runtimeError, validationError } from "../../core/errors.js";
import { fetchWithRetry } from "../../core/http.js";
import { simplifyRatio } from "../../core/media.js";
import type { StockCandidate, StockOrientation } from "./openverse.js";

interface PexelsPhoto {
  id: number;
  width: number;
  height: number;
  url: string;
  photographer: string;
  photographer_url: string;
  alt?: string;
  src: {
    original?: string;
    large2x?: string;
    large?: string;
    medium?: string;
  };
}

interface PexelsSearchResponse {
  photos?: PexelsPhoto[];
}

function normalizePexelsPhoto(photo: PexelsPhoto): StockCandidate {
  return {
    id: `pexels:${photo.id}`,
    rawId: String(photo.id),
    provider: "pexels",
    title: photo.alt?.trim() || `Pexels Photo ${photo.id}`,
    tags: [],
    width: photo.width,
    height: photo.height,
    aspectRatio: simplifyRatio(photo.width, photo.height),
    source: "pexels",
    license: "Pexels License",
    licenseUrl: "https://www.pexels.com/license/",
    author: photo.photographer || "Pexels Contributor",
    authorUrl: photo.photographer_url,
    sourceUrl: photo.url,
    thumbnailUrl: photo.src.medium ?? photo.src.large,
    downloadUrl: photo.src.large2x ?? photo.src.original ?? photo.src.large ?? "",
    requiresAttribution: true,
  };
}

export async function searchPexels(
  query: string,
  options: {
    apiKey?: string;
    baseUrl: string;
    orientation?: StockOrientation;
    minWidth?: number;
    limit?: number;
  },
): Promise<{ results: StockCandidate[]; warnings: string[] }> {
  if (!options.apiKey) {
    throw authError(
      "PEXELS_API_KEY is required when using --provider pexels.",
      "Set PEXELS_API_KEY or run `imgcli config set pexels.apiKey <key>`.",
    );
  }
  const params = new URLSearchParams({
    query,
    per_page: "20",
  });
  if (options.orientation) {
    params.set("orientation", options.orientation);
  }

  // Note: Pexels uses bare Authorization header (NOT "Bearer ...")
  const response = await fetchWithRetry(`${options.baseUrl}/search?${params.toString()}`, {
    headers: {
      Authorization: options.apiKey,
      Accept: "application/json",
    },
  });

  if (response.status === 401 || response.status === 403) {
    throw authError(
      `Pexels authentication failed (HTTP ${response.status}).`,
      "Verify PEXELS_API_KEY.",
      "INVALID_AUTH",
    );
  }
  if (response.status === 429) {
    const retryAfter =
      response.headers.get("retry-after") ?? response.headers.get("x-ratelimit-reset");
    throw runtimeError(
      "Pexels API rate limit reached (HTTP 429).",
      retryAfter
        ? `Wait until reset (${retryAfter}) or fall back to --provider openverse.`
        : "Wait for the hourly quota reset or fall back to --provider openverse.",
      "RATE_LIMITED",
    );
  }
  if (!response.ok) {
    throw runtimeError(
      `Pexels search failed (HTTP ${response.status}).`,
      undefined,
      "PEXELS_ERROR",
    );
  }

  const warnings: string[] = [];
  const remainingHeader = response.headers.get("x-ratelimit-remaining");
  if (remainingHeader !== null) {
    const remaining = Number(remainingHeader);
    if (Number.isFinite(remaining) && remaining <= 10) {
      warnings.push(`Pexels API quota low: ${remaining} request(s) remaining this hour.`);
    }
  }

  const payload = (await response.json()) as PexelsSearchResponse;
  const photos = (payload.photos ?? [])
    .map(normalizePexelsPhoto)
    .filter((p) => Boolean(p.downloadUrl));

  const minWidth = options.minWidth ?? 800;
  const filtered = photos.filter((p) => p.width >= minWidth);
  const pool = filtered.length > 0 ? filtered : photos;
  if (filtered.length === 0 && photos.length > 0) {
    warnings.push(`No Pexels results met --min-width ${minWidth}; showing closest matches.`);
  }

  return {
    results: pool.slice(0, Math.max(1, Math.min(options.limit ?? 10, 20))),
    warnings,
  };
}

export async function getPexelsById(
  rawId: string,
  options: { apiKey?: string; baseUrl: string },
): Promise<StockCandidate> {
  if (!options.apiKey) {
    throw authError(
      "PEXELS_API_KEY is required to fetch pexels:<id>.",
      "Set PEXELS_API_KEY or run `imgcli config set pexels.apiKey <key>`.",
    );
  }
  const response = await fetchWithRetry(`${options.baseUrl}/photos/${encodeURIComponent(rawId)}`, {
    headers: {
      Authorization: options.apiKey,
      Accept: "application/json",
    },
  });
  if (response.status === 401 || response.status === 403) {
    throw authError(
      `Pexels authentication failed (HTTP ${response.status}).`,
      undefined,
      "INVALID_AUTH",
    );
  }
  if (response.status === 404) {
    throw validationError(`Pexels photo "${rawId}" was not found.`, undefined, "NOT_FOUND");
  }
  if (response.status === 429) {
    throw runtimeError("Pexels API rate limit reached (HTTP 429).", undefined, "RATE_LIMITED");
  }
  if (!response.ok) {
    throw runtimeError(
      `Pexels lookup failed (HTTP ${response.status}).`,
      undefined,
      "PEXELS_ERROR",
    );
  }
  const photo = (await response.json()) as PexelsPhoto;
  return normalizePexelsPhoto(photo);
}
