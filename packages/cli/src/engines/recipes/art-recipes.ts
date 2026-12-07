import os from "node:os";
import path from "node:path";
import { authError, validationError } from "../../core/errors.js";
import { loadSharp, parseAspectRatio } from "../../core/media.js";
import { fileExists, writeFileAtomic } from "../../core/paths.js";
import { generateWithGemini } from "../gen/gemini.js";
import { generateWithOpenAI } from "../gen/openai.js";
import { generateWithOpenRouter } from "../gen/openrouter.js";
import { stripSolidBackground } from "../prep/strip-bg.js";
import { flattenToPalette } from "./flatten.js";
import { applySafeZoneOverlay } from "./overlay.js";
import type { MakeRecipeOptions, RecipeMeta } from "./types.js";

export interface ArtRecipeSpec {
  meta: RecipeMeta;
  defaultPalette: string[];
  defaultFlatten: boolean;
  defaultStripBg: boolean;
  referenceSvgs?: Array<{ name: string; svg: string }>;
  buildPrompt(subject: string, palette: string[], hasOverlay: boolean): string;
}

/**
 * 100% original procedural vector style-reference anchors for `art-warm-ink`.
 * Gives multimodal image models an exact visual target for line weight, warm-paper flat
 * silhouette simplicity, and uniform matte background without shipping third-party artwork.
 */
const WARM_INK_REFS: Array<{ name: string; svg: string }> = [
  {
    name: "imgcli-ref-warm-ink-1.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" fill="#e6ddd1"/>
      <path d="M148 310 C142 232 204 182 266 190 C318 196 364 238 358 308 C352 332 162 334 148 310 Z" fill="#faf7f1" stroke="#181715" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M214 252 L256 210 L298 252" fill="none" stroke="#181715" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M256 214 L256 336" fill="none" stroke="#181715" stroke-width="11" stroke-linecap="round"/>
      <path d="M168 356 L344 356" fill="none" stroke="#181715" stroke-width="10" stroke-linecap="round"/>
    </svg>`,
  },
  {
    name: "imgcli-ref-warm-ink-2.png",
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
      <rect width="512" height="512" fill="#e6ddd1"/>
      <rect x="136" y="156" width="144" height="196" rx="14" transform="rotate(-5 208 254)" fill="#faf7f1" stroke="#181715" stroke-width="11" stroke-linejoin="round"/>
      <rect x="234" y="176" width="144" height="196" rx="14" transform="rotate(6 306 274)" fill="#faf7f1" stroke="#181715" stroke-width="11" stroke-linejoin="round"/>
      <circle cx="306" cy="248" r="24" fill="#e6ddd1" stroke="#181715" stroke-width="10"/>
      <path d="M266 312 L344 312" fill="none" stroke="#181715" stroke-width="10" stroke-linecap="round"/>
    </svg>`,
  },
];

async function materializeRefPngs(refs: Array<{ name: string; svg: string }>): Promise<string[]> {
  const sharp = await loadSharp();
  const dir = path.join(os.tmpdir(), "imgcli-recipe-refs");
  const paths: string[] = [];
  for (const ref of refs) {
    const outPath = path.join(dir, ref.name);
    if (!(await fileExists(outPath))) {
      const png = await sharp(Buffer.from(ref.svg)).png({ compressionLevel: 6 }).toBuffer();
      await writeFileAtomic(outPath, png);
    }
    paths.push(outPath);
  }
  return paths;
}

