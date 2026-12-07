import type { Command } from "commander";
import { resolveRuntimeConfig } from "../core/config.js";
import { validationError } from "../core/errors.js";
import { emitSuccess, formatBytes, logProgress } from "../core/output.js";
import { generateImage } from "../engines/gen/index.js";
import {
  collectCommaList,
  collectRepeatable,
  getOutputOptions,
  parseGenProviderOption,
  parseOptionalThreshold,
  parsePositiveIntOption,
  parseQualityOption,
  parseRasterFormatOption,
} from "./common.js";

export function registerGenCommand(program: Command): void {
  program
    .command("gen")
    .description("Generate or edit style-locked images with OpenAI, Gemini, or OpenRouter (BYOK)")
    .argument("<prompt>", "Image description or edit instruction")
    .option("-o, --output <path>", "Output file path (bare filename uses imgcli.json outDir)")
    .option("--provider <name>", "Provider: openai, gemini, openrouter")
    .option("--model <id>", "Override model ID")
    .option(
      "--ref <path>",
      "Reference image path for style/subject consistency (repeatable)",
      collectRepeatable,
      [],
    )
    .option(
      "--palette <hex>",
      "Brand color hex codes, comma-separated or repeatable",
      collectCommaList,
      [],
    )
    .option(
      "--style <preset>",
      "Style preset (editorial-minimal, 3d-clay, flat-vector, isometric-saas, photo-studio, technical-diagram) or custom description",
    )
    .option("--aspect <W:H>", "Target aspect ratio, e.g. 16:9, 1:1, 4:3")
    .option(
      "--transparent",
      "Request transparent background (falls back to solid + --strip-bg if unsupported)",
    )
    .option("--count <1-4>", "Number of images to generate (1-4, default: 1)")
    .option("--strip-bg [tolerance]", "Remove solid backdrop after generation")
    .option("--strip-bg-force", "Bypass non-solid background guardrail on --strip-bg")
    .option("--trim [threshold]", "Trim uniform outer whitespace after generation")
    .option("--width <px>", "Resize target width in pixels")
    .option("--height <px>", "Resize target height in pixels")
    .option("--format <fmt>", "Output format: webp, avif, png, jpeg")
    .option("--quality <1-100>", "Encoder quality (1-100)")
    .option("--max-kb <n>", "Target maximum file size in KB")
    .option("--no-blur", "Skip blurDataURL placeholder generation")
    .addHelpText(
      "after",
      '\nExample:\n  $ imgcli gen "Minimalist cloud sync badge" --ref public/images/anchor.webp --transparent -o public/images/sync.webp',
    )
    .action(
      async (
        prompt: string,
        opts: Record<string, string | boolean | string[] | undefined>,
        cmd: Command,
      ) => {
        const outputOpts = getOutputOptions(cmd);
        const runtimeConfig = await resolveRuntimeConfig();

        let count: number | undefined;
        if (typeof opts.count === "string") {
          count = parsePositiveIntOption(opts.count, "--count");
          if (count < 1 || count > 4) {
            throw validationError(
              `Invalid --count "${opts.count}". Expected an integer between 1 and 4.`,
            );
          }
        }

        const trim = parseOptionalThreshold(opts.trim as boolean | string | undefined, "--trim");

        logProgress("Generating image...", outputOpts);

        const result = await generateImage({
          prompt,
          output: typeof opts.output === "string" ? opts.output : undefined,
          provider: parseGenProviderOption(
            typeof opts.provider === "string" ? opts.provider : undefined,
          ),
          model: typeof opts.model === "string" ? opts.model : undefined,
          refs: Array.isArray(opts.ref) ? opts.ref : undefined,
          palette: Array.isArray(opts.palette) ? opts.palette : undefined,
          style: typeof opts.style === "string" ? opts.style : undefined,
          aspect: typeof opts.aspect === "string" ? opts.aspect : undefined,
          transparent: Boolean(opts.transparent),
          count,
          stripBg: parseOptionalThreshold(
            opts.stripBg as boolean | string | undefined,
            "--strip-bg",
          ),
          stripBgForce: Boolean(opts.stripBgForce),
          trim,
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
          "gen",
          data,
          outputOpts,
          (d) => {
            const first = d.files[0];
            if (d.files.length === 1 && first) {
              return `${first.path} (${first.width}x${first.height} ${first.format}, ${formatBytes(first.bytes)}) via ${d.provider}/${d.model}`;
            }
            return [
              `Generated ${d.files.length} image(s) via ${d.provider}/${d.model}:`,
              ...d.files.map(
                (f) => `  ${f.path} (${f.width}x${f.height} ${f.format}, ${formatBytes(f.bytes)})`,
              ),
            ].join("\n");
          },
          warnings,
        );
      },
    );
}
