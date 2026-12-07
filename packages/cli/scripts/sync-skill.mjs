import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const cliRoot = path.resolve(here, "..");
const repoRoot = path.resolve(cliRoot, "../..");

const skillSrc = path.join(repoRoot, "skills", "imgcli", "SKILL.md");
const skillDest = path.join(cliRoot, "assets", "skills", "imgcli", "SKILL.md");

await mkdir(path.dirname(skillDest), { recursive: true });
await copyFile(skillSrc, skillDest);

const licenseSrc = path.join(repoRoot, "LICENSE");
const licenseDest = path.join(cliRoot, "LICENSE");
await copyFile(licenseSrc, licenseDest);

// Verify YAML frontmatter is present in SKILL.md
const text = await readFile(skillDest, "utf8");
if (!text.startsWith("---\n") || !text.includes("name:") || !text.includes("description:")) {
  throw new Error("skills/imgcli/SKILL.md is missing valid YAML frontmatter (name + description).");
}

// Sync minimal OFL Latin .woff fonts (~158 KB total) into assets/fonts/ for deterministic Satori recipes
const fontsDir = path.join(cliRoot, "assets", "fonts");
await mkdir(fontsDir, { recursive: true });

const fontFiles = [
  ["@fontsource/inter/files/inter-latin-400-normal.woff", "inter-400.woff"],
  ["@fontsource/inter/files/inter-latin-600-normal.woff", "inter-600.woff"],
  ["@fontsource/inter/files/inter-latin-700-normal.woff", "inter-700.woff"],
  [
    "@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff",
    "jetbrains-mono-500.woff",
  ],
  [
    "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff",
    "instrument-serif-400.woff",
  ],
  [
    "@fontsource/instrument-serif/files/instrument-serif-latin-400-italic.woff",
    "instrument-serif-400-italic.woff",
  ],
];

for (const [srcRel, destName] of fontFiles) {
  const src = path.join(cliRoot, "node_modules", srcRel);
  const dest = path.join(fontsDir, destName);
  await copyFile(src, dest);
}
