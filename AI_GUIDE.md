# Beast Canvas — AI Coding Reference

This document is a concise, authoritative reference for AI coding assistants generating or modifying **Beast Canvas** scenes and library code.

---

## 1. Golden Rules (Read First)

1. **NO JSX.** Construct shapes with `new Shape({...})` and attach them via `scene.add(...)`.
2. **NO `scene.rect()` / `scene.circle()` shorthands.** Always use constructors: `new Rect(...)`, `new Circle(...)`, etc.
3. **Direct transforms (no `.transform`).** Every `Shape` and `Camera` extends `Transform`:
   - `rect.position.x(100)`, `rect.rotation.y(45)`, `rect.scale.set(2, 2, 1)`, `rect.pivot.set(-50, 0, 0)`
4. **Parallel vs Sequential Generators:**
   - `yield* anim` → **sequential** (waits until finished)
   - `yield anim` → **parallel** (forks a child `Thread` immediately and continues)
5. **NEVER modify `packages/beast-canvas/src/core/math/`** (`Matrix.ts`, `Vector.ts`).
6. **One shape class + its GLSL shaders in one file.** Do not share shader files across shapes.
7. **Always verify changes** with:
   ```bash
   npm run typecheck && npm run lint && npm run build
   ```

---

## 2. Repository Layout

```text
F:\beastCanvas\
├── packages/beast-canvas/src/
│   ├── index.ts                 # Clean barrel export
│   ├── vite-plugin.ts           # beastCanvasMetaPlugin (writes real *.meta files on disk)
│   ├── utils.ts                 # parseColor (hex, rgb(), rgba(), tuples)
│   ├── animation/
│   │   ├── Thread.ts            # Thread, ThreadGenerator, ThreadYield
│   │   ├── signal.ts            # Signal, createSignal, SignalVector3, SignalProp, TweenGenerator
│   │   ├── flow.ts              # all, any, chain, sequence, loop, waitFor, animateAxis
│   │   ├── timeEvents.ts        # TimeEventTracker, waitUntil("event")
│   │   ├── easing.ts            # Easing, cubicBezier, spring, lerp, clamp01
│   │   └── Animation.ts         # Frame loop controller
│   ├── core/
│   │   ├── Color.ts             # Color.solid/hex/rgb/rgba/linear/radial
│   │   ├── GLContext.ts         # WebGL2 context, state cache, context loss
│   │   ├── Transform.ts         # SignalVector3 position/rotation/scale/pivot
│   │   ├── Debug.ts             # Runtime GL error checks & FrameStats
│   │   ├── VertexArray.ts       # VAO wrapper
│   │   ├── Texture2D.ts         # Texture wrapper
│   │   ├── Framebuffer.ts       # Offscreen FBO (MSAA renderbuffers + blitToScreen)
│   │   ├── Program.ts           # Shader program wrapper
│   │   └── createCanvas.ts      # Optional standalone non-Studio setup
│   ├── shapes/
│   │   ├── Node.ts              # Top-level scene node (reactive x/y/z/opacity/visible)
│   │   ├── Shape.ts             # Base class (reactive fill/stroke + moveTo/rotateTo/scaleTo/fillTo/strokeTo/opacityTo)
│   │   ├── Group.ts             # Transform & opacity container
│   │   ├── 2D/
│   │   │   ├── Rect.ts          # Rounded/solid/gradient rect (reactive width/height/radius)
│   │   │   ├── Circle.ts        # SDF circle (reactive radius)
│   │   │   ├── Triangle.ts      # SDF triangle
│   │   │   ├── Line.ts          # SDF line (reactive from/to/start/end, dashes, arrows, offsets)
│   │   │   ├── BezierCurve.ts   # Cubic Bezier ribbon (p0..p3, draggable in Studio)
│   │   │   ├── Txt.ts           # Cached high-DPI canvas text (staggered Manim write())
│   │   │   ├── Code.ts          # Syntax-highlighted code block
│   │   │   ├── Latex.ts         # Synchronous MathJax (mathjax-full) TeX -> SVG -> Path2D
│   │   │   ├── Img.ts           # WebGL2 raster image (SDF radius, contain/cover/fill)
│   │   │   ├── Svg.ts           # WebGL2 inline/URL SVG (high-DPI, tint)
│   │   │   └── Video.ts         # WebGL2 HTML5 video (reactive time scrubbing)
│   │   └── 3D/
│   │       ├── Cube.ts          # 3D shaded/stroked cube (quad-only wire)
│   │       ├── Sphere.ts        # 3D UV sphere
│   │       ├── Torus.ts         # 3D torus
│   │       ├── Cylinder.ts      # 3D cylinder (quad-only wire)
│   │       ├── Cone.ts          # 3D cone
│   │       ├── Mesh3D.ts        # .OBJ / .STL loader
│   │       ├── GLTFModel.ts     # .GLB / .GLTF loader
│   │       ├── InstancedMesh.ts # GPU instancing
│   │       └── GridFloor.ts     # Infinite-feel anti-moiré 3D grid floor
│   ├── renderer/
│   │   ├── Camera.ts            # Extends Transform; perspective & orthographic
│   │   ├── PostProcess.ts       # WebGL2 effects (bloom, grain, glitch, vignette, blur, chromatic)
│   │   └── Renderer.ts          # Calls shape.syncReactiveProps() before culling, MSAA FBO + effects
│   ├── scene/
│   │   ├── Scene.ts             # Root scene container
│   │   └── makeScene.ts         # makeScene(name?, function* (scene) { ... })
│   └── ui/
│       ├── InteractionCanvas.ts # Dedicated bitmaprenderer overlay canvas for gizmos & hit-testing
│       ├── Studio.ts            # Dual-canvas Motion Canvas-style editor UI
│       ├── VideoExporter.ts     # WebCodecs WebM + File System Access PNG sequence
│       ├── GIFExporter.ts       # Pure-JS GIF89a encoder
│       ├── AudioTrack.ts        # Web Audio waveform & playback sync
│       └── meta.ts              # .meta state persistence (localStorage + Vite disk sync)
└── playground/
    ├── vite.config.ts           # Registers beastCanvasMetaPlugin({ metaDir: "src/scenes" })
    └── src/
        ├── main.ts              # Imports scenes explicitly & calls createStudio(...)
        └── scenes/
            ├── 01-intro.ts
            ├── 02-group.ts
            └── 03-circle-area.ts
```

