import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Command } from "commander";
import { runtimeError, validationError } from "../core/errors.js";
import { emitSuccess } from "../core/output.js";
import { fileExists, writeFileAtomic } from "../core/paths.js";
import { getOutputOptions } from "./common.js";

type SkillTarget = "claude" | "codex" | "cursor" | "agents";
type SkillScope = "project" | "global";

const ALL_TARGETS: SkillTarget[] = ["claude", "codex", "cursor", "agents"];

export async function resolveBundledSkillPath(): Promise<string> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, "../assets/skills/imgcli/SKILL.md"),
    path.resolve(here, "../../assets/skills/imgcli/SKILL.md"),
    path.resolve(here, "../../../skills/imgcli/SKILL.md"),
    path.resolve(here, "../../../../skills/imgcli/SKILL.md"),
  ];
  for (const candidate of candidates) {
    if (await fileExists(candidate)) {
      return candidate;
    }
  }
  throw runtimeError(
    "Bundled SKILL.md was not found.",
    "Reinstall @imgcli/cli or run `pnpm run build:cli` in the repository.",
    "SKILL_NOT_FOUND",
  );
}

function resolveInstallDestinations(
  targetRaw: string,
  scopeRaw: string,
  cwd: string,
): Array<{ target: SkillTarget; path: string }> {
  const scope = scopeRaw.trim().toLowerCase() as SkillScope;
  if (scope !== "project" && scope !== "global") {
    throw validationError(`Invalid --scope "${scopeRaw}". Expected "project" or "global".`);
  }

  const normalized = targetRaw.trim().toLowerCase();
  let targets: SkillTarget[];
  if (normalized === "all") {
    targets = ALL_TARGETS;
  } else if (
    normalized === "claude" ||
    normalized === "codex" ||
    normalized === "cursor" ||
    normalized === "agents"
  ) {
    targets = [normalized];
  } else {
    throw validationError(
      `Invalid --target "${targetRaw}".`,
      "Supported targets: claude, codex, cursor, agents, all.",
    );
  }

  const baseDir = scope === "global" ? os.homedir() : path.resolve(cwd);
  const folderByTarget: Record<SkillTarget, string> = {
    claude: ".claude/skills/imgcli/SKILL.md",
    codex: ".codex/skills/imgcli/SKILL.md",
    cursor: ".cursor/skills/imgcli/SKILL.md",
    agents: ".agents/skills/imgcli/SKILL.md",
  };

  return targets.map((target) => ({
    target,
    path: path.join(baseDir, folderByTarget[target]),
  }));
}

export function registerSkillCommand(program: Command): void {
  const skill = program
    .command("skill")
    .description("Locate, inspect, or install the Imgcli Agent SKILL.md");

  skill
    .command("path")
    .description("Print the path to the bundled SKILL.md")
    .action(async (_opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const skillPath = await resolveBundledSkillPath();
      emitSuccess("skill path", { path: skillPath }, outputOpts, (d) => d.path);
    });

  skill
    .command("show")
    .description("Print the contents of the bundled SKILL.md")
    .action(async (_opts: unknown, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const skillPath = await resolveBundledSkillPath();
      const content = await readFile(skillPath, "utf8");
      emitSuccess(
        "skill show",
        { path: skillPath, bytes: Buffer.byteLength(content, "utf8"), content },
        outputOpts,
        (d) => d.content.trimEnd(),
      );
    });

  skill
    .command("install")
    .description("Install SKILL.md for Claude Code, Codex, Cursor, or .agents")
    .option("--target <name>", "Target agent: claude, codex, cursor, agents, all", "agents")
    .option("--scope <scope>", "Install scope: project or global", "project")
    .addHelpText("after", "\nExample:\n  $ imgcli skill install --target all --scope project")
    .action(async (opts: { target: string; scope: string }, cmd: Command) => {
      const outputOpts = getOutputOptions(cmd);
      const sourcePath = await resolveBundledSkillPath();
      const content = await readFile(sourcePath, "utf8");
      const destinations = resolveInstallDestinations(opts.target, opts.scope, process.cwd());

      const installed: Array<{ target: SkillTarget; path: string }> = [];
      for (const dest of destinations) {
        await writeFileAtomic(dest.path, content);
        installed.push(dest);
      }

      emitSuccess(
        "skill install",
        { scope: opts.scope, source: sourcePath, installed },
        outputOpts,
        (d) =>
          [
            `Installed Imgcli SKILL.md (${d.scope} scope):`,
            ...d.installed.map((entry) => `  [${entry.target}] ${entry.path}`),
          ].join("\n"),
      );
    });
}
