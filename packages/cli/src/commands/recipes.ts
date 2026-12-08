import type { Command } from "commander";
import { resolveRuntimeConfig } from "../core/config.js";
import { validationError } from "../core/errors.js";
import { emitSuccess, formatBytes, logProgress } from "../core/output.js";
import {
  getRecipeMeta,
  listRecipes,
  makeRecipe,
  type RecipeCategory,
} from "../engines/recipes/index.js";
import {
  collectCommaList,
  collectRepeatable,
  getOutputOptions,
  parseGenProviderOption,
  parsePositiveIntOption,
  parseQualityOption,
  parseRasterFormatOption,
} from "./common.js";

function parseCategoryOption(value: string | undefined): RecipeCategory | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  if (
    clean === "og" ||
    clean === "mockup" ||
    clean === "banner" ||
    clean === "card" ||
    clean === "art"
  ) {
    return clean;
  }
  throw validationError(
    `Unsupported --category "${value}".`,
    "Supported categories: og, mockup, banner, card, art.",
  );
}

function parseThemeOption(value: string | undefined): "dark" | "light" | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  if (clean === "dark" || clean === "light") return clean;
  throw validationError(`Unsupported --theme "${value}". Expected "dark" or "light".`);
}

export function registerRecipeCommands(program: Command): void {
  const recipes = program
    .command("recipes")
    .description("Browse built-in Visual Recipes (zero-key local cards, mockups & AI art styles)");

  recipes
    .command("list", { isDefault: true })
    .description("List available Visual Recipes")
    .option("--category <name>", "Filter by category: og, mockup, banner, card, art")
    .option("--local", "Show only zero-API-key local deterministic recipes")
    .action((opts: { category?: string; local?: boolean }, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const category = parseCategoryOption(opts.category);
      const items = listRecipes({ category, localOnly: Boolean(opts.local) });

      emitSuccess("recipes", { count: items.length, recipes: items }, outputOpts, (d) => {
        const lines = [`Available Visual Recipes (${d.count}):`];
        for (const r of d.recipes) {
          const badge = r.mode === "local" ? "local · 0-key" : "ai · BYOK";
          lines.push(
            `  ${r.id.padEnd(20)} [${r.category.padEnd(6)} | ${badge}]  ${r.width}x${r.height}  ${r.summary}`,
          );
        }
        lines.push("\nInspect details: imgcli recipes info <id>");
        return lines.join("\n");
      });
    });

  recipes
    .command("info")
    .description("Show parameters and an example command for a specific recipe")
    .argument("<id>", "Recipe ID, e.g. og-ambient, shot-browser, art-warm-ink")
    .action((id: string, _opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const meta = getRecipeMeta(id);
      if (!meta) {
        throw validationError(
          `Unknown recipe "${id}".`,
          "Run `imgcli recipes` to view all built-in recipes.",
          "UNKNOWN_RECIPE",
        );
      }
      emitSuccess("recipes info", meta, outputOpts, (r) => {
        const lines = [
          `${r.id} - ${r.name} (${r.mode === "local" ? "local, zero API keys" : "AI BYOK"}, ${r.width}x${r.height})`,
          `${r.summary}`,
          "",
          "Parameters:",
          ...r.params.map(
            (p) =>
              `  ${p.flag.padEnd(24)} ${p.required ? "[required] " : ""}${p.description}${p.defaultValue ? ` (default: ${p.defaultValue})` : ""}`,
          ),
          "",
          "Example:",
          `  $ ${r.example}`,
        ];
        return lines.join("\n");
      });
    });

  program
    .command("make")
    .description(
      "Render a Visual Recipe (OG card, browser mockup, banner, or palette-locked AI art)",
    )
    .argument("<recipe>", "Recipe ID (run `imgcli recipes` to list all)")
    .option("-o, --output <path>", "Output file path (bare filename uses imgcli.json outDir)")
    .option("--title <text>", "Primary headline")
    .option("--subtitle <text>", "Supporting line or caption")
    .option("--brand <text>", "Brand, repo, or publication name")
    .option("--tag <text>", "Pill or category tag")
    .option("--footer <text>", "Bottom-left URL, handle, or note")
    .option("--theme <dark|light>", "Color theme (dark or light)")
    .option(
      "--bg <preset|hex>",
      "Backdrop preset (obsidian, aurora, warm-stone, mesh-violet, clean-light) or #hex",
    )
    .option("--accent <hex>", "Accent hex color")
    .option("--logo <path>", "Brand logo PNG/SVG path")
    .option("--font <path>", "Custom TTF/OTF/WOFF font file path")
    .option("--cmd <text>", "Shell command shown in og-terminal or banner-repo")
    .option("--output-text <text>", "Pipe-separated terminal output lines for og-terminal")
    .option("--stats <k|v,...>", "Comma-separated Value|Label pairs for og-bento")
    .option("--release <ver>", "Release version badge for card-changelog (e.g. v1.0.0)")
    .option("--bullets <a|b|c>", "Pipe-separated highlights for card-changelog")
    .option("--quote <text>", "Quote text for card-quote")
    .option("--author <text>", "Author name for card-quote")
    .option("--role <text>", "Author role/company for card-quote")
    .option("--avatar <path>", "Author avatar image for card-quote")
    .option("--input <path>", "Screenshot input image for shot-browser")
    .option("--url <text>", "Browser address bar URL for shot-browser")
    .option("--before <path>", "Left image for shot-compare")
    .option("--after <path>", "Right image for shot-compare")
    .option("--before-label <text>", "Left label for shot-compare")
    .option("--after-label <text>", "Right label for shot-compare")
    .option("--prompt <text>", "Subject/concept prompt for AI art recipes (art-*)")
    .option("--provider <name>", "AI provider override: openai, gemini, openrouter")
    .option("--model <id>", "AI model ID override")
    .option("--ref <path>", "Custom reference image path (repeatable)", collectRepeatable, [])
    .option(
      "--palette <hex>",
      "Brand hex palette (comma-separated or repeatable)",
      collectCommaList,
      [],
    )
    .option("--aspect <W:H>", "Aspect ratio override for AI art recipes")
    .option("--flatten", "Force deterministic palette flattening on AI art output")
    .option("--no-flatten", "Disable palette flattening on art-warm-ink")
    .option("--overlay-title <text>", "Crisp vector title overlaid into safe zone (art-*)")
    .option("--overlay-subtitle <text>", "Optional vector subtitle overlay")
    .option("--overlay-tag <text>", "Optional vector tag overlay")
    .option("--transparent", "Transparent cutout mode for AI art recipes")
    .option("--width <px>", "Resize output width in pixels")
    .option("--height <px>", "Resize output height in pixels")
    .option("--format <fmt>", "Output format: webp, avif, png, jpeg")
    .option("--quality <1-100>", "Encoder quality (1-100)")
    .option("--max-kb <n>", "Target maximum file size in KB")
    .option("--no-blur", "Skip blurDataURL placeholder generation")
    .addHelpText(
      "after",
      [
        "",
        "Examples:",
        '  $ imgcli make og-ambient --brand "Acme" --title "Ship deterministic visuals" -o public/og.webp',
        '  $ imgcli make shot-browser --input raw.png --url "acme.dev" --bg aurora -o public/mockup.webp',
        '  $ imgcli make banner-repo --brand "acme/cli" --title "Zero-browser image recipes" -o banner.webp',
        '  $ imgcli make art-warm-ink --prompt "automated code review bridge" -o review.webp',
      ].join("\n"),
    )
    .action(
      async (
        recipeId: string,
        opts: Record<string, string | boolean | string[] | undefined>,
        cmd: Command,
      ) => {
        const outputOpts = getOutputOptions(cmd);
        const runtimeConfig = await resolveRuntimeConfig();

        logProgress(`Rendering recipe "${recipeId}"...`, outputOpts);

        const flattenFlag =
          cmd.getOptionValueSource("flatten") === "cli" ? Boolean(opts.flatten) : undefined;
        const transparentFlag =
          cmd.getOptionValueSource("transparent") === "cli" ? Boolean(opts.transparent) : undefined;

        const result = await makeRecipe({
          recipeId,
          output: typeof opts.output === "string" ? opts.output : undefined,
          title: typeof opts.title === "string" ? opts.title : undefined,
          subtitle: typeof opts.subtitle === "string" ? opts.subtitle : undefined,
          brand: typeof opts.brand === "string" ? opts.brand : undefined,
          tag: typeof opts.tag === "string" ? opts.tag : undefined,
          footer: typeof opts.footer === "string" ? opts.footer : undefined,
          theme: parseThemeOption(typeof opts.theme === "string" ? opts.theme : undefined),
          bg: typeof opts.bg === "string" ? opts.bg : undefined,
          accent: typeof opts.accent === "string" ? opts.accent : undefined,
          logo: typeof opts.logo === "string" ? opts.logo : undefined,
          font: typeof opts.font === "string" ? opts.font : undefined,
          cmd: typeof opts.cmd === "string" ? opts.cmd : undefined,
          outputText: typeof opts.outputText === "string" ? opts.outputText : undefined,
          stats: typeof opts.stats === "string" ? opts.stats : undefined,
          version: typeof opts.release === "string" ? opts.release : undefined,
          bullets: typeof opts.bullets === "string" ? opts.bullets : undefined,
          quote: typeof opts.quote === "string" ? opts.quote : undefined,
          author: typeof opts.author === "string" ? opts.author : undefined,
          role: typeof opts.role === "string" ? opts.role : undefined,
          avatar: typeof opts.avatar === "string" ? opts.avatar : undefined,
          input: typeof opts.input === "string" ? opts.input : undefined,
          url: typeof opts.url === "string" ? opts.url : undefined,
          before: typeof opts.before === "string" ? opts.before : undefined,
          after: typeof opts.after === "string" ? opts.after : undefined,
          beforeLabel: typeof opts.beforeLabel === "string" ? opts.beforeLabel : undefined,
          afterLabel: typeof opts.afterLabel === "string" ? opts.afterLabel : undefined,
          prompt: typeof opts.prompt === "string" ? opts.prompt : undefined,
          provider: parseGenProviderOption(
            typeof opts.provider === "string" ? opts.provider : undefined,
          ),
          model: typeof opts.model === "string" ? opts.model : undefined,
          refs: Array.isArray(opts.ref) && opts.ref.length > 0 ? opts.ref : undefined,
          palette:
            Array.isArray(opts.palette) && opts.palette.length > 0 ? opts.palette : undefined,
          aspect: typeof opts.aspect === "string" ? opts.aspect : undefined,
          flatten: flattenFlag,
          overlayTitle: typeof opts.overlayTitle === "string" ? opts.overlayTitle : undefined,
          overlaySubtitle:
            typeof opts.overlaySubtitle === "string" ? opts.overlaySubtitle : undefined,
          overlayTag: typeof opts.overlayTag === "string" ? opts.overlayTag : undefined,
          transparent: transparentFlag,
          width:
            typeof opts.width === "string"
              ? parsePositiveIntOption(opts.width, "--width")
              : undefined,
          height:
            typeof opts.height === "string"
              ? parsePositiveIntOption(opts.height, "--height")
              : undefined,
          format: parseRasterFormatOption(
            typeof opts.format === "string" ? opts.format : undefined,
          ),
          quality: typeof opts.quality === "string" ? parseQualityOption(opts.quality) : undefined,
          maxKb:
            typeof opts.maxKb === "string"
              ? parsePositiveIntOption(opts.maxKb, "--max-kb")
              : undefined,
          noBlur: opts.blur === false,
          runtimeConfig,
        });

        const { warnings, ...data } = result;
        emitSuccess(
          "make",
          data,
          outputOpts,
          (d) =>
            `${d.path} (${d.width}x${d.height} ${d.format}, ${formatBytes(d.bytes)}) - recipe:${d.recipe} [${d.postProcessed.join(", ")}]`,
          warnings,
        );
      },
    );
}