---

## 3. Creating a Scene

```ts
import { Circle, createSignal, Line, makeScene, Txt, waitFor, waitUntil } from "beast-canvas";

export default makeScene("my-scene", function* (scene) {
  scene.background("#141414");

  const radius = createSignal(3);
  const area = createSignal(() => Math.PI * radius() * radius());
  const scale = 52;

  const areaColor = () => Color.lerp("#e13238", "#33a6ff", (area() - 28) / 22);

  const circle = new Circle({
    name: "circle",
    radius: () => radius() * scale,
    fill: areaColor,
  });

  const radiusLine = new Line({
    name: "radius-line",
    from: [0, 0],
    to: () => [circle.right().x, 0],
    lineDash: [16, 12],
    startArrow: true,
    endArrow: true,
    endOffset: 6,
    stroke: "#242424",
    lineWidth: 6,
  });

  const rLabel = new Txt({
    name: "r-label",
    text: () => `r = ${radius().toFixed(2)}`,
    x: () => circle.right().x / 2,
    y: 12,
    fontSize: 32,
    fontWeight: 700,
    fill: "#242424",
    anchorY: -1,
  });

  const aLabel = new Txt({
    name: "a-label",
    text: () => `A = ${area().toFixed(2)}`,
    y: () => circle.bottom().y - 18,
    fontSize: 34,
    fontWeight: 700,
    fill: areaColor,
    anchorY: 1,
  });

  scene.add(circle, radiusLine, rLabel, aLabel);

  // Chainable sequential tween
  yield* radius(4, 2).to(3, 2);

  // Named draggable timeline event
  yield* waitUntil("pause-point");

  // Parallel tweens (no star)
  yield circle.position.x(120, 0.8);
  yield* waitFor(1);
});
```

Register scenes in `playground/src/main.ts`:

```ts
import { createStudio } from "beast-canvas";
import intro from "./scenes/01-intro";
import group from "./scenes/02-group";
import circleArea from "./scenes/03-circle-area";

createStudio({
  canvas: "#beast-canvas",
  scenes: [circleArea, intro, group],
  width: 800,
  height: 600,
  dpr: 2,
  fps: 60,
  debug: true,
  showDebugOverlay: true,
  background: "#0b1120",
  title: "Beast Canvas Studio",
});
```

---

