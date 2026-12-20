# Beast Canvas

A **WebGL2 code-to-animation library & visual Studio** built with TypeScript.

Create crisp 2D & 3D motion graphics, MathJax LaTeX visuals, media compositions (`Img`, `Svg`, `Video`), shader effects, and hardware-accelerated video exports — **zero JSX**.

---

## Quick Start

Create a new project in one command:

```bash
npm create beast-canvas@latest my-video
cd my-video
npm install
npm run dev
```

Available templates:
- **`starter`** — Reactive Circle, contour-stroke `Txt`, `Color.lerp`, signals, and `waitUntil()`
- **`3d`** — Real multi-light Blinn-Phong 3D Studio (`Cube`, `Sphere`, `Torus`, `Cylinder`, `Cone`, `Material`, per-object `viewMode`)
- **`physics`** — Projectile motion with animated topographic GLSL shader background and progressive parabolic trail

Or install the library directly:

```bash
npm install beast-canvas
```

---

## Key Features

### Visual Studio (`createStudio`)
- **Dual-canvas architecture** — dedicated `webgl2` canvas for pure rendering & clean exports, plus a `bitmaprenderer` `InteractionCanvas` overlay for gizmos, hit-testing, projected `BBox` outlines, and axis-lock guides
- **Paused by default** — Studio opens paused (`autoPlay: false`) on load/reload; pass `autoPlay: true` to autoplay
- **Motion Canvas-inspired IDE** with resizable panes, multi-track timeline, zoom/pan viewport, fixed-width jitter-free mouse/zoom/stats HUD, and `Grid` / `Safe` guides
- **Edit Mode (`E` / `Esc`)** with projected 3D `BBox` selection overlays, 4 corner + 4 edge scale handles, X/Y move arrows, snap rotation (`Shift`), hold **`X` / `Y` / `Z`** axis lock, Bezier curve handles, and live delta tooltips
- **Horizontal drag-to-scrub** directly on labels, axis badges, and number inputs (`Shift` = `0.1×`, `Alt` = `10×`)
- **Object Generator** with SVG icons, instant creation, `.obj / .stl / .glb / .gltf` model import, and copyable code output
- **Live `.meta` sync** via `beast-canvas/vite-plugin` (auto-ignored by Vite HMR so rendering never triggers reloads)
- **Multi-track Audio Timeline:** Pass one or more tracks (`audio: StudioAudioInput | StudioAudioInput[]`) to `createStudio()` for live mirrored waveforms, drag-to-pan `offsetSeconds`, per-track volume sliders, mute (`M`), and synced playback — all persisted to `.meta` along with timeline zoom and height
- **True Timeline Zoom & Navigation:** Smooth zoom from `0.25×` to `12×` shrinking/expanding ruler, scenes, events, and audio waveforms together, plus **`|◀ Home`**, **`End ▶|`**, and **`Fit`** controls directly on the play line
- **WebCodecs Video + Opus Audio Export** (WebM VP9/AV1/VP8 up to 4K 60fps with mixed **Opus Track 2 audio**, async frame-exact `Video.seekFrame()` decoding, unique random filenames + PNG frame sequences + pure-JS animated **GIF89a**) with separate Preview vs Render Size & resolution multiplier (`0.5×`–`4×`)
- **Keyboard shortcuts (`?`)** including `Space`, `←`/`→`, `B`/`I` & `N`/`O` & `X` timeline range, `E`, `Delete`/`Backspace`

### 2D, 3D & WebGL2 Engine
- **Hierarchy:** `Node` → `Shape` → `Group` / `Layout` / `Light` / 2D & 3D shapes
- **2D & Media Shapes:** `Rect` (reactive `width`/`height`/`radius`), `Circle`, `Triangle`, `Line` (reactive `from`/`to`/`start`/`end`, arrows, dashes), `BezierCurve`, `Txt` (system fonts, custom font loading, staggered Manim-style `write()`), `Code` (syntax highlighting + edit/append/replace), `Latex` (synchronous **MathJax** TeX → SVG vector rendering), **`Img`**, **`Svg`** (with `tint`), **`Video`** (with reactive `time` scrubbing)
- **3D Shapes:** `Cube`, `Sphere`, `Torus`, `Cylinder`, `Cone`, `GridFloor`, **`InstancedMesh`** (thousands of lit instances in 1 draw call), **`Mesh3D`** (`.OBJ` & ASCII/Binary `.STL`), **`loadGLTF` / `parseGLB`** (glTF 2.0 static meshes, PBR textures & node hierarchies)
- **Real Lighting, Shadows & IBL:** Multi-light Blinn-Phong (`point`, `spot` w/ soft penumbra, `directional`), 2048×2048 **PCF soft shadow mapping**, and procedural dark-studio **IBL environment reflections**
- **PBR `Material` Class:** `albedoMap`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`, `specularMap`, `alphaMap`, `displacementMap`, UV tiling/offset, and presets (`Material.metallic()`, `Material.matte()`, `Material.emissive()`)
- **5 View Modes** (global & per-object `shape.viewMode`): `solid`, `solid-wire` (clean quad-only edges on `Cube`/`Cylinder`), `wireframe`, `vertex`, `normals`
- **Effects & Shaders:** MSAA FBO rendering, 2-pass Gaussian blur, quarter-res separable bloom, grain, glitch, vignette, chromatic aberration, masking, blend modes, and custom GLSL shaders (`shaders: glsl | { fragment, uniforms }`)
- **Low-level WebGL2:** `GLContext`, `RenderObject`, `Framebuffer`, `Texture2D`, `Program`, `VertexArray`, `GLBuffer`, `ShadowMap`

### Animation, Signals & Camera
- **Coroutines & Threads:** `makeScene()`, `Thread`, `spawn()`, `join()`, `cancel()`, `all()`, `sequence()`, `chain()`, `waitFor()`, `waitUntil("event")`
- **Reactive Signals:** `createSignal()`, chained tweens (`.to()`, `.wait()`), `save()` / `restore()`, `Color.lerp()`, reactive `opacity`/`visible`, `Shape` tween helpers (`moveTo`, `rotateTo`, `scaleTo`, `fillTo`, `strokeTo`, `opacityTo`), and dual Stage 3 / legacy TypeScript decorators (`@initial`, `@signal`, `@colorSignal`, `@computed`, `@clamp`)
- **Motion & Physics:** `followPath(node, bezierCurve, duration, { orient })`, `springTo(signal, target, { stiffness, damping })`, and Manim-style presets (`write`, `unwrite`, `drawBorderThenFill`, `indicate`, `waveGlyphs`, `popIn`, `popOut`, `pulse`, `fadeIn`, `slideIn`, `typewriter`, `countTo`)
- **Camera API:** `camera.moveTo()`, `camera.zoomTo()`, `camera.lookAtTo()`, `camera.shake()`, `camera.reset()`
- **Audio:** `AudioTrack` Web Audio decoding, mirrored waveform rendering, and synced playback

---

## Example Scene

```ts
import {
  all,
  BezierCurve,
  Cone,
  Cube,
  followPath,
  GridFloor,
  InstancedMesh,
  Light,
  makeScene,
  Material,
  Sphere,
  Torus,
  Txt,
  write,
} from "beast-canvas";

