import type { GenProviderName, RuntimeConfig } from "../../core/config.js";
import type { RasterFormat } from "../../core/media.js";
import type { PrepResult } from "../prep/transform.js";

export type RecipeCategory = "og" | "mockup" | "banner" | "card" | "art";
export type RecipeMode = "local" | "ai";

export interface RecipeParamSpec {
  flag: string;
  required?: boolean;
  description: string;
  defaultValue?: string;
}

export interface RecipeMeta {
  id: string;
  name: string;
  category: RecipeCategory;
  mode: RecipeMode;
  width: number;
  height: number;
  aspect: string;
  summary: string;
  requiresApiKey: boolean;
  example: string;
  params: RecipeParamSpec[];
}

export interface MakeRecipeOptions {
  recipeId: string;
  output?: string;
  // Common text / visual props
  title?: string;
  subtitle?: string;
  brand?: string;
  tag?: string;
  footer?: string;
  theme?: "dark" | "light";
  bg?: string;
  accent?: string;
  logo?: string;
  font?: string;
  // Terminal / banner / changelog / quote / bento props
  cmd?: string;
  outputText?: string;
  stats?: string;
  version?: string;
  bullets?: string;
  quote?: string;
  author?: string;
  role?: string;
  avatar?: string;
  // Mockup / compare props
  input?: string;
  url?: string;
  before?: string;
  after?: string;
  beforeLabel?: string;
  afterLabel?: string;
  // AI art recipe props
  prompt?: string;
  provider?: GenProviderName;
  model?: string;
  refs?: string[];
  palette?: string[];
  aspect?: string;
  flatten?: boolean;
  overlayTitle?: string;
  overlaySubtitle?: string;
  overlayTag?: string;
  transparent?: boolean;
  // Prep / output props
  width?: number;
  height?: number;
  format?: RasterFormat;
  quality?: number;
  maxKb?: number;
  noBlur?: boolean;
  runtimeConfig: RuntimeConfig;
}

export interface MakeRecipeResult extends PrepResult {
  recipe: string;
  mode: RecipeMode;
  category: RecipeCategory;
  provider?: GenProviderName;
  model?: string;
  postProcessed: string[];
}

export interface SatoriNode {
  type: string;
  props: {
    style?: Record<string, string | number | undefined>;
    children?: SatoriChild | SatoriChild[];
    src?: string;
    width?: number | string;
    height?: number | string;
    viewBox?: string;
    fill?: string;
    d?: string;
    cx?: number | string;
    cy?: number | string;
    r?: number | string;
    stroke?: string;
    strokeWidth?: number | string;
    strokeLinecap?: string;
    strokeLinejoin?: string;
  };
}

export type SatoriChild = SatoriNode | string | number | null | undefined | false;

export function h(
  type: string,
  props: SatoriNode["props"] | null,
  ...children: SatoriChild[]
): SatoriNode {
  const flat = children.filter(
    (c): c is SatoriNode | string | number => c !== null && c !== undefined && c !== false,
  );
  const nextProps: SatoriNode["props"] = { ...(props ?? {}) };
  if (flat.length === 1) {
    nextProps.children = flat[0];
  } else if (flat.length > 1) {
    nextProps.children = flat;
  }
  return { type, props: nextProps };
}