## 4. Signals, Tweens & Threads

### `createSignal`, `save()`/`restore()`, `createRef`
```ts
const x = createSignal(0);              // writable signal
const doubled = createSignal(() => x() * 2); // computed signal (lazy)

x();                                    // read -> 0
x(100);                                 // set immediately
x.save();                               // push current value onto stack
yield* x(200, 1.0, Easing.easeOutCubic);// tween over 1s
yield* x(200, 1.0).wait(0.3).to(0, 1.0);// chainable TweenGenerator
yield* x.restore(0.6);                  // smoothly tween back to saved value

const box = createRef<Rect>();          // optional typed ref holder
```

### Transform signals (on every `Shape` and `Camera`)
```ts
yield  rect.rotation.y(180, 1.2);       // parallel (forks child Thread)
yield* rect.position.x(150, 0.8).to(0, 0.8); // sequential + chained
yield* rect.scale.x(1.5, 0.5);
```

### Threading & Flow helpers
- `spawn(gen)` — starts a coroutine immediately and returns its `Thread` handle
- `yield* join(...threads)` — waits for spawned thread handles to finish
- `cancel(...threads)` — cancels running thread handles immediately
- `waitFor(seconds)`
- `waitUntil("event-name")` — creates a draggable marker in Studio's `Events` track, persisted in `*.meta`
- `all(...generators)` — parallel, waits for all
- `any(...generators)` — parallel, resolves on first done
- `chain(...generators)` — sequential
- `sequence(delaySeconds, ...generators)` — staggered parallel
- `loop(count, () => generator)` — repeat (`Infinity` for infinite)

### Built-in color transition
```ts
Color.lerp("#e13238", "#33a6ff", t);    // clamps t to [0, 1], returns Color
```

### Global Animation Presets (plug-and-play)
- **Any `Shape`:** `fadeIn`, `fadeOut`, `popIn`, `popOut`, `pulse`, `slideIn`, `slideOut`, `bounce`, `shake`, `spin`
- **`Txt`-specific:** `typewriter(txt, "Hello!", 1.2)`, `countTo(txt, 0, 100, 1.5, (v) => \`${v.toFixed(0)}%\`)`
- **Custom fonts:** `Txt.loadFont("MyFont", "/fonts/MyFont.woff2")` or pass `fontUrl` to `new Txt({ fontFamily: "MyFont", fontUrl: "..." })`. Supports multi-line `\n`, `lineHeight`, `textAlign`, `stroke`, and `lineWidth`.

---

## 5. Shapes Quick Reference

All shapes accept `ShapeOptions`:
`name`, `x`, `y`, `z` (`SignalProp<number>`), `rotationX`, `rotationY`, `rotationZ`, `rotation`, `scale`, `pivot`, `fill` (`SignalProp<FillInput>`), `stroke` (`SignalProp<SolidColorInput>`), `lineWidth`, `opacity`, `visible`, `renderOrder`.

All shapes expose **cardinal anchor helpers**:
- `shape.center()` → `{ x, y }`
- `shape.top()` → `{ x, y }`
- `shape.bottom()` → `{ x, y }`
- `shape.left()` → `{ x, y }`
- `shape.right()` → `{ x, y }`

| Shape | Key Extra Options | Reactive Props |
| --- | --- | --- |
| `Rect` | `width`, `height`, `radius` (corner radius) | `x/y/z`, `fill`, `stroke` |
| `Circle` | `radius` | `radius`, `x/y/z`, `fill`, `stroke` |
| `Triangle` | `width`, `height` | `x/y/z`, `fill`, `stroke` |
| `Line` | `from`, `to`, `points[]`, `start`, `end`, `endTo()`, `startTo()`, `lineDash: [dash, gap]`, `startArrow`, `endArrow`, `arrowSize`, `startOffset`, `endOffset` | `from`, `to`, `x/y/z`, `stroke` |
| `BezierCurve` | `p0`, `p1`, `p2`, `p3`, `lineWidth`, `segments` | `x/y/z`, `stroke` |
| `Txt` | `text`, `fontSize`, `fontWeight`, `fontFamily`, `fontUrl`, `lineHeight`, `textAlign`, `padding`, `anchorX`, `anchorY`, `split()` | `text`, `x/y/z`, `fill` |
| `Code` | `code`, `fontSize`, `lineHeight`, `padding`, `getLineBBox(i)`, `append()`, `replace()`, `edit()` | `x/y/z` |
| `Latex` | `tex`, `fontSize`, `padding`, `edit()`, `replace()` | `tex`, `x/y/z`, `fill` |
| `Layout` | `direction: "row" \| "column"`, `gap`, `gapTo()`, `insert()`, `removeAnimated()` | `x/y/z` |
| `Light` | `kind: "point" \| "spot"`, `radius`, `intensity`, `falloff`, `coneAngle`, `showBulb`, `intensityTo()`, `radiusTo()` | `x/y/z`, `fill`/`color` |
| `Cube` | `size` (or `width`/`height`/`depth`) | `x/y/z`, `fill`, `stroke` |
| `GridFloor` | `size`, `cellSize`, `majorEvery` | `x/y/z` |
| `Group` | container only; `group.add(...children)` | `x/y/z` |

