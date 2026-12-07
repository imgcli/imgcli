import { defineConfig } from "tsdown";

export default defineConfig({
  entry: {
    cli: "src/cli.ts",
    index: "src/index.ts",
  },
  format: ["esm"],
  fixedExtension: false,
  target: "node20",
  clean: true,
  dts: true,
  sourcemap: false,
  deps: {
    neverBundle: ["sharp", "satori"],
  },
});
