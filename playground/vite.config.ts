import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "beast-canvas": fileURLToPath(
        new URL("../packages/beast-canvas/src/index.ts", import.meta.url),
      ),
    },
  },

  server: {
    port: 5173,
    open: true,
  },
});
