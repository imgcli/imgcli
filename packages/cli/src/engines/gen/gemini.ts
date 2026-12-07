import { readFile } from "node:fs/promises";
import { authError, runtimeError } from "../../core/errors.js";
import { fetchWithRetry } from "../../core/http.js";
import { mimeTypeForPath } from "../../core/media.js";
import type { ProviderGenRequest } from "./openai.js";

interface GeminiResponse {
  promptFeedback?: {
    blockReason?: string;
  };
  candidates?: Array<{
    finishReason?: string;
    content?: {
      parts?: Array<{
        text?: string;
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
  }>;
  error?: { message?: string };
}

const GEMINI_BLOCK_REASONS = new Set([
  "SAFETY",
  "IMAGE_SAFETY",
  "PROHIBITED_CONTENT",
  "IMAGE_PROHIBITED_CONTENT",
  "RECITATION",
  "IMAGE_RECITATION",
]);

async function generateSingleGemini(
  req: ProviderGenRequest,
  refParts: Array<{ inlineData: { mimeType: string; data: string } }>,
): Promise<Buffer> {
  const cleanBase = req.baseUrl.replace(/\/v1beta$/i, "");
  const url = `${cleanBase}/v1beta/models/${encodeURIComponent(req.model)}:generateContent`;
  const body = {
    contents: [
      {
        role: "user",
        parts: [...refParts, { text: req.prompt }],
      },
    ],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: {
        aspectRatio: req.aspect.providerAspectRatio,
      },
    },
  };

  const response = await fetchWithRetry(
    url,
    {
      method: "POST",
      headers: {
        "x-goog-api-key": req.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    { retries: 0, timeoutMs: 120_000 },
  );

  if (response.status === 401 || response.status === 403) {
    throw authError(
      `Gemini authentication failed (HTTP ${response.status}).`,
      "Check GEMINI_API_KEY / GOOGLE_API_KEY or run `imgcli config set gemini.apiKey <key>`.",
      "INVALID_AUTH",
    );
  }
  if (response.status === 429) {
    throw runtimeError("Gemini rate limit reached (HTTP 429).", "Retry shortly.", "RATE_LIMITED");
  }

  const payload = (await response.json().catch(() => ({}))) as GeminiResponse;
  if (!response.ok) {
    throw runtimeError(
      `Gemini image generation failed (HTTP ${response.status}): ${payload.error?.message ?? "unknown error"}`,
      "Verify --model (default gemini-3.1-flash-image) and GEMINI_BASE_URL.",
      "GEMINI_GEN_FAILED",
    );
  }

  const firstCandidate = payload.candidates?.[0];
  const blockReason = payload.promptFeedback?.blockReason;
  const candidateReason = firstCandidate?.finishReason;
  if (blockReason || (candidateReason && GEMINI_BLOCK_REASONS.has(candidateReason))) {
    throw runtimeError(
      `Gemini blocked image generation due to safety filters (${blockReason ?? candidateReason}).`,
      "Rephrase the prompt and retry.",
      "CONTENT_BLOCKED",
    );
  }

  for (const candidate of payload.candidates ?? []) {
    for (const part of candidate.content?.parts ?? []) {
      if (part.inlineData?.data) {
        return Buffer.from(part.inlineData.data, "base64");
      }
    }
  }

  throw runtimeError(
    "Gemini returned a response with no inline image data.",
    "Ensure the selected model supports image output.",
    "EMPTY_IMAGE_RESPONSE",
  );
}

export async function generateWithGemini(req: ProviderGenRequest): Promise<Buffer[]> {
  const refParts = await Promise.all(
    req.refs.map(async (refPath) => {
      const buf = await readFile(refPath);
      return {
        inlineData: {
          mimeType: mimeTypeForPath(refPath),
          data: buf.toString("base64"),
        },
      };
    }),
  );

  const buffers: Buffer[] = [];
  for (let i = 0; i < req.count; i += 1) {
    buffers.push(await generateSingleGemini(req, refParts));
  }
  return buffers;
}
