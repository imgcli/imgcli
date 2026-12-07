import { readFile } from "node:fs/promises";
import path from "node:path";
import { validationError } from "../../core/errors.js";
import { loadSharp, parseHexColor } from "../../core/media.js";
import { fileExists, writeFileAtomic } from "../../core/paths.js";
import { packPngsToIco } from "./ico.js";
import { computeSvgDensity } from "./transform.js";

export interface FaviconOptions {
  background?: string;
  padding?: number;
}

export interface GeneratedFaviconFile {
  name: string;
  path: string;
  size: string;
  bytes: number;
}

export interface FaviconSuiteResult {
  input: string;
  outDir: string;
  files: GeneratedFaviconFile[];
  htmlSnippet: string;
  manifestIcons: Array<{
    src: string;
    sizes: string;
    type: string;
    purpose?: string;
  }>;
}

function isSvg(buf: Buffer): boolean {
  const head = buf
    .subarray(0, 4096)
    .toString("utf8")
    .replace(/^\uFEFF/, "")
    .trimStart();
  return head.startsWith("<") && /<svg(?:\s|>)/i.test(head);
}

async function renderSquarePng(inputBuf: Buffer, size: number, density?: number): Promise<Buffer> {
  const sharp = await loadSharp();
  const base = density ? sharp(inputBuf, { density }) : sharp(inputBuf).rotate();
  return base
    .resize(size, size, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function renderMaskablePng(
  inputBuf: Buffer,
  size: number,
  backgroundHex: string,
  paddingRatio: number,
  density?: number,
): Promise<Buffer> {
  const sharp = await loadSharp();
  const bg = parseHexColor(backgroundHex);
  const innerSize = Math.max(16, Math.round(size * (1 - paddingRatio * 2)));
  const base = density ? sharp(inputBuf, { density }) : sharp(inputBuf).rotate();
  const iconBuf = await base
    .resize(innerSize, innerSize, {
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();

  return sharp({
    create: {
      width: size,
      height: size,
      channels: 4,
      background: { r: bg.r, g: bg.g, b: bg.b, alpha: 1 },
    },
  })
    .composite([{ input: iconBuf, gravity: "centre" }])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export async function generateFaviconSuite(
  inputPath: string,
  outDir: string,
  options: FaviconOptions = {},
): Promise<FaviconSuiteResult> {
  const resolvedInput = path.resolve(inputPath);
  const resolvedOutDir = path.resolve(outDir);

  if (!(await fileExists(resolvedInput))) {
    throw validationError(
      `Input icon does not exist: ${resolvedInput}`,
      undefined,
      "FILE_NOT_FOUND",
    );
  }

  const inputBuf = await readFile(resolvedInput);
  const density = isSvg(inputBuf) ? computeSvgDensity(inputBuf, 512, 512) : undefined;
  const background = options.background ?? "#ffffff";
  const padding = options.padding ?? 0.15;
  if (!Number.isFinite(padding) || padding < 0 || padding > 0.4) {
    throw validationError(
      `Invalid favicon padding "${padding}". Expected a number between 0 and 0.4.`,
    );
  }

  const [png16, png32, png48, apple180, icon192, icon512, maskable512] = await Promise.all([
    renderSquarePng(inputBuf, 16, density),
    renderSquarePng(inputBuf, 32, density),
    renderSquarePng(inputBuf, 48, density),
    renderSquarePng(inputBuf, 180, density),
    renderSquarePng(inputBuf, 192, density),
    renderSquarePng(inputBuf, 512, density),
    renderMaskablePng(inputBuf, 512, background, padding, density),
  ]);

  const icoBuffer = packPngsToIco([
    { size: 16, png: png16 },
    { size: 32, png: png32 },
    { size: 48, png: png48 },
  ]);

  const specs: Array<{ name: string; size: string; data: Buffer }> = [
    { name: "favicon.ico", size: "16x16,32x32,48x48", data: icoBuffer },
    { name: "favicon-16x16.png", size: "16x16", data: png16 },
    { name: "favicon-32x32.png", size: "32x32", data: png32 },
    { name: "apple-touch-icon.png", size: "180x180", data: apple180 },
    { name: "icon-192.png", size: "192x192", data: icon192 },
    { name: "icon-512.png", size: "512x512", data: icon512 },
    { name: "icon-maskable-512.png", size: "512x512", data: maskable512 },
  ];

  const files: GeneratedFaviconFile[] = [];
  for (const spec of specs) {
    const filePath = path.join(resolvedOutDir, spec.name);
    await writeFileAtomic(filePath, spec.data);
    files.push({
      name: spec.name,
      path: filePath,
      size: spec.size,
      bytes: spec.data.byteLength,
    });
  }

  const htmlSnippet = [
    '<link rel="icon" href="/favicon.ico" sizes="any" />',
    '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />',
    '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />',
    '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
  ].join("\n");

  const manifestIcons = [
    { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    {
      src: "/icon-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ];

  return {
    input: resolvedInput,
    outDir: resolvedOutDir,
    files,
    htmlSnippet,
    manifestIcons,
  };
}
