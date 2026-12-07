import { readFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { validationError } from "./errors.js";
import {
  findUpUntilGitRoot,
  getConfigPath,
  readJsonIfExists,
  redactSecret,
  writeFileAtomic,
} from "./paths.js";

export const GenProviderSchema = z.enum(["openai", "gemini", "openrouter"]);
export type GenProviderName = z.infer<typeof GenProviderSchema>;

export const StockProviderSchema = z.enum(["openverse", "pexels", "unsplash"]);
export type StockProviderName = z.infer<typeof StockProviderSchema>;

export const FormatSchema = z.enum(["webp", "avif", "png", "jpeg"]);

const GenProviderSettingsSchema = z.object({
  apiKey: z.string().min(1).optional(),
  baseUrl: z.string().url().optional(),
  model: z.string().min(1).optional(),
});

const StockProviderSettingsSchema = z.object({
  apiKey: z.string().min(1).optional(),
  baseUrl: z.string().url().optional(),
});

export const UserConfigSchema = z.object({
  defaultProvider: GenProviderSchema.optional(),
  providers: z
    .object({
      openai: GenProviderSettingsSchema.optional(),
      gemini: GenProviderSettingsSchema.optional(),
      openrouter: GenProviderSettingsSchema.optional(),
      pexels: StockProviderSettingsSchema.optional(),
      unsplash: StockProviderSettingsSchema.optional(),
    })
    .optional(),
});

export type UserConfig = z.infer<typeof UserConfigSchema>;

export const ProjectConfigSchema = z
  .object({
    $schema: z.string().optional(),
    brand: z.string().min(1).optional(),
    provider: GenProviderSchema.optional(),
    model: z.string().min(1).optional(),
    style: z.string().min(1).optional(),
    palette: z.array(z.string().min(1)).optional(),
    refs: z.array(z.string().min(1)).optional(),
    outDir: z.string().min(1).optional(),
    format: FormatSchema.optional(),
    maxKb: z.number().int().positive().optional(),
    aspect: z.string().min(1).optional(),
  })
  .strict();

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

export const IMGCLI_SCHEMA_URL = "https://imgcli.com/schema/imgcli.json";

export const DEFAULT_MODELS: Record<GenProviderName, string> = {
  openai: "gpt-image-2.5-flare",
  gemini: "gemini-3.1-flash-image",
  openrouter: "google/gemini-2.5-flash-image",
};

export const DEFAULT_BASE_URLS = {
  openai: "https://api.openai.com/v1",
  gemini: "https://generativelanguage.googleapis.com",
  openrouter: "https://openrouter.ai/api/v1",
  openverse: "https://api.openverse.org/v1",
  pexels: "https://api.pexels.com/v1",
  unsplash: "https://api.unsplash.com",
} as const;

export function normalizeBaseUrl(raw: string, ensureSuffix?: string): string {
  let clean = raw.trim().replace(/\/+$/, "");
  if (ensureSuffix) {
    const suffixClean = ensureSuffix.replace(/\/+$/, "");
    // Avoid duplicating /v1 or /api/v1 when users pass base URLs with or without it
    if (!clean.endsWith(suffixClean)) {
      clean = `${clean}${suffixClean}`;
    }
  }
  return clean;
}

export function parseDotEnv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const stripped = line.startsWith("export ") ? line.slice(7).trim() : line;
    const eqIndex = stripped.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = stripped.slice(0, eqIndex).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }
    let value = stripped.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    } else {
      const commentIdx = value.indexOf(" #");
      if (commentIdx >= 0) {
        value = value.slice(0, commentIdx).trim();
      }
    }
    result[key] = value;
  }
  return result;
}

export async function loadUserConfig(): Promise<UserConfig> {
  const configPath = getConfigPath();
  const raw = await readJsonIfExists<unknown>(configPath);
  if (!raw) {
    return {};
  }
  const parsed = UserConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw validationError(
      `Invalid user config at ${configPath}: ${parsed.error.issues[0]?.message ?? "schema error"}`,
      "Fix or remove the file, or rewrite keys using `imgcli config set`.",
      "INVALID_CONFIG",
    );
  }
  return parsed.data;
}

export async function saveUserConfig(config: UserConfig): Promise<string> {
  const parsed = UserConfigSchema.parse(config);
  const configPath = getConfigPath();
  await writeFileAtomic(configPath, `${JSON.stringify(parsed, null, 2)}\n`, {
    mode: 0o600,
    dirMode: 0o700,
  });
  return configPath;
}

