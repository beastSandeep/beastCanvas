# Beast Canvas Documentation

Welcome to **Beast Canvas** — a TypeScript **WebGL2** code-to-animation engine and visual studio inspired by Motion Canvas and Canvas Commons, with zero JSX required.

---

## Documentation Index

### Getting Started
- [Quickstart](./getting-started/quickstart.md) — Create your first scene and launch Studio
- [Signals](./getting-started/signals.md) — `createSignal`, computed signals, `save()`/`restore()`, reactive props
- [Flow & Threads](./getting-started/flow.md) — `yield` vs `yield*`, `all`, `sequence`, `loop`, `spawn`/`join`/`cancel`
- [Time Events](./getting-started/time-events.md) — `waitUntil("event")`, draggable markers, `.meta` sync
- [Positioning & Anchors](./getting-started/positioning.md) — Direct transforms, `pivot`, `.top()`/`.bottom()`/`.left()`/`.right()`
- [Hierarchy & Layout](./getting-started/hierarchy.md) — `Group` and auto-layout `Layout` containers
- [Rendering & Export](./getting-started/rendering.md) — Preview vs Rendering resolution, WebCodecs WebM, PNG sequences

### Components & Shapes
- [2D & 3D Shapes](./components/shapes.md) — `Rect`, `Circle`, `Triangle`, `Line`, `Cube`, `GridFloor`
- [Bezier Curve](./components/bezier.md) — `BezierCurve` + Edit Mode control handles
- [Text (`Txt`)](./components/text.md) — Custom fonts, system font picker, `split()`, `typewriter`, `countTo`
- [Code](./components/code.md) — Syntax highlighting, `getLineBBox()`, `append()`, `replace()`
- [LaTeX (`Latex`)](./components/latex.md) — MathJax-powered synchronous TeX → SVG vector rendering
- [Images, SVG & Video](./components/media.md) — `Img`, `Svg`, `Video` with SDF rounded corners, `fit`, `tint`, and reactive `time` scrubbing
- [Lights (`Light`)](./components/lights.md) — Additive `point` and `spot` WebGL2 lights
- [Custom Components](./components/custom-components.md) — Composite components & custom WebGL2 shader shapes

### Interactive Documentation Site
Run the interactive web docs locally:
```bash
npm run docs          # dev server for docs-site/
npm run build:docs    # static build to docs-site/dist/
npm run preview:docs  # preview the built docs-site
```

### Advanced
- [Effects & FBO Pipeline](./advanced/effects-and-fbo.md) — MSAA FBO, `scene.effects`, per-shape `shape.fx`, separable Gaussian blur/bloom
- [Masking, Blend Modes & Filters](./advanced/masking-and-filters.md) — Alpha masking, composite operations, `contrast`/`grayscale`/`sepia`/`invert`/`hue`
- [Custom Per-Shape Shaders](./advanced/custom-shaders.md) — Attach GLSL fragment shaders + uniforms to any shape
- [Colors & Gradients](./advanced/colors-and-gradients.md) — `Color.lerp`, linear & radial gradients
- [Vite `.meta` Plugin](./advanced/vite-meta-plugin.md) — Persist studio settings & event offsets to disk

---

> Also see [AI_GUIDE.md](../AI_GUIDE.md) for a compact single-page cheat sheet designed for AI coding assistants.
