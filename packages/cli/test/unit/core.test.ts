import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { upsertAttribution } from "../../src/core/attributions.js";
import {
  normalizeBaseUrl,
  parseDotEnv,
  resolveRuntimeConfig,
  setConfigKey,
} from "../../src/core/config.js";
import {
  authError,
  EXIT_AUTH,
  EXIT_OK,
  EXIT_RUNTIME,
  EXIT_VALIDATION,
  runtimeError,
  validationError,
} from "../../src/core/errors.js";
import { downloadImageSafely } from "../../src/core/http.js";
import { parseAspectRatio } from "../../src/core/media.js";
import { isJsonMode } from "../../src/core/output.js";
import { parsePrefixedStockId } from "../../src/engines/stock/index.js";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), "imgcli-core-test-")));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
  delete process.env.IMGCLI_OUTPUT;
  delete process.env.IMGCLI_CONFIG_DIR;
  delete process.env.OPENAI_API_KEY;
});

describe("core errors & output mode", () => {
  it("uses canonical exit codes 0/1/2/3", () => {
    expect(EXIT_OK).toBe(0);
    expect(runtimeError("boom").exitCode).toBe(EXIT_RUNTIME);
    expect(validationError("bad arg").exitCode).toBe(EXIT_VALIDATION);
    expect(authError("no key").exitCode).toBe(EXIT_AUTH);
  });

  it("respects --json, --human, and IMGCLI_OUTPUT precedence", () => {
    process.env.IMGCLI_OUTPUT = "human";
    expect(isJsonMode({ json: true })).toBe(true);
    expect(isJsonMode({ human: true })).toBe(false);
    expect(isJsonMode({})).toBe(false);

    process.env.IMGCLI_OUTPUT = "json";
    expect(isJsonMode({})).toBe(true);
    expect(isJsonMode({ human: true })).toBe(false);
  });
});

describe("core config, env parsing, and path resolution", () => {
  it("normalizes base URLs without duplicating /v1", () => {
    expect(normalizeBaseUrl("https://proxy.example.com/", "/v1")).toBe(
      "https://proxy.example.com/v1",
    );
    expect(normalizeBaseUrl("https://proxy.example.com/v1/", "/v1")).toBe(
      "https://proxy.example.com/v1",
    );
  });

  it("parses .env files with quotes, exports, and inline comments", () => {
    const parsed = parseDotEnv(`
      # comment
      export OPENAI_API_KEY="sk-quoted-123"
      PEXELS_API_KEY='pexels-single'
      UNSPLASH_ACCESS_KEY=plain-key # inline note
    `);
    expect(parsed.OPENAI_API_KEY).toBe("sk-quoted-123");
    expect(parsed.PEXELS_API_KEY).toBe("pexels-single");
    expect(parsed.UNSPLASH_ACCESS_KEY).toBe("plain-key");
  });

  it("rejects forbidden top-level and nested secret keys in imgcli.json with exit code 2", async () => {
    const dir = await makeTempDir();
    process.env.IMGCLI_CONFIG_DIR = path.join(dir, ".cfg");
    await writeFile(
      path.join(dir, "imgcli.json"),
      JSON.stringify({ style: "editorial-minimal", providers: { openai: { apiKey: "sk-leak" } } }),
    );
    await expect(resolveRuntimeConfig(dir)).rejects.toMatchObject({
      code: "SECRET_IN_PROJECT_CONFIG",
      exitCode: EXIT_VALIDATION,
    });
  });

  it("normalizes proxy base URLs with provider suffixes and rejects invalid setConfigKey with exit code 2", async () => {
    const dir = await makeTempDir();
    process.env.IMGCLI_CONFIG_DIR = path.join(dir, ".cfg");
    await writeFile(
      path.join(dir, ".env"),
      [
        "OPENAI_BASE_URL=https://proxy.example.com",
        "OPENROUTER_BASE_URL=https://or.example.com",
        "GEMINI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/",
      ].join("\n"),
    );
    const rc = await resolveRuntimeConfig(dir);
    expect(rc.getBaseUrl("openai")).toBe("https://proxy.example.com/v1");
    expect(rc.getBaseUrl("openrouter")).toBe("https://or.example.com/api/v1");
    expect(rc.getBaseUrl("gemini")).toBe("https://generativelanguage.googleapis.com");

    expect(() => setConfigKey({}, "openai.baseUrl", "not-a-url")).toThrowError();
    try {
      setConfigKey({}, "openai.baseUrl", "not-a-url");
    } catch (err) {
      expect((err as { exitCode: number }).exitCode).toBe(EXIT_VALIDATION);
    }

    expect(parseAspectRatio("16:10").providerAspectRatio).toBe("3:2");
    await expect(
      downloadImageSafely("http://169.254.169.254/latest/meta-data/"),
    ).rejects.toMatchObject({ code: "BLOCKED_HOST" });
  });

  it("resolves bare filenames into imgcli.json outDir and paths with / relative to cwd", async () => {
    const dir = await makeTempDir();
    const subDir = path.join(dir, "apps", "site");
    process.env.IMGCLI_CONFIG_DIR = path.join(dir, ".cfg");
    await writeFile(
      path.join(dir, "imgcli.json"),
      JSON.stringify({ outDir: "public/images", format: "webp", maxKb: 180 }),
    );
    // Create nested cwd dir via fs
    const { mkdir } = await import("node:fs/promises");
    await mkdir(subDir, { recursive: true });

    const rc = await resolveRuntimeConfig(subDir);
    expect(rc.resolveOutputPath("hero.webp", "fallback.webp")).toBe(
      path.join(dir, "public/images/hero.webp"),
    );
    expect(rc.resolveOutputPath("./local/card.webp", "fallback.webp")).toBe(
      path.join(subDir, "local/card.webp"),
    );
  });

  it("applies env > .env.local > .env > user config precedence", async () => {
    const dir = await makeTempDir();
    const cfgDir = path.join(dir, ".cfg");
    process.env.IMGCLI_CONFIG_DIR = cfgDir;
    await writeFile(path.join(dir, ".env"), "OPENAI_API_KEY=from-dotenv\n");
    await writeFile(path.join(dir, ".env.local"), "OPENAI_API_KEY=from-dotenv-local\n");

    const rc1 = await resolveRuntimeConfig(dir);
    expect(rc1.getApiKey("openai")).toBe("from-dotenv-local");

    process.env.OPENAI_API_KEY = "from-process-env";
    const rc2 = await resolveRuntimeConfig(dir);
    expect(rc2.getApiKey("openai")).toBe("from-process-env");
  });
});

