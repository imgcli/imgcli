export { upsertAttribution } from "./core/attributions.js";
export {
  DEFAULT_BASE_URLS,
  DEFAULT_MODELS,
  IMGCLI_SCHEMA_URL,
  type ProjectConfig,
  ProjectConfigSchema,
  type RuntimeConfig,
  resolveRuntimeConfig,
  type UserConfig,
  UserConfigSchema,
} from "./core/config.js";
export {
  authError,
  EXIT_AUTH,
  EXIT_OK,
  EXIT_RUNTIME,
  EXIT_VALIDATION,
  ImgcliError,
  runtimeError,
  validationError,
} from "./core/errors.js";
export { type GenOptions, type GenResult, generateImage } from "./engines/gen/index.js";
export {
  getMotionTemplate,
  listMotionTemplates,
  type MakeMotionOptions,
  type MotionCategory,
  type MotionOutputFormat,
  type MotionRenderResult,
  type MotionTemplateMeta,
  runMotionTemplate,
} from "./engines/motion/index.js";
export { type AuditIssue, type AuditResult, auditDirectory } from "./engines/prep/audit.js";
export { type FaviconSuiteResult, generateFaviconSuite } from "./engines/prep/favicon.js";
export { packPngsToIco } from "./engines/prep/ico.js";
export { type StripBgResult, stripSolidBackground } from "./engines/prep/strip-bg.js";
export {
  computeSvgDensity,
  generateBlurDataUrl,
  type PrepBatchResult,
  type PrepOptions,
  type PrepResult,
  prepBatch,
  prepBuffer,
  prepFile,
} from "./engines/prep/transform.js";
export {
  applySafeZoneOverlay,
  flattenToPalette,
  getRecipeMeta,
  listRecipes,
  type MakeRecipeOptions,
  type MakeRecipeResult,
  makeRecipe,
  type RecipeCategory,
  type RecipeMeta,
  type RecipeMode,
} from "./engines/recipes/index.js";
export {
  getStockImage,
  parsePrefixedStockId,
  type StockCandidate,
  type StockGetResult,
  searchStock,
} from "./engines/stock/index.js";
export { CLI_VERSION, createProgram, runCli } from "./program.js";
