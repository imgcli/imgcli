import { readFile } from "node:fs/promises";
import { authError, runtimeError } from "../../core/errors.js";
import { downloadImageSafely, fetchWithRetry } from "../../core/http.js";
import { mimeTypeForPath } from "../../core/media.js";
import type { ProviderGenRequest } from "./openai.js";

interface OpenRouterImagesResponse {
  data?: Array<{ b64_json?: string; url?: string }>;
  error?: { message?: string };
}

interface OpenRouterChatResponse {
  choices?: Array<{
    message?: {
      images?: Array<{ image_url?: { url?: string }; url?: string }>;
      content?: string | Array<{ type?: string; image_url?: { url?: string } }>;
    };
  }>;
  error?: { message?: string };
}

async function decodeImageRef(value: string, allowedOrigin: string): Promise<Buffer> {
  const dataUriMatch = /^data:image\/[a-z0-9.+-]+;base64,(.+)$/i.exec(value);
  if (dataUriMatch?.[1]) {
    const decoded = Buffer.from(dataUriMatch[1], "base64");
    if (decoded.byteLength === 0) {
      throw runtimeError(
        "OpenRouter returned an empty data URI image.",
        undefined,
        "EMPTY_IMAGE_RESPONSE",
      );
    }
    return decoded;
  }
  if (/^https?:\/\//i.test(value)) {
    const { buffer } = await downloadImageSafely(value, { allowedOrigin });
    return buffer;
  }
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed)) {
    throw runtimeError(
      "OpenRouter returned an unrecognized image payload.",
      undefined,
      "INVALID_IMAGE_PAYLOAD",
    );
  }
  const decoded = Buffer.from(trimmed, "base64");
  if (decoded.byteLength === 0) {
    throw runtimeError(
      "OpenRouter returned empty base64 image data.",
      undefined,
      "EMPTY_IMAGE_RESPONSE",
    );
  }
  return decoded;
}

function handleOpenRouterErrorStatus(status: number, message?: string): never {
  if (status === 401 || status === 403) {
    throw authError(
      `OpenRouter authentication failed (HTTP ${status}).`,
      "Check OPENROUTER_API_KEY or run `imgcli config set openrouter.apiKey <key>`.",
      "INVALID_AUTH",
    );
  }
  if (status === 402) {
    throw runtimeError(
      `OpenRouter insufficient credits (HTTP 402): ${message ?? "payment required"}`,
      "Top up your OpenRouter balance.",
      "INSUFFICIENT_CREDITS",
    );
  }
  if (status === 429) {
    throw runtimeError(
      `OpenRouter rate limit reached (HTTP 429).`,
      "Wait briefly and retry.",
      "RATE_LIMITED",
    );
  }
  throw runtimeError(
    `OpenRouter image generation failed (HTTP ${status}): ${message ?? "unknown error"}`,
    undefined,
    "OPENROUTER_GEN_FAILED",
  );
}

async function generateViaChatFallback(
  req: ProviderGenRequest,
  refDataUris: string[],
): Promise<Buffer[]> {
  const content: Array<Record<string, unknown>> = [
    ...refDataUris.map((url) => ({ type: "image_url", image_url: { url } })),
    { type: "text", text: req.prompt },
  ];

  const buffers: Buffer[] = [];
  for (let i = 0; i < req.count; i += 1) {
    const response = await fetchWithRetry(
      `${req.baseUrl}/chat/completions`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${req.apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://imgcli.com",
          "X-Title": "Imgcli",
        },
        body: JSON.stringify({
          model: req.model,
          modalities: ["image", "text"],
          image_config: {
            aspect_ratio: req.aspect.providerAspectRatio,
          },
          messages: [{ role: "user", content }],
        }),
      },
      { retries: 0, timeoutMs: 120_000 },
    );

    const payload = (await response.json().catch(() => ({}))) as OpenRouterChatResponse;
    if (!response.ok) {
      handleOpenRouterErrorStatus(response.status, payload.error?.message);
    }

    const message = payload.choices?.[0]?.message;
    let found: string | undefined;
    for (const img of message?.images ?? []) {
      found = img.image_url?.url ?? img.url;
      if (found) break;
    }
    if (!found && Array.isArray(message?.content)) {
      for (const block of message.content) {
        if (block.image_url?.url) {
          found = block.image_url.url;
          break;
        }
      }
    }
    if (!found) {
      throw runtimeError(
        "OpenRouter returned no image payload.",
        undefined,
        "EMPTY_IMAGE_RESPONSE",
      );
    }
    buffers.push(await decodeImageRef(found, req.baseUrl));
  }

  return buffers;
}

export async function generateWithOpenRouter(req: ProviderGenRequest): Promise<Buffer[]> {
  const refDataUris = await Promise.all(
    req.refs.map(async (refPath) => {
      const buf = await readFile(refPath);
      return `data:${mimeTypeForPath(refPath)};base64,${buf.toString("base64")}`;
    }),
  );

  const body: Record<string, unknown> = {
    model: req.model,
    prompt: req.prompt,
    n: req.count,
    aspect_ratio: req.aspect.providerAspectRatio,
    response_format: "b64_json",
  };
  if (refDataUris.length > 0) {
    body.input_references = refDataUris.map((url) => ({
      type: "image_url",
      image_url: { url },
    }));
  }

  const response = await fetchWithRetry(
    `${req.baseUrl}/images`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${req.apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": "https://imgcli.com",
        "X-Title": "Imgcli",
      },
      body: JSON.stringify(body),
    },
    { retries: 0, timeoutMs: 120_000 },
  );

  // Never fallback on auth, payment, or rate-limit errors
  if (
    response.status === 401 ||
    response.status === 402 ||
    response.status === 403 ||
    response.status === 429
  ) {
    const errPayload = (await response.json().catch(() => ({}))) as OpenRouterImagesResponse;
    handleOpenRouterErrorStatus(response.status, errPayload.error?.message);
  }

  if (response.status === 404 || response.status === 405 || response.status === 400) {
    return generateViaChatFallback(req, refDataUris);
  }

  const payload = (await response.json().catch(() => ({}))) as OpenRouterImagesResponse;
  if (!response.ok) {
    handleOpenRouterErrorStatus(response.status, payload.error?.message);
  }

  const buffers: Buffer[] = [];
  for (const item of payload.data ?? []) {
    if (item.b64_json) {
      buffers.push(Buffer.from(item.b64_json, "base64"));
    } else if (item.url) {
      buffers.push(await decodeImageRef(item.url, req.baseUrl));
    }
  }

  if (buffers.length === 0) {
    return generateViaChatFallback(req, refDataUris);
  }
  return buffers;
}
