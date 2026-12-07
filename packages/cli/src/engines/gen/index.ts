import path from "node:path";
import { type GenProviderName, GenProviderSchema, type RuntimeConfig } from "../../core/config.js";
import { authError, validationError } from "../../core/errors.js";
import { inferRasterFormat, parseAspectRatio, type RasterFormat } from "../../core/media.js";
import { fileExists } from "../../core/paths.js";
import { type PrepResult, prepBuffer } from "../prep/transform.js";
import { generateWithGemini } from "./gemini.js";
import { generateWithOpenAI } from "./openai.js";
import { generateWithOpenRouter } from "./openrouter.js";
import { composeGenerationPrompt } from "./styles.js";

export interface GenOptions {
  prompt: string;
  output?: string;
  provider?: GenProviderName;
  model?: string;
  refs?: string[];
  palette?: string[];
  style?: string;
  aspect?: string;
  transparent?: boolean;
  count?: number;
  stripBg?: boolean | number;
  stripBgForce?: boolean;
  trim?: boolean | number;
  width?: number;
  height?: number;
  format?: RasterFormat;
  quality?: number;
  maxKb?: number;
  noBlur?: boolean;
  runtimeConfig: RuntimeConfig;
}

export interface GenResult {
  provider: GenProviderName;
  model: string;
  prompt: string;
  effectivePrompt: string;
  aspect: string;
  refs: string[];
  postProcessed: string[];
  files: PrepResult[];
  warnings: string[];
}

function buildIndexedOutputPath(baseOutput: string, index: number, total: number): string {
  if (total === 1) {
    return baseOutput;
  }
  const dir = path.dirname(baseOutput);
  const ext = path.extname(baseOutput);
  const stem = path.basename(baseOutput, ext);
  return path.join(dir, `${stem}-${index + 1}${ext}`);
}

export async function generateImage(options: GenOptions): Promise<GenResult> {
  const prompt = options.prompt.trim();
  if (!prompt) {
    throw validationError("Prompt cannot be empty.");
  }

  const rc = options.runtimeConfig.projectConfig;
  const rcDir = options.runtimeConfig.projectConfigPath
    ? path.dirname(options.runtimeConfig.projectConfigPath)
    : options.runtimeConfig.cwd;

  const providerRaw = options.provider ?? options.runtimeConfig.detectGenProvider();
  if (!providerRaw) {
    throw authError(
      "No AI image provider API key found.",
      "Set OPENAI_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY, or run `imgcli config set openai.apiKey <key>`.",
    );
  }
  const provider = GenProviderSchema.parse(providerRaw);
  const apiKey = options.runtimeConfig.getApiKey(provider);
  if (!apiKey) {
    const envVar =
      provider === "openai"
        ? "OPENAI_API_KEY"
        : provider === "gemini"
          ? "GEMINI_API_KEY"
          : "OPENROUTER_API_KEY";
    throw authError(
      `Missing API key for provider "${provider}".`,
      `Set ${envVar} or run \`imgcli config set ${provider}.apiKey <key>\`.`,
    );
  }

  const model = options.model ?? options.runtimeConfig.getModel(provider, options.provider);
  const baseUrl = options.runtimeConfig.getBaseUrl(provider);
  const requestedAspect = options.aspect ?? rc.aspect;
  const aspect = parseAspectRatio(requestedAspect ?? "1:1");
  const count = Math.max(1, Math.min(options.count ?? 1, 4));
  const style = options.style ?? rc.style;
  const palette =
    options.palette && options.palette.length > 0 ? options.palette : (rc.palette ?? []);

  const rawRefs =
    options.refs && options.refs.length > 0
      ? options.refs.map((r) => path.resolve(options.runtimeConfig.cwd, r))
      : (rc.refs ?? []).map((r) => path.resolve(rcDir, r));

  for (const ref of rawRefs) {
    if (!(await fileExists(ref))) {
      throw validationError(`Reference image not found: ${ref}`, undefined, "FILE_NOT_FOUND");
    }
  }

  const warnings: string[] = [];
  const wantsTransparent = Boolean(options.transparent);
  const supportsNativeTransparent = provider === "openai";
  const autoStripBgFallback = wantsTransparent && !supportsNativeTransparent;

  // Pre-flight output path & format validation BEFORE calling paid generation APIs
  const hasOutputExt = Boolean(options.output && path.extname(options.output));
  const fallbackExt = options.format ?? rc.format ?? "webp";
  const baseOutput = options.runtimeConfig.resolveOutputPath(
    options.output,
    `generated.${fallbackExt}`,
  );
  const targetFormat = inferRasterFormat(
    baseOutput,
    options.format ?? (hasOutputExt ? undefined : rc.format),
  );
  const effectiveStripBg = options.stripBg ?? (autoStripBgFallback ? true : undefined);

  if ((wantsTransparent || effectiveStripBg) && targetFormat === "jpeg") {
    throw validationError(
      "--transparent and --strip-bg cannot be combined with JPEG output because JPEG does not support transparency.",
      "Use a .webp or .png output path or pass --format webp|png.",
      "INCOMPATIBLE_FORMAT",
    );
  }

  if (autoStripBgFallback) {
    warnings.push(
      `Provider "${provider}" does not support native transparent output; generated on isolated solid white backdrop and applied local --strip-bg.`,
    );
  }

  const effectivePrompt = composeGenerationPrompt(prompt, {
    style,
    palette,
    hasRefs: rawRefs.length > 0,
    transparentNative: wantsTransparent && supportsNativeTransparent,
    transparentSolidFallback: autoStripBgFallback,
  });

  const providerReq = {
    prompt: effectivePrompt,
    model,
    baseUrl,
    apiKey,
    refs: rawRefs,
    aspect,
    count,
    transparent: wantsTransparent && supportsNativeTransparent,
  };

  let rawBuffers: Buffer[];
  if (provider === "openai") {
    rawBuffers = await generateWithOpenAI(providerReq);
  } else if (provider === "gemini") {
    rawBuffers = await generateWithGemini(providerReq);
  } else {
    rawBuffers = await generateWithOpenRouter(providerReq);
  }

  const postProcessed: string[] = [];
  if (effectiveStripBg) postProcessed.push("strip-bg");
  if (options.trim) postProcessed.push("trim");
  if (requestedAspect) postProcessed.push(`aspect:${aspect.label}`);
  if (options.width || options.height) postProcessed.push("resize");
  postProcessed.push(`format:${targetFormat}`);

  const files: PrepResult[] = [];
  for (let i = 0; i < rawBuffers.length; i += 1) {
    const buf = rawBuffers[i];
    if (!buf) continue;
    const outPath = buildIndexedOutputPath(baseOutput, i, rawBuffers.length);
    const prepped = await prepBuffer(buf, outPath, {
      stripBg: effectiveStripBg,
      stripBgForce: Boolean(options.stripBgForce),
      trim: options.trim,
      aspect: requestedAspect,
      width: options.width,
      height: options.height,
      format: targetFormat,
      quality: options.quality,
      maxKb: options.maxKb ?? (options.quality ? undefined : rc.maxKb),
      noBlur: options.noBlur,
    });
    files.push(prepped);
    warnings.push(...prepped.warnings);
  }

  return {
    provider,
    model,
    prompt,
    effectivePrompt,
    aspect: aspect.label,
    refs: rawRefs,
    postProcessed,
    files,
    warnings,
  };
}
