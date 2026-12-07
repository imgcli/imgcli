import { Command, CommanderError } from "commander";
import { registerConfigCommand } from "./commands/config.js";
import { registerGenCommand } from "./commands/gen.js";
import { registerInitCommand } from "./commands/init.js";
import { registerMotionCommands } from "./commands/motion.js";
import { registerPrepCommand } from "./commands/prep.js";
import { registerRecipeCommands } from "./commands/recipes.js";
import { registerSkillCommand } from "./commands/skill.js";
import { registerStockCommand } from "./commands/stock.js";
import { EXIT_OK, EXIT_VALIDATION, toImgcliError, validationError } from "./core/errors.js";
import { emitError, type OutputOptions } from "./core/output.js";

export const CLI_VERSION = "1.0.0";

const SUBCOMMANDS_BY_PARENT: Record<string, Set<string>> = {
  recipes: new Set(["list", "info"]),
  motions: new Set(["list", "info"]),
  stock: new Set(["search", "get"]),
  prep: new Set(["optimize", "favicon", "audit"]),
  config: new Set(["get", "set", "list", "doctor"]),
  skill: new Set(["path", "show", "install"]),
};

const OPTIONAL_NUMERIC_FLAGS = new Set(["--strip-bg", "--trim"]);
const NUMERIC_TOKEN_REGEX = /^\d+(?:\.\d+)?$/;

export function createProgram(): Command {
  const program = new Command();

  program
    .name("imgcli")
    .description("Premium Visual Assets CLI for AI Agents — images, motion graphics, and videos")
    .version(CLI_VERSION, "-v, --version", "Print imgcli version")
    .option("--json", "Force structured JSON output")
    .option("--human", "Force compact human-readable output")
    .option("-q, --quiet", "Suppress human stdout and stderr progress logs")
    .addHelpText(
      "after",
      [
        "",
        "Core workflow:",
        '  $ imgcli make og-ambient --brand "Acme" --title "Ship sharper visuals" -o public/og.webp',
        '  $ imgcli motion motion-launch --brand "Acme" --title "Launch v1.0" -o launch.mp4',
        '  $ imgcli motion motion-terminal --title "Terminal Demo" -o demo.mp4 --export-remotion Demo.tsx',
        '  $ imgcli make shot-browser --input raw.png --url "acme.dev" --bg aurora -o mockup.webp',
        '  $ imgcli stock get "minimal workspace" -o public/images/hero.webp --aspect 16:9 --max-kb 180',
        "  $ imgcli prep favicon logo.svg -o public",
        "  $ imgcli prep audit public --max-kb 300 --check-refs src",
        "",
        "Exit codes: 0 ok | 1 runtime/network/audit error | 2 validation error | 3 auth error",
        "Docs & Visual Catalog: https://imgcli.com",
      ].join("\n"),
    );

  registerRecipeCommands(program);
  registerMotionCommands(program);
  registerStockCommand(program);
  registerGenCommand(program);
  registerPrepCommand(program);
  registerInitCommand(program);
  registerConfigCommand(program);
  registerSkillCommand(program);

  return program;
}

/**
 * Prevent Commander optional-argument flags (`--strip-bg [tolerance]`, `--trim [threshold]`)
 * from greedily swallowing positional `<input>` or `<prompt>` arguments when no number follows.
 */
function normalizeOptionalNumericFlags(argv: string[]): string[] {
  const result = argv.slice(0, 2);
  let pastDoubleDash = false;
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i] ?? "";
    if (token === "--") {
      pastDoubleDash = true;
      result.push(token);
      continue;
    }
    if (!pastDoubleDash && OPTIONAL_NUMERIC_FLAGS.has(token)) {
      const next = argv[i + 1];
      if (!next || !NUMERIC_TOKEN_REGEX.test(next)) {
        result.push(`${token}=true`);
        continue;
      }
    }
    result.push(token);
  }
  return result;
}

function inferCommandName(argv: string[]): string {
  const positionals: string[] = [];
  for (let i = 2; i < argv.length; i += 1) {
    const token = argv[i] ?? "";
    if (token === "--") break;
    if (token.startsWith("-")) continue;
    positionals.push(token);
  }
  const first = positionals[0];
  if (!first) {
    return "imgcli";
  }
  const knownSubs = SUBCOMMANDS_BY_PARENT[first];
  const second = positionals[1];
  if (knownSubs && second && knownSubs.has(second)) {
    return second === "optimize" ? first : `${first} ${second}`;
  }
  return first;
}

function parseRawOutputOptions(argv: string[]): OutputOptions {
  return {
    json: argv.includes("--json"),
    human: argv.includes("--human"),
    quiet: argv.includes("--quiet") || argv.includes("-q"),
  };
}

function configureTree(cmd: Command): void {
  cmd.exitOverride();
  cmd.configureOutput({
    writeErr: () => {
      // Errors are emitted consistently via emitError() below
    },
  });
  for (const sub of cmd.commands) {
    configureTree(sub);
  }
}

export async function runCli(argv: string[] = process.argv): Promise<number> {
  process.exitCode = undefined;
  const program = createProgram();
  configureTree(program);

  if (argv.length <= 2) {
    program.outputHelp();
    return EXIT_OK;
  }

  const normalizedArgv = normalizeOptionalNumericFlags(argv);

  try {
    await program.parseAsync(normalizedArgv);
    return typeof process.exitCode === "number" ? process.exitCode : EXIT_OK;
  } catch (error) {
    const rawOpts = parseRawOutputOptions(argv);
    const commandName = inferCommandName(argv);

    if (error instanceof CommanderError) {
      if (error.exitCode === 0) {
        return EXIT_OK;
      }
      // Subcommand group invoked with no subcommand (e.g. `imgcli stock`) triggers `commander.help`
      if (error.code === "commander.help") {
        const group = program.commands.find((c) => c.name() === commandName);
        if (group) {
          group.outputHelp();
        } else {
          program.outputHelp();
        }
        return EXIT_OK;
      }
      const cleanMessage = error.message.replace(/^error:\s*/i, "").trim();
      const wrapped = validationError(
        cleanMessage,
        `Run \`imgcli ${commandName === "imgcli" ? "" : `${commandName} `}--help\` for usage.`,
      );
      emitError(commandName, wrapped, rawOpts);
      return EXIT_VALIDATION;
    }

    const wrapped = toImgcliError(error);
    emitError(commandName, wrapped, rawOpts);
    return wrapped.exitCode;
  }
}
