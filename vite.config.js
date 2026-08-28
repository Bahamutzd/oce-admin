import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig({
  root: "site",
  plugins: [vue()],
  // GitHub Pages serves project sites from /<repository>/.
  base: process.env.VITE_BASE_PATH || "/oce-admin/",
  build: {
    outDir: "../dist",
    emptyOutDir: true,
  },
});