const SECRET_LIKE_KEYS = /key|secret|token|password|auth/i;

export function detectSecretFieldsInObject(obj: unknown, prefix = ""): string[] {
  if (!obj || typeof obj !== "object") {
    return [];
  }
  if (Array.isArray(obj)) {
    const found: string[] = [];
    for (let i = 0; i < obj.length; i += 1) {
      found.push(...detectSecretFieldsInObject(obj[i], `${prefix}[${i}]`));
    }
    return found;
  }
  const found: string[] = [];
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const keyPath = prefix ? `${prefix}.${key}` : key;
    if (SECRET_LIKE_KEYS.test(key)) {
      found.push(keyPath);
    }
    if (value && typeof value === "object") {
      found.push(...detectSecretFieldsInObject(value, keyPath));
    }
  }
  return found;
}

export async function loadProjectConfig(
  cwd: string,
): Promise<{ config: ProjectConfig; path?: string; secretWarnings: string[] }> {
  const configPath = await findUpUntilGitRoot(cwd, "imgcli.json");
  if (!configPath) {
    return { config: {}, secretWarnings: [] };
  }
  const raw = await readJsonIfExists<unknown>(configPath);
  const secretFields = detectSecretFieldsInObject(raw);
  if (secretFields.length > 0) {
    throw validationError(
      `imgcli.json at ${configPath} contains forbidden secret field(s): ${secretFields.join(", ")}.`,
      "Never store API keys in imgcli.json. Use environment variables, .env.local, or `imgcli config set`.",
      "SECRET_IN_PROJECT_CONFIG",
    );
  }
  const parsed = ProjectConfigSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    throw validationError(
      `Invalid imgcli.json at ${configPath}: ${parsed.error.issues[0]?.message ?? "schema error"}`,
      `Valid fields: $schema, brand, provider, model, style, palette, refs, outDir, format, maxKb, aspect.`,
      "INVALID_PROJECT_CONFIG",
    );
  }
  return { config: parsed.data, path: configPath, secretWarnings: [] };
}

export async function loadProjectEnv(cwd: string): Promise<Record<string, string>> {
  const envMerged: Record<string, string> = {};
  const dotEnv = await findUpUntilGitRoot(cwd, ".env");
  if (dotEnv) {
    Object.assign(envMerged, parseDotEnv(await readFile(dotEnv, "utf8")));
  }
  const dotEnvLocal = await findUpUntilGitRoot(cwd, ".env.local");
  if (dotEnvLocal) {
    Object.assign(envMerged, parseDotEnv(await readFile(dotEnvLocal, "utf8")));
  }
  return envMerged;
}

export type AnyProviderKey = GenProviderName | "pexels" | "unsplash";

export interface RuntimeConfig {
  cwd: string;
  userConfig: UserConfig;
  projectConfig: ProjectConfig;
  projectConfigPath?: string;
  dotEnv: Record<string, string>;
  getEnv(name: string): string | undefined;
  getApiKey(provider: AnyProviderKey): string | undefined;
  getBaseUrl(provider: AnyProviderKey | "openverse"): string;
  getModel(provider: GenProviderName, explicitProviderOverride?: GenProviderName): string;
  detectGenProvider(): GenProviderName | undefined;
  detectStockProvider(): StockProviderName;
  resolveOutputPath(outputFlag: string | undefined, defaultFileName: string): string;
}

