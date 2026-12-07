import type { Command } from "commander";
import { resolveRuntimeConfig } from "../core/config.js";
import { validationError } from "../core/errors.js";
import { emitSuccess, formatBytes, logProgress } from "../core/output.js";
import {
  getMotionTemplate,
  listMotionTemplates,
  type MotionOutputFormat,
  runMotionTemplate,
} from "../engines/motion/index.js";
import { getOutputOptions, parsePositiveIntOption } from "./common.js";

function parseFloatRange(value: string | undefined, name: string): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) {
    throw validationError(`${name} must be a positive number.`);
  }
  return n;
}

function parseMotionFormat(value: string | undefined): MotionOutputFormat | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  if (clean === "mp4" || clean === "webm" || clean === "gif" || clean === "webp") {
    return clean;
  }
  throw validationError(`Unsupported --format "${value}". Supported: mp4, webm, gif, webp.`);
}

function parseThemeOption(value: string | undefined): "dark" | "light" | undefined {
  if (!value) return undefined;
  const clean = value.trim().toLowerCase();
  if (clean === "dark" || clean === "light") return clean;
  throw validationError(`Unsupported --theme "${value}". Expected "dark" or "light".`);
}

export function registerMotionCommands(program: Command): void {
  const motions = program
    .command("motions")
    .description("Browse built-in Motion Graphics & Programmatic Video templates (zero browser)");

  motions
    .command("list", { isDefault: true })
    .description("List available Motion Graphics templates")
    .option("--category <name>", "Filter by category: launch, terminal, metrics, changelog, mockup")
    .action((opts: { category?: string }, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const items = listMotionTemplates(opts.category);
      emitSuccess("motions", { count: items.length, templates: items }, outputOpts, (d) => {
        const lines = [`Available Motion Graphics Templates (${d.count}):`];
        for (const t of d.templates) {
          lines.push(
            `  ${t.id.padEnd(20)} [${t.category.padEnd(9)} | ${t.width}x${t.height} @ ${t.fps}fps · ${t.durationSec}s]  ${t.summary}`,
          );
        }
        lines.push("\nInspect details: imgcli motions info <id>");
        return lines.join("\n");
      });
    });

  motions
    .command("info")
    .description("Show parameters and example command for a motion template")
    .argument("<id>", "Template ID, e.g. motion-launch, motion-terminal, motion-metrics")
    .action((id: string, _opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const meta = getMotionTemplate(id);
      if (!meta) {
        throw validationError(
          `Unknown motion template "${id}".`,
          "Run `imgcli motions` to list all templates.",
          "UNKNOWN_MOTION_TEMPLATE",
        );
      }
      emitSuccess("motions info", meta, outputOpts, (t) => {
        const lines = [
          `${t.id} — ${t.name} (${t.width}x${t.height}, ${t.fps}fps, ${t.durationSec}s)`,
          t.summary,
          "",
          "Parameters:",
          ...t.params.map(
            (p) =>
              `  ${p.flag.padEnd(24)} ${p.required ? "[required] " : ""}${p.description}${p.defaultValue ? ` (default: ${p.defaultValue})` : ""}`,
          ),
          "",
          "Example:",
          `  $ ${t.example}`,
        ];
        return lines.join("\n");
      });
    });

  program
    .command("motion")
    .description(
      "Render a spring-physics Motion Graphics video (MP4, WebM, GIF, animated WebP) or export Remotion TSX",
    )
    .argument("<template>", "Motion template ID (run `imgcli motions` to list all)")
    .option("-o, --output <path>", "Output video path (.mp4, .webm, .gif, or zero-ffmpeg .webp)")
    .option("--format <fmt>", "Explicit output format: mp4 | webm | gif | webp")
    .option("--fps <n>", "Frames per second (5-60)")
    .option("--duration <sec>", "Clip duration in seconds (0.5-20)")
    .option("--width <px>", "Even pixel width (320-3840)")
    .option("--height <px>", "Even pixel height (240-2160)")
    .option("--poster <path>", "Also save a crisp hero poster frame (.webp/.png/.jpg)")
    .option("--export-remotion <path>", "Also write a standalone Remotion React component (.tsx)")
    .option("--title <text>", "Primary kinetic headline")
    .option("--subtitle <text>", "Supporting line or caption")
    .option("--brand <text>", "Brand or product name")
    .option("--tag <text>", "Top-right pill or window tab label")
    .option("--footer <text>", "Footer URL or label")
    .option("--cmd <text>", "Command string for launch or terminal typing demo")
    .option("--output-text <a|b|c>", "Pipe-separated terminal output lines")
    .option("--stats <v|label,...>", "Comma-separated `Value|Label` metric cards")
    .option("--bullets <a|b|c>", "Pipe-separated changelog highlights")
    .option("--release <ver>", "Release version badge for motion-changelog")
    .option("--url <text>", "Browser address bar URL for motion-browser")
    .option("--input <path>", "Input UI screenshot path for motion-browser")
    .option("--bg <preset|hex>", "Studio backdrop preset or hex color")
    .option("--accent <hex>", "Accent highlight hex color")
    .option("--theme <dark|light>", "Theme for motion-browser chrome")
    .option("--font <path>", "Custom TTF/OTF/WOFF font file")
    .action(
      async (
        template: string,
        opts: {
          output?: string;
          format?: string;
          fps?: string;
          duration?: string;
          width?: string;
          height?: string;
          poster?: string;
          exportRemotion?: string;
          title?: string;
          subtitle?: string;
          brand?: string;
          tag?: string;
          footer?: string;
          cmd?: string;
          outputText?: string;
          stats?: string;
          bullets?: string;
          release?: string;
          url?: string;
          input?: string;
          bg?: string;
          accent?: string;
          theme?: string;
          font?: string;
        },
        cmd: Command,
      ) => {
        const outputOpts = getOutputOptions(cmd);
        const runtime = await resolveRuntimeConfig();
        const format = parseMotionFormat(opts.format);
        const outPath = runtime.resolveOutputPath(opts.output, `${template}.${format ?? "mp4"}`);

        logProgress(`Rendering motion template "${template}"...`, outputOpts);

        const result = await runMotionTemplate({
          template,
          output: outPath,
          format,
          fps: opts.fps ? parsePositiveIntOption(opts.fps, "--fps") : undefined,
          duration: parseFloatRange(opts.duration, "--duration"),
          width: opts.width ? parsePositiveIntOption(opts.width, "--width") : undefined,
          height: opts.height ? parsePositiveIntOption(opts.height, "--height") : undefined,
          poster: opts.poster,
          exportRemotion: opts.exportRemotion,
          title: opts.title,
          subtitle: opts.subtitle,
          brand: opts.brand ?? runtime.projectConfig.brand,
          tag: opts.tag,
          footer: opts.footer,
          cmd: opts.cmd,
          outputText: opts.outputText,
          stats: opts.stats,
          bullets: opts.bullets,
          release: opts.release,
          url: opts.url,
          input: opts.input,
          bg: opts.bg,
          accent: opts.accent,
          theme: parseThemeOption(opts.theme),
          font: opts.font,
        });

        emitSuccess("motion", result, outputOpts, (r) => {
          const extras = [
            r.poster ? `poster: ${r.poster}` : null,
            r.remotionFile ? `remotion: ${r.remotionFile}` : null,
          ]
            .filter(Boolean)
            .join(" | ");
          return `Rendered ${r.template} -> ${r.output} (${r.width}x${r.height} @ ${r.fps}fps, ${r.frames} frames, ${formatBytes(r.bytes)}, ${r.encoder}, ${r.renderMs}ms)${extras ? `\n  ${extras}` : ""}`;
        });
      },
    );
}
