import { execFile } from "node:child_process";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import {
  applySafeZoneOverlay,
  flattenToPalette,
  getRecipeMeta,
  listRecipes,
} from "../../src/engines/recipes/index.js";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const cliEntry = path.resolve(here, "../../dist/cli.js");

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), "imgcli-recipes-test-")));
  tempDirs.push(dir);
  return dir;
}

async function runBin(
  args: string[],
  cwd: string,
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [cliEntry, ...args], {
      cwd,
      env: {
        ...process.env,
        IMGCLI_CONFIG_DIR: path.join(cwd, ".cfg"),
        HOME: cwd,
        OPENAI_API_KEY: "",
        GEMINI_API_KEY: "",
        GOOGLE_API_KEY: "",
        OPENROUTER_API_KEY: "",
      },
    });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    return {
      code: typeof e.code === "number" ? e.code : 1,
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? "",
    };
  }
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

describe("Visual Recipes registry, palette flattener & vector overlay", () => {
  it("lists all 14 built-in recipes (10 local zero-key, 4 AI BYOK) with valid metadata", () => {
    const all = listRecipes();
    const local = listRecipes({ localOnly: true });
    const og = listRecipes({ category: "og" });
    expect(all).toHaveLength(14);
    expect(local).toHaveLength(10);
    expect(og).toHaveLength(5);
    expect(getRecipeMeta("og-ambient")?.width).toBe(1200);
    expect(getRecipeMeta("art-warm-ink")?.requiresApiKey).toBe(true);
  });

  it("flattens a noisy gradient illustration onto an exact 3-color editorial palette", async () => {
    // Build a 120x120 image with slightly uneven warm-beige gradient bg + dark circle
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ded4c5"/>
          <stop offset="100%" stop-color="#eee7db"/>
        </linearGradient>
      </defs>
      <rect width="120" height="120" fill="url(#g)"/>
      <circle cx="60" cy="60" r="28" fill="#fdfaf5" stroke="#22201d" stroke-width="6"/>
    </svg>`;
    const raw = await sharp(Buffer.from(svg)).png().toBuffer();
    const flattened = await flattenToPalette(raw, {
      palette: ["#e6ddd1", "#faf7f1", "#181715"],
    });

    const { data, info } = await sharp(flattened)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    // Top-left (2,2) and bottom-right (117,117) must both snap to exact #e6ddd1 (230,221,209)
    const tl = (2 * info.width + 2) * 4;
    const br = (117 * info.width + 117) * 4;
    expect([data[tl], data[tl + 1], data[tl + 2]]).toEqual([230, 221, 209]);
    expect([data[br], data[br + 1], data[br + 2]]).toEqual([230, 221, 209]);

    // Center (60,60) must snap to exact warm off-white #faf7f1 (250,247,241)
    const center = (60 * info.width + 60) * 4;
    expect([data[center], data[center + 1], data[center + 2]]).toEqual([250, 247, 241]);
  });

  it("composites a deterministic vector title overlay onto an artwork buffer", async () => {
    const base = await sharp({
      create: {
        width: 800,
        height: 450,
        channels: 4,
        background: { r: 22, g: 24, b: 36, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const overlaid = await applySafeZoneOverlay(base, {
      title: "Edge Asset Pipeline",
      subtitle: "Zero AI text distortion",
      tag: "ARCHITECTURE",
    });
    const meta = await sharp(overlaid).metadata();
    expect(meta.width).toBe(800);
    expect(meta.height).toBe(450);
  });
});

describe("CLI recipes & make integration (zero-key local)", () => {
  it("lists recipes, inspects info, and rejects unknown recipes with exit code 2", async () => {
    const dir = await makeTempDir();
    const listRes = await runBin(["recipes", "--local"], dir);
    expect(listRes.code).toBe(0);
    expect(JSON.parse(listRes.stdout).data.count).toBe(10);

    const infoRes = await runBin(["recipes", "info", "og-editorial"], dir);
    expect(infoRes.code).toBe(0);
    expect(JSON.parse(infoRes.stdout).data.id).toBe("og-editorial");

    const badRes = await runBin(["make", "does-not-exist", "-o", "x.webp"], dir);
    expect(badRes.code).toBe(2);
    expect(JSON.parse(badRes.stdout).error.code).toBe("UNKNOWN_RECIPE");

    const missingKey = await runBin(
      ["make", "art-warm-ink", "--prompt", "bridge", "-o", "art.webp"],
      dir,
    );
    expect(missingKey.code).toBe(3);
  });

  it("renders OG, terminal, bento, banner, changelog, quote, browser mockup, and compare recipes cleanly", async () => {
    const dir = await makeTempDir();

    // Sample raw screenshot & before/after images
    const screenPath = path.join(dir, "screen.png");
    await sharp({
      create: {
        width: 1200,
        height: 800,
        channels: 4,
        background: { r: 18, g: 20, b: 30, alpha: 1 },
      },
    })
      .png()
      .toFile(screenPath);

    const checks: Array<{ args: string[]; w: number; h: number }> = [
      {
        args: ["make", "og-ambient", "--brand", "Acme", "--title", "Ship faster", "-o", "og1.webp"],
        w: 1200,
        h: 630,
      },
      {
        args: [
          "make",
          "og-editorial",
          "--brand",
          "Notes",
          "--title",
          "Calm software",
          "-o",
          "og2.webp",
        ],
        w: 1200,
        h: 630,
      },
      {
        args: [
          "make",
          "og-terminal",
          "--title",
          "One command",
          "--cmd",
          "imgcli recipes",
          "-o",
          "og3.webp",
        ],
        w: 1200,
        h: 630,
      },
      {
        args: [
          "make",
          "og-bento",
          "--title",
          "Metrics",
          "--stats",
          "180ms|Fast,0|Keys,14|Recipes,MIT|Open",
          "-o",
          "og4.webp",
        ],
        w: 1200,
        h: 630,
      },
      {
        args: ["make", "og-minimal", "--theme", "light", "--title", "Clean grid", "-o", "og5.webp"],
        w: 1200,
        h: 630,
      },
      {
        args: [
          "make",
          "shot-browser",
          "--input",
          screenPath,
          "--url",
          "acme.dev",
          "--bg",
          "aurora",
          "-o",
          "shot.webp",
        ],
        w: 1600,
        h: 1000,
      },
      {
        args: [
          "make",
          "shot-compare",
          "--before",
          screenPath,
          "--after",
          screenPath,
          "--title",
          "Diff",
          "-o",
          "cmp.webp",
        ],
        w: 1600,
        h: 1000,
      },
      {
        args: [
          "make",
          "banner-repo",
          "--brand",
          "acme/cli",
          "--title",
          "Visual Engine",
          "-o",
          "banner.webp",
        ],
        w: 1280,
        h: 640,
      },
      {
        args: [
          "make",
          "card-changelog",
          "--release",
          "v1.2.0",
          "--title",
          "New Recipes",
          "--bullets",
          "Fast|Clean",
          "-o",
          "rel.webp",
        ],
        w: 1200,
        h: 675,
      },
      {
        args: [
          "make",
          "card-quote",
          "--quote",
          "Best CLI image tool.",
          "--author",
          "Sam",
          "-o",
          "quote.webp",
        ],
        w: 1200,
        h: 675,
      },
    ];

    for (const check of checks) {
      const res = await runBin(check.args, dir);
      expect(res.code).toBe(0);
      const json = JSON.parse(res.stdout);
      expect(json.ok).toBe(true);
      expect(json.data.width).toBe(check.w);
      expect(json.data.height).toBe(check.h);
      expect(json.data.blurDataURL).toMatch(/^data:image\/webp;base64,/);
    }
  });
});
