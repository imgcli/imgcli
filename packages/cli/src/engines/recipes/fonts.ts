import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runtimeError, validationError } from "../../core/errors.js";
import { fileExists } from "../../core/paths.js";

export interface LoadedFont {
  name: string;
  data: Buffer;
  weight: 400 | 500 | 600 | 700;
  style: "normal" | "italic";
}

let cachedBundledFonts: LoadedFont[] | undefined;

async function resolveFontDir(): Promise<string> {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, "../assets/fonts"),
    path.resolve(here, "../../assets/fonts"),
    path.resolve(here, "../../../assets/fonts"),
    path.resolve(here, "../../../../packages/cli/assets/fonts"),
  ];
  for (const dir of candidates) {
    if (await fileExists(path.join(dir, "inter-400.woff"))) {
      return dir;
    }
  }
  // Dev fallback directly to @fontsource in node_modules
  const nm = path.resolve(here, "../../../node_modules/@fontsource");
  if (await fileExists(path.join(nm, "inter/files/inter-latin-400-normal.woff"))) {
    return nm;
  }
  throw runtimeError(
    "Bundled typography assets were not found.",
    "Reinstall @imgcli/cli or run `pnpm run build:cli` to sync bundled OFL fonts.",
    "FONTS_NOT_FOUND",
  );
}

export async function loadRecipeFonts(customFontPath?: string): Promise<LoadedFont[]> {
  if (!cachedBundledFonts) {
    const dir = await resolveFontDir();
    const isNodeModules = dir.endsWith("@fontsource");
    const readFont = async (bundledName: string, nmRel: string) =>
      readFile(isNodeModules ? path.join(dir, nmRel) : path.join(dir, bundledName));

    const [inter400, inter600, inter700, mono500, serif400, serifItalic] = await Promise.all([
      readFont("inter-400.woff", "inter/files/inter-latin-400-normal.woff"),
      readFont("inter-600.woff", "inter/files/inter-latin-600-normal.woff"),
      readFont("inter-700.woff", "inter/files/inter-latin-700-normal.woff"),
      readFont(
        "jetbrains-mono-500.woff",
        "jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff",
      ),
      readFont(
        "instrument-serif-400.woff",
        "instrument-serif/files/instrument-serif-latin-400-normal.woff",
      ),
      readFont(
        "instrument-serif-400-italic.woff",
        "instrument-serif/files/instrument-serif-latin-400-italic.woff",
      ),
    ]);

    cachedBundledFonts = [
      { name: "Inter", data: inter400, weight: 400, style: "normal" },
      { name: "Inter", data: inter600, weight: 600, style: "normal" },
      { name: "Inter", data: inter700, weight: 700, style: "normal" },
      { name: "JetBrains Mono", data: mono500, weight: 500, style: "normal" },
      { name: "Instrument Serif", data: serif400, weight: 400, style: "normal" },
      { name: "Instrument Serif", data: serifItalic, weight: 400, style: "italic" },
    ];
  }

  if (!customFontPath) {
    return cachedBundledFonts;
  }

  const resolvedCustom = path.resolve(customFontPath);
  if (!(await fileExists(resolvedCustom))) {
    throw validationError(
      `Custom font file not found: ${resolvedCustom}`,
      undefined,
      "FILE_NOT_FOUND",
    );
  }
  const customData = await readFile(resolvedCustom);
  return [
    { name: "CustomFont", data: customData, weight: 400, style: "normal" },
    { name: "CustomFont", data: customData, weight: 600, style: "normal" },
    { name: "CustomFont", data: customData, weight: 700, style: "normal" },
    ...cachedBundledFonts,
  ];
}
