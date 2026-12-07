import { readFile } from "node:fs/promises";
import path from "node:path";
import { authError, runtimeError } from "../../core/errors.js";
import { downloadImageSafely, fetchWithRetry } from "../../core/http.js";
import { type AspectInfo, mimeTypeForPath } from "../../core/media.js";

export interface ProviderGenRequest {
  prompt: string;
  model: string;
  baseUrl: string;
  apiKey: string;
  refs: string[];
  aspect: AspectInfo;
  count: number;
  transparent: boolean;
}

interface OpenAIImageResponse {
  data?: Array<{ b64_json?: string; url?: string }>;
  error?: { message?: string };
}

export async function generateWithOpenAI(req: ProviderGenRequest): Promise<Buffer[]> {
  let response: Response;

  if (req.refs.length === 0) {
    const body: Record<string, unknown> = {
      model: req.model,
      prompt: req.prompt,
      n: req.count,
      size: req.aspect.openaiSize,
      output_format: "png",
    };
    if (req.transparent) {
      body.background = "transparent";
    }
    response = await fetchWithRetry(
      `${req.baseUrl}/images/generations`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${req.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
      { retries: 0, timeoutMs: 120_000 },
    );
  } else {
    const form = new FormData();
    form.set("model", req.model);
    form.set("prompt", req.prompt);
    form.set("n", String(req.count));
    form.set("size", req.aspect.openaiSize);
    form.set("output_format", "png");
    if (req.transparent) {
      form.set("background", "transparent");
    }
    for (const refPath of req.refs) {
      const buf = await readFile(refPath);
      const mime = mimeTypeForPath(refPath);
      form.append(
        "image[]",
        new Blob([new Uint8Array(buf)], { type: mime }),
        path.basename(refPath),
      );
    }

    response = await fetchWithRetry(
      `${req.baseUrl}/images/edits`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${req.apiKey}`,
        },
        body: form,
      },
      { retries: 0, timeoutMs: 120_000 },
    );
  }

  if (response.status === 401 || response.status === 403) {
    throw authError(
      `OpenAI authentication failed (HTTP ${response.status}).`,
      "Check OPENAI_API_KEY or run `imgcli config set openai.apiKey <key>`.",
      "INVALID_AUTH",
    );
  }
  if (response.status === 429) {
    throw runtimeError("OpenAI rate limit reached (HTTP 429).", "Retry shortly.", "RATE_LIMITED");
  }

  const payload = (await response.json().catch(() => ({}))) as OpenAIImageResponse;
  if (!response.ok) {
    throw runtimeError(
      `OpenAI image generation failed (HTTP ${response.status}): ${payload.error?.message ?? "unknown error"}`,
      "Verify --model (default gpt-image-2.5-flare) and OPENAI_BASE_URL.",
      "OPENAI_GEN_FAILED",
    );
  }

  const buffers: Buffer[] = [];
  for (const item of payload.data ?? []) {
    if (item.b64_json) {
      buffers.push(Buffer.from(item.b64_json, "base64"));
    } else if (item.url) {
      const { buffer } = await downloadImageSafely(item.url, { allowedOrigin: req.baseUrl });
      buffers.push(buffer);
    }
  }

  if (buffers.length === 0) {
    throw runtimeError("OpenAI returned no image data.", undefined, "EMPTY_IMAGE_RESPONSE");
  }
  return buffers;
}
