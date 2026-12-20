# Vite `.meta` Plugin

Like Motion Canvas, Beast Canvas persists Studio settings and `waitUntil()` event offsets as `.meta` JSON files directly inside your repo during development.

## Setup (`vite.config.ts`)

```ts
import { defineConfig } from "vite";
import { beastCanvasMetaPlugin } from "beast-canvas/vite-plugin";

export default defineConfig({
  plugins: [beastCanvasMetaPlugin({ metaDir: "src/scenes" })],
});
```

The plugin also:
- Ignores `**/*.meta` in `server.watch.ignored` so updating markers never reloads the page during export.
- Defines `PACKAGE_VERSION` in both `define` and `optimizeDeps.esbuildOptions.define` so `mathjax-full` runs cleanly in browsers without `require is not defined`.

## Generated Files

- `src/scenes/<project>.meta` — shared background/size/range, preview & rendering settings, HUD toggles, WebGL2/FBO state
- `src/scenes/<scene-name>.meta` — per-scene `waitUntil()` event offsets

Changes auto-save to `localStorage` immediately and sync to disk (debounced 200ms). On reload, Studio loads disk `.meta` automatically so your timeline, ranges, and settings stay intact across sessions.
