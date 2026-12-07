import type { Command } from "commander";
import {
  type AnyProviderKey,
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
  detectSecretFieldsInObject,
  getConfigKey,
  loadProjectEnv,
  loadUserConfig,
  redactUserConfig,
  resolveRuntimeConfig,
  saveUserConfig,
  setConfigKey,
} from "../core/config.js";
import { loadSharp } from "../core/media.js";
import { emitSuccess } from "../core/output.js";
import {
  findUpUntilGitRoot,
  getConfigPath,
  readJsonIfExists,
  redactSecret,
} from "../core/paths.js";
import { getOutputOptions } from "./common.js";

function meetsMinNodeVersion(version: string, minMajor = 20, minMinor = 19): boolean {
  const clean = version.replace(/^v/, "");
  const [majStr, minStr] = clean.split(".");
  const maj = Number(majStr ?? 0);
  const min = Number(minStr ?? 0);
  if (maj > minMajor) return true;
  if (maj < minMajor) return false;
  return min >= minMinor;
}

export function registerConfigCommand(program: Command): void {
  const configCmd = program
    .command("config")
    .description("Manage user credentials and diagnose environment health");

  configCmd
    .command("get")
    .description("Read a user config value (API keys are always redacted)")
    .argument("<key>", "Config key, e.g. defaultProvider, openai.model, pexels.apiKey")
    .action(async (key: string, _opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const userConfig = await loadUserConfig();
      const rawValue = getConfigKey(userConfig, key);
      const value = key.endsWith(".apiKey") ? redactSecret(rawValue) : rawValue;

      emitSuccess("config get", { key, value: value ?? null }, outputOpts, (d) =>
        d.value === null ? `${d.key}: (unset)` : `${d.key}: ${d.value}`,
      );
    });

  configCmd
    .command("set")
    .description("Set a user config value in ~/.config/imgcli/config.json")
    .argument("<key>", "Config key, e.g. openai.apiKey, gemini.model, pexels.apiKey")
    .argument("<value>", "Value to save")
    .action(async (key: string, value: string, _opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const current = await loadUserConfig();
      const next = setConfigKey(current, key, value);
      const savedPath = await saveUserConfig(next);
      const displayValue = key.endsWith(".apiKey") ? (redactSecret(value) ?? "***") : value;

      emitSuccess(
        "config set",
        { key, value: displayValue, path: savedPath },
        outputOpts,
        (d) => `Saved ${d.key} = ${d.value} (${d.path})`,
      );
    });

  configCmd
    .command("list")
    .description("Show all user config settings with secrets redacted")
    .action(async (_opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const userConfig = await loadUserConfig();
      const redacted = redactUserConfig(userConfig);
      const configPath = getConfigPath();

      emitSuccess(
        "config list",
        { path: configPath, config: redacted },
        outputOpts,
        (d) => `Config file: ${d.path}\n${JSON.stringify(d.config, null, 2)}`,
      );
    });

  configCmd
    .command("doctor")
    .description("Check Node version, sharp runtime, provider keys, and imgcli.json safety")
    .action(async (_opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const cwd = process.cwd();
      const nodeVersion = process.version;
      const nodeOk = meetsMinNodeVersion(nodeVersion);
      const warnings: string[] = [];

      if (!nodeOk) {
        warnings.push(`Node ${nodeVersion} is below recommended >=20.19.0.`);
      }

      // Inspect imgcli.json safely without failing doctor if secrets were accidentally placed there
      const projectConfigPath = await findUpUntilGitRoot(cwd, "imgcli.json");
      let projectStatus: {
        found: boolean;
        path: string | null;
        valid: boolean;
        secretFields: string[];
        error?: string;
      } = {
        found: false,
        path: null,
        valid: true,
        secretFields: [],
      };

      if (projectConfigPath) {
        try {
          const raw = await readJsonIfExists<unknown>(projectConfigPath);
          const secretFields = detectSecretFieldsInObject(raw);
          if (secretFields.length > 0) {
            warnings.push(
              `Security warning: ${projectConfigPath} contains secret field(s): ${secretFields.join(", ")}. Remove them immediately.`,
            );
          }
          projectStatus = {
            found: true,
            path: projectConfigPath,
            valid: secretFields.length === 0,
            secretFields,
          };
        } catch (err) {
          projectStatus = {
            found: true,
            path: projectConfigPath,
            valid: false,
            secretFields: [],
            error: err instanceof Error ? err.message : String(err),
          };
          warnings.push(`Invalid JSON in ${projectConfigPath}`);
        }
      }

      const [userConfig, dotEnv] = await Promise.all([loadUserConfig(), loadProjectEnv(cwd)]);
      let runtimeConfig: Awaited<ReturnType<typeof resolveRuntimeConfig>> | undefined;
      if (projectStatus.valid) {
        try {
          runtimeConfig = await resolveRuntimeConfig(cwd);
        } catch (err) {
          projectStatus.valid = false;
          projectStatus.error = err instanceof Error ? err.message : String(err);
          warnings.push(projectStatus.error);
        }
      }

      const detectSource = (
        provider: AnyProviderKey,
      ): { configured: boolean; source: string; key: string | null } => {
        const envNames: Record<AnyProviderKey, string[]> = {
          openai: ["OPENAI_API_KEY"],
          gemini: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
          openrouter: ["OPENROUTER_API_KEY"],
          pexels: ["PEXELS_API_KEY"],
          unsplash: ["UNSPLASH_ACCESS_KEY"],
        };
        for (const name of envNames[provider]) {
          if (process.env[name]?.trim()) {
            return {
              configured: true,
              source: `env:${name}`,
              key: redactSecret(process.env[name]) ?? null,
            };
          }
        }
        for (const name of envNames[provider]) {
          if (dotEnv[name]?.trim()) {
            return {
              configured: true,
              source: `dotenv:${name}`,
              key: redactSecret(dotEnv[name]) ?? null,
            };
          }
        }
        const fromUser = userConfig.providers?.[provider]?.apiKey;
        if (fromUser) {
          return { configured: true, source: "user-config", key: redactSecret(fromUser) ?? null };
        }
        return { configured: false, source: "none", key: null };
      };

      let sharpOk = true;
      let sharpError: string | undefined;
      try {
        await loadSharp();
      } catch (err) {
        sharpOk = false;
        sharpError = err instanceof Error ? err.message : String(err);
        warnings.push(`sharp check failed: ${sharpError}`);
      }

      const providers = {
        openverse: {
          configured: true,
          source: "zero-key-default",
          baseUrl: runtimeConfig?.getBaseUrl("openverse") ?? DEFAULT_BASE_URLS.openverse,
        },
        pexels: {
          ...detectSource("pexels"),
          baseUrl: runtimeConfig?.getBaseUrl("pexels") ?? DEFAULT_BASE_URLS.pexels,
        },
        unsplash: {
          ...detectSource("unsplash"),
          baseUrl: runtimeConfig?.getBaseUrl("unsplash") ?? DEFAULT_BASE_URLS.unsplash,
        },
        openai: {
          ...detectSource("openai"),
          model: runtimeConfig?.getModel("openai") ?? DEFAULT_MODELS.openai,
          baseUrl: runtimeConfig?.getBaseUrl("openai") ?? DEFAULT_BASE_URLS.openai,
        },
        gemini: {
          ...detectSource("gemini"),
          model: runtimeConfig?.getModel("gemini") ?? DEFAULT_MODELS.gemini,
          baseUrl: runtimeConfig?.getBaseUrl("gemini") ?? DEFAULT_BASE_URLS.gemini,
        },
        openrouter: {
          ...detectSource("openrouter"),
          model: runtimeConfig?.getModel("openrouter") ?? DEFAULT_MODELS.openrouter,
          baseUrl: runtimeConfig?.getBaseUrl("openrouter") ?? DEFAULT_BASE_URLS.openrouter,
        },
      };

      const data = {
        node: { version: nodeVersion, ok: nodeOk, required: ">=20.19.0" },
        sharp: { ok: sharpOk, ...(sharpError ? { error: sharpError } : {}) },
        userConfigPath: getConfigPath(),
        projectConfig: projectStatus,
        activeStockProvider: runtimeConfig?.detectStockProvider() ?? "openverse",
        activeGenProvider: runtimeConfig?.detectGenProvider() ?? null,
        providers,
      };

      emitSuccess(
        "config doctor",
        data,
        outputOpts,
        (d) =>
          [
            `Node: ${d.node.version} (${d.node.ok ? "ok" : "upgrade to >=20.19.0"})`,
            `sharp: ${d.sharp.ok ? "ok" : `error (${d.sharp.error})`}`,
            `Project config: ${d.projectConfig.found ? `${d.projectConfig.path} (${d.projectConfig.valid ? "valid" : "invalid"})` : "none"}`,
            `Active stock provider: ${d.activeStockProvider}`,
            `Active gen provider: ${d.activeGenProvider ?? "none (set OPENAI_API_KEY, GEMINI_API_KEY, or OPENROUTER_API_KEY)"}`,
            `Providers:`,
            `  openverse  ready (zero-key fallback)`,
            `  pexels     ${d.providers.pexels.configured ? `ready (${d.providers.pexels.source}, ${d.providers.pexels.key})` : "unset"}`,
            `  unsplash   ${d.providers.unsplash.configured ? `ready (${d.providers.unsplash.source}, ${d.providers.unsplash.key})` : "unset"}`,
            `  openai     ${d.providers.openai.configured ? `ready (${d.providers.openai.source}, ${d.providers.openai.key}, model=${d.providers.openai.model})` : "unset"}`,
            `  gemini     ${d.providers.gemini.configured ? `ready (${d.providers.gemini.source}, ${d.providers.gemini.key}, model=${d.providers.gemini.model})` : "unset"}`,
            `  openrouter ${d.providers.openrouter.configured ? `ready (${d.providers.openrouter.source}, ${d.providers.openrouter.key}, model=${d.providers.openrouter.model})` : "unset"}`,
          ].join("\n"),
        warnings,
      );
    });
}