export default makeScene("demo", function* (scene) {
  scene.background("#070b14");

  const key = new Light({
    kind: "directional",
    x: 360,
    y: 520,
    z: 320,
    direction: [-0.5, -0.7, -0.5],
    intensity: 1.4,
    color: "#fde68a",
    castShadow: true,
    showGlow: false,
  });

  const floor = new GridFloor({ y: -180, size: 4800, cellSize: 80 });
  const sphere = new Sphere({ x: -240, radius: 80, material: Material.metallic("#38bdf8", 0.2) });
  const cube = new Cube({ size: 130, rotationX: 22, rotationY: 36, viewMode: "solid-wire" });
  const torus = new Torus({ x: 240, radius: 68, tube: 24, fill: "#f472b6" });
  const cone = new Cone({ x: 460, radius: 60, height: 140, viewMode: "normals" });

  const path = new BezierCurve({
    p0: [-380, 180],
    p1: [-120, 320],
    p2: [120, -40],
    p3: [380, 160],
    stroke: "rgba(56,189,248,0.45)",
    lineWidth: 3,
  });

  const swarm = new InstancedMesh({ count: 60, geometry: "cube" });
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    swarm.setTransformAt(i, {
      x: Math.cos(a) * 520,
      y: Math.sin(a * 3) * 40,
      z: Math.sin(a) * 280 - 120,
      sx: 12,
      sy: 12,
      sz: 12,
    });
    swarm.setColorAt(i, "#818cf8");
  }
  swarm.commit();

  const title = new Txt({ text: "Beast Canvas", y: 380, fontSize: 64, stroke: "#38bdf8" });
  scene.add(floor, key, path, swarm, sphere, cube, torus, cone, title);

  yield* write(title, undefined, 1.4);
  yield* all(
    cube.rotation.y(396, 3.0),
    torus.rotation.x(360, 3.0),
    followPath(sphere, path, 3.0),
    scene.camera.moveTo(0, 60, 980, 3.0),
  );
});
```

---

## Project Structure

```text
beastCanvas/
├── packages/
│   ├── beast-canvas/           # Core WebGL2 engine, Studio UI & vite-plugin
│   │   └── src/
│   │       ├── animation/      # Signals, Threads, Decorators, Presets, Motion
│   │       ├── buffer/         # GLBuffer
│   │       ├── core/           # GLContext, Program, VAO, FBO, Color, BBox, Material, RenderObject
│   │       ├── renderer/       # Renderer, Camera, Lighting, ShadowMap, Environment, PostProcess, CustomShader
│   │       ├── scene/          # Scene, makeScene
│   │       ├── shapes/         # Node, Shape, Group, Layout, Light, 2D/*, 3D/*
│   │       ├── ui/             # Studio, VideoExporter, GIFExporter, AudioTrack, meta
│   │       └── vite-plugin.ts  # beast-canvas/vite-plugin
│   └── create-beast-canvas/    # npm create beast-canvas@latest CLI
├── playground/                 # Interactive demo scenes (incl. physics & black hole shader)
├── docs-site/                  # Interactive documentation website
└── docs/                       # Markdown documentation tree
```

---

## Development Commands

| Command             | Description                              |
| ------------------- | ---------------------------------------- |
| `npm run dev`          | Start the playground Studio dev server   |
| `npm run docs`         | Start the interactive docs website       |
| `npm run build:docs`   | Build static docs to `docs-site/dist/`   |
| `npm run preview:docs` | Preview the built docs website           |
| `npm run build`        | Build `beast-canvas` (`dist/` + `.d.ts`) |
| `npm run typecheck` | Run TypeScript checks across workspace   |
| `npm run lint`      | Run ESLint across library and playground |
| `npm run dev:lib`   | Watch-build the library                  |
| `npm run clean`     | Remove `packages/beast-canvas/dist`      |

---

## Packages

- **`beast-canvas`** — [npm](https://www.npmjs.com/package/beast-canvas) (`npm install beast-canvas`)
- **`create-beast-canvas`** — [npm](https://www.npmjs.com/package/create-beast-canvas) (`npm create beast-canvas@latest`)
- **Repository:** [GitHub](https://github.com/beastSandeep/beastCanvas)
- **License:** MIT
