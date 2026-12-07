import path from "node:path";
import type { Command } from "commander";
import { resolveRuntimeConfig } from "../core/config.js";
import { EXIT_RUNTIME, validationError } from "../core/errors.js";
import { emitSuccess, formatBytes, isJsonMode } from "../core/output.js";
import { auditDirectory } from "../engines/prep/audit.js";
import { generateFaviconSuite } from "../engines/prep/favicon.js";
import { parseCropString, prepBatch, prepFile } from "../engines/prep/transform.js";
import {
  collectCommaList,
  getOutputOptions,
  parseFitOption,
  parseOptionalThreshold,
  parsePositiveIntOption,
  parseQualityOption,
  parseRasterFormatOption,
} from "./common.js";

export function registerPrepCommand(program: Command): void {
  const prep = program
    .command("prep")
    .description("Optimize, crop, strip solid backdrops, generate favicons, and audit web images")
    .addHelpText(
      "after",
      "\nExamples:\n  $ imgcli prep hero.png -o public/images/hero.webp --aspect 16:9 --max-kb 180\n  $ imgcli prep favicon logo.svg -o public\n  $ imgcli prep audit public --max-kb 300 --check-refs src",
    );

  // Default subcommand isolates single/batch transform flags from `favicon` and `audit`
  // so shared flag names like `-o` and `--max-kb` never collide on the parent command.
  prep
    .command("optimize", { isDefault: true })
    .description("Optimize, resize, crop, or strip solid backdrops from a file or directory")
    .argument("[input]", "Input image file or directory (when using --out-dir)")
    .option("-o, --output <path>", "Output file path (allows in-place overwrite)")
    .option("--out-dir <dir>", "Batch output directory for a folder of raster images")
    .option("--width <px>", "Resize target width in pixels")
    .option("--height <px>", "Resize target height in pixels")
    .option("--fit <mode>", "Resize fit mode: cover, contain, inside, fill")
    .option("--aspect <W:H>", "Smart attention crop to aspect ratio, e.g. 16:9")
    .option("--crop <x,y,w,h>", "Exact crop rectangle in pixels")
    .option("--trim [threshold]", "Trim uniform outer border (optional threshold 0-255)")
    .option("--strip-bg [tolerance]", "Remove flat solid background from icons/illustrations")
    .option("--strip-bg-force", "Bypass non-solid background safety check")
    .option(
      "--flatten <hex,...>",
      "Quantize colors deterministically onto an exact hex palette",
      collectCommaList,
      [],
    )
    .option("--format <fmt>", "Output format: webp, avif, png, jpeg")
    .option("--quality <1-100>", "Encoder quality (1-100)")
    .option("--max-kb <n>", "Target maximum file size in KB")
    .option("--no-blur", "Skip blurDataURL placeholder generation")
    .action(
      async (
        input: string | undefined,
        opts: Record<string, string | boolean | string[] | undefined>,
        cmd: Command,
      ) => {
        if (!input) {
          throw validationError(
            "Missing input file or directory for `imgcli prep`.",
            "Usage: imgcli prep <input> -o <output>  or  imgcli prep favicon|audit ...",
          );
        }

        const outputOpts = getOutputOptions(cmd);
        const runtimeConfig = await resolveRuntimeConfig();
        const rc = runtimeConfig.projectConfig;

        const outPathFlag = typeof opts.output === "string" ? opts.output : undefined;
        const outDirFlag = typeof opts.outDir === "string" ? opts.outDir : undefined;

        if (!outPathFlag && !outDirFlag) {
          throw validationError(
            "Specify -o <output> for single-file processing or --out-dir <dir> for batch processing.",
            "Example: imgcli prep photo.png -o public/photo.webp --max-kb 200",
          );
        }

        const explicitFormat = parseRasterFormatOption(
          typeof opts.format === "string" ? opts.format : undefined,
        );
        const explicitQuality =
          typeof opts.quality === "string" ? parseQualityOption(opts.quality) : undefined;
        const explicitMaxKb =
          typeof opts.maxKb === "string"
            ? parsePositiveIntOption(opts.maxKb, "--max-kb")
            : undefined;

        const sharedPrepOpts = {
          width:
            typeof opts.width === "string"
              ? parsePositiveIntOption(opts.width, "--width")
              : undefined,
          height:
            typeof opts.height === "string"
              ? parsePositiveIntOption(opts.height, "--height")
              : undefined,
          fit: parseFitOption(typeof opts.fit === "string" ? opts.fit : undefined),
          aspect: typeof opts.aspect === "string" ? opts.aspect : undefined,
          crop: typeof opts.crop === "string" ? parseCropString(opts.crop) : undefined,
          trim: parseOptionalThreshold(opts.trim as boolean | string | undefined, "--trim"),
          stripBg: parseOptionalThreshold(
            opts.stripBg as boolean | string | undefined,
            "--strip-bg",
          ),
          stripBgForce: Boolean(opts.stripBgForce),
          flattenPalette:
            Array.isArray(opts.flatten) && opts.flatten.length > 0 ? opts.flatten : undefined,
          quality: explicitQuality,
          // Do not let imgcli.json maxKb silently override an explicit --quality unless --max-kb is also passed
          maxKb: explicitMaxKb ?? (explicitQuality !== undefined ? undefined : rc.maxKb),
          noBlur: opts.blur === false,
        };

        if (outDirFlag) {
          const batchResult = await prepBatch(input, outDirFlag, {
            ...sharedPrepOpts,
            format: explicitFormat ?? rc.format,
          });
          const { warnings, ...data } = batchResult;
          emitSuccess(
            "prep",
            data,
            outputOpts,
            (d) =>
              [
                `Processed ${d.count} file(s) into ${path.resolve(outDirFlag)}${d.skipped.length > 0 ? ` (skipped ${d.skipped.length})` : ""}:`,
                ...d.files.map(
                  (f) =>
                    `  ${f.path} (${f.width}x${f.height} ${f.format}, ${formatBytes(f.bytes)})`,
                ),
              ].join("\n"),
            warnings,
          );
          return;
        }

        const resolvedOut = runtimeConfig.resolveOutputPath(outPathFlag, path.basename(input));
        const hasOutExt = Boolean(outPathFlag && path.extname(outPathFlag));
        const result = await prepFile(input, resolvedOut, {
          ...sharedPrepOpts,
          format: explicitFormat ?? (hasOutExt ? undefined : rc.format),
        });
        const { warnings, ...data } = result;
        emitSuccess(
          "prep",
          data,
          outputOpts,
          (d) =>
            `${d.path} (${d.width}x${d.height} ${d.format}, ${formatBytes(d.bytes)}, ${d.savingsPercent >= 0 ? `-${d.savingsPercent}%` : `+${Math.abs(d.savingsPercent)}%`})`,
          warnings,
        );
      },
    );

  prep
    .command("favicon")
    .description("Generate complete 7-file favicon & PWA icon suite from an SVG or PNG")
    .argument("<input>", "Source logo SVG or high-resolution PNG")
    .option("-o, --output <dir>", "Output directory (default: ./public)", "./public")
    .option("--bg <hex>", "Background hex color for maskable icon (default: #ffffff)")
    .option("--padding <ratio>", "Safe-zone padding ratio for maskable icon, 0-0.4 (default: 0.15)")
    .addHelpText("after", '\nExample:\n  $ imgcli prep favicon logo.svg -o public --bg "#171923"')
    .action(
      async (
        input: string,
        opts: { output: string; bg?: string; padding?: string },
        cmd: Command,
      ) => {
        const outputOpts = getOutputOptions(cmd);

        let padding: number | undefined;
        if (opts.padding !== undefined) {
          padding = Number(opts.padding);
          if (!Number.isFinite(padding) || padding < 0 || padding > 0.4) {
            throw validationError(
              `Invalid --padding "${opts.padding}". Expected a number between 0 and 0.4.`,
            );
          }
        }

        const result = await generateFaviconSuite(input, opts.output, {
          background: opts.bg,
          padding,
        });

        emitSuccess("prep favicon", result, outputOpts, (d) =>
          [
            `Generated ${d.files.length} favicon/PWA files in ${d.outDir}:`,
            ...d.files.map((f) => `  ${f.name} (${f.size}, ${formatBytes(f.bytes)})`),
          ].join("\n"),
        );
      },
    );

  prep
    .command("audit")
    .description("Audit static image assets and optional source references")
    .argument("<dir>", "Public assets directory to inspect")
    .option("--max-kb <n>", "Warn when raster files exceed this KB threshold (default: 300)")
    .option(
      "--check-refs <srcDir>",
      "Check static string literal /image references in source files",
    )
    .addHelpText("after", "\nExample:\n  $ imgcli prep audit public --max-kb 300 --check-refs src")
    .action(async (dir: string, opts: { maxKb?: string; checkRefs?: string }, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const maxKb = opts.maxKb ? parsePositiveIntOption(opts.maxKb, "--max-kb") : 300;
      const result = await auditDirectory(dir, {
        maxKb,
        checkRefs: opts.checkRefs,
      });

      if (result.errors > 0) {
        if (isJsonMode(outputOpts)) {
          process.stdout.write(
            `${JSON.stringify({
              ok: false,
              command: "prep audit",
              data: result,
              error: {
                code: "AUDIT_FAILED",
                message: `Audit found ${result.errors} error(s) and ${result.warnings} warning(s).`,
                hint: "Fix broken references or corrupt/empty files reported in data.issues.",
              },
              warnings: [],
            })}\n`,
          );
        } else if (!outputOpts.quiet) {
          const lines = [
            `Audited ${result.scannedImages} image(s) (${formatBytes(result.totalBytes)}): ${result.errors} error(s), ${result.warnings} warning(s)`,
            ...result.issues.map(
              (issue) =>
                `  [${issue.severity.toUpperCase()}] ${issue.code} ${issue.file}: ${issue.message}`,
            ),
          ];
          process.stderr.write(`${lines.join("\n")}\n`);
        }
        process.exitCode = EXIT_RUNTIME;
        return;
      }

      emitSuccess("prep audit", result, outputOpts, (d) => {
        const lines = [
          `Audited ${d.scannedImages} image(s) (${formatBytes(d.totalBytes)}): 0 errors, ${d.warnings} warning(s)`,
        ];
        for (const issue of d.issues) {
          lines.push(`  [WARNING] ${issue.code} ${issue.file}: ${issue.message}`);
        }
        return lines.join("\n");
      });
    });
}
