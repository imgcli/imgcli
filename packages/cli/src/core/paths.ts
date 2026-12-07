import { randomBytes } from "node:crypto";
import { access, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export function getCacheDir(...segments: string[]): string {
  const override = process.env.IMGCLI_CACHE_DIR?.trim();
  const base = override
    ? path.resolve(override)
    : process.env.XDG_CACHE_HOME?.trim()
      ? path.join(path.resolve(process.env.XDG_CACHE_HOME.trim()), "imgcli")
      : path.join(os.homedir(), ".cache", "imgcli");
  return path.join(base, ...segments);
}

export function getConfigDir(): string {
  const override = process.env.IMGCLI_CONFIG_DIR?.trim();
  if (override) {
    return path.resolve(override);
  }
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  if (xdg) {
    return path.join(path.resolve(xdg), "imgcli");
  }
  return path.join(os.homedir(), ".config", "imgcli");
}

export function getConfigPath(): string {
  return path.join(getConfigDir(), "config.json");
}

export async function fileExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function findUpUntilGitRoot(
  startDir: string,
  fileName: string,
  maxDepth = 10,
): Promise<string | undefined> {
  let current = path.resolve(startDir);
  for (let i = 0; i < maxDepth; i += 1) {
    const candidate = path.join(current, fileName);
    if (await fileExists(candidate)) {
      return candidate;
    }
    if (await fileExists(path.join(current, ".git"))) {
      break;
    }
    const parent = path.dirname(current);
    if (parent === current) {
      break;
    }
    current = parent;
  }
  return undefined;
}

export async function findProjectRoot(startDir: string): Promise<string> {
  const imgcliJson = await findUpUntilGitRoot(startDir, "imgcli.json");
  if (imgcliJson) {
    return path.dirname(imgcliJson);
  }
  const gitMarker = await findUpUntilGitRoot(startDir, ".git");
  if (gitMarker) {
    return path.dirname(gitMarker);
  }
  const pkgJson = await findUpUntilGitRoot(startDir, "package.json");
  if (pkgJson) {
    return path.dirname(pkgJson);
  }
  return path.resolve(startDir);
}

export async function writeFileAtomic(
  targetPath: string,
  data: string | Uint8Array | Buffer,
  options: { mode?: number; dirMode?: number } = {},
): Promise<void> {
  const resolved = path.resolve(targetPath);
  const dir = path.dirname(resolved);
  await mkdir(dir, { recursive: true, ...(options.dirMode ? { mode: options.dirMode } : {}) });
  const tempPath = path.join(
    dir,
    `.${path.basename(resolved)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`,
  );
  try {
    await writeFile(tempPath, data, options.mode ? { mode: options.mode } : undefined);
    await rename(tempPath, resolved);
  } catch (error) {
    await rm(tempPath, { force: true }).catch(() => {});
    throw error;
  }
}

export async function readJsonIfExists<T>(targetPath: string): Promise<T | undefined> {
  if (!(await fileExists(targetPath))) {
    return undefined;
  }
  const raw = await readFile(targetPath, "utf8");
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    const { validationError } = await import("./errors.js");
    throw validationError(
      `Malformed JSON in ${targetPath}: ${error instanceof Error ? error.message : String(error)}`,
      "Fix the JSON syntax or remove the corrupted file.",
      "INVALID_JSON",
    );
  }
}

export function redactSecret(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (trimmed.length <= 8) {
    return "***";
  }
  return `${trimmed.slice(0, 4)}...${trimmed.slice(-4)}`;
}
