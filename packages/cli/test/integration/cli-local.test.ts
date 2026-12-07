import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const cliEntry = path.resolve(here, "../../dist/cli.js");

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), "imgcli-cli-local-")));
  tempDirs.push(dir);
  return dir;
}

async function runBin(
  args: string[],
  cwd: string,
  envExtra: Record<string, string> = {},
): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [cliEntry, ...args], {
      cwd,
      env: {
        ...process.env,
        IMGCLI_CONFIG_DIR: path.join(cwd, ".test-config"),
        HOME: cwd,
        OPENAI_API_KEY: "",
        GEMINI_API_KEY: "",
        GOOGLE_API_KEY: "",
        OPENROUTER_API_KEY: "",
        PEXELS_API_KEY: "",
        UNSPLASH_ACCESS_KEY: "",
        ...envExtra,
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

describe("CLI local commands integration", () => {
  it("returns exit code 2 and JSON error envelope on invalid arguments", async () => {
    const dir = await makeTempDir();
    const res = await runBin(["gen"], dir);
    expect(res.code).toBe(2);
    const json = JSON.parse(res.stdout);
    expect(json.ok).toBe(false);
    expect(json.error.code).toBe("INVALID_ARGUMENT");
  });

  it("initializes imgcli.json cleanly and guards overwrite without --force", async () => {
    const dir = await makeTempDir();
    const first = await runBin(
      [
        "init",
        "--style",
        "editorial-minimal",
        "--palette",
        "#09090b,#7c3aed",
        "--out-dir",
        "public/images",
        "--max-kb",
        "180",
      ],
      dir,
    );
    expect(first.code).toBe(0);
    const parsed = JSON.parse(first.stdout);
    expect(parsed.ok).toBe(true);
    expect(parsed.data.config.$schema).toBe("https://imgcli.com/schema/imgcli.json");
    expect(parsed.data.config.palette).toEqual(["#09090b", "#7c3aed"]);

    const second = await runBin(["init"], dir);
    expect(second.code).toBe(2);

    const forced = await runBin(["init", "--force", "--style", "3d-clay"], dir);
    expect(forced.code).toBe(0);
    expect(JSON.parse(forced.stdout).data.config.style).toBe("3d-clay");
  });

  it("runs prep single-file crop, --max-kb, in-place overwrite, SVG rasterization, and batch skip", async () => {
    const dir = await makeTempDir();
    const rawDir = path.join(dir, "raw");
    await mkdir(rawDir, { recursive: true });

    // Create a colorful high-detail 800x800 PNG so max-kb test is meaningful
    const rawBuf = Buffer.alloc(800 * 800 * 4);
    for (let i = 0; i < 800 * 800; i += 1) {
      rawBuf[i * 4] = (i * 17) % 256;
      rawBuf[i * 4 + 1] = (i * 31) % 256;
      rawBuf[i * 4 + 2] = (i * 53) % 256;
      rawBuf[i * 4 + 3] = 255;
    }
    const photoPath = path.join(rawDir, "photo.png");
    await sharp(rawBuf, { raw: { width: 800, height: 800, channels: 4 } })
      .png()
      .toFile(photoPath);

    const svgPath = path.join(rawDir, "mark.svg");
    await writeFile(
      svgPath,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" rx="4" fill="#7c3aed"/></svg>',
    );
    await writeFile(path.join(rawDir, "keep.ico"), Buffer.from([0, 0, 1, 0, 0, 0]));

    // 1. Aspect 16:9 + resize + blurDataURL
    const outHero = path.join(dir, "public/hero.webp");
    const prepRes = await runBin(
      ["prep", photoPath, "-o", outHero, "--aspect", "16:9", "--width", "640", "--max-kb", "80"],
      dir,
    );
    expect(prepRes.code).toBe(0);
    const heroJson = JSON.parse(prepRes.stdout);
    expect(heroJson.data.width).toBe(640);
    expect(heroJson.data.height).toBe(360);
    expect(heroJson.data.blurDataURL).toMatch(/^data:image\/webp;base64,/);
    expect(Buffer.byteLength(heroJson.data.blurDataURL)).toBeLessThan(1024);

    // 2. Unreachable tiny max-kb writes file and marks budgetMet=false with warning
    const tightRes = await runBin(
      ["prep", photoPath, "-o", path.join(dir, "tight.png"), "--max-kb", "1"],
      dir,
    );
    expect(tightRes.code).toBe(0);
    const tightJson = JSON.parse(tightRes.stdout);
    expect(tightJson.data.budgetMet).toBe(false);
    expect(tightJson.warnings.some((w: string) => w.includes("MAX_KB_UNREACHABLE"))).toBe(true);

    // 3. In-place atomic overwrite
    const inPlace = await runBin(["prep", outHero, "-o", outHero, "--width", "320"], dir);
    expect(inPlace.code).toBe(0);
    expect(JSON.parse(inPlace.stdout).data.width).toBe(320);

    // 4. SVG input rasterizes crisply; .svg output is rejected with exit 2
    const svgOut = await runBin(
      ["prep", svgPath, "-o", path.join(dir, "mark.png"), "--width", "256"],
      dir,
    );
    expect(svgOut.code).toBe(0);
    expect(JSON.parse(svgOut.stdout).data.width).toBe(256);

    const svgReject = await runBin(["prep", svgPath, "-o", path.join(dir, "bad.svg")], dir);
    expect(svgReject.code).toBe(2);

    // 5. --strip-bg on noisy photo -> exit 2 (STRIP_BG_NON_SOLID); --strip-bg with .jpg -> exit 2
    const nonSolid = await runBin(
      ["prep", photoPath, "-o", path.join(dir, "cut.webp"), "--strip-bg"],
      dir,
    );
    expect(nonSolid.code).toBe(2);
    expect(JSON.parse(nonSolid.stdout).error.code).toBe("STRIP_BG_NON_SOLID");

    const jpegConflict = await runBin(
      ["prep", photoPath, "-o", path.join(dir, "cut.jpg"), "--strip-bg"],
      dir,
    );
    expect(jpegConflict.code).toBe(2);
    expect(JSON.parse(jpegConflict.stdout).error.code).toBe("INCOMPATIBLE_FORMAT");

    // 6. Batch --out-dir skips .svg and .ico cleanly
    const batchRes = await runBin(
      ["prep", rawDir, "--out-dir", path.join(dir, "batch-out"), "--format", "webp", "--no-blur"],
      dir,
    );
    expect(batchRes.code).toBe(0);
    const batchJson = JSON.parse(batchRes.stdout);
    expect(batchJson.data.count).toBe(1);
    expect(batchJson.data.skipped).toHaveLength(2);
    expect(batchJson.data.files[0].blurDataURL).toBeUndefined();
  });

  it("generates all 7 favicon files into custom -o directory without parent flag collision", async () => {
    const dir = await makeTempDir();
    const logoPath = path.join(dir, "logo.svg");
    await writeFile(
      logoPath,
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#7c3aed"/></svg>',
    );
    const customOut = path.join(dir, "custom-icons");

    const res = await runBin(
      ["prep", "favicon", logoPath, "-o", customOut, "--bg", "#09090b"],
      dir,
    );
    expect(res.code).toBe(0);
    const json = JSON.parse(res.stdout);
    expect(json.data.outDir).toBe(customOut);
    expect(json.data.files).toHaveLength(7);

    const icoBytes = await readFile(path.join(customOut, "favicon.ico"));
    expect(icoBytes.readUInt16LE(0)).toBe(0);
    expect(icoBytes.readUInt16LE(2)).toBe(1);
    expect(icoBytes.readUInt16LE(4)).toBe(3);
  });

  it("audits directory and exits 1 on broken static refs while ignoring dynamic templates", async () => {
    const dir = await makeTempDir();
    const pubDir = path.join(dir, "public");
    const srcDir = path.join(dir, "src");
    await mkdir(path.join(pubDir, "images"), { recursive: true });
    await mkdir(srcDir, { recursive: true });

    await sharp({
      create: {
        width: 100,
        height: 100,
        channels: 4,
        background: { r: 20, g: 20, b: 30, alpha: 1 },
      },
    })
      .webp()
      .toFile(path.join(pubDir, "images/valid.webp"));

    // Clean check first (includes logo.png to verify no OG_ASPECT_MISMATCH false positive)
    await sharp({
      create: {
        width: 128,
        height: 128,
        channels: 4,
        background: { r: 23, g: 25, b: 35, alpha: 1 },
      },
    })
      .png()
      .toFile(path.join(pubDir, "logo.png"));
    await writeFile(
      path.join(srcDir, "page.tsx"),
      [
        'const a = "/images/valid.webp";',
        `const dyn = \`/images/$` + `{slug}.webp\`;`,
        'const ext = "https://imgcli.com/og.png";',
      ].join(" "),
    );
    const okRes = await runBin(["prep", "audit", pubDir, "--check-refs", srcDir], dir);
    expect(okRes.code).toBe(0);
    const okJson = JSON.parse(okRes.stdout);
    expect(okJson.data.errors).toBe(0);
    expect(okJson.data.warnings).toBe(0);

    // Verify `prep audit --max-kb 1` is NOT swallowed by parent `prep`
    const bigRaw = Buffer.alloc(200 * 200 * 4);
    for (let i = 0; i < bigRaw.length; i += 4) {
      bigRaw[i] = (i * 13) % 256;
      bigRaw[i + 1] = (i * 29) % 256;
      bigRaw[i + 2] = (i * 47) % 256;
      bigRaw[i + 3] = 255;
    }
    await sharp(bigRaw, { raw: { width: 200, height: 200, channels: 4 } })
      .png()
      .toFile(path.join(pubDir, "heavy.png"));
    const tightAudit = await runBin(["prep", "audit", pubDir, "--max-kb", "1"], dir);
    expect(tightAudit.code).toBe(0);
    expect(
      JSON.parse(tightAudit.stdout).data.issues.some(
        (i: { code: string; file: string }) =>
          i.code === "OVERSIZED_IMAGE" && i.file === "heavy.png",
      ),
    ).toBe(true);

    // Introduce broken static ref, CSS url ref, empty file, and 0-entry ICO -> must exit 1
    await writeFile(path.join(pubDir, "empty.png"), "");
    await writeFile(path.join(pubDir, "bad.ico"), Buffer.from([0, 0, 1, 0, 0, 0]));
    await writeFile(
      path.join(srcDir, "broken.tsx"),
      'export const img = "/images/does-not-exist.webp";',
    );
    await writeFile(
      path.join(srcDir, "styles.css"),
      ".hero { background: url(/images/missing-bg.webp); }",
    );
    const failRes = await runBin(["prep", "audit", pubDir, "--check-refs", srcDir], dir);
    expect(failRes.code).toBe(1);
    const failJson = JSON.parse(failRes.stdout);
    expect(failJson.ok).toBe(false);
    expect(failJson.data.errors).toBe(4);
    const codes = failJson.data.issues.map((i: { code: string }) => i.code);
    expect(codes).toContain("BROKEN_IMAGE_REF");
    expect(codes).toContain("EMPTY_FILE");
    expect(codes).toContain("CORRUPT_ICO");
  });

  it("does not swallow positional args after --strip-bg/--trim and handles bare subcommand groups cleanly", async () => {
    const dir = await makeTempDir();
    const stickerPath = path.join(dir, "sticker.png");
    await sharp(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="#ffffff"/><circle cx="64" cy="64" r="36" fill="#7c3aed"/></svg>',
      ),
    )
      .png()
      .toFile(stickerPath);

    // Passing --strip-bg and --trim BEFORE <input> must NOT consume stickerPath
    const res = await runBin(
      ["prep", "--strip-bg", stickerPath, "-o", path.join(dir, "cut.webp"), "--trim"],
      dir,
    );
    expect(res.code).toBe(0);
    expect(JSON.parse(res.stdout).ok).toBe(true);

    // Bare group command with --json prints help and exits 0 (no "(outputHelp)" error)
    const bareGroup = await runBin(["stock", "--json"], dir);
    expect(bareGroup.code).toBe(0);
    expect(bareGroup.stdout).not.toContain("(outputHelp)");

    // Invalid option value keeps clean command name "prep" (not "prep 0")
    const badWidth = await runBin(
      ["prep", "--width", "0", stickerPath, "-o", path.join(dir, "bad.webp"), "--json"],
      dir,
    );
    expect(badWidth.code).toBe(2);
    expect(JSON.parse(badWidth.stdout).command).toBe("prep");

    // EXIF orientation 6 (90° rotated JPEG: 200x100 raw -> 100x200 after auto-rotate)
    const exifPath = path.join(dir, "rotated.jpg");
    await sharp({
      create: { width: 200, height: 100, channels: 3, background: { r: 40, g: 80, b: 140 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toFile(exifPath);
    const rotRes = await runBin(["prep", exifPath, "-o", path.join(dir, "fixed.webp")], dir);
    expect(rotRes.code).toBe(0);
    const rotJson = JSON.parse(rotRes.stdout);
    expect(rotJson.data.width).toBe(100);
    expect(rotJson.data.height).toBe(200);
  });

  it("manages redacted config and supports skill path/show/install", async () => {
    const dir = await makeTempDir();
    const setRes = await runBin(["config", "set", "openai.apiKey", "sk-secret-value-9999"], dir);
    expect(setRes.code).toBe(0);
    expect(setRes.stdout).not.toContain("sk-secret-value-9999");

    const getRes = await runBin(["config", "get", "openai.apiKey"], dir);
    expect(getRes.code).toBe(0);
    expect(getRes.stdout).not.toContain("sk-secret-value-9999");
    expect(JSON.parse(getRes.stdout).data.value).toBe("sk-s...9999");

    const doctorHuman = await runBin(["config", "doctor", "--human"], dir);
    expect(doctorHuman.code).toBe(0);
    expect(doctorHuman.stdout).toContain("sharp: ok");
    expect(doctorHuman.stdout).not.toContain("sk-secret-value-9999");

    const showRes = await runBin(["skill", "show"], dir);
    expect(showRes.code).toBe(0);
    expect(JSON.parse(showRes.stdout).data.content).toContain("name: imgcli");

    const installRes = await runBin(
      ["skill", "install", "--target", "all", "--scope", "project"],
      dir,
    );
    expect(installRes.code).toBe(0);
    const installed = JSON.parse(installRes.stdout).data.installed;
    expect(installed).toHaveLength(4);
    for (const entry of installed) {
      const text = await readFile(entry.path, "utf8");
      expect(text).toContain("name: imgcli");
    }
  });
});
