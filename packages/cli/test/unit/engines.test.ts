import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { EXIT_VALIDATION } from "../../src/core/errors.js";
import { composeGenerationPrompt } from "../../src/engines/gen/styles.js";
import { packPngsToIco } from "../../src/engines/prep/ico.js";
import { stripSolidBackground } from "../../src/engines/prep/strip-bg.js";
import { computeSvgDensity, generateBlurDataUrl } from "../../src/engines/prep/transform.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../../../..");

async function makeSolidBackdropSticker(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">
    <rect width="128" height="128" fill="#ffffff" />
    <circle cx="64" cy="64" r="36" fill="#7c3aed" />
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function makeTransparentSticker(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
    <circle cx="32" cy="32" r="20" fill="#7c3aed" />
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

async function makeNoisyPhoto(): Promise<Buffer> {
  const width = 96;
  const height = 96;
  const raw = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      raw[idx] = (x * 7 + y * 13) % 256;
      raw[idx + 1] = (x * 19 + y * 5) % 256;
      raw[idx + 2] = (x * 3 + y * 23) % 256;
      raw[idx + 3] = 255;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 4 } })
    .png()
    .toBuffer();
}

describe("prep engines", () => {
  it("packs multiple PNGs into a valid multi-entry ICO binary", async () => {
    const icon16 = await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 4,
        background: { r: 124, g: 58, b: 237, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const icon32 = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 4,
        background: { r: 124, g: 58, b: 237, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const ico = packPngsToIco([
      { size: 16, png: icon16 },
      { size: 32, png: icon32 },
    ]);

    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(2);
    expect(ico.readUInt8(6)).toBe(16);
    expect(ico.readUInt8(22)).toBe(32);
    // Embedded PNG magic signature at first image offset (6 + 16*2 = 38)
    expect(ico.subarray(38, 42).toString("hex")).toBe("89504e47");
  });

  it("strips flat solid backgrounds cleanly while preserving the subject", async () => {
    const sticker = await makeSolidBackdropSticker();
    const res = await stripSolidBackground(sticker);
    expect(res.skipped).toBe(false);
    expect(res.removedRatio).toBeGreaterThan(0.5);

    const { data, info } = await sharp(res.buffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Corner pixel (0,0) should be fully transparent
    expect(data[3]).toBe(0);
    // Center pixel (64,64) should remain opaque violet
    const centerIdx = (64 * info.width + 64) * 4;
    expect(data[centerIdx + 3]).toBe(255);
  });

  it("idempotently skips already-transparent images", async () => {
    const transparent = await makeTransparentSticker();
    const res = await stripSolidBackground(transparent);
    expect(res.skipped).toBe(true);
    expect(res.warnings[0]).toContain("already_transparent");
  });

  it("rejects non-solid complex backgrounds unless force=true", async () => {
    const noisy = await makeNoisyPhoto();
    await expect(stripSolidBackground(noisy)).rejects.toMatchObject({
      code: "STRIP_BG_NON_SOLID",
      exitCode: EXIT_VALIDATION,
    });
    const forced = await stripSolidBackground(noisy, { force: true });
    expect(forced.skipped).toBe(false);
  });

  it("computes dynamic SVG density clamped to [72, 2400]", () => {
    const smallSvg = Buffer.from('<svg viewBox="0 0 24 24"></svg>');
    const largeSvg = Buffer.from('<svg viewBox="0 0 2000 2000"></svg>');
    const explicitLargeWithSmallViewBox = Buffer.from(
      '<svg width="1024" height="1024" viewBox="8 8 48 48"></svg>',
    );
    expect(computeSvgDensity(smallSvg, 512, 512)).toBe(2304);
    expect(computeSvgDensity(smallSvg, 1024, 1024)).toBe(2400);
    expect(computeSvgDensity(largeSvg, 512, 512)).toBe(72);
    expect(computeSvgDensity(explicitLargeWithSmallViewBox, 512, 512)).toBe(72);
  });

  it("generates compact < 1 KB WebP blurDataURL placeholders", async () => {
    const img = await makeSolidBackdropSticker();
    const blur = await generateBlurDataUrl(img);
    expect(blur.startsWith("data:image/webp;base64,")).toBe(true);
    expect(Buffer.byteLength(blur, "utf8")).toBeLessThan(1024);
  });
});

describe("gen prompt composition", () => {
  it("expands all 6 canonical style presets and combines palette, ref lock, and solid fallback", () => {
    const canonicalPresets = [
      "editorial-minimal",
      "3d-clay",
      "flat-vector",
      "isometric-saas",
      "photo-studio",
      "technical-diagram",
    ];
    for (const preset of canonicalPresets) {
      const expanded = composeGenerationPrompt("Subject", { style: preset });
      expect(expanded).not.toBe(`Subject Visual style: ${preset}.`);
      expect(expanded.length).toBeGreaterThan(50);
    }

    const composed = composeGenerationPrompt("Cloud sync icon", {
      style: "editorial-minimal",
      palette: ["#09090b", "#7c3aed"],
      hasRefs: true,
      transparentSolidFallback: true,
    });
    expect(composed).toContain("Cloud sync icon");
    expect(composed).toContain("architectural composition");
    expect(composed).toContain("#09090b, #7c3aed");
    expect(composed).toContain("Match the exact visual style");
    expect(composed).toContain("flat, uniform solid #FFFFFF pure white background");
  });
});

describe("SKILL.md single-source sync integrity", () => {
  it("matches SHA-256 between root skills/imgcli/SKILL.md and packages/cli/assets/skills/imgcli/SKILL.md", async () => {
    const rootSkill = await readFile(path.join(repoRoot, "skills/imgcli/SKILL.md"));
    const bundledSkill = await readFile(
      path.join(repoRoot, "packages/cli/assets/skills/imgcli/SKILL.md"),
    );
    const hashA = createHash("sha256").update(rootSkill).digest("hex");
    const hashB = createHash("sha256").update(bundledSkill).digest("hex");
    expect(hashB).toBe(hashA);
    expect(rootSkill.toString("utf8")).toMatch(/^---\nname:\s*imgcli/m);
  });
});
