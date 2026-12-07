import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { interpolate, spring } from "../../src/engines/motion/easing.js";
import { isFfmpegAvailable } from "../../src/engines/motion/encode.js";
import {
  getMotionTemplate,
  listMotionTemplates,
  runMotionTemplate,
} from "../../src/engines/motion/index.js";
import { runCli } from "../../src/program.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "imgcli-motion-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe("motion graphics engine", () => {
  it("lists all 5 built-in motion templates and resolves metadata", () => {
    const all = listMotionTemplates();
    expect(all.length).toBe(5);
    expect(all.map((t) => t.id)).toEqual([
      "motion-launch",
      "motion-terminal",
      "motion-metrics",
      "motion-changelog",
      "motion-browser",
    ]);
    expect(getMotionTemplate("motion-launch")?.fps).toBe(30);
    expect(getMotionTemplate("non-existent")).toBeUndefined();
  });

  it("computes smooth spring and clamped interpolation curves", () => {
    expect(spring({ frame: 0, fps: 30 })).toBe(0);
    const mid = spring({ frame: 10, fps: 30 });
    const end = spring({ frame: 60, fps: 30 });
    expect(mid).toBeGreaterThan(0.3);
    expect(end).toBeCloseTo(1, 2);

    expect(interpolate(-5, [0, 10], [0, 100])).toBe(0);
    expect(interpolate(5, [0, 10], [0, 100])).toBe(50);
    expect(interpolate(25, [0, 10], [0, 100])).toBe(100);
  });

  it("renders zero-ffmpeg animated WebP + poster + Remotion TSX offline", async () => {
    const dir = await makeTempDir();
    const outPath = path.join(dir, "launch.webp");
    const posterPath = path.join(dir, "launch-poster.webp");
    const remotionPath = path.join(dir, "Launch.tsx");

    const res = await runMotionTemplate({
      template: "motion-launch",
      title: "Premium Visual Assets",
      brand: "Imgcli",
      width: 640,
      height: 360,
      fps: 10,
      duration: 0.6,
      output: outPath,
      poster: posterPath,
      exportRemotion: remotionPath,
    });

    expect(res.format).toBe("webp");
    expect(res.encoder).toBe("sharp-animated-webp");
    expect(res.frames).toBe(6);
    expect(res.bytes).toBeGreaterThan(2000);

    const meta = await sharp(outPath, { animated: true }).metadata();
    expect(meta.format).toBe("webp");
    // libwebp merges identical adjacent keyframes automatically
    expect(meta.pages).toBeGreaterThanOrEqual(4);
    expect(meta.pages).toBeLessThanOrEqual(6);
    expect(meta.width).toBe(640);

    const posterMeta = await sharp(posterPath).metadata();
    expect(posterMeta.width).toBe(640);
    expect(posterMeta.height).toBe(360);

    const tsx = await readFile(remotionPath, "utf8");
    expect(tsx).toContain("useCurrentFrame");
    expect(tsx).toContain("MotionLaunchComposition");
  });

  it("renders real H.264 MP4 when ffmpeg is available", async () => {
    const hasFfmpeg = await isFfmpegAvailable();
    if (!hasFfmpeg) return;

    const dir = await makeTempDir();
    const outPath = path.join(dir, "terminal.mp4");

    const res = await runMotionTemplate({
      template: "motion-terminal",
      title: "Terminal Demo",
      cmd: "imgcli make og-ambient -o og.webp",
      width: 640,
      height: 360,
      fps: 10,
      duration: 0.6,
      output: outPath,
    });

    expect(res.format).toBe("mp4");
    expect(res.encoder).toBe("ffmpeg-h264");
    expect(res.bytes).toBeGreaterThan(2000);

    const raw = await readFile(outPath);
    expect(raw.subarray(4, 8).toString("ascii")).toBe("ftyp");
  });

  it("validates missing --input on motion-browser with exit code 2", async () => {
    const dir = await makeTempDir();
    const code = await runCli([
      "node",
      "imgcli",
      "motion",
      "motion-browser",
      "-o",
      path.join(dir, "out.webp"),
      "--json",
      "--quiet",
    ]);
    expect(code).toBe(2);
  });
});
