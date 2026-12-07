import { execFile } from "node:child_process";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const here = path.dirname(fileURLToPath(import.meta.url));
const cliEntry = path.resolve(here, "../../dist/cli.js");

interface RecordedRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: string;
}

let server: http.Server;
let baseUrl = "";
let recordedRequests: RecordedRequest[] = [];
let samplePhotoPng: Buffer;
let sampleWhiteStickerPng: Buffer;
let openRouterMode: "images" | "fallback-chat" | "402" | "401" = "images";
let geminiMode: "ok" | "safety" = "ok";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await realpath(await mkdtemp(path.join(os.tmpdir(), "imgcli-cli-net-")));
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
        OPENVERSE_BASE_URL: `${baseUrl}/openverse/v1`,
        PEXELS_BASE_URL: `${baseUrl}/pexels/v1`,
        UNSPLASH_BASE_URL: `${baseUrl}/unsplash`,
        OPENAI_BASE_URL: `${baseUrl}/openai/v1`,
        GEMINI_BASE_URL: `${baseUrl}/gemini`,
        OPENROUTER_BASE_URL: `${baseUrl}/openrouter/api/v1`,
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

beforeAll(async () => {
  samplePhotoPng = await sharp({
    create: {
      width: 1200,
      height: 800,
      channels: 4,
      background: { r: 30, g: 45, b: 90, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  sampleWhiteStickerPng = await sharp(
    Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#ffffff"/><circle cx="128" cy="128" r="64" fill="#7c3aed"/></svg>',
    ),
  )
    .png()
    .toBuffer();

  server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const reqUrl = req.url ?? "/";
      recordedRequests.push({
        method: req.method ?? "GET",
        url: reqUrl,
        headers: req.headers,
        body,
      });

      // --- Static mock media payloads ---
      if (reqUrl === "/media/dead-404.png") {
        res.writeHead(404);
        res.end("not found");
        return;
      }
      if (reqUrl === "/media/ssrf-redirect.png") {
        res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" });
        res.end();
        return;
      }
      if (reqUrl === "/media/good.png") {
        res.writeHead(200, { "content-type": "image/png" });
        res.end(samplePhotoPng);
        return;
      }

      // --- Openverse mock ---
      if (reqUrl.startsWith("/openverse/v1/images/")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            results: [
              {
                id: "ov-ssrf-0",
                title: "Malicious Redirect",
                url: `${baseUrl}/media/ssrf-redirect.png`,
                thumbnail: `${baseUrl}/media/good.png`,
                width: 1920,
                height: 1080,
                creator: "Attacker",
                license: "cc0",
                source: "stocksnap",
              },
              {
                id: "ov-dead-1",
                title: "Dead Candidate",
                url: `${baseUrl}/media/dead-404.png`,
                thumbnail: `${baseUrl}/media/good.png`,
                width: 1920,
                height: 1080,
                creator: "Ghost",
                license: "cc0",
                source: "stocksnap",
              },
              {
                id: "../../../../ov-live-2",
                title: "Live Workspace Photo",
                url: `${baseUrl}/media/good.png`,
                thumbnail: `${baseUrl}/media/good.png`,
                width: 1600,
                height: 1000,
                creator: "Jane Open",
                creator_url: "https://example.org/jane",
                foreign_landing_url: "https://example.org/photo/2",
                license: "by-sa",
                license_version: "4.0",
                license_url: "https://creativecommons.org/licenses/by-sa/4.0/",
                source: "wordpress",
                tags: [{ name: "workspace" }],
              },
            ],
          }),
        );
        return;
      }

      // --- Pexels mock ---
      if (reqUrl.startsWith("/pexels/v1/search")) {
        if (req.headers.authorization !== "pexels-test-key") {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid Pexels key header" }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            photos: [
              {
                id: 4242,
                width: 1800,
                height: 1200,
                url: "https://www.pexels.com/photo/4242/",
                photographer: "Alex Pexels",
                photographer_url: "https://www.pexels.com/@alex",
                alt: "Modern Studio Desk",
                src: {
                  original: `${baseUrl}/media/good.png`,
                  large2x: `${baseUrl}/media/good.png`,
                  medium: `${baseUrl}/media/good.png`,
                },
              },
            ],
          }),
        );
        return;
      }

      // --- Unsplash mock ---
      if (reqUrl.startsWith("/unsplash/search/photos")) {
        if (req.headers.authorization !== "Client-ID unsplash-test-key") {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ errors: ["Invalid Client-ID"] }));
          return;
        }
        res.writeHead(200, {
          "content-type": "application/json",
          "x-ratelimit-remaining": "3",
        });
        res.end(
          JSON.stringify({
            results: [
              {
                id: "uns-77",
                width: 1600,
                height: 1600,
                alt_description: "Square Ceramic Mug",
                urls: {
                  regular: `${baseUrl}/media/good.png`,
                  small: `${baseUrl}/media/good.png`,
                },
                links: {
                  html: "https://unsplash.com/photos/uns-77",
                  download_location: `${baseUrl}/unsplash/photos/uns-77/download?ixid=mock-ixid-123`,
                },
                user: {
                  name: "Sam Unsplash",
                  links: { html: "https://unsplash.com/@sam" },
                },
              },
            ],
          }),
        );
        return;
      }

      if (reqUrl.startsWith("/unsplash/photos/uns-77/download")) {
        if (req.headers.authorization !== "Client-ID unsplash-test-key") {
          res.writeHead(401);
          res.end("missing auth");
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ url: `${baseUrl}/media/good.png` }));
        return;
      }

      // --- OpenAI mock ---
      if (reqUrl === "/openai/v1/images/generations" || reqUrl === "/openai/v1/images/edits") {
        if (req.headers.authorization !== "Bearer openai-test-key") {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "bad key" } }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            data: [{ b64_json: samplePhotoPng.toString("base64") }],
          }),
        );
        return;
      }

      // --- Gemini mock ---
      if (reqUrl.startsWith("/gemini/v1beta/models/") && reqUrl.endsWith(":generateContent")) {
        if (req.headers["x-goog-api-key"] !== "gemini-test-key") {
          res.writeHead(403, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "bad gemini key" } }));
          return;
        }
        if (geminiMode === "safety") {
          res.writeHead(200, { "content-type": "application/json" });
          res.end(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            candidates: [
              {
                finishReason: "STOP",
                content: {
                  parts: [
                    {
                      inlineData: {
                        mimeType: "image/png",
                        data: sampleWhiteStickerPng.toString("base64"),
                      },
                    },
                  ],
                },
              },
            ],
          }),
        );
        return;
      }

      // --- OpenRouter mock ---
      if (reqUrl === "/openrouter/api/v1/images") {
        if (openRouterMode === "401") {
          res.writeHead(401, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Unauthorized" } }));
          return;
        }
        if (openRouterMode === "402") {
          res.writeHead(402, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Insufficient credits" } }));
          return;
        }
        if (openRouterMode === "fallback-chat") {
          res.writeHead(404, { "content-type": "application/json" });
          res.end(JSON.stringify({ error: { message: "Endpoint not supported" } }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ b64_json: samplePhotoPng.toString("base64") }] }));
        return;
      }

      if (reqUrl === "/openrouter/api/v1/chat/completions") {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  images: [
                    {
                      image_url: {
                        url: `data:image/png;base64,${samplePhotoPng.toString("base64")}`,
                      },
                    },
                  ],
                },
              },
            ],
          }),
        );
        return;
      }

      res.writeHead(404);
      res.end("mock route not found");
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterEach(async () => {
  recordedRequests = [];
  openRouterMode = "images";
  geminiMode = "ok";
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await rm(dir, { recursive: true, force: true });
    }
  }
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
});