describe("ATTRIBUTIONS.md idempotent upsert", () => {
  it("upserts by normalized output path and preserves content outside markers", async () => {
    const dir = await makeTempDir();
    const attrFile = path.join(dir, "ATTRIBUTIONS.md");
    await writeFile(
      attrFile,
      "# Custom Header\n\nHand-written note before.\n\n<!-- imgcli:attributions:start -->\nold\n<!-- imgcli:attributions:end -->\n\nFooter stays.\n",
    );

    const imgPath = path.join(dir, "public/images/hero.webp");
    await upsertAttribution(
      {
        assetPath: imgPath,
        source: "Openverse (StockSnap)",
        title: "Desk | Minimal",
        author: "Alice",
        license: "CC BY 4.0",
        sourceUrl: "https://example.com/1",
      },
      { attributionsFile: attrFile, cwd: dir },
    );

    // Second upsert with untrusted javascript: URL must strip unsafe protocol
    await upsertAttribution(
      {
        assetPath: imgPath,
        source: "Pexels",
        title: "Updated Desk",
        author: "Bob",
        authorUrl: "javascript:alert(1)",
        license: "Pexels License",
        sourceUrl: "https://pexels.com/photo/2",
      },
      { attributionsFile: attrFile, cwd: dir },
    );

    const content = await readFile(attrFile, "utf8");
    expect(content).toContain("Hand-written note before.");
    expect(content).toContain("Footer stays.");
    expect(content).toContain("Bob");
    expect(content).not.toContain("javascript:");
    expect(content).not.toContain("Alice");
    const rowMatches = content.match(/`public\/images\/hero\.webp`/g) ?? [];
    expect(rowMatches).toHaveLength(1);
  });
});

describe("stock prefixed ID parsing", () => {
  it("requires explicit provider prefix and never guesses bare numbers/words", () => {
    expect(parsePrefixedStockId("openverse:abc-123")).toEqual({
      provider: "openverse",
      rawId: "abc-123",
    });
    expect(parsePrefixedStockId("pexels:987654")).toEqual({
      provider: "pexels",
      rawId: "987654",
    });
    expect(parsePrefixedStockId("unsplash:xyz_99")).toEqual({
      provider: "unsplash",
      rawId: "xyz_99",
    });
    expect(parsePrefixedStockId("987654")).toBeUndefined();
    expect(parsePrefixedStockId("minimal workspace")).toBeUndefined();
  });
});
