import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { validationError } from "../../core/errors.js";
import { loadSharp } from "../../core/media.js";
import { fileExists } from "../../core/paths.js";

const IGNORED_DIRS = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  ".astro",
  ".turbo",
]);
const IMAGE_EXTS = new Set([".png", ".jpg", ".jpeg", ".webp", ".avif", ".gif", ".svg", ".ico"]);
const CODE_EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".astro", ".html", ".css"]);
const OG_FILENAME_REGEX = /(?:^|[-_.])og(?:[-_.]|$)|opengraph/i;

export interface AuditIssue {
  severity: "error" | "warning";
  code: string;
  file: string;
  message: string;
  hint?: string;
}

export interface AuditResult {
  directory: string;
  scannedImages: number;
  totalBytes: number;
  errors: number;
  warnings: number;
  issues: AuditIssue[];
}

async function collectFiles(dir: string, allowedExts: Set<string>): Promise<string[]> {
  const results: string[] = [];
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFiles(full, allowedExts)));
    } else if (entry.isFile() && allowedExts.has(path.extname(entry.name).toLowerCase())) {
      results.push(full);
    }
  }
  return results;
}

export async function auditDirectory(
  dirPath: string,
  options: { maxKb?: number; checkRefs?: string } = {},
): Promise<AuditResult> {
  const resolvedDir = path.resolve(dirPath);
  if (!(await fileExists(resolvedDir))) {
    throw validationError(`Directory does not exist: ${resolvedDir}`, undefined, "FILE_NOT_FOUND");
  }
  const dirStat = await stat(resolvedDir);
  if (!dirStat.isDirectory()) {
    throw validationError(
      `Audit target is not a directory: ${resolvedDir}`,
      "Pass a public assets folder, e.g. `imgcli prep audit public`.",
      "NOT_A_DIRECTORY",
    );
  }

  const sharp = await loadSharp();
  const maxKb = options.maxKb ?? 300;
  const maxBytes = maxKb * 1024;
  const imageFiles = (await collectFiles(resolvedDir, IMAGE_EXTS)).sort();
  const issues: AuditIssue[] = [];
  let totalBytes = 0;

  for (const file of imageFiles) {
    const rel = path.relative(resolvedDir, file);
    const ext = path.extname(file).toLowerCase();
    const fileStat = await stat(file);
    totalBytes += fileStat.size;

    if (fileStat.size === 0) {
      issues.push({
        severity: "error",
        code: "EMPTY_FILE",
        file: rel,
        message: "Image file is 0 bytes.",
      });
      continue;
    }

    if (fileStat.size > maxBytes && ext !== ".svg") {
      issues.push({
        severity: "warning",
        code: "OVERSIZED_IMAGE",
        file: rel,
        message: `File is ${Math.round(fileStat.size / 1024)} KB (exceeds ${maxKb} KB limit).`,
        hint: `Compress via \`imgcli prep ${file} -o ${file.replace(/\.[^.]+$/, ".webp")} --format webp --max-kb ${maxKb}\`.`,
      });
    }

    if (ext === ".svg") {
      const content = await readFile(file, "utf8");
      if (!content.includes("<svg")) {
        issues.push({
          severity: "error",
          code: "CORRUPT_SVG",
          file: rel,
          message: "SVG file does not contain an <svg> root element.",
        });
      }
      continue;
    }

    if (ext === ".ico") {
      const header = await readFile(file);
      const entryCount = header.byteLength >= 6 ? header.readUInt16LE(4) : 0;
      const validIco =
        header.byteLength >= 6 &&
        header.readUInt16LE(0) === 0 &&
        header.readUInt16LE(2) === 1 &&
        entryCount >= 1 &&
        header.byteLength >= 6 + entryCount * 16;
      if (!validIco) {
        issues.push({
          severity: "error",
          code: "CORRUPT_ICO",
          file: rel,
          message: "Invalid ICO file header or empty image directory.",
        });
      }
      continue;
    }

    try {
      const meta = await sharp(file).metadata();
      await sharp(file).stats();
      const rawW = meta.width ?? 0;
      const rawH = meta.height ?? 0;
      // Swap dimensions when EXIF orientation rotates 90/270 degrees (orientations 5-8)
      const rotated = (meta.orientation ?? 1) >= 5 && (meta.orientation ?? 1) <= 8;
      const width = rotated ? rawH : rawW;
      const height = rotated ? rawW : rawH;
      const lowerName = path.basename(file).toLowerCase();

      if (OG_FILENAME_REGEX.test(lowerName)) {
        const ratio = height > 0 ? width / height : 0;
        if (Math.abs(ratio - 1200 / 630) > 0.25) {
          issues.push({
            severity: "warning",
            code: "OG_ASPECT_MISMATCH",
            file: rel,
            message: `OG image dimensions ${width}x${height} deviate from standard 1200x630 (~1.91:1).`,
            hint: "Crop or regenerate to 1200x630.",
          });
        }
      }
    } catch {
      issues.push({
        severity: "error",
        code: "CORRUPT_IMAGE",
        file: rel,
        message: "Failed to decode raster image.",
      });
    }
  }

  if (options.checkRefs) {
    const srcRoot = path.resolve(options.checkRefs);
    if (!(await fileExists(srcRoot))) {
      throw validationError(
        `Source directory for --check-refs does not exist: ${srcRoot}`,
        undefined,
        "FILE_NOT_FOUND",
      );
    }
    const srcStat = await stat(srcRoot);
    if (!srcStat.isDirectory()) {
      throw validationError(
        `--check-refs target is not a directory: ${srcRoot}`,
        undefined,
        "NOT_A_DIRECTORY",
      );
    }
    const codeFiles = await collectFiles(srcRoot, CODE_EXTS);
    // Match static string literals ("/img.png") and CSS url(/img.png), skipping ${...}, //, http(s):, data:
    const refRegex =
      /(?:["'`]|url\(\s*["']?)(\/[^"'`\s?#$)]+?\.(?:png|jpe?g|webp|avif|svg|gif|ico))(?:\?[^"'`\s)]*)?(?:["'`]|["']?\s*\))/gi;

    for (const codeFile of codeFiles) {
      const text = await readFile(codeFile, "utf8");
      const matches = text.matchAll(refRegex);
      for (const m of matches) {
        const assetUrl = m[1];
        if (!assetUrl || assetUrl.startsWith("//") || assetUrl.includes("${")) continue;
        const candidate = path.resolve(resolvedDir, assetUrl.replace(/^\/+/, ""));
        const withinDir =
          candidate === resolvedDir || candidate.startsWith(`${resolvedDir}${path.sep}`);
        if (!withinDir || !(await fileExists(candidate))) {
          issues.push({
            severity: "error",
            code: "BROKEN_IMAGE_REF",
            file: path.relative(srcRoot, codeFile),
            message: `Referenced local image "${assetUrl}" does not exist under ${resolvedDir}.`,
          });
        }
      }
    }
  }

  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;

  return {
    directory: resolvedDir,
    scannedImages: imageFiles.length,
    totalBytes,
    errors,
    warnings,
    issues,
  };
}
