# How Beast Canvas Works — 3D WebGL2 Architecture & Render Pipeline

A visual walkthrough of the 3D WebGL2 drawing blueprint in [`playground/src/reference-2d.ts`](file:///F:/beastCanvas/playground/src/reference-2d.ts) and how each layer maps to [`packages/beast-canvas/src/`](file:///F:/beastCanvas/packages/beast-canvas/src).

> **New to WebGL2?** Read [`WEBGL2_DEEP_DIVE.md`](file:///F:/beastCanvas/WEBGL2_DEEP_DIVE.md) first for a from-scratch explanation of RAM vs. VRAM, VBOs, VAOs, attribute/uniform locations, and a property-by-property walkthrough of every class in `reference-2d.ts`.

---

## 1. Big Picture: Layer Architecture

```mermaid
flowchart TB
    App["Your Scene Code (run3DDrawingReference)"]
    Scene["Scene (shapes[], background)"]
    Cam["Camera (perspective / orthographic, viewProj)"]
    Shapes["3D Shapes (Rect, Circle, Line, Triangle, Cube, GridFloor, ShaderPlane)"]
    Trans["Transform3D (x, y, z, rotX/Y/Z, scaleX/Y/Z -> Model Matrix4)"]
    Res["SharedResources (quadVao, cubeVao, 6 Programs)"]
    GL["Thin WebGL2 Layer (GLContext, GLBuffer, VertexArray, Program, MSAAFramebuffer)"]
    GPU["WebGL2 GPU Context"]

    App --> Scene
    App --> Cam
    Scene --> Shapes
    Shapes --> Trans
    Shapes --> Res
    Res --> GL
    GL --> GPU
```

### Core Idea
1. **Everything lives in 3D space** (`x, y, z` + `rotationX/Y/Z` + `scaleX/Y/Z`).
2. **Flat by default:** Objects start with `rotationX = 0, rotationY = 0` on the XY plane, and `Camera` starts at `(0, 0, z)` looking straight down `-Z` — so 2D layouts look crisp immediately, while any 3D tilt or camera orbit works seamlessly.
3. **Zero per-shape buffer duplication for SDF shapes:** `Rect`, `Circle`, `Line`, and `GridFloor` all share **one unit quad VAO** (`quadVao`) and pass size/radius/colors as uniforms.

---

## 2. How a Single Frame Renders (`Renderer3D.render`)

```mermaid
flowchart TD
    Start(["renderer.render(scene, camera)"])
    BindFBO["Bind MSAAFramebuffer (4x multisample color + depth RBOs)"]
    State["Set Blend=alpha, CullFace=none"]
    Clear["ctx.clear(scene.background) (Color + Depth buffers)"]
    ViewProj["Compute viewMatrix & viewProjMatrix = P * V"]
    Filter["Filter visible shapes (visible && opacity > 0)"]
    CalcZ["Compute modelMatrix & camera viewZ for each shape"]
    Pass0["Pass 0: Screen-Space Backdrops (ShaderPlane, depthTest/Write = false)"]
    Pass1["Pass 1: Opaque 3D Shapes (depthTest = true, depthWrite = true)"]
    Sort["Sort transparent shapes back-to-front by viewZ"]
    Pass2["Pass 2: Transparent / SDF / Grid Shapes (depthWrite = false)"]
    Resolve["Blit msaaFbo -> resolveFbo (hardware MSAA resolve to RGBA8 texture)"]
    Present["Present resolveTexture onto canvas screen via presentProgram"]
    Done(["Frame Complete"])

    Start --> BindFBO --> State --> Clear --> ViewProj --> Filter --> CalcZ
    CalcZ --> Pass0 --> Pass1 --> Sort --> Pass2 --> Resolve --> Present --> Done
```

### Why Three Passes?
- **Pass 0 (Screen-Space Backdrop, `depthTest = false`, `depthWrite = false`):** `ShaderPlane` with `screenSpace: true` fills the viewport behind everything regardless of camera position/zoom.
- **Pass 1 (Opaque, `depthWrite = true`):** Solid objects (like an opaque `Cube` or `Rect`, or a 3D world-space `ShaderPlane`) write to the depth buffer so closer pixels automatically occlude farther ones.
- **Pass 2 (Transparent / SDF / `GridFloor`, `depthWrite = false`):** Alpha-blended shapes must be drawn **farthest-to-nearest** (`viewZ` ascending, since `-Z` is in front of the camera). Disabling `depthWrite` prevents transparent pixels (and SDF anti-aliased edges) from blocking shapes behind them, while `depthTest = true` still lets opaque objects in Pass 1 properly occlude them.

---

## 3. Thin WebGL2 Wrapper (`GLContext`, `GLBuffer`, `VertexArray`, `Program`)

```mermaid
flowchart LR
    Ctx["GLContext (State Cache + Factory)"] --> Buf["GLBuffer (VBO / EBO / UBO)"]
    Ctx --> VAO["VertexArray (Attribute Pointers + Index Buffer)"]
    Ctx --> Prog["Program (Compile + Link + Introspect Uniforms)"]
    Buf -->|bound into| VAO
```

| Class | Responsibility | Key Detail |
| :--- | :--- | :--- |
| **`GLContext`** | Owns `WebGL2RenderingContext`, DPR resize, and state cache | Skips redundant `useProgram`, `bindVertexArray`, `blendFunc`, `depthMask`, and `cullFace` calls |
| **`GLBuffer`** | Wraps `WebGLBuffer` (`"vertex" \| "index" \| "uniform"`) | Supports `setData` (`"static" \| "dynamic" \| "stream"`), `setSubData`, and `dispose()` |
| **`VertexArray`** | Wraps `WebGLVertexArrayObject` (VAO) | Stores attribute layouts (`stride`, `offset`, `divisor`) and binds `ELEMENT_ARRAY_BUFFER` inside the VAO |
| **`Program`** | Compiles VS/FS, links, cleans up shaders, introspects | Uses `gl.getActiveUniform` on `link()` so `setUniforms({ uMVP, uFill })` auto-dispatches by GLSL type and safely ignores stripped uniforms |
| **`MSAAFramebuffer`** | Offscreen hardware MSAA render target + resolve texture | Draws to multisampled `RGBA8` / `DEPTH_COMPONENT24` renderbuffers, then blits to a single-sample `WebGLTexture` |

---

## 4. Mental Model: How to Manage the GPU (VRAM & State Machine)

### Rule 1 — Handles Are Tickets, Not Data (Memory Lifecycle)
JavaScript arrays (`Float32Array`, `Uint16Array`) live in **CPU RAM**. Calling `gl.createBuffer()`, `gl.createVertexArray()`, `gl.createProgram()`, or `gl.createTexture()` allocates memory in **GPU VRAM** and returns an opaque handle (`WebGLBuffer`, `WebGLVertexArrayObject`, etc.).

```text
CPU (JavaScript)                         GPU (VRAM)
────────────────                         ──────────
new Float32Array([...])                  [raw vertex bytes]  <── WebGLBuffer
new Uint16Array([0,1,2...])              [index bytes]       <── WebGLBuffer
vertex shader + fragment shader   ──►    [compiled program]  <── WebGLProgram
canvas / image                    ──►    [pixel mipmaps]     <── WebGLTexture
```

- **GC does NOT free VRAM:** Everything created with `gl.create*()` stays in GPU memory until you explicitly call `gl.delete*()` (wrapped as `.dispose()`).

### Rule 2 — WebGL2 Is a Global Workbench (State Machine)
WebGL2 has no `draw(buffer, shader)` call. Instead, `gl.drawElements()` reads **whatever is currently plugged into the GPU's global slots**:
- Active Program (`gl.useProgram`)
- Active VAO (`gl.bindVertexArray`)
- Active Blend / Depth / Cull flags (`gl.enable`, `gl.depthMask`, `gl.cullFace`)

`GLContext` tracks these active slots so state never leaks between shapes and redundant driver calls are skipped.

### Rule 3 — How VBO, Index Buffer, and VAO Wire Together
- **VBO (`ARRAY_BUFFER`):** Raw byte array on the GPU — has no concept of positions, normals, or UVs on its own.
- **Index Buffer (`ELEMENT_ARRAY_BUFFER`):** List of triangle corner indices (`[0, 1, 2, 0, 2, 3]`).
- **VAO (`VertexArray`):** The **wiring diagram** on the GPU storing which VBO feeds each `layout(location = N)`, byte `stride` & `offset`, **and** which Index Buffer is attached.
  - *Trap 1:* Always call `vao.bind()` **before** binding `ELEMENT_ARRAY_BUFFER`, otherwise you attach the index buffer to the wrong VAO.
  - *Trap 2:* `stride` and `offset` are in **bytes**, not floats (`1 float = 4 bytes`, so 8 floats/vertex = `stride: 32`).

### Rule 4 — Upload Heavy Data Once, Update Uniforms Per Frame
| Frequency | What Goes Here | Examples |
| :--- | :--- | :--- |
| **Once (Cached)** | Shader compilation, VAOs, static vertex/index buffers | `SharedResources` cached via `WeakMap<GLContext, ...>` |
| **Only on change** | Dynamic vertex edits or canvas/image texture uploads | `buffer.setSubData(...)`, `Text` → `Texture2D` |
| **Every frame** | Tiny uniforms (`uMVP`, `uFill`, `uTime`) + `drawElements` | `Rect`, `Circle`, `Cube`, `ShaderPlane` |

### Debugging GPU State
Install the **Spector.js** browser extension (Chrome/Edge) to capture any single frame and inspect every `drawElements` call, active WebGL state slots, VAO attribute tables, VRAM buffer values, and uploaded uniforms.

---

## 5. 3D Transform & Camera Projection Control

### `Transform3D` Matrix Order
`Matrix4` in [`Matrix.ts`](file:///F:/beastCanvas/packages/beastCanvas/src/core/math/Matrix.ts) post-multiplies matrices, so calls execute right-to-left on vertices:

```text
Model = Identity * Translate(x, y, z) * RotateZ(rz) * RotateY(ry) * RotateX(rx) * Scale(sx, sy, sz)
```

This scales the shape first, rotates around X → Y → Z in local space, and finally places it at `(x, y, z)` in world space.

### `Camera` Projection Modes
1. **`"perspective"`:** Uses `setPerspective(fov, aspect, near, far)`.
   - Calling `camera.fitViewportHeight(height)` sets:
     ```text
     z = (height / 2) / tan(fov / 2)
     ```
     For `height = 600` and `fov = 45°`, `z ≈ 724.264`. At `z = 0`, **1 world unit equals 1 CSS pixel**, matching orthographic size while giving true 3D perspective when objects move in `z` or rotate in X/Y.
2. **`"orthographic"`:** Uses `setOrtho(-W/2/zoom, W/2/zoom, -H/2/zoom, H/2/zoom, orthoNear, orthoFar)` — no foreshortening regardless of `z`.
3. **Aiming:** Uses `setLookAt(...)` when `camera.lookAt(x, y, z)` is active, or inverse Euler rotation + translation when `target` is `null`.

---

## 6. How Every Shape Renders on the GPU

| Shape | Geometry / VAO | Draw Call | Fragment Technique |
| :--- | :--- | :--- | :--- |
| **`Rect`** | Shared `quadVao` (4 verts, 6 indices) | `drawElements` | `sdRoundedBox` SDF + Euclidean AA + Porter-Duff border stroke + `evalFill` gradients |
| **`Circle`** | Shared `quadVao` (4 verts, 6 indices) | `drawElements` | `sdCircle` SDF + Euclidean AA + Porter-Duff border stroke + `evalFill` gradients |
| **`Line`** | Shared `quadVao` (4 verts, 6 indices) | `drawElements` | `sdSegment` capsule SDF between `from` & `to` + Euclidean AA |
| **`GridFloor`** | Shared `quadVao` (XZ plane) | `drawElements` | Procedural minor/major grid + X/Z axes + anti-moiré Nyquist fade + radial fade |
| **`ShaderPlane`** | Shared `quadVao` (3D plane or screen-space) | `drawElements` | Built-in FBM aurora/nebula shader art (`uTime`, `uColorA/B/C`) or custom fragment GLSL |
| **`Cube`** | Shared `cubeVao` (24 verts, 36 indices) | `drawElements` | Directional face lighting (`uNormalMatrix`) + Euclidean UV edge outline + `evalFill` gradients |
| **`Triangle`** | Per-shape `VertexArray` (3 verts: pos + UV + barycentric) | `drawArrays` | Solid color or gradient + barycentric edge stroke (`meshProgram`) |

### Why SDF Shapes Look Crisp at Any Zoom
Instead of approximating curves with dozens of triangles, `Rect`, `Circle`, and `Line` compute exact pixel distance `d` to the shape boundary inside the fragment shader:

```mermaid
flowchart LR
    V["Vertex Shader: vLocalPos = aPosition * uQuadSize"] --> D["Fragment Shader: d = sdShape(vLocalPos)"]
    D --> AA["aa = 0.5 * length(dFdx(d), dFdy(d))"]
    AA --> Mask["fillMask = 1.0 - smoothstep(-aa, aa, d)"]
    Mask --> Stroke["Porter-Duff stroke OVER fill at abs(d) - lineWidth * 0.5"]
    Stroke --> Discard["if (finalAlpha <= 0.001) discard;"]
```

- `d < 0`: inside the shape
- `d == 0`: exact edge
- `d > 0`: outside (`discard` prevents transparent quad corners from writing to depth or blocking shapes behind them)
- **Euclidean `0.5 * length(vec2(dFdx(d), dFdy(d)))`:** Gives an exact 1-pixel rotation-invariant AA edge (no 1.414× swelling at 45°), while Porter-Duff `stroke OVER fill` keeps outer stroke edges free of fill color bleed.

### Framebuffer Anti-Aliasing (`MSAAFramebuffer`)
SDF anti-aliasing smooths `Rect`, `Circle`, `Line`, and `GridFloor` inside the fragment shader, **but** geometric mesh edges like [`Triangle`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L1764) and [`Cube`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L1822) silhouettes need **hardware MSAA** when rendering into offscreen framebuffers:

```mermaid
flowchart LR
    Scene["Scene Draws (Pass 0, 1, 2)"] --> MSAA["msaaFbo (4x RGBA8 + Depth RBOs)"]
    MSAA -->|gl.blitFramebuffer| Res["resolveFbo (Single-sample RGBA8 Texture, NEAREST)"]
    Res -->|presentProgram| Screen["Default Canvas Screen (null)"]
```

- **Why two FBOs instead of blitting directly to the screen?** WebGL2 forbids `gl.blitFramebuffer` from a multisampled FBO directly into a browser canvas backbuffer if the backbuffer itself is already multisampled or has a mismatched format. Resolving `msaaFbo` → `resolveFbo` (`WebGLTexture` with `gl.NEAREST` for exact 1:1 pixel copy without grid blurring) works reliably on every GPU **and** gives you a single-sample texture ready for screen presentation or post-processing effects (bloom, blur, FXAA).
- **Toggleable:** `new Renderer3D(ctx, { msaaSamples: 4 })` enables 4x MSAA by default (clamped to `gl.MAX_SAMPLES`); pass `{ msaaSamples: 0 }` to render directly to the canvas.

---

## 7. Gradient Pipeline (`LinearGradient` & `RadialGradient`)

`Rect`, `Circle`, `Triangle`, and `Cube` all accept either a solid color or a `Gradient` instance (`LinearGradient` / `RadialGradient`) in `fill`.

```mermaid
flowchart LR
    JS["Gradient.toUniforms() (up to 8 stops)"] --> Prog["Program.setUniforms (uGradColors[8], uGradOffsets[8])"]
    Prog --> Shader["GLSL evalFill(uv) in [-0.5 .. 0.5]"]
    Shader -->|uGradType = 0| Solid["Return uFill"]
    Shader -->|uGradType = 1| Lin["Project uv onto (uGradTo - uGradFrom)"]
    Shader -->|uGradType = 2| Rad["Distance from center / uGradRadius"]
```

- **Normalized `[-0.5 .. 0.5]` UV space:**
  - `Rect` / `Circle`: `gradUV = vLocalPos / uSize` (cancels out any AA padding so stops align to the true shape bounds).
  - `Cube`: `gradUV = vUV - 0.5` per face.
  - `Triangle`: vertex attribute `aUV` in `[-0.5 .. 0.5]`.
- **Array Uniforms Without Textures:** `Program.introspect()` strips `[0]` from GLSL array uniforms (`uGradColors[0]` → `uGradColors`), letting `setUniform` upload up to `MAX_GRADIENT_STOPS = 8` RGBA colors (`Float32Array(32)`) and offsets (`Float32Array(8)`) in single `gl.uniform4fv` / `gl.uniform1fv` calls.
- **Transparency Check:** `Shape.isTransparent()` checks `gradient.hasTransparency()` (whether any stop has `alpha < 1`) so semi-transparent gradients automatically sort into Pass 2.

---

## 8. Motion Canvas Feature Parity & WebGL2 Roadmap

Motion Canvas targets Canvas2D; Beast Canvas targets **3D WebGL2**, enabling both Motion Canvas's code-to-animation ergonomics and GPU-accelerated effects.

### A. Core Visual & Layout Features (from Motion Canvas)
| Feature | What It Does | How It Fits Beast Canvas (WebGL2) |
| :--- | :--- | :--- |
| **Arrows & Draw-On Curves** (`Spline`, `Bezier`, `Line`) | `start` / `end` (`0..1`) progress + `startArrow` / `endArrow` | Curve tessellation or SDF segment progress + triangle arrowheads |
| **Anchor Ports** (`node.top()`, `node.left()`, `node.worldPoint()`) | Attach connectors cleanly to edges instead of hardcoding coordinates | Derive local anchor from `width`/`height` and multiply by `Transform3D.getMatrix()` |
| **Node Hierarchy & Clipping** (`Node`, `clip: true`) | Children inherit parent transform & opacity; `clip` masks overflow | Parent `worldMatrix * localMatrix`; clipping via WebGL2 **Stencil Buffer** or `Framebuffer` |
| **Flexbox Layout** (`Layout`, `Row`, `Column`, `gap`, `padding`) | Auto-arranges cards, diagrams, and labels without manual `x`/`y` math | Integrate `yoga-layout` (same as Motion Canvas) or a lightweight flex/stack solver |
| **Text & Animated Code** (`Txt`, `Code`, `Latex`) | Crisp typography + smooth token diffing across code snippets | Render offscreen 2D `<canvas>` (or MSDF font atlas for sharp 3D zoom) → `Texture2D` |
| **Arc / Ring / Pie** | Progress rings, gauges, and radial wipes | Single-quad SDF using `atan(p.y, p.x)` for `startAngle` / `endAngle` |
| **Media Nodes** (`Img`, `Video`) | Images and video clips tilted/animated inside scenes | Upload `HTMLImageElement` / `HTMLVideoElement` to `Texture2D` |

### B. Animation & Production Features (Later Stage)
- **Signals & Coroutine Timeline:** `yield* all(...)`, `sequence(...)`, `chain(...)`, `waitFor(...)`, `waitUntil("marker")`.
- **Scene Transitions:** Render Scene A and Scene B into two `Framebuffer`s and crossfade, wipe, or 3D-card-flip between them.
- **Audio Sync:** Load an audio track, read waveform/FFT data, and sync `waitUntil` markers to timestamps.
- **Deterministic Frame Export:** Step `dt = 1 / fps` frame-by-frame and export PNG sequences or MP4/WebM via `WebCodecs` / `MediaRecorder`.

### C. WebGL2 Superpowers Beyond Canvas2D
1. **True 3D Primitives & Lighting:** `Cube`, `Sphere`, `Plane`, `Cylinder`, 3D `GridFloor`, and 3D `Camera` fly-throughs.
2. **GPU Post-Processing (`Framebuffer` passes):** Real-time bloom/glow, Gaussian blur, drop shadows, glassmorphism, chromatic aberration, and vignette.
3. **Instanced Particle Systems & Grids:** Render 10,000+ shapes in **1 draw call** via `vertexAttribDivisor`.
4. **Custom Fragment Materials:** Attach custom GLSL shaders directly to any `Rect` or `Cube`.

---

## 9. Real-Time Animation with `requestAnimationFrame`

Because shapes, transforms, gradients, and the camera are plain TypeScript objects and `Renderer3D.render()` reads their current state each call, you can animate any property directly inside `requestAnimationFrame`:

```ts
const renderer = new Renderer3D(ctx, { msaaSamples: 4 });

let lastTime = performance.now();
let elapsed = 0;

function tick(now: number) {
  // Clamp dt so switching browser tabs doesn't cause huge jumps
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;
  elapsed += dt;

  // 1. Animate shader art backdrop
  backdrop.time = elapsed;

  // 2. Animate 3D cube & shapes
  cube.transform.rotationY += 45 * dt;
  cube.transform.rotationX = Math.sin(elapsed) * 20;
  card.transform.y = 40 + Math.sin(elapsed * 2) * 25;
  badge.radius = 56 + Math.sin(elapsed * 3) * 8;

  // 3. Orbit 3D camera around the scene center
  camera.x = Math.sin(elapsed * 0.5) * 220;
  camera.y = 120;
  camera.lookAt(0, 0, 0);

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
```

### Why This Loop Stays Fast & Leak-Free
- **Zero VRAM allocations per frame:** Mutating `transform.*`, `camera.*`, `backdrop.time`, `rect.width`/`height`/`radius`, `circle.radius`, `cube.width`/`height`/`depth`, `fill`, `stroke`, `lineWidth`, or `opacity` only uploads tiny **uniforms**. VAOs and shader programs are created once and reused.
- **Mesh caveat (`Triangle`):** `Triangle` builds its vertex buffer once from its initial `width`/`height` and caches it in `vaoCache`. To resize a triangle smoothly per frame, animate `tri.transform.scaleX` / `scaleY` instead of `tri.width` / `tri.height` (or scale a unit triangle via uniforms).

---

## 10. Step-by-Step Guide to Build Your Own Library (`packages/beast-canvas/src/`)

Follow this dependency order so every piece compiles and can be tested visually in `playground/` before moving to the next:

### Build Order (Brick by Brick)

1. **Brick 1 — `utils.ts` + `core/Gradient.ts`**
   - Implement `parseColor` (`#hex`, `[0..255]`, `[0..1]`), `Gradient`, `LinearGradient`, `RadialGradient`.
2. **Brick 2 — `gl/GLContext.ts`**
   - Canvas lookup/options, DPR `resize()`, `clear()`, and cached GPU slots (`useProgram`, `bindVAO`, `bindFramebuffer`, `setBlend`, `setDepthTest`, `setDepthWrite`, `setCullFace`).
3. **Brick 3 — `buffer/Buffer.ts` + `gl/VertexArray.ts`**
   - Upgrade `GLBuffer` (`"vertex" | "index" | "uniform"`, `setSubData`, `dispose`) and build `VertexArray` (bind VAO before `setIndexBuffer`, support `stride`, `offset`, `divisor`).
4. **Brick 4 — `shader/Program.ts` + `gl/Framebuffer.ts`**
   - Compile VS/FS, clean up intermediate `WebGLShader` handles after `link()`, introspect uniforms (stripping `[0]` for arrays), and add `MSAAFramebuffer` (`msaaFbo` → `resolveFbo`).
5. **Brick 5 — `core/Transform.ts` + `scene/Camera.ts`**
   - `Transform3D` (`T * Rz * Ry * Rx * S`) and `Camera` (`"perspective" | "orthographic"`, `fitViewportHeight`, `lookAt`).
6. **Brick 6 — `core/Shape.ts` + `shapes/*.ts` (`Rect`, `Circle`, `Line`, `Triangle`, `Cube`, `GridFloor`, `ShaderPlane`)**
   - Keep shared unit-quad/cube VAOs & programs in an internal `SharedResources` cache (`WeakMap<GLContext, ...>`) so shapes stay lightweight.
7. **Brick 7 — `scene/Scene.ts` + `renderer/Renderer.ts`**
   - Implement the 3-pass `Renderer3D` (Pass 0 backdrops → Pass 1 opaque → Pass 2 transparent sorted by `viewZ` → MSAA resolve & present).
8. **Brick 8 — Public Exports (`src/index.ts`) & Verification**
   - Re-export the clean public API from `packages/beast-canvas/src/index.ts` (and optionally `beast-canvas/gl` for low-level WebGL2 access).
   - Run `npm run typecheck`, `npm run lint`, `npm run build`, and test in `playground/` via `npm run dev`.

### Module Mapping Reference

| Section in `reference-2d.ts` | Target Location in `packages/beast-canvas/src/` |
| :--- | :--- |
| `parseColor`, `LinearGradient`, `RadialGradient` | `utils.ts`, `core/Gradient.ts` |
| `GLContext`, `GLBuffer`, `VertexArray`, `Program`, `MSAAFramebuffer` | `gl/` (`GLContext.ts`, `VertexArray.ts`, `Framebuffer.ts`) + `buffer/Buffer.ts` + `shader/Program.ts` |
| `Transform3D` | `core/Transform.ts` |
| `Camera`, `Scene` | `scene/Camera.ts`, `scene/Scene.ts` |
| `Shape`, `Rect`, `Circle`, `Line`, `Triangle`, `Cube`, `GridFloor`, `ShaderPlane` | `core/Shape.ts`, `shapes/*.ts` |
| `Renderer3D` | `renderer/Renderer.ts` |
