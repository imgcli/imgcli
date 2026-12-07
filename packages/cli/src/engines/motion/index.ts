import os from "node:os";
import path from "node:path";
import { validationError } from "../../core/errors.js";
import {
  encodeAnimatedWebp,
  encodeWithFfmpeg,
  inferMotionFormat,
  renderMotionFrameRgba,
  writePosterFromRgba,
} from "./encode.js";
import { exportRemotionComponent } from "./remotion-export.js";
import { MOTION_TEMPLATES, type MotionTemplateHandler } from "./templates.js";
import type { MakeMotionOptions, MotionRenderResult, MotionTemplateMeta } from "./types.js";

const MOTION_MAP = new Map<string, MotionTemplateHandler>(
  MOTION_TEMPLATES.map((t) => [t.meta.id, t]),
);

export function listMotionTemplates(category?: string): MotionTemplateMeta[] {
  const all = MOTION_TEMPLATES.map((t) => t.meta);
  if (!category) return all;
  const clean = category.trim().toLowerCase();
  return all.filter((m) => m.category === clean);
}

export function getMotionTemplate(id: string): MotionTemplateMeta | undefined {
  return MOTION_MAP.get(id.trim().toLowerCase())?.meta;
}

export async function runMotionTemplate(opts: MakeMotionOptions): Promise<MotionRenderResult> {
  const started = Date.now();
  const id = opts.template.trim().toLowerCase();
  const handler = MOTION_MAP.get(id);
  if (!handler) {
    const valid = MOTION_TEMPLATES.map((t) => t.meta.id).join(", ");
    throw validationError(
      `Unknown motion template "${opts.template}".`,
      `Available templates: ${valid}`,
      "UNKNOWN_MOTION_TEMPLATE",
    );
  }

  const width = opts.width ?? handler.meta.width;
  const height = opts.height ?? handler.meta.height;
  const fps = opts.fps ?? handler.meta.fps;
  const durationSec = opts.duration ?? handler.meta.durationSec;

  if (!Number.isFinite(width) || width < 320 || width > 3840 || width % 2 !== 0) {
    throw validationError("Motion --width must be an even integer between 320 and 3840.");
  }
  if (!Number.isFinite(height) || height < 240 || height > 2160 || height % 2 !== 0) {
    throw validationError("Motion --height must be an even integer between 240 and 2160.");
  }
  if (!Number.isFinite(fps) || fps < 5 || fps > 60) {
    throw validationError("Motion --fps must be between 5 and 60.");
  }
  if (!Number.isFinite(durationSec) || durationSec < 0.5 || durationSec > 20) {
    throw validationError("Motion --duration must be between 0.5 and 20 seconds.");
  }

  const totalFrames = Math.max(2, Math.round(fps * durationSec));
  const rawOut = opts.output?.trim() || `${handler.meta.id}.${opts.format ?? "mp4"}`;
  const outputPath = path.resolve(rawOut);
  const format = inferMotionFormat(outputPath, opts.format);

  const ctx = await handler.prepare(opts, { width, height, fps, totalFrames });

  // Render frames in parallel worker batches for fast multi-core throughput without memory spikes
  const concurrency = Math.max(2, Math.min(8, os.cpus().length));
  const frames: Buffer[] = new Array(totalFrames);

  for (let start = 0; start < totalFrames; start += concurrency) {
    const batchSize = Math.min(concurrency, totalFrames - start);
    await Promise.all(
      Array.from({ length: batchSize }, async (_, offset) => {
        const frameIdx = start + offset;
        const tree = handler.renderFrame(frameIdx, ctx, opts);
        frames[frameIdx] = await renderMotionFrameRgba(tree, {
          width,
          height,
          backdropRgba: ctx.backdropRgba,
          customFont: opts.font,
        });
      }),
    );
  }

  const encoded =
    format === "webp"
      ? await encodeAnimatedWebp(frames, width, height, fps, outputPath)
      : await encodeWithFfmpeg(frames, width, height, fps, format, outputPath);

  let poster: string | undefined;
  if (opts.poster) {
    const heroFrameIdx = Math.min(totalFrames - 1, Math.max(0, Math.round(totalFrames * 0.92)));
    const heroRgba = frames[heroFrameIdx];
    if (heroRgba) {
      poster = await writePosterFromRgba(heroRgba, width, height, opts.poster);
    }
  }

  let remotionFile: string | undefined;
  if (opts.exportRemotion) {
    remotionFile = await exportRemotionComponent(handler.meta, opts, opts.exportRemotion);
  }

  return {
    template: handler.meta.id,
    output: outputPath,
    format,
    width,
    height,
    fps,
    durationSec,
    frames: totalFrames,
    bytes: encoded.bytes,
    encoder: encoded.encoder,
    poster,
    remotionFile,
    renderMs: Date.now() - started,
  };
}

export * from "./types.js";