export async function resolveRuntimeConfig(cwd = process.cwd()): Promise<RuntimeConfig> {
  const [userConfig, { config: projectConfig, path: projectConfigPath }, dotEnv] =
    await Promise.all([loadUserConfig(), loadProjectConfig(cwd), loadProjectEnv(cwd)]);

  const getEnv = (name: string): string | undefined => {
    const fromProc = process.env[name]?.trim();
    if (fromProc) {
      return fromProc;
    }
    const fromFile = dotEnv[name]?.trim();
    return fromFile || undefined;
  };

  const getApiKey = (provider: AnyProviderKey): string | undefined => {
    if (provider === "openai") {
      return getEnv("OPENAI_API_KEY") ?? userConfig.providers?.openai?.apiKey;
    }
    if (provider === "gemini") {
      return (
        getEnv("GEMINI_API_KEY") ?? getEnv("GOOGLE_API_KEY") ?? userConfig.providers?.gemini?.apiKey
      );
    }
    if (provider === "openrouter") {
      return getEnv("OPENROUTER_API_KEY") ?? userConfig.providers?.openrouter?.apiKey;
    }
    if (provider === "pexels") {
      return getEnv("PEXELS_API_KEY") ?? userConfig.providers?.pexels?.apiKey;
    }
    return getEnv("UNSPLASH_ACCESS_KEY") ?? userConfig.providers?.unsplash?.apiKey;
  };

  const getBaseUrl = (provider: AnyProviderKey | "openverse"): string => {
    if (provider === "openai") {
      const raw = getEnv("OPENAI_BASE_URL") ?? userConfig.providers?.openai?.baseUrl;
      return raw ? normalizeBaseUrl(raw, "/v1") : DEFAULT_BASE_URLS.openai;
    }
    if (provider === "gemini") {
      const raw = getEnv("GEMINI_BASE_URL") ?? userConfig.providers?.gemini?.baseUrl;
      return raw ? normalizeBaseUrl(raw).replace(/\/v1beta$/i, "") : DEFAULT_BASE_URLS.gemini;
    }
    if (provider === "openrouter") {
      const raw = getEnv("OPENROUTER_BASE_URL") ?? userConfig.providers?.openrouter?.baseUrl;
      return raw ? normalizeBaseUrl(raw, "/api/v1") : DEFAULT_BASE_URLS.openrouter;
    }
    if (provider === "pexels") {
      const raw = getEnv("PEXELS_BASE_URL") ?? userConfig.providers?.pexels?.baseUrl;
      return raw ? normalizeBaseUrl(raw, "/v1") : DEFAULT_BASE_URLS.pexels;
    }
    if (provider === "unsplash") {
      const raw = getEnv("UNSPLASH_BASE_URL") ?? userConfig.providers?.unsplash?.baseUrl;
      return raw ? normalizeBaseUrl(raw) : DEFAULT_BASE_URLS.unsplash;
    }
    const raw = getEnv("OPENVERSE_BASE_URL");
    return raw ? normalizeBaseUrl(raw, "/v1") : DEFAULT_BASE_URLS.openverse;
  };

  // Precedence per SPEC: --provider > imgcli.json > OPENAI > GEMINI > OPENROUTER
  const detectGenProvider = (): GenProviderName | undefined => {
    if (projectConfig.provider) {
      return projectConfig.provider;
    }
    if (userConfig.defaultProvider && getApiKey(userConfig.defaultProvider)) {
      return userConfig.defaultProvider;
    }
    for (const candidate of ["openai", "gemini", "openrouter"] as const) {
      if (getApiKey(candidate)) {
        return candidate;
      }
    }
    return userConfig.defaultProvider;
  };

  const getModel = (
    provider: GenProviderName,
    explicitProviderOverride?: GenProviderName,
  ): string => {
    const projectModelMatchesProvider =
      Boolean(projectConfig.model) &&
      (projectConfig.provider
        ? projectConfig.provider === provider
        : !explicitProviderOverride || explicitProviderOverride === detectGenProvider());
    if (projectConfig.model && projectModelMatchesProvider) {
      return projectConfig.model;
    }
    return userConfig.providers?.[provider]?.model ?? DEFAULT_MODELS[provider];
  };

  // Precedence per SPEC: --provider > PEXELS > UNSPLASH > openverse
  const detectStockProvider = (): StockProviderName => {
    if (getApiKey("pexels")) {
      return "pexels";
    }
    if (getApiKey("unsplash")) {
      return "unsplash";
    }
    return "openverse";
  };

  // Path contract per SPEC §2.4:
  // bare filename lands inside projectConfig.outDir (relative to imgcli.json dir);
  // path containing separator resolves relative to cwd.
  const resolveOutputPath = (outputFlag: string | undefined, defaultFileName: string): string => {
    const configDir = projectConfigPath ? path.dirname(projectConfigPath) : cwd;
    const baseOutDir = projectConfig.outDir ? path.resolve(configDir, projectConfig.outDir) : cwd;

    if (!outputFlag) {
      return path.join(baseOutDir, defaultFileName);
    }
    if (path.isAbsolute(outputFlag) || outputFlag.includes("/") || outputFlag.includes("\\")) {
      return path.resolve(cwd, outputFlag);
    }
    return path.join(baseOutDir, outputFlag);
  };

  return {
    cwd,
    userConfig,
    projectConfig,
    projectConfigPath,
    dotEnv,
    getEnv,
    getApiKey,
    getBaseUrl,
    getModel,
    detectGenProvider,
    detectStockProvider,
    resolveOutputPath,
  };
}