export const ART_RECIPES: ArtRecipeSpec[] = [
  {
    meta: {
      id: "art-warm-ink",
      name: "Warm Paper & Black Ink Editorial",
      category: "art",
      mode: "ai",
      width: 1024,
      height: 1024,
      aspect: "1:1",
      summary:
        "Three-color archival editorial metaphor illustration with built-in reference anchors and deterministic sharp palette flattening.",
      requiresApiKey: true,
      example:
        'imgcli make art-warm-ink --prompt "automated code review catching a fragile bridge" -o review.webp',
      params: [
        {
          flag: "--prompt <text>",
          required: true,
          description: "Concept or visual metaphor to illustrate",
        },
        {
          flag: "--palette <bg,light,ink>",
          description: "3-color hex palette",
          defaultValue: "#e6ddd1,#faf7f1,#181715",
        },
        { flag: "--aspect <W:H>", description: "Target aspect ratio", defaultValue: "1:1" },
        { flag: "--no-flatten", description: "Disable deterministic 3-color pixel flattening" },
        { flag: "--provider <name>", description: "openai | gemini | openrouter" },
      ],
    },
    defaultPalette: ["#e6ddd1", "#faf7f1", "#181715"],
    defaultFlatten: true,
    defaultStripBg: false,
    referenceSvgs: WARM_INK_REFS,
    buildPrompt(subject, palette, hasOverlay) {
      const [bg, light, ink] = [
        palette[0] ?? "#e6ddd1",
        palette[1] ?? "#faf7f1",
        palette[2] ?? "#181715",
      ];
      return [
        `Single standalone 2D editorial concept illustration depicting: ${subject}.`,
        `Visual grammar: express the idea through one centered, compact physical metaphor made of 2 to 4 simple iconic shapes.`,
        `Strict 3-color flat rendering: perfectly uniform matte ${bg} background edge-to-edge, warm flat ${light} cut-paper silhouettes, and crisp uniform-weight ${ink} hand-inked monoline strokes with rounded ends.`,
        `Generous breathing room around the centered subject.${hasOverlay ? " Keep the lower 24% completely empty flat background as a clean title safe zone." : ""}`,
        `Hard exclusions: zero text, zero letters, zero logos, zero watermarks, zero gradients, zero shadows, zero 3D shading, zero photo realism, zero grids or multi-panel collages.`,
      ].join(" ");
    },
  },
  {
    meta: {
      id: "art-isometric-tech",
      name: "Isometric Technical Architecture",
      category: "art",
      mode: "ai",
      width: 1280,
      height: 720,
      aspect: "16:9",
      summary:
        "Crisp isometric SaaS/system diagram illustration with optional deterministic vector title overlay.",
      requiresApiKey: true,
      example:
        'imgcli make art-isometric-tech --prompt "edge worker routing static assets to global nodes" --overlay-title "Global Edge Static Delivery" -o arch.webp',
      params: [
        {
          flag: "--prompt <text>",
          required: true,
          description: "System or product architecture concept",
        },
        {
          flag: "--palette <hex,...>",
          description: "Brand palette hexes",
          defaultValue: "#0b0c10,#1e2230,#7c3aed,#f3f4f6",
        },
        { flag: "--aspect <W:H>", description: "Target aspect ratio", defaultValue: "16:9" },
        {
          flag: "--overlay-title <text>",
          description: "Optional crisp vector title overlaid in safe zone",
        },
        { flag: "--overlay-subtitle <text>", description: "Optional vector subtitle" },
      ],
    },
    defaultPalette: ["#0b0c10", "#1e2230", "#7c3aed", "#f3f4f6"],
    defaultFlatten: false,
    defaultStripBg: false,
    buildPrompt(subject, palette, hasOverlay) {
      return [
        `Clean architectural isometric technical illustration of: ${subject}.`,
        `Visual style: crisp 30-degree isometric geometry, matte dark studio surface, hairline edges, subtle rim highlights, cohesive palette (${palette.join(", ")}).`,
        hasOverlay
          ? "Composition: center the isometric diagram in the upper 70% of the canvas and leave the bottom 28% calm, uncluttered dark backdrop for crisp typography overlay."
          : "Composition: centered isometric focal diagram with generous clean studio negative space.",
        "Hard exclusions: zero rendered text, zero gibberish labels, zero watermarks, zero cluttered UI screenshots.",
      ].join(" ");
    },
  },
  {
    meta: {
      id: "art-clay-object",
      name: "Matte Tactile 3D Object",
      category: "art",
      mode: "ai",
      width: 1024,
      height: 1024,
      aspect: "1:1",
      summary:
        "Single centered matte clay/ceramic product icon rendered cleanly for transparent cutouts.",
      requiresApiKey: true,
      example:
        'imgcli make art-clay-object --prompt "compact violet geometric prism badge" --transparent -o icon.webp',
      params: [
        { flag: "--prompt <text>", required: true, description: "Single object or icon subject" },
        {
          flag: "--palette <hex,...>",
          description: "Material palette hexes",
          defaultValue: "#7c3aed,#f4f4f5,#171923",
        },
        {
          flag: "--transparent",
          description: "Output transparent cutout (default true for clay-object)",
        },
        { flag: "--provider <name>", description: "openai | gemini | openrouter" },
      ],
    },
    defaultPalette: ["#7c3aed", "#f4f4f5", "#171923"],
    defaultFlatten: false,
    defaultStripBg: true,
    buildPrompt(subject, palette) {
      return [
        `Single isolated matte clay and soft-frosted ceramic 3D object representing: ${subject}.`,
        `Palette: ${palette.join(", ")}. Clean sculptural silhouette, soft studio softbox lighting, minimal micro-texture, gentle bevels.`,
        `Isolated centered object occupying ~62% of the frame on a pure flat uniform #FFFFFF white backdrop with zero floor cast shadow and zero gradients so it cuts out cleanly.`,
        `Hard exclusions: zero text, zero numbers, zero background clutter, zero floating particles.`,
      ].join(" ");
    },
  },
  {
    meta: {
      id: "art-cutaway-diagram",
      name: "Layered Paper-Cut Explainer",
      category: "art",
      mode: "ai",
      width: 1280,
      height: 720,
      aspect: "16:9",
      summary:
        "Multi-layer matte paper-cut scientific or technical explainer with clean safe zone for exact vector typography.",
      requiresApiKey: true,
      example:
        'imgcli make art-cutaway-diagram --prompt "cross-section of browser rendering pipeline layers" --overlay-title "How Static Assets Reach the Edge" -o explainer.webp',
      params: [
        {
          flag: "--prompt <text>",
          required: true,
          description: "Process, mechanism, or layered concept",
        },
        {
          flag: "--palette <hex,...>",
          description: "Layered paper tones",
          defaultValue: "#f4efe6,#1e293b,#d97706,#0f766e",
        },
        { flag: "--aspect <W:H>", description: "Target aspect ratio", defaultValue: "16:9" },
        {
          flag: "--overlay-title <text>",
          description: "Crisp vector title overlaid deterministically",
        },
        { flag: "--overlay-subtitle <text>", description: "Optional crisp vector subtitle" },
        { flag: "--overlay-tag <text>", description: "Optional category tag" },
      ],
    },
    defaultPalette: ["#f4efe6", "#1e293b", "#d97706", "#0f766e"],
    defaultFlatten: false,
    defaultStripBg: false,
    buildPrompt(subject, palette, hasOverlay) {
      return [
        `Clean layered matte paper-cut cutaway visual explainer depicting: ${subject}.`,
        `Visual craft: distinct tactile paper depths with subtle directional edge shadows, harmonious palette (${palette.join(", ")}), clear left-to-right or top-to-bottom visual hierarchy.`,
        hasOverlay
          ? "Composition: arrange the visual layers in the upper 72% of the 16:9 canvas and keep the bottom 28% uncluttered for clean typography."
          : "Composition: balanced full-bleed 16:9 explainer diagram with clear visual separation between layers.",
        "Hard exclusions: strictly NO text, NO numbers, NO captions, NO letters, NO watermarks baked into the artwork.",
      ].join(" ");
    },
  },
];

