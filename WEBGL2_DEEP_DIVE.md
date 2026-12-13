# WebGL2 Deep Dive: From Zero Basics to Building Your Own Graphics Library

A complete, from-scratch guide for anyone building a graphics or animation library on top of WebGL2. It explains **how data physically reaches the GPU**, **what a VAO is**, **how attribute & uniform locations work**, **how shaders, depth, blending, and framebuffers interact**, and **why every wrapper class in [`playground/src/reference-2d.ts`](file:///F:/beastCanvas/playground/src/reference-2d.ts) is designed the way it is**.

---

## Table of Contents
1. [How the CPU and GPU Talk (RAM vs. VRAM)](#1-how-the-cpu-and-gpu-talk-ram-vs-vram)
2. [How the GPU Gets Vertex Data (Buffers & Indices)](#2-how-the-gpu-gets-vertex-data-buffers--indices)
3. [Attribute Locations & `vertexAttribPointer` (Byte Layout)](#3-attribute-locations--vertexattribpointer-byte-layout)
4. [What Is a VAO (`WebGLVertexArrayObject`)?](#4-what-is-a-vao-webglvertexarrayobject)
5. [Shaders, Compiling, Linking & Uniform Locations](#5-shaders-compiling-linking--uniform-locations)
6. [Textures & Framebuffers (Including Hardware MSAA)](#6-textures--framebuffers-including-hardware-msaa)
7. [Draw Calls, Depth Testing & Alpha Blending (Render Passes)](#7-draw-calls-depth-testing--alpha-blending-render-passes)
8. [Full Code Discussion: How `reference-2d.ts` Wraps Everything](#8-full-code-discussion-how-reference-2dts-wraps-everything)
9. [Top 10 WebGL2 Bugs & How to Debug Them](#9-top-10-webgl2-bugs--how-to-debug-them)

---

## 1. How the CPU and GPU Talk (RAM vs. VRAM)

When you write JavaScript/TypeScript, all your variables—arrays, objects, numbers—live in **CPU RAM**. Your graphics card (GPU) has its own ultra-fast memory called **VRAM** and thousands of small parallel cores.

The GPU **cannot** read a JavaScript `Float32Array` directly while rendering. To draw anything:
1. You create a chunk of memory on the GPU (`gl.createBuffer()`).
2. You copy bytes from CPU RAM → GPU VRAM (`gl.bufferData()`).
3. You tell the GPU *how to interpret those bytes* (VAO).
4. You run a tiny GPU program (`WebGLProgram`) that transforms vertices and colors pixels.

```text
┌──────────────────────────────────┐       PCIe / Memory Bus       ┌──────────────────────────────────┐
│            CPU (JS)              │ ─────────────────────────────► │            GPU (VRAM)            │
│                                  │                                │                                  │
│  new Float32Array([0, 0.5, ...]) │  gl.bufferData(...)            │  [raw bytes: 0, 0.5, ...]        │
│                                  │ ◄───────────────────────────── │                                  │
│  const buf = gl.createBuffer()   │  returns opaque handle (ticket)│  WebGLBuffer #1                  │
└──────────────────────────────────┘                                └──────────────────────────────────┘
```

### Crucial Rule: Handles Are Tickets, Not Data
`gl.createBuffer()`, `gl.createVertexArray()`, `gl.createProgram()`, and `gl.createTexture()` all return **opaque handles**. You cannot `console.log(buf)` to inspect its floats—the floats live inside the GPU.

> **Memory Leak Warning:** JavaScript's garbage collector **does NOT free VRAM**. Even if no JS variable references a `WebGLBuffer`, the GPU keeps it in memory until you call `gl.deleteBuffer(buf)` (or the WebGL context is destroyed). Every GPU wrapper class in your library should have a `.dispose()` method.

### Crucial Rule: WebGL2 Is a Global State Machine
You never call `gl.draw(myBuffer, myShader)`. Instead, WebGL2 has global "active slots" on the context (`gl`). Calling `bind*` or `useProgram` plugs something into a slot, and `gl.drawElements` / `gl.drawArrays` uses **whatever is currently plugged in**:

```text
WebGL2 Global Context (`gl`):
  ├─ Active Program              ← gl.useProgram(program)
  ├─ Active VAO                  ← gl.bindVertexArray(vao)
  ├─ Active ARRAY_BUFFER         ← gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  ├─ Active ELEMENT_ARRAY_BUFFER ← gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)  [saved in VAO!]
  ├─ Active Framebuffer          ← gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  └─ Pipeline switches           ← gl.enable(gl.DEPTH_TEST), gl.enable(gl.BLEND), gl.depthMask(...)
```

---

## 2. How the GPU Gets Vertex Data (Buffers & Indices)

### Step 1: Creating & Filling a Vertex Buffer (VBO)
Suppose we want to send a triangle's 3 corner positions `(x, y)` to the GPU:

```ts
// 1. CPU array (each float = 4 bytes, so 6 floats = 24 bytes)
const positions = new Float32Array([
  -0.5, -0.5,  // vertex 0
   0.5, -0.5,  // vertex 1
   0.0,  0.5,  // vertex 2
]);

// 2. Ask GPU to reserve a buffer ID
const vbo = gl.createBuffer();

// 3. Plug it into the ARRAY_BUFFER slot (meaning "vertex data")
gl.bindBuffer(gl.ARRAY_BUFFER, vbo);

// 4. Copy the 24 bytes from CPU RAM into GPU VRAM
gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
```

- **`gl.STATIC_DRAW`:** Hint to the GPU driver: *"I will upload this once and draw it many times."* (Use `gl.DYNAMIC_DRAW` if you update it often via `gl.bufferSubData()`, or `gl.STREAM_DRAW` if it changes every single frame.)
- **Important:** `gl.ARRAY_BUFFER` has no idea those 24 bytes are 2D floats. To the buffer, it is just 24 raw bytes.

### Step 2: Index Buffers (`ELEMENT_ARRAY_BUFFER`) — Avoiding Duplicate Vertices
To draw a rectangle (2 triangles), you need **6 triangle corners**, even though a rectangle only has **4 unique corners**:

```text
3 ──────── 2        Without indices: 6 vertices (corners 0 and 2 stored twice!)
│ ╲        │
│   ╲      │        With indices:    4 vertices + 6 tiny integer indices:
│     ╲    │          Triangle A: [0, 1, 2]
0 ──────── 1          Triangle B: [0, 2, 3]
```

```ts
const indices = new Uint16Array([0, 1, 2, 0, 2, 3]); // 2 bytes each (up to 65,535 vertices)
const ibo = gl.createBuffer();
gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
```

- For >65,535 vertices in one mesh, use `Uint32Array` with `gl.UNSIGNED_INT` in `drawElements` (built into WebGL2 without needing extensions!).
- For a single triangle (3 vertices), there is zero vertex reuse, so `gl.drawArrays(gl.TRIANGLES, 0, 3)` skips the extra index buffer lookup.

---

## 3. Attribute Locations & `vertexAttribPointer` (Byte Layout)

Now the raw bytes are sitting in VRAM. How does your **Vertex Shader** know which bytes belong to `aPosition`, `aNormal`, and `aUV`?

### Inside the Vertex Shader: Attribute Locations
Every input (`in`) to a vertex shader lives in a numbered slot called an **attribute location** (`0, 1, 2, ...`, usually up to 16 slots):

```glsl
#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
```

#### Two Ways to Get Attribute Locations in Your Library
1. **Explicit `layout(location = N)` in GLSL (Recommended for Libraries):**
   You decide the slot numbers yourself (`0 = position`, `1 = normal`, `2 = uv`). Now your VAO code doesn't even depend on a specific shader `Program` to bind buffers!
2. **Query by Name at Runtime (`gl.getAttribLocation`):**
   If you don't write `layout(location = ...)` in GLSL, WebGL assigns numbers automatically during `linkProgram()`, and you ask for them via:
   ```ts
   const loc = gl.getAttribLocation(program, "aPosition");
   // Returns -1 if misspelled OR if the GLSL compiler stripped it because it wasn't used!
   ```

### Slicing Bytes with `gl.vertexAttribPointer`
Suppose each vertex in our [`Cube`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L1161-L1190) packs **8 floats** (`32 bytes`) together (**interleaved buffer**):

```text
One Vertex = 8 floats = 32 bytes (stride = 32)
Byte:  0    4    8   12   16   20   24   28   32
      ┌────┬────┬────┬────┬────┬────┬────┬────┐
      │  x │  y │  z │ nx │ ny │ nz │  u │  v │  (next vertex starts at byte 32...)
      └────┴────┴────┴────┴────┴────┴────┴────┘
      ▲               ▲               ▲
      │ offset = 0    │ offset = 12   │ offset = 24
      │ size = 3      │ size = 3      │ size = 2
      location 0      location 1      location 2
```

Here is the exact code that wires that buffer into the 3 attribute slots:

```ts
const FLOAT_SIZE = 4;
const stride = 8 * FLOAT_SIZE; // 32 bytes to jump from vertex 0 to vertex 1

gl.bindBuffer(gl.ARRAY_BUFFER, cubeVbo);

// Slot 0 -> aPosition (3 floats starting at byte 0)
gl.enableVertexAttribArray(0);
gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);

// Slot 1 -> aNormal (3 floats starting at byte 12)
gl.enableVertexAttribArray(1);
gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * FLOAT_SIZE);

// Slot 2 -> aUV (2 floats starting at byte 24)
gl.enableVertexAttribArray(2);
gl.vertexAttribPointer(2, 2, gl.FLOAT, false, stride, 6 * FLOAT_SIZE);
```

### Common Gotchas with `vertexAttribPointer`
1. **Everything is in BYTES, not floats:** Passing `stride: 8` instead of `8 * 4 = 32` is one of the most common WebGL bugs.
2. **Forgetting `gl.enableVertexAttribArray(loc)`:** If disabled, the GPU feeds `[0, 0, 0, 1]` to every vertex regardless of your buffer!
3. **`normalized` (`false` vs `true`):** Only matters for integer data (`UNSIGNED_BYTE`, `SHORT`) being converted to `float` (`0..255` → `0.0..1.0` when `true`). For `gl.FLOAT`, it is ignored (`false`).
4. **Integer attributes (`in int aId;`):** Must use `gl.vertexAttribIPointer(...)` (notice the **`I`**), not `vertexAttribPointer`!
5. **Instancing (`gl.vertexAttribDivisor(loc, 1)`):** Tells the GPU: *"Do not advance this attribute on every vertex—advance it once per **instance** (`drawElementsInstanced`)."* That's how you draw 10,000 shapes in 1 draw call.

---

## 4. What Is a VAO (`WebGLVertexArrayObject`)?

In WebGL1, before *every single draw call*, you had to call `bindBuffer`, `enableVertexAttribArray`, and `vertexAttribPointer` for every attribute of every mesh.

WebGL2 introduced **VAOs (`VertexArray`)** to solve this. A VAO is a **saved wiring preset on the GPU**.

```mermaid
flowchart TB
    VAO["VAO (Saved Wiring Preset)"]
    Slot0["Slot 0: enabled, size=3, stride=32, offset=0  ---> VBO A"]
    Slot1["Slot 1: enabled, size=3, stride=32, offset=12 ---> VBO A"]
    Slot2["Slot 2: enabled, size=2, stride=32, offset=24 ---> VBO A"]
    EBO["Index Buffer (ELEMENT_ARRAY_BUFFER) -----------> IBO B"]

    VAO --> Slot0
    VAO --> Slot1
    VAO --> Slot2
    VAO --> EBO
```

### Once Set Up, Drawing Needs Only 1 Call
```ts
// Setup (once):
const vao = gl.createVertexArray();
gl.bindVertexArray(vao);
// ... enableVertexAttribArray + vertexAttribPointer + bindBuffer(ELEMENT_ARRAY_BUFFER, ibo) ...
gl.bindVertexArray(null);

// Render loop (every frame):
gl.bindVertexArray(vao);
gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
```

### The Exact Rule of What a VAO Remembers (and What It Doesn't!)
This trips up almost everyone:
- **A VAO DOES remember:**
  1. Every `enableVertexAttribArray(loc)` state.
  2. Every `vertexAttribPointer(...)` layout **AND** whichever VBO was bound to `gl.ARRAY_BUFFER` *at the exact moment `vertexAttribPointer` was called*.
  3. Whichever buffer is bound to `gl.ELEMENT_ARRAY_BUFFER` **while the VAO is bound**.
- **A VAO does NOT remember:**
  - `gl.bindBuffer(gl.ARRAY_BUFFER, ...)` by itself! Binding an `ARRAY_BUFFER` only sets a temporary staging slot; `vertexAttribPointer` is what snapshots that buffer into the VAO.

> **The #1 VAO Trap:** If you call `gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)` while `vao` is **not** bound (`null`), you overwrite the default VAO's index buffer instead of saving `ibo` inside your `vao`. Always bind the VAO *first* — just like [`VertexArray.setIndexBuffer`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L533-L538) does.

---

## 5. Shaders, Compiling, Linking & Uniform Locations

### How a `WebGLProgram` Runs on the GPU
```mermaid
flowchart LR
    VAO["VAO (Vertex Data)"] --> VS["Vertex Shader (runs once per vertex)"]
    VS -->|"gl_Position + out varyings"| Rast["Rasterizer (clips & interpolates triangles into pixels)"]
    Rast -->|"in varyings"| FS["Fragment Shader (runs once per pixel)"]
    FS -->|"out fragColor"| FB["Framebuffer (Screen or Texture)"]
```

### Compiling & Linking Lifecycle
1. Create and compile a **Vertex Shader** (`gl.VERTEX_SHADER`) and **Fragment Shader** (`gl.FRAGMENT_SHADER`), checking `gl.getShaderParameter(s, gl.COMPILE_STATUS)`.
2. Create a **Program** (`gl.createProgram()`), attach both shaders, and call `gl.linkProgram(program)`, checking `gl.getProgramParameter(p, gl.LINK_STATUS)`.
3. **Clean up shader objects immediately:** Once linked, the compiled machine code lives inside `program`. Call `gl.detachShader` + `gl.deleteShader` on `vs` and `fs` right away so they don't leak VRAM (see [`Program` constructor](file:///F:/beastCanvas/playground/src/reference-2d.ts#L555-L580)).

### Attributes vs. Uniforms
| Feature | Vertex Attribute (`in`) | Uniform (`uniform`) |
| :--- | :--- | :--- |
| **Changes when?** | Every vertex (or every instance) | Stays constant for the entire `draw*` call |
| **Where data lives** | In a `GLBuffer` (VBO) wired via a `VAO` | Uploaded directly via `gl.uniform*()` |
| **Examples** | Position, normal, UV, barycentric coords | `uMVP` matrix, `uOpacity`, `uFill`, `uTime` |

### How Uniform Locations & Introspection Work
Unlike attributes, uniforms **cannot** be assigned fixed `layout(location = ...)` in WebGL2 (GLSL ES 3.00). Instead, you query locations after linking:

```ts
const loc = gl.getUniformLocation(program, "uMVP");
// Returns `null` if the uniform doesn't exist OR was optimized out by GLSL!
```

**Why you shouldn't throw when `loc === null`:** If you comment out one line in a fragment shader while debugging, the GLSL compiler strips any unused uniforms (`loc` becomes `null`). Throwing crashes your app during dev; silently skipping missing uniforms (as [`Program.setUniform`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L597-L600) does) makes shader iteration painless.

**Automatic Uniform Introspection (How `Program` avoids `setFloat` / `setMatrix4` boilerplate):**
Right after `gl.linkProgram()`, [`Program.introspect`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L665-L686) loops over `gl.ACTIVE_UNIFORMS`:
1. `gl.getActiveUniform(program, i)` tells you `{ name, type, size }` (e.g., `gl.FLOAT_MAT4`, `gl.FLOAT_VEC4`, `gl.SAMPLER_2D`).
2. For array uniforms (`uniform vec4 uGradColors[8];`), WebGL2 names them `"uGradColors[0]"`. Stripping `"[0]"` lets users pass `{ uGradColors: float32Array }`.
3. `setUniform(name, value)` looks up `entry.type` and automatically calls the right `gl.uniform*` function (`uniformMatrix4fv`, `uniform4fv`, `uniform1fv`, etc.).

---

## 6. Textures & Framebuffers (Including Hardware MSAA)

### Textures & Texture Units
GPUs have numbered texture slots (`gl.TEXTURE0`, `gl.TEXTURE1`, ...). To sample a texture in a fragment shader:
1. Activate slot `0`: `gl.activeTexture(gl.TEXTURE0 + 0)`
2. Bind the texture into slot `0`: `gl.bindTexture(gl.TEXTURE_2D, myTex)`
3. Tell the `uniform sampler2D uTexture` to read from **slot integer `0`**: `gl.uniform1i(loc, 0)`

### Framebuffers (FBOs) & Hardware MSAA
By default, WebGL2 draws into framebuffer `null` (the visible `<canvas>`). A **Framebuffer (`WebGLFramebuffer`)** lets you redirect all draw calls into offscreen GPU memory (for anti-aliasing, shadows, bloom/blur, or PNG capture).

#### Why [`MSAAFramebuffer`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L700-L861) Uses Two FBOs
1. **`msaaFbo` (Multisample Renderbuffers):**
   - Uses `gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h)` for color and `gl.DEPTH_COMPONENT24` for depth.
   - Hardware evaluates 4 samples per pixel along polygon silhouettes (`Cube`, `Triangle`) so diagonal mesh edges are smooth.
2. **`resolveFbo` (Single-Sample `RGBA8` Texture):**
   - You **cannot** sample directly from a multisample renderbuffer in a shader, and WebGL2 forbids `gl.blitFramebuffer` from an MSAA FBO directly to the browser `<canvas>` if the canvas itself is already multisampled or has a mismatched format.
   - Calling `gl.blitFramebuffer` from `msaaFbo` (`READ_FRAMEBUFFER`) → `resolveFbo` (`DRAW_FRAMEBUFFER`) averages the 4 samples down into a normal `WebGLTexture` (`resolveTexture`).
   - Finally, [`Renderer3D.presentToCanvas`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L2057-L2076) draws `resolveTexture` onto the screen (`null`) with `gl.NEAREST` filtering (exact 1:1 pixel copy, zero blur).

```mermaid
flowchart LR
    Draw["Scene Draw Calls (Pass 0, 1, 2)"] --> MSAA["msaaFbo (4x RGBA8 + Depth RBOs)"]
    MSAA -->|"gl.blitFramebuffer (NEAREST)"| Resolve["resolveFbo (Single-sample RGBA8 Texture)"]
    Resolve -->|"presentProgram (1:1 screen quad)"| Screen["Canvas Backbuffer (null)"]
```

> **Note:** Remember to call `ctx.gl.viewport(0, 0, pixelWidth, pixelHeight)` using **physical pixels** (`width * dpr`), not CSS pixels!

---

## 7. Draw Calls, Depth Testing & Alpha Blending (Render Passes)

A GPU has no idea what order you expect transparent objects and solid objects to overlap unless you configure **Depth** and **Blending** properly:

- **Depth Buffer (`gl.DEPTH_TEST`):** Stores how far each pixel is from the camera. If a new fragment is *farther* than the stored depth, the GPU discards it.
- **Depth Writing (`gl.depthMask(true | false)`):** Controls whether drawn pixels update the depth buffer.
- **Alpha Blending (`gl.BLEND`):** Mixes the new pixel color over the existing pixel color using `alpha`:
  `gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)`.

### Why Every 3D Engine Separates Opaque and Transparent Passes
If you draw a semi-transparent square *in front of* a cube with `depthMask(true)`, its transparent pixels write into the depth buffer—so when the cube draws later behind it, the cube gets **deleted** by the depth test!

To prevent this, [`Renderer3D.render`](file:///F:/beastCanvas/playground/src/reference-2d.ts#L1986-L2054) uses 3 clean passes:

1. **Pass 0 — Screen-Space Backdrops (`ShaderPlane` with `screenSpace: true`):**
   `depthTest = false`, `depthWrite = false`. Fills the background behind everything.
2. **Pass 1 — Opaque 3D Shapes:**
   `depthTest = true`, `depthWrite = true`. Solid shapes (`Cube`, opaque `Rect`, etc.) write depth and occlude anything behind them.
3. **Pass 2 — Transparent / SDF / Grid Shapes:**
   Sorted **back-to-front** by camera `viewZ` (farthest first!), with `depthTest = true` (so opaque objects in Pass 1 still block them) and `depthWrite = false` (so transparent edges/halos never block shapes behind them).

---

## 8. Full Code Discussion: Every Class, Property & Method in `reference-2d.ts`

This section walks through [`playground/src/reference-2d.ts`](file:///F:/beastCanvas/playground/src/reference-2d.ts) class by class — explaining **why every property exists**, **what every method does**, and **where each class is used**.

---

### 8.1 Color & Gradients (`parseColor`, `Gradient`, `LinearGradient`, `RadialGradient`)

- **`parseColor(input)`** ([lines 180–207](file:///F:/beastCanvas/playground/src/reference-2d.ts#L180-L207))
  - **Why:** WebGL uniforms always require normalized `0..1` floats, while users prefer `#hex`, `[0..255]`, or `[0..1]`.
  - **Where used:** `Shape` constructor, `Gradient` constructor, `GridFloor`, and `ShaderPlane`.

- **`Gradient` / `LinearGradient` / `RadialGradient`** ([lines 38–178](file:///F:/beastCanvas/playground/src/reference-2d.ts#L38-L178))
  - **Why `MAX_GRADIENT_STOPS = 8`:** GLSL ES 3.00 uniform arrays must have a fixed compile-time length. Packing up to 8 stops into uniforms avoids generating a `WebGLTexture` for every gradient.
  - **Properties:**
    - `stops`: sorted array of `{ offset: 0..1, color: RGBA }`. Sorted once in the constructor so the fragment shader loop stays simple.
    - `from`, `to` (`LinearGradient`) / `center`, `radius` (`RadialGradient`): normalized to `[-0.5 .. 0.5]` shape space so the same gradient works on any shape size.
  - **Methods:**
    - `hasTransparency()`: called by `Shape.isTransparent()` so semi-transparent gradients automatically sort into Pass 2.
    - `toUniforms()`: packs `stops` into `Float32Array(32)` (`uGradColors`) + `Float32Array(8)` (`uGradOffsets`) + `uGradType` (`1` or `2`). Called by `fillToUniforms(this.fill)` inside `Rect`, `Circle`, `Triangle`, and `Cube`.

---

### 8.2 `GLContext` ([lines 228–408](file:///F:/beastCanvas/playground/src/reference-2d.ts#L228-L408))

**Where used:** Created once per canvas in `run3DDrawingReference()`, passed to `Renderer3D`, `SharedResources`, and every `GLBuffer` / `VertexArray` / `Program` / `MSAAFramebuffer`.

#### Properties & Why They Exist
| Property | Why It Exists |
| :--- | :--- |
| `gl` | Raw `WebGL2RenderingContext` escape hatch used by all GPU wrappers and shape `draw()` calls |
| `canvas` | HTML element whose physical backing store (`canvas.width/height`) and CSS size are managed by `resize()` |
| `dpr` | Device pixel ratio (`window.devicePixelRatio`) separating logical CSS units (`width/height`) from physical GPU pixels (`pixelWidth/pixelHeight`) |
| `activeProgram`, `activeVao`, `activeFramebuffer`, `activeBlend`, `activeDepthTest`, `activeDepthWrite`, `activeCull` | **GPU state cache:** WebGL driver calls like `gl.useProgram` or `gl.bindVertexArray` have CPU-driver overhead. Caching the last-bound handle skips redundant calls when consecutive shapes share a shader or VAO |

#### Methods & Why They Exist
- **`width` / `height` vs `pixelWidth` / `pixelHeight` getters:** `Camera` projects in logical CSS pixels (`width`/`height`) so layouts stay consistent across Retina/4K screens, while `gl.viewport` and `MSAAFramebuffer.ensureSize` use physical pixels (`pixelWidth`/`pixelHeight`).
- **`resize(width, height, dpr)`:** Updates both `canvas.width/height` (GPU pixels) and `canvas.style.width/height` (CSS pixels), then updates `gl.viewport`.
- **`clear(color)`:** Calls `this.setDepthWrite(true)` **before** `gl.clear(...)` — because WebGL silently ignores `DEPTH_BUFFER_BIT` clearing if `depthMask` was left `false` from Pass 2 of the previous frame!
- **`useProgram`, `bindVAO`, `bindFramebuffer`, `setBlend`, `setDepthTest`, `setDepthWrite`, `setCullFace`:** State-cached wrappers around raw `gl.*` calls, called by `Program`, `VertexArray`, `MSAAFramebuffer`, and `Renderer3D`.
- **`syncFramebuffer(fbo)`:** `MSAAFramebuffer.resolve()` uses `READ_FRAMEBUFFER` / `DRAW_FRAMEBUFFER` directly; this keeps `activeFramebuffer` in sync afterward.
- **`buffer()`, `vertexArray()`, `program()`, `msaaFramebuffer()`:** Factory methods so callers write `ctx.buffer(...)` instead of passing `ctx` manually every time.

---

### 8.3 `GLBuffer` ([lines 413–460](file:///F:/beastCanvas/playground/src/reference-2d.ts#L413-L460))

**Where used:** Inside `SharedResources` (`quadVbo`, `quadIbo`, `cubeVbo`, `cubeIbo`) and `Triangle` (`vbo`).

- **Properties:**
  - `handle` (`WebGLBuffer`): GPU VRAM ticket returned by `gl.createBuffer()`.
  - `glTarget` (`GLenum`): Stores `ARRAY_BUFFER`, `ELEMENT_ARRAY_BUFFER`, or `UNIFORM_BUFFER` so `bind()` and `setData()` know which slot to target.
  - `byteLength`: Tracks allocated VRAM size in bytes.
- **Methods:**
  - `bind()`: Plugs `handle` into `glTarget`.
  - `setData(data, usage)`: Allocates VRAM and uploads `data` (`gl.bufferData`).
  - `setSubData(data, dstByteOffset)`: Updates part of an existing buffer without reallocating VRAM (`gl.bufferSubData`).
  - `dispose()`: Calls `gl.deleteBuffer` to free VRAM.

---

### 8.4 `VertexArray` ([lines 481–533](file:///F:/beastCanvas/playground/src/reference-2d.ts#L481-L533))

**Where used:** `SharedResources.quadVao`, `SharedResources.cubeVao`, and `Triangle`'s cached VAO.

- **Properties:**
  - `handle` (`WebGLVertexArrayObject`): Saved GPU attribute-wiring preset.
  - `hasIndexBuffer`: Tracks whether `setIndexBuffer` was called (useful if a generic `Renderer` chooses between `drawElements` and `drawArrays`).
- **Methods:**
  - `bind()` / `unbind()`: Delegates to `ctx.bindVAO(...)`.
  - `setAttribute(location, layout)`: Binds this VAO, binds `layout.buffer`, enables `location`, configures `vertexAttribPointer` (`size`, `type`, `normalized`, `stride`, `offset`), and sets `vertexAttribDivisor` if `divisor > 0` (for instancing).
  - `setIndexBuffer(buffer)`: **Binds this VAO first**, then binds `ELEMENT_ARRAY_BUFFER` so WebGL2 records the index buffer inside the VAO.
  - `dispose()`: Frees the VAO via `gl.deleteVertexArray`.

---

### 8.5 `Program` ([lines 544–687](file:///F:/beastCanvas/playground/src/reference-2d.ts#L544-L687))

**Where used:** `SharedResources` (6 built-in programs) and `ShaderPlane` (optional custom shader).

- **Properties:**
  - `handle` (`WebGLProgram`): Linked GPU shader program.
  - `uniforms` (`Map<string, UniformEntry>`): Caches `{ location, type }` for every active uniform discovered at link time.
  - `attributes` (`Map<string, number>`): Caches attribute locations by name.
- **Methods:**
  - `compileShader(type, source)` (private): Compiles VS or FS and throws the GLSL error log if compilation fails.
  - `introspect()` (private): Called once in constructor after `linkProgram()` (and after `detachShader` + `deleteShader` frees the intermediate shader objects). Populates `attributes` and `uniforms`, stripping `"[0]"` from array uniform names.
  - `use()`: Calls `ctx.useProgram(this.handle)`.
  - `getAttributeLocation(name)`: Looks up cached location (`-1` if missing).
  - `setUniform(name, value)` / `setUniforms(record)`: Looks up `{ location, type }` in `uniforms`, unwraps `Matrix4.elements`, and calls the matching `gl.uniform*` (`1f`, `1fv`, `1i`, `2fv`, `3fv`, `4fv`, `Matrix4fv`). No-ops if `name` was stripped by the GLSL compiler.
  - `dispose()`: Frees `handle` via `gl.deleteProgram`.

---

### 8.6 `MSAAFramebuffer` ([lines 700–862](file:///F:/beastCanvas/playground/src/reference-2d.ts#L700-L862))

**Where used:** Owned and managed by `Renderer3D` when `msaaSamples > 0`.

- **Properties:**
  - `samples`: Clamped to `Math.min(requestedSamples, gl.MAX_SAMPLES)` so it never exceeds hardware limits.
  - `resolveTexture`: Single-sample `RGBA8` `WebGLTexture` (filtered with `gl.NEAREST` for crisp 1:1 texel presentation).
  - `msaaFbo`, `msaaColorRbo`, `msaaDepthRbo`: Multisampled renderbuffers where Pass 0, 1, and 2 actually draw.
  - `resolveFbo`, `resolveDepthRbo`: Single-sample target FBO (`resolveDepthRbo` is only used if `samples <= 1`).
  - `pixelWidth`, `pixelHeight`: Current allocated pixel size so `ensureSize` only reallocates when the canvas resizes.
- **Methods:**
  - `ensureSize(w, h)`: Allocates/resizes the renderbuffers (`renderbufferStorageMultisample`) and `resolveTexture` (`texImage2D`), and verifies `FRAMEBUFFER_COMPLETE`.
  - `bindForRendering()`: Binds `msaaFbo` and sets `gl.viewport`.
  - `resolve()`: Runs `gl.blitFramebuffer` (`READ_FRAMEBUFFER = msaaFbo` → `DRAW_FRAMEBUFFER = resolveFbo`), averaging MSAA samples into `resolveTexture`, then resets FBO bindings (`syncFramebuffer(null)`).
  - `dispose()`: Deletes all FBOs, RBOs, and `resolveTexture`.

---

### 8.7 `Transform3D` & `Camera` ([lines 873–1125](file:///F:/beastCanvas/playground/src/reference-2d.ts#L873-L1125))

- **`Transform3D`** (owned by every `Shape` as `shape.transform`):
  - **Properties:** `x, y, z`, `rotationX, rotationY, rotationZ` (degrees), `scaleX, scaleY, scaleZ`, and a private reusable `matrix = new Matrix4()` (avoids allocating `new Matrix4()` every shape every frame).
  - **`getMatrix()`:** Composes `T * Rz * Ry * Rx * S`. Called by `Renderer3D` for every visible shape.
- **`Camera`** (passed into `Renderer3D.render(scene, camera)`):
  - **Properties:** `projection` (`"perspective" | "orthographic"`), `x, y, z`, `rotationX/Y/Z`, perspective (`fov, near, far`), orthographic (`zoom, orthoNear, orthoFar`), `target` (`Vec3 | null`), `up`, and 3 cached `Matrix4` instances (`projectionMatrix`, `viewMatrix`, `viewProjMatrix`).
  - **Methods:**
    - `fitViewportHeight(h)`: Sets `z = (h / 2) / tan(fov / 2)` so `1 world unit == 1 CSS pixel` at `z = 0`.
    - `setProjection`, `setPerspective`, `setOrthographic`: Switch projection modes cleanly.
    - `lookAt(x, y, z)` / `clearLookAt()`: Toggle between `Matrix4.setLookAt(...)` and inverse Euler camera transform.
    - `getProjectionMatrix()`, `getViewMatrix()`, `getViewProjection(w, h)`: Compute `P`, `V`, and `P * V` using cached matrices.

---

### 8.8 `SharedResources` ([lines 1132–1580](file:///F:/beastCanvas/playground/src/reference-2d.ts#L1132-L1580))

**Where used:** Accessed via `SharedResources.for(ctx)` inside `Rect`, `Circle`, `Line`, `Triangle`, `Cube`, `GridFloor`, `ShaderPlane`, and `Renderer3D.presentToCanvas`.

- **Why `WeakMap<GLContext, SharedResources>`:** If a user creates two canvases (two `GLContext`s), WebGL objects cannot be shared across contexts—`WeakMap` caches one `SharedResources` per `GLContext` and drops the reference automatically if `ctx` goes away.
- **Properties:**
  - `quadVao` (indexed unit quad `[-0.5..0.5]` used by `Rect`, `Circle`, `Line`, `GridFloor`, `ShaderPlane`, and `presentToCanvas`).
  - `cubeVao` (indexed 24-vertex unit cube used by `Cube`).
  - `sdfProgram`, `meshProgram`, `cubeProgram`, `gridProgram`, `shaderArtProgram`, `presentProgram`.

---

### 8.9 `Shape` & Concrete Shapes ([lines 1582–2008](file:///F:/beastCanvas/playground/src/reference-2d.ts#L1582-L2008))

- **`Shape` (Abstract Base):**
  - **Properties:** `transform`, `fill` (`RGBA | Gradient`), `stroke` (`RGBA`), `lineWidth`, `opacity`, `visible`.
  - **`isTransparent()`:** Used by `Renderer3D` to route the shape into Pass 1 (opaque) vs. Pass 2 (transparent).
  - **`draw(ctx, model, viewProj)`:** Abstract method implemented by each shape to upload its uniforms and call `drawElements` / `drawArrays`.
- **Subclasses:**
  - **`Rect` / `Circle`:** Expand `uQuadSize` by `pad = lineWidth + 4` so the outer half of strokes and AA edges aren't clipped at the quad boundary, while keeping `uSize` exact so gradients (`gradUV = vLocalPos / uSize`) align to the true shape size.
  - **`Line`:** Computes the axis-aligned bounding box of `from` and `to`, shifts `mvp` to the midpoint `(cx, cy)`, and passes `uLineA` / `uLineB` in that centered space.
  - **`Triangle`:** Caches a per-`GLContext` `vaoCache` (`WeakMap`) holding position + UV + barycentric (`aBary`) attributes, and draws 3 vertices via `drawArrays`.
  - **`Cube`:** Computes `normalMatrix = transpose(inverse(model))` so directional lighting stays accurate even when scaled non-uniformly (`scaleX !== scaleY`), then draws 36 indices from `cubeVao`.
  - **`GridFloor`:** Overrides `isTransparent()` to `true` (always renders in Pass 2 with alpha fade) and renders a procedural XZ grid with anti-moiré fade.
  - **`ShaderPlane`:** Adds `screenSpace` (routes into Pass 0 when `true`), `time`, `patternScale`, `colorA/B/C`, and optional custom `fragment` + `customPrograms` cache (`WeakMap<GLContext, Program>`).

---

### 8.10 `Scene` & `Renderer3D` ([lines 2013–2140](file:///F:/beastCanvas/playground/src/reference-2d.ts#L2013-L2140))

- **`Scene`:** Holds `shapes: Shape[]` and `background: RGBA` with `add(...shapes)` and `remove(shape)`.
- **`Renderer3D`:**
  - **`msaaFbo`:** Holds `MSAAFramebuffer | null` based on `options.msaaSamples` (default `4`).
  - **`render(scene, camera)`:**
    1. Ensures `msaaFbo` matches physical pixel size and binds it (or binds `null` if `msaaSamples === 0`).
    2. Clears color + depth (`ctx.clear(scene.background)`).
    3. Computes `view` and `viewProj` once for the frame, filters visible shapes, computes each `model = shape.transform.getMatrix()`, and extracts `viewZ` (dot product of `model` translation with row 3 of `view`) for depth sorting.
    4. Runs **Pass 0** (`screenSpace` `ShaderPlane`s) → **Pass 1** (opaque) → **Pass 2** (transparent sorted by `viewZ`).
    5. Calls `msaaFbo.resolve()` and `presentToCanvas(resolveTexture)`.
  - **`presentToCanvas(texture)`:** Binds screen (`null`), disables depth/blending, binds `resolveTexture` to `TEXTURE0`, and draws a fullscreen quad with `presentProgram`.
  - **`dispose()`:** Frees `msaaFbo`.

---

## 9. Top 10 WebGL2 Bugs & How to Debug Them

| Symptom | Most Likely Cause | Fix |
| :--- | :--- | :--- |
| **Blank / black canvas** | Shader compile/link error, or `Camera` is at `z = 0` looking from inside the object, or `near`/`far` clips it | Check DevTools console; verify `camera.z > 0` and `z` is inside `[near, far]` |
| **Nothing draws from `drawElements`** | `ELEMENT_ARRAY_BUFFER` was bound when `vao` wasn't bound, or index type mismatch (`Uint16Array` needs `UNSIGNED_SHORT`) | Bind VAO *before* binding index buffer; match `Uint16Array` ↔ `UNSIGNED_SHORT` |
| **All vertices stuck at `[0, 0, 0]`** | Forgot `gl.enableVertexAttribArray(location)` or wrong byte `stride` / `offset` | Multiply float counts by `4` for byte `stride`/`offset` |
| **Object disappears when rotated 180°** | `gl.CULL_FACE` is enabled and back-face winding is culled | Call `gl.disable(gl.CULL_FACE)` for double-sided cards/planes |
| **Transparent shape cuts a hole through shapes behind it** | Transparent shape drew with `depthMask(true)` before the shape behind it | Draw opaque objects first (`depthMask(true)`), then sort transparent objects back-to-front with `depthMask(false)` |
| **Colored halo around SDF strokes** | Blending `mix(fillRGB, strokeRGB, strokeAlpha)` where `fillAlpha == 0` | Use Porter-Duff `stroke over fill` (`outA = sA + fA*(1-sA)`) |
| **Grid / lines shimmer or show ghost bands in distance** | `fwidth(p) > 0.25` (Nyquist aliasing) or `LINEAR` filtering on 1:1 FBO texture | Fade grid lines out as `fwidth(p)` approaches `0.5` and use `gl.NEAREST` on `resolveTexture` |
| **`blitFramebuffer` throws `GL_INVALID_OPERATION`** | Blitting an MSAA FBO directly to a multisampled default canvas backbuffer | Blit `msaaFbo` → single-sample `resolveFbo` (`RGBA8` texture), then draw a fullscreen quad to screen |
| **App crashes when editing GLSL** | `getUniformLocation` returned `null` because GLSL stripped an unused uniform | Treat `null` uniform location as a no-op during development |
| **Browser tab slows down / runs out of memory** | Creating `new GLBuffer()` or `new Program()` inside `requestAnimationFrame` | Create VAOs/Programs once (cache per `GLContext`), only upload uniforms per frame, and call `.dispose()` when destroying resources |

> **Pro Tip — Install Spector.js:** Add the **Spector.js** extension in Chrome or Edge and click **Capture Frame**. You can inspect every WebGL2 call in a frame, see exact VRAM buffer contents, verify VAO attribute tables, check uniform values, and preview intermediate FBO textures visually.