const ALLOWED_CONFIG_KEYS = new Set([
  "defaultProvider",
  "openai.apiKey",
  "openai.baseUrl",
  "openai.model",
  "gemini.apiKey",
  "gemini.baseUrl",
  "gemini.model",
  "openrouter.apiKey",
  "openrouter.baseUrl",
  "openrouter.model",
  "pexels.apiKey",
  "pexels.baseUrl",
  "unsplash.apiKey",
  "unsplash.baseUrl",
]);

export function setConfigKey(config: UserConfig, key: string, value: string): UserConfig {
  if (!ALLOWED_CONFIG_KEYS.has(key)) {
    throw validationError(
      `Unsupported config key "${key}".`,
      `Allowed keys: ${[...ALLOWED_CONFIG_KEYS].join(", ")}`,
    );
  }
  const next: UserConfig = structuredClone(config);
  if (key === "defaultProvider") {
    const parsedProvider = GenProviderSchema.safeParse(value);
    if (!parsedProvider.success) {
      throw validationError(
        `Invalid defaultProvider "${value}".`,
        "Supported providers: openai, gemini, openrouter.",
      );
    }
    next.defaultProvider = parsedProvider.data;
    return next;
  }
  const [provider, field] = key.split(".") as [AnyProviderKey, "apiKey" | "baseUrl" | "model"];
  next.providers ??= {};
  if (provider === "pexels" || provider === "unsplash") {
    next.providers[provider] ??= {};
    const target = next.providers[provider];
    if (target && (field === "apiKey" || field === "baseUrl")) {
      target[field] = value;
    }
  } else {
    next.providers[provider] ??= {};
    const target = next.providers[provider];
    if (target) {
      target[field] = value;
    }
  }
  const parsed = UserConfigSchema.safeParse(next);
  if (!parsed.success) {
    throw validationError(
      `Invalid value for "${key}": ${parsed.error.issues[0]?.message ?? "schema validation failed"}`,
      field === "baseUrl" ? "Expected a valid http(s) URL." : undefined,
    );
  }
  return parsed.data;
}

export function getConfigKey(config: UserConfig, key: string): string | undefined {
  if (!ALLOWED_CONFIG_KEYS.has(key)) {
    throw validationError(
      `Unsupported config key "${key}".`,
      `Allowed keys: ${[...ALLOWED_CONFIG_KEYS].join(", ")}`,
    );
  }
  if (key === "defaultProvider") {
    return config.defaultProvider;
  }
  const [provider, field] = key.split(".") as [AnyProviderKey, "apiKey" | "baseUrl" | "model"];
  if (provider === "pexels" || provider === "unsplash") {
    return field === "model" ? undefined : config.providers?.[provider]?.[field];
  }
  return config.providers?.[provider]?.[field];
}

export function redactUserConfig(config: UserConfig): Record<string, unknown> {
  return {
    defaultProvider: config.defaultProvider ?? null,
    providers: {
      openai: {
        apiKey: redactSecret(config.providers?.openai?.apiKey) ?? null,
        baseUrl: config.providers?.openai?.baseUrl ?? DEFAULT_BASE_URLS.openai,
        model: config.providers?.openai?.model ?? DEFAULT_MODELS.openai,
      },
      gemini: {
        apiKey: redactSecret(config.providers?.gemini?.apiKey) ?? null,
        baseUrl: config.providers?.gemini?.baseUrl ?? DEFAULT_BASE_URLS.gemini,
        model: config.providers?.gemini?.model ?? DEFAULT_MODELS.gemini,
      },
      openrouter: {
        apiKey: redactSecret(config.providers?.openrouter?.apiKey) ?? null,
        baseUrl: config.providers?.openrouter?.baseUrl ?? DEFAULT_BASE_URLS.openrouter,
        model: config.providers?.openrouter?.model ?? DEFAULT_MODELS.openrouter,
      },
      pexels: {
        apiKey: redactSecret(config.providers?.pexels?.apiKey) ?? null,
        baseUrl: config.providers?.pexels?.baseUrl ?? DEFAULT_BASE_URLS.pexels,
      },
      unsplash: {
        apiKey: redactSecret(config.providers?.unsplash?.apiKey) ?? null,
        baseUrl: config.providers?.unsplash?.baseUrl ?? DEFAULT_BASE_URLS.unsplash,
      },
    },
  };
}
