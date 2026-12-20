# Beast Canvas

A **WebGL2 code-to-animation library & visual Studio** built with TypeScript.

## Quick Start

Scaffold a ready-to-run project:

```bash
npm create beast-canvas@latest my-video
cd my-video
npm install
npm run dev
```

Or install directly:

```bash
npm install beast-canvas
```

## Example

```ts
import {
  all,
  Circle,
  Color,
  createSignal,
  Cube,
  Easing,
  Light,
  makeScene,
  Material,
  Txt,
  write,
} from "beast-canvas";

export default makeScene("intro", function* (scene) {
  scene.background("#070b14");

  const r = createSignal(1.5);
  const accent = () => Color.lerp("#38bdf8", "#f472b6", (r() - 1.5) / 1.5);

  const key = new Light({
    kind: "directional",
    x: 300,
    y: 420,
    z: 300,
    castShadow: true,
    showGlow: false,
  });

  const ball = new Circle({ x: -220, radius: () => r() * 60, fill: accent });
  const box = new Cube({
    x: 220,
    size: 130,
    rotationX: 22,
    rotationY: 36,
    material: Material.metallic("#cbd5e1", 0.25),
  });
  const title = new Txt({ text: "Beast Canvas", y: 320, fontSize: 64, stroke: "#7dd3fc" });

  scene.add(key, ball, box, title);

  yield* write(title, undefined, 1.4, Easing.easeInOutCubic);
  yield* all(
    r(3.0, 1.8).to(1.8, 1.2),
    box.rotation.y(396, 3.0),
    scene.camera.moveTo(0, 40, 960, 3.0),
  );
});
```

## Highlights

- **Visual Studio (`createStudio`):** Dual-canvas (`webgl2` + `bitmaprenderer` `InteractionCanvas`), persisted zoomable multi-track timeline (`0.25×`–`12×`, height `110–480px`), **multi-audio waveform lanes** (drag-to-pan, per-track volume & mute), projected 3D `BBox` overlays, Edit Mode Gizmo with `X`/`Y`/`Z` axis lock, horizontal drag-to-scrub number inputs, Object Generator, `.meta` sync via `beast-canvas/vite-plugin`, and **WebCodecs Video + Opus Audio** / PNG / GIF export.
- **2D, Media & 3D Engine:** `Node`, `Group`, `Layout`, `Rect`, `Circle`, `Triangle`, `Line`, `BezierCurve`, `Txt`, `Code`, `Latex` (**MathJax**), `Img`, `Svg`, `Video`, `Cube`, `Sphere`, `Torus`, `Cylinder`, `Cone`, `GridFloor`, `InstancedMesh`, `Mesh3D` (`.OBJ`/`.STL`), `loadGLTF` / `parseGLB` (glTF 2.0).
- **Lighting & Materials:** Real multi-light Blinn-Phong (`point`, `spot`, `directional`), 2048×2048 PCF soft shadows, procedural studio IBL reflections, and PBR `Material` texture maps.
- **Animation & Audio:** Reactive signals (`opacity`, `visible`, `x`/`y`/`z`, `Rect.width`/`height`/`radius`, `Line.start`/`end`), `Shape` tweens (`moveTo`, `rotateTo`, `scaleTo`, `fillTo`, `strokeTo`, `opacityTo`), chained tweens, `Thread`/`spawn`/`join`, Stage 3 & legacy decorators (`@initial`, `@signal`, `@colorSignal`, `@computed`, `@clamp`), `followPath()`, `springTo()`, Camera animation API, Manim-style presets, and `AudioTrack`.
- **View Modes** (global & per-object `viewMode`): `solid`, `solid-wire`, `wireframe`, `vertex`, `normals`.

## Documentation

Full interactive docs live in [`docs-site/`](https://github.com/beastSandeep/beastCanvas/tree/main/docs-site) (`npm run docs` / `npm run build:docs` / `npm run preview:docs`), and markdown guides live under [`docs/`](https://github.com/beastSandeep/beastCanvas/tree/main/docs).

## License

MIT License. See [LICENSE](./LICENSE).
