import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileExists, findProjectRoot, writeFileAtomic } from "./paths.js";

const START_MARKER = "<!-- imgcli:attributions:start -->";
const END_MARKER = "<!-- imgcli:attributions:end -->";

export interface AttributionEntry {
  assetPath: string; // absolute path to saved image
  source: string; // e.g. "openverse", "pexels", "unsplash"
  title: string;
  author: string;
  authorUrl?: string;
  sourceUrl?: string;
  license: string;
  licenseUrl?: string;
}

function escapeCell(value: string): string {
  return value
    .replace(/\r?\n/g, " ")
    .replace(/\|/g, "\\|")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]")
    .trim();
}

function sanitizeMarkdownUrl(rawUrl: string): string | undefined {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    return parsed
      .toString()
      .replace(/\(/g, "%28")
      .replace(/\)/g, "%29")
      .replace(/\|/g, "%7C")
      .replace(/[\r\n\s]/g, "");
  } catch {
    return undefined;
  }
}

function formatLink(label: string, url?: string): string {
  const safeLabel = escapeCell(label);
  if (!url) {
    return safeLabel;
  }
  const safeUrl = sanitizeMarkdownUrl(url);
  if (!safeUrl) {
    return safeLabel;
  }
  return `[${safeLabel}](${safeUrl})`;
}

function toPosixRelative(fromDir: string, targetFile: string): string {
  const rel = path.relative(fromDir, targetFile);
  return rel.split(path.sep).join("/");
}

function parseManagedRows(block: string): Map<string, string> {
  const rows = new Map<string, string>();
  for (const rawLine of block.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("|")) continue;
    if (line.startsWith("| File ") || line.startsWith("| ---")) continue;
    const match = /^\|\s*`([^`]+)`\s*\|/.exec(line);
    if (match?.[1]) {
      rows.set(match[1], line);
    }
  }
  return rows;
}

function buildManagedBlock(rows: Map<string, string>): string {
  const sortedKeys = [...rows.keys()].sort((a, b) => a.localeCompare(b));
  const lines = [
    START_MARKER,
    "| File | Source | Author | License |",
    "| --- | --- | --- | --- |",
    ...sortedKeys.map((k) => rows.get(k) ?? ""),
    END_MARKER,
  ];
  return lines.join("\n");
}

export async function upsertAttribution(
  entry: AttributionEntry,
  options: { attributionsFile?: string; cwd?: string } = {},
): Promise<{ filePath: string; relativeKey: string }> {
  const baseDir = options.cwd ?? process.cwd();
  const projectRoot = await findProjectRoot(baseDir);
  const filePath = options.attributionsFile
    ? path.resolve(baseDir, options.attributionsFile)
    : path.join(projectRoot, "ATTRIBUTIONS.md");

  const relativeKey = toPosixRelative(path.dirname(filePath), path.resolve(entry.assetPath));
  const sourceCell = formatLink(entry.title || entry.source, entry.sourceUrl);
  const authorCell = formatLink(entry.author || "Unknown", entry.authorUrl);
  const licenseCell = formatLink(entry.license, entry.licenseUrl);
  const rowLine = `| \`${escapeCell(relativeKey)}\` | ${sourceCell} (${escapeCell(entry.source)}) | ${authorCell} | ${licenseCell} |`;

  let existing = "";
  if (await fileExists(filePath)) {
    existing = await readFile(filePath, "utf8");
  }

  const startIdx = existing.indexOf(START_MARKER);
  const endIdx = existing.indexOf(END_MARKER);

  let nextContent: string;
  if (startIdx >= 0 && endIdx > startIdx) {
    const inside = existing.slice(startIdx + START_MARKER.length, endIdx);
    const rows = parseManagedRows(inside);
    rows.set(relativeKey, rowLine);
    const replacement = buildManagedBlock(rows);
    nextContent = `${existing.slice(0, startIdx)}${replacement}${existing.slice(endIdx + END_MARKER.length)}`;
  } else {
    const rows = new Map<string, string>([[relativeKey, rowLine]]);
    const block = buildManagedBlock(rows);
    if (existing.trim().length > 0) {
      nextContent = `${existing.trimEnd()}\n\n${block}\n`;
    } else {
      nextContent = `# Image Attributions\n\nManaged automatically by [Imgcli](https://imgcli.com).\n\n${block}\n`;
    }
  }

  await writeFileAtomic(filePath, nextContent);
  return { filePath, relativeKey };
}
