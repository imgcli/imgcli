import path from "node:path";
import type { Command } from "commander";
import { IMGCLI_SCHEMA_URL, type ProjectConfig, ProjectConfigSchema } from "../core/config.js";
import { validationError } from "../core/errors.js";
import { parseAspectRatio } from "../core/media.js";
import { emitSuccess } from "../core/output.js";
import { fileExists, writeFileAtomic } from "../core/paths.js";
import {
  collectCommaList,
  collectRepeatable,
  getOutputOptions,
  parseGenProviderOption,
  parsePositiveIntOption,
  parseRasterFormatOption,
} from "./common.js";

export function registerInitCommand(program: Command): void {
  program
    .command("init")
    .description("Create a project-level imgcli.json style lock and asset budget config")
    .option("--brand <name>", "Default brand name inherited by Visual Recipes")
    .option("--provider <name>", "Default generation provider: openai, gemini, openrouter")
    .option("--model <id>", "Default generation model ID")
    .option("--style <preset>", "Style preset or concise visual direction")
    .option(
      "--palette <hex>",
      "Brand color palette (comma-separated or repeatable)",
      collectCommaList,
      [],
    )
    .option("--ref <path>", "Anchor reference image path (repeatable)", collectRepeatable, [])
    .option("--out-dir <dir>", "Default output directory for bare -o filenames", "public/images")
    .option("--format <fmt>", "Default output format: webp, avif, png, jpeg", "webp")
    .option("--max-kb <n>", "Default max file size budget in KB", "250")
    .option("--aspect <W:H>", "Default aspect ratio for generated assets")
    .option("--force", "Overwrite existing imgcli.json")
    .addHelpText(
      "after",
      '\nExample:\n  $ imgcli init --style editorial-minimal --palette "#09090b,#7c3aed" --out-dir public/images --max-kb 220',
    )
    .action(async (opts: Record<string, string | boolean | string[] | undefined>, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const targetPath = path.resolve(process.cwd(), "imgcli.json");

      if (!opts.force && (await fileExists(targetPath))) {
        throw validationError(
          `imgcli.json already exists at ${targetPath}.`,
          "Pass --force to overwrite it.",
          "FILE_EXISTS",
        );
      }

      const provider = parseGenProviderOption(
        typeof opts.provider === "string" ? opts.provider : undefined,
      );
      const format = parseRasterFormatOption(
        typeof opts.format === "string" ? opts.format : "webp",
      );
      const maxKb =
        typeof opts.maxKb === "string" ? parsePositiveIntOption(opts.maxKb, "--max-kb") : undefined;
      if (typeof opts.aspect === "string") {
        parseAspectRatio(opts.aspect);
      }

      const palette = Array.isArray(opts.palette) ? opts.palette : [];
      const refs = Array.isArray(opts.ref) ? opts.ref : [];

      const config: ProjectConfig = ProjectConfigSchema.parse({
        $schema: IMGCLI_SCHEMA_URL,
        ...(typeof opts.brand === "string" ? { brand: opts.brand } : {}),
        ...(provider ? { provider } : {}),
        ...(typeof opts.model === "string" ? { model: opts.model } : {}),
        ...(typeof opts.style === "string" ? { style: opts.style } : {}),
        ...(palette.length > 0 ? { palette } : {}),
        ...(refs.length > 0 ? { refs } : {}),
        ...(typeof opts.outDir === "string" ? { outDir: opts.outDir } : {}),
        ...(format ? { format } : {}),
        ...(maxKb ? { maxKb } : {}),
        ...(typeof opts.aspect === "string" ? { aspect: opts.aspect } : {}),
      });

      await writeFileAtomic(targetPath, `${JSON.stringify(config, null, 2)}\n`);

      emitSuccess("init", { path: targetPath, config }, outputOpts, (d) => `Created ${d.path}`);
    });
}
