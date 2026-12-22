import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { beastCanvasMetaPlugin } from "../packages/beast-canvas/src/vite-plugin";

export default defineConfig({
  plugins: [beastCanvasMetaPlugin({ metaDir: "src/scenes/meta" })],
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
