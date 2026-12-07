import path from "node:path";
import { validationError } from "../../core/errors.js";
import { inferRasterFormat } from "../../core/media.js";
import { prepBuffer } from "../prep/transform.js";
import { ART_RECIPES, runArtRecipe } from "./art-recipes.js";
import { LOCAL_RECIPES } from "./local-recipes.js";
import type { MakeRecipeOptions, MakeRecipeResult, RecipeCategory, RecipeMeta } from "./types.js";

export { flattenToPalette } from "./flatten.js";
export { applySafeZoneOverlay } from "./overlay.js";
export type {
  MakeRecipeOptions,
  MakeRecipeResult,
  RecipeCategory,
  RecipeMeta,
  RecipeMode,
} from "./types.js";

const ALL_RECIPE_META: RecipeMeta[] = [
  ...LOCAL_RECIPES.map((r) => r.meta),
  ...ART_RECIPES.map((r) => r.meta),
];

export function listRecipes(
  filter: { category?: RecipeCategory; localOnly?: boolean } = {},
): RecipeMeta[] {
  return ALL_RECIPE_META.filter((r) => {
    if (filter.category && r.category !== filter.category) return false;
    if (filter.localOnly && r.mode !== "local") return false;
    return true;
  });
}

export function getRecipeMeta(id: string): RecipeMeta | undefined {
  const normalized = id.trim().toLowerCase();
  return ALL_RECIPE_META.find((r) => r.id === normalized);
}

export async function makeRecipe(options: MakeRecipeOptions): Promise<MakeRecipeResult> {
  const normalizedId = options.recipeId.trim().toLowerCase();
  const localHandler = LOCAL_RECIPES.find((r) => r.meta.id === normalizedId);
  const artSpec = ART_RECIPES.find((r) => r.meta.id === normalizedId);

  if (!localHandler && !artSpec) {
    throw validationError(
      `Unknown recipe "${options.recipeId}".`,
      `Run \`imgcli recipes\` to list all ${ALL_RECIPE_META.length} available recipes.`,
      "UNKNOWN_RECIPE",
    );
  }

  const meta = localHandler ? localHandler.meta : (artSpec as (typeof ART_RECIPES)[number]).meta;
  const rc = options.runtimeConfig.projectConfig;

  // Pre-flight output path & format validation before any rendering or paid API calls
  const hasOutputExt = Boolean(options.output && path.extname(options.output));
  const defaultExt = options.format ?? rc.format ?? "webp";
  const outputPath = options.runtimeConfig.resolveOutputPath(
    options.output,
    `${meta.id}.${defaultExt}`,
  );
  const targetFormat = inferRasterFormat(
    outputPath,
    options.format ?? (hasOutputExt ? undefined : rc.format),
  );

  let rawBuffer: Buffer;
  let provider: "openai" | "gemini" | "openrouter" | undefined;
  let model: string | undefined;
  const postProcessed: string[] = [];
  const warnings: string[] = [];

  if (localHandler) {
    rawBuffer = await localHandler.render(options);
    postProcessed.push("satori+sharp");
  } else {
    const artRes = await runArtRecipe(artSpec as (typeof ART_RECIPES)[number], options);
    rawBuffer = artRes.buffer;
    provider = artRes.provider;
    model = artRes.model;
    postProcessed.push(...artRes.postProcessed);
    warnings.push(...artRes.warnings);
  }

  postProcessed.push(`format:${targetFormat}`);

  const prepped = await prepBuffer(rawBuffer, outputPath, {
    aspect: localHandler ? undefined : (options.aspect ?? meta.aspect),
    width: options.width,
    height: options.height,
    format: targetFormat,
    quality: options.quality,
    maxKb: options.maxKb ?? (options.quality ? undefined : rc.maxKb),
    noBlur: options.noBlur,
  });

  return {
    ...prepped,
    recipe: meta.id,
    mode: meta.mode,
    category: meta.category,
    ...(provider ? { provider } : {}),
    ...(model ? { model } : {}),
    postProcessed,
    warnings: [...warnings, ...prepped.warnings],
  };
}
