import { execFile, spawn } from "node:child_process";
import { mkdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type satoriFn from "satori";
import { runtimeError, validationError } from "../../core/errors.js";
import { loadSharp } from "../../core/media.js";
import { writeFileAtomic } from "../../core/paths.js";
import { loadRecipeFonts } from "../recipes/fonts.js";
import type { SatoriNode } from "../recipes/types.js";
import type { MotionOutputFormat } from "./types.js";

const execFileAsync = promisify(execFile);

type SatoriDefault = typeof satoriFn;
let cachedSatori: SatoriDefault | undefined;
let cachedFfmpegAvailable: boolean | undefined;

async function loadSatori(): Promise<SatoriDefault> {
  if (cachedSatori) return cachedSatori;
  const mod = await import("satori");
  cachedSatori = mod.default;
  return cachedSatori;
}

export async function isFfmpegAvailable(): Promise<boolean> {
  if (cachedFfmpegAvailable !== undefined) {
    return cachedFfmpegAvailable;
  }
  try {
    await execFileAsync("ffmpeg", ["-version"], { timeout: 4000 });
    cachedFfmpegAvailable = true;
    return true;
  } catch {
    cachedFfmpegAvailable = false;
    return false;
  }
}

export function inferMotionFormat(outputPath: string, explicit?: string): MotionOutputFormat {
  if (explicit) {
    const clean = explicit.toLowerCase();
    if (clean === "mp4" || clean === "webm" || clean === "gif" || clean === "webp") {
      return clean;
    }
    throw validationError(
      `Unsupported motion format "${explicit}". Supported: mp4, webm, gif, webp.`,
      undefined,
      "INVALID_MOTION_FORMAT",
    );
  }
  const ext = path.extname(outputPath).toLowerCase().replace(/^\./, "");
  if (ext === "mp4" || ext === "webm" || ext === "gif" || ext === "webp") {
    return ext;
  }
  return "mp4";
}

export async function renderMotionFrameRgba(
  tree: SatoriNode,
  options: {
    width: number;
    height: number;
    backdropRgba?: Buffer;
    customFont?: string;
  },
): Promise<Buffer> {
  const [satori, sharp, fonts] = await Promise.all([
    loadSatori(),
    loadSharp(),
    loadRecipeFonts(options.customFont),
  ]);

  const svg = await satori(tree as unknown as Parameters<SatoriDefault>[0], {
    width: options.width,
    height: options.height,
    fonts,
  });

  if (options.backdropRgba) {
    const fgPng = await sharp(Buffer.from(svg), { density: 96 })
      .resize(options.width, options.height, { fit: "fill" })
      .png({ compressionLevel: 1 })
      .toBuffer();

    return sharp(options.backdropRgba, {
      raw: { width: options.width, height: options.height, channels: 4 },
    })
      .composite([{ input: fgPng, top: 0, left: 0 }])
      .ensureAlpha()
      .raw()
      .toBuffer();
  }

  return sharp(Buffer.from(svg), { density: 96 })
    .resize(options.width, options.height, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer();
}

export async function backdropPngToRgba(
  pngBuffer: Buffer,
  width: number,
  height: number,
): Promise<Buffer> {
  const sharp = await loadSharp();
  return sharp(pngBuffer).resize(width, height, { fit: "fill" }).ensureAlpha().raw().toBuffer();
}

export async function writePosterFromRgba(
  rgba: Buffer,
  width: number,
  height: number,
  posterPath: string,
): Promise<string> {
  const sharp = await loadSharp();
  const resolved = path.resolve(posterPath);
  const ext = path.extname(resolved).toLowerCase();
  const pipeline = sharp(rgba, { raw: { width, height, channels: 4 } });
  const encoded =
    ext === ".png"
      ? await pipeline.png({ compressionLevel: 9 }).toBuffer()
      : ext === ".jpg" || ext === ".jpeg"
        ? await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer()
        : await pipeline.webp({ quality: 86, effort: 5 }).toBuffer();
  await writeFileAtomic(resolved, encoded);
  return resolved;
}

export async function encodeAnimatedWebp(
  frames: Buffer[],
  width: number,
  height: number,
  fps: number,
  outputPath: string,
): Promise<{ bytes: number; encoder: "sharp-animated-webp" }> {
  const sharp = await loadSharp();
  const stacked = Buffer.concat(frames);
  const delayMs = Math.max(16, Math.round(1000 / fps));
  const encoded = await sharp(stacked, {
    raw: {
      width,
      height: height * frames.length,
      channels: 4,
      pageHeight: height,
    },
  })
    .webp({
      quality: 80,
      effort: 4,
      loop: 0,
      delay: delayMs,
    })
    .toBuffer();

  await writeFileAtomic(outputPath, encoded);
  return { bytes: encoded.length, encoder: "sharp-animated-webp" };
}

export async function encodeWithFfmpeg(
  frames: Buffer[],
  width: number,
  height: number,
  fps: number,
  format: "mp4" | "webm" | "gif",
  outputPath: string,
): Promise<{
  bytes: number;
  encoder: "ffmpeg-h264" | "ffmpeg-vp9" | "ffmpeg-gif";
}> {
  const available = await isFfmpegAvailable();
  if (!available) {
    throw validationError(
      `ffmpeg is required to encode .${format} video files.`,
      `Install ffmpeg (e.g. \`brew install ffmpeg\`) or output zero-dependency animated WebP with \`-o out.webp\`.`,
      "FFMPEG_NOT_FOUND",
    );
  }

  const resolved = path.resolve(outputPath);
  await mkdir(path.dirname(resolved), { recursive: true });
  const tmpPath = path.join(
    path.dirname(resolved),
    `.imgcli-motion-${process.pid}-${Date.now()}.${format}`,
  );

  const codecArgs: string[] =
    format === "mp4"
      ? [
          "-c:v",
          "libx264",
          "-pix_fmt",
          "yuv420p",
          "-preset",
          "medium",
          "-crf",
          "23",
          "-movflags",
          "+faststart",
          "-an",
        ]
      : format === "webm"
        ? ["-c:v", "libvpx-vp9", "-pix_fmt", "yuv420p", "-crf", "30", "-b:v", "0", "-an"]
        : [
            "-vf",
            "split[s0][s1];[s0]palettegen=max_colors=128:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3",
            "-loop",
            "0",
          ];

  const args = [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "rawvideo",
    "-pix_fmt",
    "rgba",
    "-s",
    `${width}x${height}`,
    "-r",
    String(fps),
    "-i",
    "pipe:0",
    ...codecArgs,
    tmpPath,
  ];

  let stderrText = "";
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn("ffmpeg", args, { stdio: ["pipe", "ignore", "pipe"] });
      child.stderr.on("data", (chunk) => {
        stderrText += String(chunk);
      });
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`ffmpeg exited with code ${code}: ${stderrText.trim()}`));
        }
      });

      const writeFrames = async () => {
        for (const frame of frames) {
          if (!child.stdin.write(frame)) {
            await new Promise<void>((res) => child.stdin.once("drain", res));
          }
        }
        child.stdin.end();
      };

      writeFrames().catch((err) => {
        child.kill("SIGKILL");
        reject(err);
      });
    });

    await rename(tmpPath, resolved);
    const info = await stat(resolved);
    const encoder =
      format === "mp4" ? "ffmpeg-h264" : format === "webm" ? "ffmpeg-vp9" : "ffmpeg-gif";
    return { bytes: info.size, encoder };
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => {});
    throw runtimeError(
      `Failed to encode .${format} motion video via ffmpeg: ${error instanceof Error ? error.message : String(error)}`,
      undefined,
      "FFMPEG_ENCODE_FAILED",
      error,
    );
  }
}
