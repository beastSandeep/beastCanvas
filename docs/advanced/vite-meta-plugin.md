# Vite `.meta` Plugin

Like Motion Canvas, Beast Canvas persists Studio settings and `waitUntil()` event offsets as `.meta` JSON files directly inside your repo during development.

## Setup (`vite.config.ts`)

```ts
import { defineConfig } from "vite";
import { beastCanvasMetaPlugin } from "../packages/beast-canvas/src/vite-plugin";

export default defineConfig({
  plugins: [beastCanvasMetaPlugin({ metaDir: "src/scenes" })],
});
```

## Generated Files

- `src/scenes/<project>.meta` — shared background/size/range, preview & rendering settings, HUD toggles, WebGL2/FBO state
- `src/scenes/<scene-name>.meta` — per-scene `waitUntil()` event offsets

Changes auto-save to `localStorage` immediately and sync to disk (debounced 200ms). On reload, Studio loads disk `.meta` automatically so your timeline, ranges, and settings stay intact across sessions.
