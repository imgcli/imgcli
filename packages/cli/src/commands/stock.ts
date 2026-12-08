import type { Command } from "commander";
import { resolveRuntimeConfig } from "../core/config.js";
import { validationError } from "../core/errors.js";
import { emitSuccess, formatBytes, logProgress } from "../core/output.js";
import { getStockImage, searchStock } from "../engines/stock/index.js";
import {
  getOutputOptions,
  parseOrientationOption,
  parsePositiveIntOption,
  parseQualityOption,
  parseRasterFormatOption,
  parseStockProviderOption,
} from "./common.js";

export function registerStockCommand(program: Command): void {
  const stock = program
    .command("stock")
    .description(
      "Search and download verified commercial stock photos (Openverse, Pexels, Unsplash)",
    );

  stock
    .command("search")
    .description("Search commercial stock photography and return prefixed IDs")
    .argument("<query>", "Search keywords")
    .option("--provider <name>", "Stock provider: openverse, pexels, unsplash")
    .option("--orientation <mode>", "Orientation filter: landscape, portrait, square")
    .option("--min-width <px>", "Minimum photo width in pixels (default: 800)")
    .option("--limit <n>", "Maximum results to return (1-20, default: 10)")
    .addHelpText(
      "after",
      '\nExample:\n  $ imgcli stock search "minimal workspace" --orientation landscape --limit 5',
    )
    .action(async (query: string, opts: Record<string, string | undefined>, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const runtimeConfig = await resolveRuntimeConfig();
      let limit: number | undefined;
      if (opts.limit) {
        limit = parsePositiveIntOption(opts.limit, "--limit");
        if (limit < 1 || limit > 20) {
          throw validationError(
            `Invalid --limit "${opts.limit}". Expected an integer between 1 and 20.`,
          );
        }
      }
      const result = await searchStock(query, {
        provider: parseStockProviderOption(opts.provider),
        orientation: parseOrientationOption(opts.orientation),
        minWidth: opts.minWidth ? parsePositiveIntOption(opts.minWidth, "--min-width") : undefined,
        limit,
        runtimeConfig,
      });

      emitSuccess(
        "stock search",
        {
          provider: result.provider,
          query: result.query,
          count: result.count,
          results: result.results.map((item) => ({
            id: item.id,
            title: item.title,
            tags: item.tags,
            width: item.width,
            height: item.height,
            aspectRatio: item.aspectRatio,
            source: item.source,
            license: item.license,
            author: item.author,
            thumbnailUrl: item.thumbnailUrl,
            ...(item.sourceUrl ? { sourceUrl: item.sourceUrl } : {}),
          })),
        },
        outputOpts,
        (data) => {
          if (data.results.length === 0) {
            return `No results from ${data.provider} for "${data.query}".`;
          }
          const lines = [`Found ${data.count} ${data.provider} photo(s) for "${data.query}":`];
          for (const item of data.results) {
            lines.push(
              `  ${item.id}  ${item.width}x${item.height} (${item.aspectRatio})  [${item.license}]  ${item.title} - ${item.author}`,
            );
          }
          return lines.join("\n");
        },
        result.warnings,
      );
    });

  stock
    .command("get")
    .description("Download, verify, optimize, and attribute a commercial stock photo")
    .argument("[queryOrId]", "Search keywords or prefixed ID (openverse:|pexels:|unsplash:<id>)")
    .option("--id <provider:id>", "Fetch a specific photo by provider-prefixed ID")
    .option("-o, --output <path>", "Output file path (bare filename uses imgcli.json outDir)")
    .option("--provider <name>", "Stock provider: openverse, pexels, unsplash")
    .option("--orientation <mode>", "Orientation filter: landscape, portrait, square")
    .option("--min-width <px>", "Minimum photo width in pixels (default: 800)")
    .option("--pick <n>", "1-based result index to pick when searching (default: 1)")
    .option("--aspect <W:H>", "Smart crop to target aspect ratio, e.g. 16:9")
    .option("--width <px>", "Resize target width in pixels")
    .option("--height <px>", "Resize target height in pixels")
    .option("--format <fmt>", "Output format: webp, avif, png, jpeg")
    .option("--quality <1-100>", "Encoder quality (1-100)")
    .option("--max-kb <n>", "Target maximum file size in KB")
    .option("--no-blur", "Skip blurDataURL placeholder generation")
    .option("--attributions <path>", "Custom path for ATTRIBUTIONS.md")
    .option("--no-attributions", "Skip writing attribution entry to ATTRIBUTIONS.md")
    .addHelpText(
      "after",
      '\nExample:\n  $ imgcli stock get "minimal workspace" -o public/images/hero.webp --aspect 16:9 --max-kb 180',
    )
    .action(
      async (
        queryOrId: string | undefined,
        opts: Record<string, string | boolean | undefined>,
        cmd: Command,
      ) => {
        const outputOpts = getOutputOptions(cmd);
        const runtimeConfig = await resolveRuntimeConfig();
        logProgress(`Fetching stock image${queryOrId ? ` for "${queryOrId}"` : ""}...`, outputOpts);

        const result = await getStockImage({
          queryOrId,
          id: typeof opts.id === "string" ? opts.id : undefined,
          output: typeof opts.output === "string" ? opts.output : undefined,
          provider: parseStockProviderOption(
            typeof opts.provider === "string" ? opts.provider : undefined,
          ),
          orientation: parseOrientationOption(
            typeof opts.orientation === "string" ? opts.orientation : undefined,
          ),
          minWidth:
            typeof opts.minWidth === "string"
              ? parsePositiveIntOption(opts.minWidth, "--min-width")
              : undefined,
          pick:
            typeof opts.pick === "string" ? parsePositiveIntOption(opts.pick, "--pick") : undefined,
          aspect: typeof opts.aspect === "string" ? opts.aspect : undefined,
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
          attributionsFile: typeof opts.attributions === "string" ? opts.attributions : undefined,
          noAttributions: opts.attributions === false,
          runtimeConfig,
        });

        const { warnings, ...data } = result;
        emitSuccess(
          "stock get",
          data,
          outputOpts,
          (d) =>
            `${d.path} (${d.width}x${d.height} ${d.format}, ${formatBytes(d.bytes)}) - ${d.id} [${d.license}]`,
          warnings,
        );
      },
    );
}
