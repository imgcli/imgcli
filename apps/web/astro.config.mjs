import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://imgcli.com",
  output: "static",
  build: {
    format: "file",
  },
  trailingSlash: "never",
});
