import { runtimeError } from "./errors.js";

export const IMGCLI_USER_AGENT = "Imgcli/1.0.0 (+https://imgcli.com)";

export interface FetchRetryOptions {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  retryOn429?: boolean;
}

const RETRYABLE_SERVER_STATUS = new Set([408, 500, 502, 503, 504]);
const REDIRECT_STATUS = new Set([301, 302, 303, 307, 308]);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function safeUrlLabel(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return rawUrl;
  }
}

function isPrivateOrLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host === "::" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    return true;
  }

  // IPv4 literal checks (loopback, RFC1918, link-local / cloud metadata, CGNAT)
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  // IPv6 ULA / link-local / mapped IPv4
  if (
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80:") ||
    host.startsWith("::ffff:127.") ||
    host.startsWith("::ffff:10.") ||
    host.startsWith("::ffff:169.254.") ||
    host.startsWith("::ffff:192.168.")
  ) {
    return true;
  }

  return false;
}

function validateDownloadUrl(rawUrl: string, allowedOrigin?: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw runtimeError(`Invalid image download URL: ${rawUrl}`, undefined, "INVALID_URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw runtimeError(
      `Unsupported URL protocol "${parsed.protocol}". Only http and https are allowed.`,
      undefined,
      "UNSUPPORTED_PROTOCOL",
    );
  }

  let explicitlyAllowedHost: string | undefined;
  if (allowedOrigin) {
    try {
      explicitlyAllowedHost = new URL(allowedOrigin).hostname.toLowerCase();
    } catch {
      explicitlyAllowedHost = undefined;
    }
  }

  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLocalHost(host) && host !== explicitlyAllowedHost) {
    throw runtimeError(
      `Blocked image download from private or link-local host "${parsed.hostname}".`,
      "Only public HTTP(S) media URLs or explicitly configured local proxy hosts are allowed.",
      "BLOCKED_HOST",
    );
  }

  return parsed;
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  options: FetchRetryOptions = {},
): Promise<Response> {
  const timeoutMs = options.timeoutMs ?? 60_000;
  const retries = options.retries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? 500;
  const headers = new Headers(init.headers);
  if (!headers.has("User-Agent")) {
    headers.set("User-Agent", IMGCLI_USER_AGENT);
  }

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = await fetch(url, {
        ...init,
        headers,
        signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      });
      const isRetryable =
        RETRYABLE_SERVER_STATUS.has(response.status) ||
        (options.retryOn429 && response.status === 429);
      if (!isRetryable || attempt === retries) {
        return response;
      }
      await response.body?.cancel().catch(() => {});
      await sleep(retryDelayMs * 2 ** attempt);
    } catch (error) {
      lastError = error;
      if (attempt === retries) {
        break;
      }
      await sleep(retryDelayMs * 2 ** attempt);
    }
  }

  throw runtimeError(
    `Network request failed for ${safeUrlLabel(url)}: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
    "Check your network connection, proxy/Base URL settings, or retry.",
    "NETWORK_ERROR",
    lastError,
  );
}

export interface SafeDownloadOptions {
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
  allowedOrigin?: string;
}

export async function downloadImageSafely(
  url: string,
  options: SafeDownloadOptions = {},
): Promise<{ buffer: Buffer; contentType: string }> {
  const maxBytes = options.maxBytes ?? 30 * 1024 * 1024;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const maxRedirects = 5;
  const headers = new Headers(options.headers);
  headers.set("User-Agent", IMGCLI_USER_AGENT);
  if (!headers.has("Accept")) {
    headers.set("Accept", "image/*,*/*;q=0.8");
  }

  let currentUrl = validateDownloadUrl(url, options.allowedOrigin).toString();
  let response: Response | undefined;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    response = await fetch(currentUrl, {
      method: "GET",
      headers,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (REDIRECT_STATUS.has(response.status)) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => {});
      if (!location) {
        throw runtimeError(
          `Redirect response missing Location header (${safeUrlLabel(currentUrl)}).`,
          undefined,
          "DOWNLOAD_FAILED",
        );
      }
      if (hop === maxRedirects) {
        throw runtimeError(
          `Too many redirects while downloading ${safeUrlLabel(url)}.`,
          undefined,
          "TOO_MANY_REDIRECTS",
        );
      }
      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = validateDownloadUrl(nextUrl, options.allowedOrigin).toString();
      continue;
    }

    break;
  }

  if (!response?.ok) {
    await response?.body?.cancel().catch(() => {});
    throw runtimeError(
      `Image download failed (HTTP ${response?.status ?? 0}) from ${safeUrlLabel(currentUrl)}.`,
      undefined,
      "DOWNLOAD_FAILED",
    );
  }

  const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
  if (contentType.includes("text/html") || contentType.includes("application/xhtml")) {
    await response.body?.cancel().catch(() => {});
    throw runtimeError(
      `Upstream returned HTML instead of an image (${safeUrlLabel(currentUrl)}).`,
      undefined,
      "HTML_RESPONSE",
    );
  }

  const contentLength = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    await response.body?.cancel().catch(() => {});
    throw runtimeError(
      `Remote image exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
      undefined,
      "IMAGE_TOO_LARGE",
    );
  }

  if (!response.body) {
    throw runtimeError("Empty response body from image host.", undefined, "EMPTY_BODY");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {});
      throw runtimeError(
        `Remote image stream exceeded ${Math.round(maxBytes / (1024 * 1024))} MB limit.`,
        undefined,
        "IMAGE_TOO_LARGE",
      );
    }
    chunks.push(value);
  }

  const buffer = Buffer.concat(chunks);
  if (buffer.byteLength === 0) {
    throw runtimeError("Downloaded image file was 0 bytes.", undefined, "EMPTY_BODY");
  }

  return { buffer, contentType };
}
