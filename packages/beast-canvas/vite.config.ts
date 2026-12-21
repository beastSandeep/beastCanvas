import { defineConfig } from "vite";

export default defineConfig({
  build: {
    lib: {
      entry: {
        "beast-canvas": "src/index.ts",
        "vite-plugin": "src/vite-plugin.ts",
      },
      formats: ["es"],
    },
    rollupOptions: {
      external: ["node:fs", "node:path", /^mathjax-full(\/|$)/, "svg-parser"],
    },
    sourcemap: true,
  },
});