export async function runArtRecipe(
  spec: ArtRecipeSpec,
  opts: MakeRecipeOptions,
): Promise<{
  buffer: Buffer;
  provider: "openai" | "gemini" | "openrouter";
  model: string;
  postProcessed: string[];
  warnings: string[];
}> {
  const subject = (opts.prompt ?? opts.title ?? "").trim();
  if (!subject) {
    throw validationError(
      `Recipe "${spec.meta.id}" requires --prompt "<subject>" (or --title).`,
      `Example: ${spec.meta.example}`,
    );
  }

  const rc = opts.runtimeConfig.projectConfig;
  const provider = opts.provider ?? opts.runtimeConfig.detectGenProvider();
  if (!provider) {
    throw authError(
      `Recipe "${spec.meta.id}" requires an AI image provider API key.`,
      "Set OPENAI_API_KEY, GEMINI_API_KEY/GOOGLE_API_KEY, or OPENROUTER_API_KEY, or choose one of the 10 zero-key local recipes (`imgcli recipes --local`).",
    );
  }

  const apiKey = opts.runtimeConfig.getApiKey(provider);
  if (!apiKey) {
    throw authError(
      `Missing API key for provider "${provider}".`,
      `Set the API key or run \`imgcli config set ${provider}.apiKey <key>\`.`,
    );
  }

  const model = opts.model ?? opts.runtimeConfig.getModel(provider, opts.provider);
  const baseUrl = opts.runtimeConfig.getBaseUrl(provider);
  const aspectStr = opts.aspect ?? spec.meta.aspect;
  const aspect = parseAspectRatio(aspectStr);
  const palette =
    opts.palette && opts.palette.length > 0
      ? opts.palette
      : rc.palette && rc.palette.length > 0
        ? rc.palette
        : spec.defaultPalette;

  const hasOverlay = Boolean(opts.overlayTitle);
  const prompt = spec.buildPrompt(subject, palette, hasOverlay);

  const userRefs = (opts.refs ?? []).map((r) => path.resolve(opts.runtimeConfig.cwd, r));
  for (const r of userRefs) {
    if (!(await fileExists(r))) {
      throw validationError(`Reference image not found: ${r}`, undefined, "FILE_NOT_FOUND");
    }
  }
  const builtInRefs =
    userRefs.length === 0 && spec.referenceSvgs ? await materializeRefPngs(spec.referenceSvgs) : [];
  const allRefs = [...userRefs, ...builtInRefs];

  const wantsTransparent = opts.transparent ?? spec.defaultStripBg;
  const nativeTransparent = wantsTransparent && provider === "openai";
  const warnings: string[] = [];

  if (wantsTransparent && !nativeTransparent) {
    warnings.push(
      `Provider "${provider}" uses solid-white backdrop + deterministic local --strip-bg for "${spec.meta.id}".`,
    );
  }

  const req = {
    prompt,
    model,
    baseUrl,
    apiKey,
    refs: allRefs,
    aspect,
    count: 1,
    transparent: nativeTransparent,
  };

  let buffers: Buffer[];
  if (provider === "openai") {
    buffers = await generateWithOpenAI(req);
  } else if (provider === "gemini") {
    buffers = await generateWithGemini(req);
  } else {
    buffers = await generateWithOpenRouter(req);
  }

  let working = buffers[0];
  if (!working) {
    throw validationError("Provider returned an empty image list.");
  }

  const postProcessed: string[] = [];

  if (wantsTransparent && !nativeTransparent) {
    const stripped = await stripSolidBackground(working);
    working = stripped.buffer;
    warnings.push(...stripped.warnings);
    postProcessed.push("strip-bg");
  }

  const shouldFlatten = opts.flatten ?? spec.defaultFlatten;
  if (shouldFlatten) {
    working = await flattenToPalette(working, { palette });
    postProcessed.push(`flatten(${palette.join(",")})`);
  }

  if (opts.overlayTitle) {
    working = await applySafeZoneOverlay(working, {
      title: opts.overlayTitle,
      subtitle: opts.overlaySubtitle,
      tag: opts.overlayTag,
      theme: opts.theme ?? (spec.meta.id === "art-cutaway-diagram" ? "light" : "dark"),
      accent: opts.accent ?? palette[palette.length - 1],
      customFont: opts.font,
    });
    postProcessed.push("vector-overlay");
  }

  return {
    buffer: working,
    provider,
    model,
    postProcessed,
    warnings,
  };
}
