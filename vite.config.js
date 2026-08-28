import { defineConfig } from "vite";

export default defineConfig({
  root: "site",
  // GitHub Pages serves project sites from /<repository>/.
  base: process.env.VITE_BASE_PATH || "/oce-admin/",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