### Shape tween shorthands & Scene variables
- `yield* shape.scaleTo(2, 1)` / `yield* shape.fillTo("#a6e3a1", 1)` / `yield* shape.opacityTo(0, 0.5)`
- `scene.scene.variables.get("--accent", "#33a6ff")` / `.set("--accent", "#f43f5e")`

### Colors & Gradients
Supported string formats in `parseColor()`: `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)`, `rgba(r, g, b, a)`, or numeric tuples.
```ts
Color.linear({
  angle: 45,
  stops: [
    { offset: 0, color: "#06b6d4" },
    { offset: 1, color: "#3b82f6" },
  ],
});

Color.radial({
  center: [0, 0],
  radius: 0.65,
  stops: [
    { offset: 0, color: "#fde047" },
    { offset: 1, color: "#f43f5e" },
  ],
});
```

---

## 6. Studio UI & Export Features

- **Left Icon Rail:** Video Settings, Scene Graph, Properties, Object Generator & Copy Code, Easing Curves (draggable Bezier + live `Position`/`Rotation`/`Color` preview), Debug & Stats, Keyboard Shortcuts (`?`).
- **Edit Mode (`E` / `Esc`):** Pauses animation, enables canvas click-to-select, transform gizmos (X/Y move arrows, center XY, rotate knob, scale corner), and draggable `BezierCurve` `p0`–`p3` handles.
- **Timeline:** Frame-snapped scrub, wheel zoom, middle-drag/Shift+wheel pan, `Shift+Drag` loop range, `F` focus playhead, draggable `waitUntil()` event pills.
- **Export (Video Settings → Rendering):** Separate `Preview` vs `Rendering` resolution/FPS, **Video (WebM)** via WebCodecs, and **Frames (PNG)** via native File System Access API (`showDirectoryPicker`).
- **`.meta` Persistence:** Auto-synced to `localStorage` AND written to `src/scenes/*.meta` on disk when `beastCanvasMetaPlugin()` is active in `vite.config.ts`.

---

## 7. Custom Components & Shapes in Playground

Same idea as Canvas Commons (`D:\Desktop\common canvas/packages/2d`), without JSX or decorators:

- **Composite component** — extend `Group`, `Circle`, or `Rect`, add child shapes with `this.add(...)`, and attach signals with `createSignal(...)`:
  ```ts
  import { Circle, CircleOptions, createSignal } from "beast-canvas";

  export class CommitDot extends Circle {
    readonly pulseSignal = createSignal(0);

    constructor(options: CircleOptions = {}) {
      super({ radius: 18, ...options });
      const ring = new Circle({
        radius: () => this.radius * (1 + this.pulseSignal() * 1.4),
        fill: "rgba(0,0,0,0)",
        stroke: () => this.fill as string,
        lineWidth: 3,
      });
      this.add(ring);
    }
  }
  ```
- **Custom WebGL2 shader shape** — extend `Shape` and implement `draw(ctx, model, viewProj, worldOpacity)` with inline GLSL shaders (one class + its shaders per file).

---

## 8. Common Pitfalls to Avoid

- Do **not** write JSX (`<Circle ... />`) — use `new Circle({ ... })` + `scene.add(...)`.
- Do **not** use `createRef()` — just hold the `const circle = new Circle(...)` variable directly.
- Do **not** import from `@motion-canvas/*` — import everything from `"beast-canvas"`.
- Do **not** edit `packages/beast-canvas/src/core/math/`.
- Always export scenes with `export default makeScene("name", function* (scene) { ... })`.