describe("stock providers integration (mock HTTP)", () => {
  it("fails over from dead Openverse candidate #1 to #2, checks params, and upserts ATTRIBUTIONS.md idempotently", async () => {
    const dir = await makeTempDir();
    const outFile = path.join(dir, "public/hero.webp");

    const res1 = await runBin(
      ["stock", "get", "workspace", "-o", outFile, "--aspect", "16:9", "--max-kb", "120"],
      dir,
    );
    expect(res1.code).toBe(0);
    const json1 = JSON.parse(res1.stdout);
    expect(json1.ok).toBe(true);
    expect(json1.data.id).toBe("openverse:../../../../ov-live-2");
    expect(json1.warnings.some((w: string) => w.includes("ShareAlike"))).toBe(true);
    expect(json1.warnings.some((w: string) => w.includes("Skipped 2 unavailable"))).toBe(true);

    // Verify omitting -o sanitizes malicious rawId (no path traversal outside cwd)
    const noOutRes = await runBin(["stock", "get", "workspace"], dir);
    expect(noOutRes.code).toBe(0);
    const noOutPath = JSON.parse(noOutRes.stdout).data.path as string;
    expect(noOutPath.startsWith(`${dir}${path.sep}`)).toBe(true);
    expect(noOutPath).not.toContain("..");

    const searchReq = recordedRequests.find((r) => r.url.startsWith("/openverse/v1/images/"));
    expect(searchReq?.headers["user-agent"]).toMatch(/^Imgcli\//);
    expect(searchReq?.url).toContain("license_type=commercial%2Cmodification");
    expect(searchReq?.url).toContain("mature=false");
    expect(searchReq?.url).toContain("filter_dead=true");
    expect(searchReq?.url).toContain("category=photograph");

    // Re-running to the same output path keeps exactly 1 attribution row
    const res2 = await runBin(["stock", "get", "workspace", "-o", outFile], dir);
    expect(res2.code).toBe(0);
    const attrText = await readFile(path.join(dir, "ATTRIBUTIONS.md"), "utf8");
    expect(attrText.match(/`public\/hero\.webp`/g)).toHaveLength(1);
  });

  it("uses bare Authorization header for Pexels", async () => {
    const dir = await makeTempDir();
    const res = await runBin(
      ["stock", "get", "studio desk", "-o", path.join(dir, "desk.webp")],
      dir,
      { PEXELS_API_KEY: "pexels-test-key" },
    );
    expect(res.code).toBe(0);
    const json = JSON.parse(res.stdout);
    expect(json.data.provider).toBe("pexels");
    expect(json.data.id).toBe("pexels:4242");
  });

  it("uses Client-ID, maps square->squarish, triggers download_location with auth, and attaches UTM for Unsplash", async () => {
    const dir = await makeTempDir();
    const res = await runBin(
      ["stock", "get", "mug", "--orientation", "square", "-o", path.join(dir, "mug.webp")],
      dir,
      { UNSPLASH_ACCESS_KEY: "unsplash-test-key" },
    );
    expect(res.code).toBe(0);
    const json = JSON.parse(res.stdout);
    expect(json.data.provider).toBe("unsplash");
    expect(json.data.sourceUrl).toContain("utm_source=imgcli");
    expect(json.warnings.some((w: string) => w.includes("3 request(s) remaining"))).toBe(true);

    const searchReq = recordedRequests.find((r) => r.url.startsWith("/unsplash/search/photos"));
    expect(searchReq?.url).toContain("orientation=squarish");
    const dlReq = recordedRequests.find((r) =>
      r.url.startsWith("/unsplash/photos/uns-77/download?ixid=mock-ixid-123"),
    );
    expect(dlReq?.headers.authorization).toBe("Client-ID unsplash-test-key");
  });
});

describe("gen providers integration (mock HTTP)", () => {
  it("exits with code 3 when no AI provider key is configured", async () => {
    const dir = await makeTempDir();
    const res = await runBin(["gen", "Minimalist badge", "-o", "badge.webp"], dir);
    expect(res.code).toBe(3);
    expect(JSON.parse(res.stdout).error.code).toBe("MISSING_AUTH");
  });

  it("supports OpenAI JSON generations (native transparent) and multipart edits with --ref", async () => {
    const dir = await makeTempDir();
    const genRes = await runBin(
      ["gen", "Minimalist badge", "--transparent", "-o", path.join(dir, "badge.webp")],
      dir,
      { OPENAI_API_KEY: "openai-test-key" },
    );
    expect(genRes.code).toBe(0);
    const genReq = recordedRequests.find((r) => r.url === "/openai/v1/images/generations");
    expect(JSON.parse(genReq?.body ?? "{}").background).toBe("transparent");

    const refFile = path.join(dir, "anchor.png");
    await writeFile(refFile, samplePhotoPng);
    const editRes = await runBin(
      ["gen", "Matching icon", "--ref", refFile, "-o", path.join(dir, "edit.webp")],
      dir,
      { OPENAI_API_KEY: "openai-test-key" },
    );
    expect(editRes.code).toBe(0);
    const editReq = recordedRequests.find((r) => r.url === "/openai/v1/images/edits");
    expect(editReq?.headers["content-type"]).toContain("multipart/form-data");
  });

  it("supports Gemini x-goog-api-key, imgcli.json style lock, --transparent fallback, and SAFETY errors", async () => {
    const dir = await makeTempDir();
    await writeFile(
      path.join(dir, "imgcli.json"),
      JSON.stringify({
        style: "flat-vector",
        palette: ["#09090b", "#7c3aed"],
        outDir: "public/images",
        format: "webp",
      }),
    );

    const okRes = await runBin(
      ["gen", "--strip-bg", "Sync badge", "--transparent", "--aspect", "16:10", "-o", "sync.webp"],
      dir,
      {
        GEMINI_API_KEY: "gemini-test-key",
      },
    );
    expect(okRes.code).toBe(0);
    const okJson = JSON.parse(okRes.stdout);
    expect(okJson.data.files[0].path).toBe(path.join(dir, "public/images/sync.webp"));
    expect(okJson.warnings.some((w: string) => w.includes("local --strip-bg"))).toBe(true);
    expect(okJson.data.effectivePrompt).toContain("#09090b, #7c3aed");
    const geminiReq = recordedRequests.find((r) => r.url.endsWith(":generateContent"));
    expect(JSON.parse(geminiReq?.body ?? "{}").generationConfig.imageConfig.aspectRatio).toBe(
      "3:2",
    );

    geminiMode = "safety";
    const safeRes = await runBin(["gen", "Blocked prompt", "-o", "blocked.webp"], dir, {
      GEMINI_API_KEY: "gemini-test-key",
    });
    expect(safeRes.code).toBe(1);
    expect(JSON.parse(safeRes.stdout).error.code).toBe("CONTENT_BLOCKED");
  });

  it("supports OpenRouter /images primary, guarded /chat/completions fallback, and refuses fallback on 402/401", async () => {
    const dir = await makeTempDir();

    // Primary /images works
    const primary = await runBin(["gen", "Icon A", "-o", path.join(dir, "a.webp")], dir, {
      OPENROUTER_API_KEY: "or-test-key",
    });
    expect(primary.code).toBe(0);

    // Fallback to /chat/completions when /images returns 404 (must include image_config.aspect_ratio)
    recordedRequests = [];
    openRouterMode = "fallback-chat";
    const fallback = await runBin(
      ["gen", "Icon B", "--aspect", "16:10", "-o", path.join(dir, "b.webp")],
      dir,
      {
        OPENROUTER_API_KEY: "or-test-key",
      },
    );
    expect(fallback.code).toBe(0);
    const chatReq = recordedRequests.find((r) => r.url === "/openrouter/api/v1/chat/completions");
    expect(chatReq).toBeDefined();
    expect(JSON.parse(chatReq?.body ?? "{}").image_config.aspect_ratio).toBe("3:2");

    // 402 must NOT trigger chat fallback and must exit 1
    recordedRequests = [];
    openRouterMode = "402";
    const noCredits = await runBin(["gen", "Icon C", "-o", path.join(dir, "c.webp")], dir, {
      OPENROUTER_API_KEY: "or-test-key",
    });
    expect(noCredits.code).toBe(1);
    expect(recordedRequests.some((r) => r.url === "/openrouter/api/v1/chat/completions")).toBe(
      false,
    );

    // 401 must NOT trigger chat fallback and must exit 3
    recordedRequests = [];
    openRouterMode = "401";
    const badAuth = await runBin(["gen", "Icon D", "-o", path.join(dir, "d.webp")], dir, {
      OPENROUTER_API_KEY: "or-test-key",
    });
    expect(badAuth.code).toBe(3);
    expect(recordedRequests.some((r) => r.url === "/openrouter/api/v1/chat/completions")).toBe(
      false,
    );
  });
});
