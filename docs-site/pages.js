// Structured documentation content for the Beast Canvas end-user documentation site.
// Every class, option, signal, and helper documented here matches packages/beast-canvas/src/.

export const NAV_GROUPS = [
  {
    title: "Getting Started",
    items: [
      { id: "intro", title: "Introduction" },
      { id: "installation", title: "Installation" },
      { id: "quickstart", title: "Quickstart" },
      { id: "concepts", title: "Core Concepts" },
    ],
  },
  {
    title: "Signals & Reactivity",
    items: [
      { id: "signals", title: "Signals", tag: "Core" },
      { id: "reactive-props", title: "Reactive Properties" },
      { id: "decorators", title: "Decorators" },
    ],
  },
  {
    title: "Animation & Timing",
    items: [
      { id: "flow", title: "Flow & Threads" },
      { id: "easing", title: "Easing & Motion" },
      { id: "presets", title: "Animation Presets" },
      { id: "time-events", title: "Time Events" },
      { id: "tweens", title: "Shape & Camera Tweens" },
    ],
  },
  {
    title: "2D & Media Shapes",
    items: [
      { id: "base-props", title: "Node & Shape Options" },
      { id: "shapes-2d", title: "2D Primitives" },
      { id: "text-code-latex", title: "Txt, Code & LaTeX" },
      { id: "media", title: "Images, SVG & Video", tag: "New" },
    ],
  },
  {
    title: "3D Engine & Lighting",
    items: [
      { id: "shapes-3d", title: "3D Primitives & Models" },
      { id: "lighting", title: "Lights, Shadows & View" },
      { id: "materials", title: "Materials & PBR Maps" },
      { id: "camera", title: "Camera & Projection" },
    ],
  },
  {
    title: "Shaders, FX & Color",
    items: [
      { id: "colors", title: "Colors & Gradients" },
      { id: "effects", title: "Effects & Post-Processing" },
      { id: "masking", title: "Masking & Blend Modes" },
      { id: "custom-shaders", title: "Custom GLSL Shaders" },
    ],
  },
  {
    title: "Studio & Export",
    items: [
      { id: "studio", title: "Studio UI & Dual Canvas" },
      { id: "export", title: "Video, GIF & Frame Export" },
      { id: "vite-plugin", title: "Vite Plugin & .meta" },
    ],
  },
];

export const PAGES = {
  intro: {
    group: "Getting Started",
    title: "Beast Canvas",
    lead: "A TypeScript WebGL2 code-to-animation engine, reactive signal system, and visual Studio — built with zero JSX and frame-accurate export.",
    html: `
<div class="hero-banner">
  <p style="margin:0;color:var(--text);">
    Write animations as clean TypeScript generator functions using <code>new Shape()</code> +
    <code>scene.add()</code>. Preview interactively in a Motion Canvas-inspired <strong>Studio</strong>
    powered by a dual-canvas architecture (<strong>WebGL2</strong> for rendering + <strong>bitmaprenderer</strong>
    for gizmos and interaction), then export crisp 4K PNG sequences, WebM videos, or GIFs.
  </p>
  <div class="hero-actions">
    <a class="btn btn-primary" href="#installation">Get Started →</a>
    <a class="btn" href="#signals">Explore Signals</a>
    <a class="btn" href="#media">Images, SVG &amp; Video</a>
  </div>
</div>

<h2>Why Beast Canvas?</h2>
<div class="feature-grid">
  <a class="feature-card" href="#signals">
    <h3>Reactive Signals</h3>
    <p>Callable <code>createSignal()</code> values, computed derivations, <code>save()</code>/<code>restore()</code>, and chainable tween generators.</p>
  </a>
  <a class="feature-card" href="#shapes-2d">
    <h3>Crisp SDF 2D &amp; Media</h3>
    <p>Resolution-independent rectangles, circles, triangles, lines, Bezier curves, Manim-style text, MathJax LaTeX, images, SVGs, and videos.</p>
  </a>
  <a class="feature-card" href="#shapes-3d">
    <h3>Real-Time 3D Engine</h3>
    <p>Blinn-Phong lit primitives, <code>.OBJ</code>/<code>.STL</code>/<code>.GLB</code> loaders, instanced meshes, PCF shadows, studio IBL, and PBR material maps.</p>
  </a>
  <a class="feature-card" href="#custom-shaders">
    <h3>Custom GLSL Shaders</h3>
    <p>Attach a WebGL2 fragment shader and reactive uniforms directly to any shape — or stack per-shape <code>shape.fx</code> bloom and blur.</p>
  </a>
</div>

<h2>How Everything Fits Together</h2>
<p>Every Beast Canvas project follows a straightforward four-part pipeline:</p>
<ol>
  <li><strong>Define a scene</strong> with <code>makeScene(name, function* (scene) { ... })</code>.</li>
  <li><strong>Create nodes</strong> (<code>Rect</code>, <code>Circle</code>, <code>Txt</code>, <code>Latex</code>, <code>Cube</code>, <code>Img</code>, <code>Svg</code>, <code>Video</code>, <code>Light</code>…) and attach them via <code>scene.add(...)</code>.</li>
  <li><strong>Animate with generators</strong>: use <code>yield</code> for parallel motion and <code>yield*</code> for sequential motion, driving signals or helper tweens.</li>
  <li><strong>Launch Studio</strong> with <code>createStudio({ canvas, scenes })</code> to scrub, edit visually on the interaction overlay, persist <code>.meta</code> files, and export.</li>
</ol>

<div class="callout tip">
  <div class="callout-title">No JSX Required</div>
  Unlike JSX-based animation tools, Beast Canvas uses plain TypeScript classes with full IDE autocomplete, JSDoc defaults, and <code>SuggestedColor</code> hints.
</div>
`,
  },

  installation: {
    group: "Getting Started",
    title: "Installation",
    lead: "Scaffold a ready-to-run project in seconds with create-beast-canvas, or add Beast Canvas to an existing Vite + TypeScript app.",
    html: `
<h2>Scaffold a New Project (Recommended)</h2>
<p>Use the official CLI scaffolder to create a preconfigured Vite + TypeScript workspace with Studio, scenes, and shaders ready to run:</p>
<div class="code-block"><div class="code-head"><span>terminal</span></div><pre><code>npm create beast-canvas@latest my-video
cd my-video
npm install
npm run dev</code></pre></div>

<p>Choose from built-in templates during setup, including the <code>physics</code> template (projectile motion with topographic GLSL shader background and progressive parabolic trail).</p>

<h2>Install Manually</h2>
<p>Install the library in any existing Vite + TypeScript project:</p>
<div class="code-block"><div class="code-head"><span>terminal</span></div><pre><code>npm install beast-canvas</code></pre></div>

<h2>Configure Vite</h2>
<p>Add <code>beastCanvasMetaPlugin()</code> from <code>beast-canvas/vite-plugin</code> to enable disk-synced <code>.meta</code> files, ignore <code>**/*.meta</code> during HMR, and automatically define <code>PACKAGE_VERSION</code> for the bundled MathJax LaTeX renderer:</p>
<div class="code-block"><div class="code-head"><span>vite.config.ts</span></div><pre><code>import { defineConfig } from "vite";
import { beastCanvasMetaPlugin } from "beast-canvas/vite-plugin";

export default defineConfig({
  plugins: [beastCanvasMetaPlugin({ metaDir: "src/scenes" })],
  server: { port: 5173 },
});</code></pre></div>

<h2>HTML Host Canvas</h2>
<div class="code-block"><div class="code-head"><span>index.html</span></div><pre><code>&lt;!doctype html&gt;
&lt;html lang="en"&gt;
  &lt;head&gt;
    &lt;meta charset="UTF-8" /&gt;
    &lt;title&gt;My Beast Canvas Video&lt;/title&gt;
  &lt;/head&gt;
  &lt;body&gt;
    &lt;canvas id="beast-canvas"&gt;&lt;/canvas&gt;
    &lt;script type="module" src="/src/main.ts"&gt;&lt;/script&gt;
  &lt;/body&gt;
&lt;/html&gt;</code></pre></div>

<div class="callout info">
  <div class="callout-title">Browser Requirement</div>
  Beast Canvas requires a WebGL2-capable browser (all modern Chromium, Firefox, and Safari releases). Export features use WebCodecs / File System Access API when available, with automatic fallbacks.
</div>
`,
  },

  quickstart: {
    group: "Getting Started",
    title: "Quickstart",
    lead: "Build your first animated scene with reactive signals, staggered choreography, Manim-style text drawing, and live Studio preview.",
    html: `
<h2>1. Create a Scene</h2>
<p>Create <code>src/scenes/01-intro.ts</code> and export a default scene using <code>makeScene()</code>:</p>
<div class="code-block"><div class="code-head"><span>src/scenes/01-intro.ts</span></div><pre><code>import {
  all,
  Circle,
  Color,
  createSignal,
  Easing,
  makeScene,
  Rect,
  Txt,
  waitFor,
  write,
} from "beast-canvas";

export default makeScene("intro", function* (scene) {
  scene.background("#070b14");
  scene.effects.vignette(0.32);

  const radius = createSignal(60);

  const card = new Rect({
    name: "hero-card",
    x: -240,
    width: 320,
    height: 200,
    radius: 24,
    fill: Color.linear({
      angle: 135,
      stops: [
        { offset: 0, color: "#0ea5e9" },
        { offset: 1, color: "#6366f1" },
      ],
    }),
    opacity: 0,
  });

  const orb = new Circle({
    name: "reactive-orb",
    x: 240,
    radius,
    fill: "#f472b6",
    stroke: "#f8fafc",
    lineWidth: 4,
  });

  const title = new Txt({
    name: "title",
    text: "Hello, Beast Canvas!",
    y: 260,
    fontSize: 64,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#38bdf8",
  });

  scene.add(card, orb, title);

  // Parallel entrance
  yield write(title, undefined, 1.2);
  yield* all(card.opacityTo(1, 0.6), card.moveTo(-240, 0, 0, 0.6));

  // Chainable signal tween: 60 -> 115 -> 75
  yield* radius(115, 0.8, Easing.easeOutBack).wait(0.25).to(75, 0.6);

  // Parallel rotation + color transition
  yield orb.rotateTo(180, 0.9);
  yield* card.fillTo("#22d3ee", 0.9);
  yield* waitFor(0.6);
});</code></pre></div>

<h2>2. Mount Studio</h2>
<p>Connect your scene(s) in <code>src/main.ts</code>:</p>
<div class="code-block"><div class="code-head"><span>src/main.ts</span></div><pre><code>import { createStudio } from "beast-canvas";
import intro from "./scenes/01-intro";

createStudio({
  canvas: "#beast-canvas",
  scenes: [intro],
  width: 1920,
  height: 1080,
  previewScale: 0.5,
  dpr: 2,
  fps: 60,
  background: "#0b1120",
  title: "Beast Canvas Studio",
});</code></pre></div>

<h2>3. Run &amp; Interact</h2>
<ul>
  <li>Press <strong>Space</strong> to play/pause the timeline.</li>
  <li>Drag the playhead left/right to scrub deterministically to any frame.</li>
  <li>Click any shape to inspect its properties, or press <strong>E</strong> to enter <strong>Edit Mode</strong> and drag/rotate/scale visually with the transform gizmo.</li>
</ul>
`,
  },

  concepts: {
    group: "Getting Started",
    title: "Core Concepts",
    lead: "Understand the scene graph, coordinate system, world vs local transforms, and the frame-deterministic generator model.",
    html: `
<h2>Coordinate System</h2>
<p>Beast Canvas uses a <strong>center-origin Cartesian coordinate system</strong> matching math and 3D engines:</p>
<ul>
  <li><code>(0, 0, 0)</code> is the exact center of the canvas.</li>
  <li><code>+X</code> points <strong>right</strong>; <code>-X</code> points left.</li>
  <li><code>+Y</code> points <strong>up</strong>; <code>-Y</code> points down.</li>
  <li><code>+Z</code> points <strong>toward the camera</strong>.</li>
  <li>On a <code>1920 × 1080</code> canvas, visible X spans <code>[-960, 960]</code> and Y spans <code>[-540, 540]</code>.</li>
</ul>

<h2>Scene Graph Hierarchy</h2>
<p>Every visible object extends <code>Node</code> → <code>Shape</code>:</p>
<ul>
  <li><code>Transform</code> — holds <code>position</code>, <code>rotation</code>, <code>scale</code>, and <code>pivot</code> as <code>SignalVector3</code>s.</li>
  <li><code>Node</code> — adds <code>name</code>, <code>parent</code>, <code>children</code>, <code>add()</code>, <code>remove()</code>, reactive <code>x</code>/<code>y</code>/<code>z</code>/<code>opacity</code>/<code>visible</code>, and <code>renderOrder</code>.</li>
  <li><code>Shape</code> — adds <code>fill</code>, <code>stroke</code>, <code>lineWidth</code>, <code>blendMode</code>, <code>mask</code>, <code>invertMask</code>, <code>shaders</code>, <code>viewMode</code>, <code>material</code>, <code>fx</code>, and tween methods.</li>
  <li><code>Group</code> &amp; <code>Layout</code> — containers that propagate transforms and opacity down to children.</li>
</ul>

<h2>Transform Order</h2>
<p>Each node computes its local 4×4 matrix in right-to-left vertex order:</p>
<div class="code-block"><div class="code-head"><span>matrix order</span></div><pre><code>T(position) × Rz(rotZ) × Ry(rotY) × Rx(rotX) × S(scale) × T(-pivot)</code></pre></div>

<h2>SceneView API</h2>
<p>Inside <code>makeScene(function* (scene) { ... })</code>, the <code>scene</code> parameter is a <code>SceneView</code>:</p>
<div class="table-wrap"><table>
  <thead><tr><th>Member</th><th>Type</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>scene.background(color)</code></td><td class="type-cell">SolidColorInput → SceneView</td><td>Sets the WebGL2 clear color (chainable).</td></tr>
    <tr><td><code>scene.add(...shapes)</code></td><td class="type-cell">(...Shape[]) → SceneView</td><td>Adds one or more shapes to the scene root.</td></tr>
    <tr><td><code>scene.remove(shape)</code></td><td class="type-cell">(Shape) → SceneView</td><td>Removes a shape from the scene root.</td></tr>
    <tr><td><code>scene.camera</code></td><td class="type-cell">Camera</td><td>Active orthographic or perspective camera.</td></tr>
    <tr><td><code>scene.effects</code></td><td class="type-cell">PostProcess</td><td>Fullscreen post-processing stack (<code>bloom</code>, <code>blur</code>, <code>vignette</code>, <code>grain</code>, <code>glitch</code>, <code>chromatic</code>).</td></tr>
    <tr><td><code>scene.scene</code></td><td class="type-cell">Scene</td><td>Underlying scene object holding <code>shapes[]</code> and <code>variables</code>.</td></tr>
  </tbody>
</table></div>
`,
  },

  signals: {
    group: "Signals & Reactivity",
    title: "Signals",
    lead: "Signals are callable, reactive, tweenable values that power Beast Canvas animations without manual keyframe bookkeeping.",
    html: `
<h2>Interactive Signal Playground</h2>
<p>Drag the slider to see how a single writable signal (<code>radius</code>) automatically drives derived computed values (<code>diameter</code>, <code>area</code>, <code>circumference</code>) and the rendered circle — just like inside a Beast Canvas scene.</p>
<div class="widget" id="signalWidget">
  <div class="widget-head">
    <span class="widget-title">Live Computed Signal Demo</span>
    <div class="widget-controls">
      <label style="font-family:var(--font-mono);font-size:12px;color:var(--text-muted);">
        radius = <strong id="sigRadiusVal" style="color:var(--accent);">40</strong>
      </label>
      <input id="sigSlider" type="range" min="15" max="90" value="40" />
      <button id="sigAnimateBtn" type="button">Tween 40 → 85 → 40</button>
    </div>
  </div>
  <div class="signal-preview">
    <div id="sigCircle" class="signal-circle" style="width:48px;height:48px;"></div>
  </div>
  <div class="signal-metrics">
    <div class="metric-box"><div class="metric-label">radius()</div><div class="metric-value" id="mRadius">40</div></div>
    <div class="metric-box"><div class="metric-label">diameter = () =&gt; r() * 2</div><div class="metric-value" id="mDiam">80</div></div>
    <div class="metric-box"><div class="metric-label">area = () =&gt; π · r²</div><div class="metric-value" id="mArea">5027</div></div>
    <div class="metric-box"><div class="metric-label">circ = () =&gt; 2π · r</div><div class="metric-value" id="mCirc">251</div></div>
  </div>
</div>

<h2>Creating Writable Signals</h2>
<p><code>createSignal(initial, lerpFn?)</code> returns a callable accessor function:</p>
<div class="code-block"><div class="code-head"><span>signals.ts</span></div><pre><code>import { Color, createSignal, Easing } from "beast-canvas";

const x = createSignal(0);

x();                         // READ  -> 0
x(120);                      // WRITE -> 120 immediately
yield* x(300, 1.0);          // TWEEN -> smoothly animate to 300 over 1s
yield* x(0, 0.8, Easing.easeOutBounce)
  .wait(0.3)
  .to(200, 0.6);             // CHAIN -> multiple steps in sequence

// Custom interpolator for non-numeric types
const tint = createSignal("#38bdf8", (a, b, t) => Color.lerp(a, b, t).toHex());</code></pre></div>

<h2>Computed Signals</h2>
<p>Pass a zero-argument function to <code>createSignal()</code> to derive values automatically whenever read by the renderer or another signal:</p>
<div class="code-block"><div class="code-head"><span>computed.ts</span></div><pre><code>const t = createSignal(0);
const v0x = 15, v0y = 20, g = 9.8;

const posX = createSignal(() => v0x * t());
const posY = createSignal(() => Math.max(0, v0y * t() - 0.5 * g * t() * t()));</code></pre></div>

<h2>save() &amp; restore()</h2>
<p>Every callable signal maintains an internal value stack so you can snapshot and restore state instantaneously or smoothly:</p>
<div class="code-block"><div class="code-head"><span>save-restore.ts</span></div><pre><code>rect.position.x.save();
yield* rect.position.x(400, 0.6);
yield* rect.position.x.restore(0.6); // tweens back to saved value</code></pre></div>

<h2>SignalVector3 &amp; createRef()</h2>
<p>Every node's <code>position</code>, <code>rotation</code>, <code>scale</code>, and <code>pivot</code> are <code>SignalVector3</code> instances with callable <code>.x</code>, <code>.y</code>, and <code>.z</code> signals, plus <code>.set(x, y, z)</code> and <code>.toArray()</code>. Use <code>createRef&lt;T&gt;()</code> for typed references.</p>
<div class="code-block"><div class="code-head"><span>vector-and-ref.ts</span></div><pre><code>const boxRef = createRef&lt;Rect&gt;();
const box = new Rect({ width: 120, height: 120 });
boxRef(box);

yield* boxRef().position.x(250, 0.8).to(-250, 1.0);
box.position.set(0, 100, 0);</code></pre></div>
`,
  },

  "reactive-props": {
    group: "Signals & Reactivity",
    title: "Reactive Properties",
    lead: "Pass either a static value or a getter function (() => T) to any SignalProp<T> property — Beast Canvas re-evaluates it every frame automatically.",
    html: `
<h2>How SignalProp&lt;T&gt; Works</h2>
<p><code>SignalProp&lt;T&gt;</code> is defined as <code>T | (() =&gt; T)</code>. Whenever you pass a function, the shape stores the getter and evaluates it freshly on every rendered frame — making timeline scrubbing forward and backward 100% deterministic.</p>

<div class="callout tip">
  <div class="callout-title">Always Evaluated — Even When Hidden</div>
  <code>Renderer</code> calls <code>shape.syncReactiveProps()</code> <em>before</em> visibility culling, so a shape whose <code>opacity: () =&gt; ...</code> or <code>visible: () =&gt; ...</code> starts at <code>0</code> / <code>false</code> will cleanly reappear the instant its condition turns true.
</div>

<h2>Complete Reactive Property Support</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Class</th><th>Reactive Properties (<code>SignalProp&lt;T&gt;</code>)</th></tr></thead>
  <tbody>
    <tr><td><code>Node</code> (all shapes)</td><td><code>x</code>, <code>y</code>, <code>z</code>, <code>opacity</code>, <code>visible</code></td></tr>
    <tr><td><code>Shape</code> (all shapes)</td><td><code>fill</code>, <code>stroke</code></td></tr>
    <tr><td><code>Rect</code></td><td><code>width</code>, <code>height</code>, <code>radius</code></td></tr>
    <tr><td><code>Circle</code></td><td><code>radius</code></td></tr>
    <tr><td><code>Line</code></td><td><code>from</code>, <code>to</code>, <code>start</code>, <code>end</code></td></tr>
    <tr><td><code>Txt</code></td><td><code>text</code></td></tr>
    <tr><td><code>Latex</code></td><td><code>tex</code></td></tr>
    <tr><td><code>Img</code></td><td><code>src</code>, <code>width</code>, <code>height</code>, <code>radius</code></td></tr>
    <tr><td><code>Svg</code></td><td><code>svg</code>, <code>src</code>, <code>width</code>, <code>height</code>, <code>radius</code>, <code>tint</code></td></tr>
    <tr><td><code>Video</code></td><td><code>src</code>, <code>width</code>, <code>height</code>, <code>radius</code>, <code>time</code></td></tr>
  </tbody>
</table></div>

<h2>Example: Declarative Projectile Trail</h2>
<p>Because <code>opacity</code> is reactive, a stroboscopic trail needs zero side effects or manual loop mutations:</p>
<div class="code-block"><div class="code-head"><span>trail.ts</span></div><pre><code>const dot = new Circle({
  x: sampleX,
  y: sampleY,
  radius: 5.5,
  fill: "#38bdf8",
  opacity: () => {
    const curT = t();
    if (curT < sampleT) return 0;
    return curT - sampleT < 0.35 ? 0.95 : 0.42;
  },
});</code></pre></div>
`,
  },

  decorators: {
    group: "Signals & Reactivity",
    title: "Decorators",
    lead: "Build custom reusable shape subclasses with @initial, @signal, @colorSignal, @computed, and @clamp — compatible with both TC39 Stage 3 and legacy TypeScript decorators.",
    html: `
<h2>Available Decorators</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Decorator</th><th>Purpose</th></tr></thead>
  <tbody>
    <tr><td><code>@initial(value)</code></td><td>Sets the default starting value for a decorated signal property.</td></tr>
    <tr><td><code>@signal()</code></td><td>Turns a class field into a callable, tweenable <code>CallableSignal</code> accessor.</td></tr>
    <tr><td><code>@colorSignal()</code></td><td>Like <code>@signal()</code>, using <code>Color.lerp()</code> to smoothly interpolate colors.</td></tr>
    <tr><td><code>@computed()</code></td><td>Marks a getter as a derived read-only computation.</td></tr>
    <tr><td><code>@clamp(min, max)</code></td><td>Restricts numeric signal writes to <code>[min, max]</code>.</td></tr>
  </tbody>
</table></div>

<h2>Custom Component Example</h2>
<div class="code-block"><div class="code-head"><span>Badge.ts</span></div><pre><code>import {
  type CallableSignal,
  clamp,
  colorSignal,
  computed,
  initial,
  Rect,
  signal,
} from "beast-canvas";

export class ProgressCard extends Rect {
  @initial(0)
  @clamp(0, 100)
  @signal()
  progress!: CallableSignal&lt;number, this&gt;;

  @initial("#38bdf8")
  @colorSignal()
  accentColor!: CallableSignal&lt;string, this&gt;;

  @computed()
  get label(): string {
    return \`\${Math.round(this.progress())}%\`;
  }
}</code></pre></div>

<div class="callout info">
  <div class="callout-title">Vite 7 / esbuild Tip</div>
  Use definite assignment (<code>field!: CallableSignal&lt;...&gt;</code>) rather than <code>declare</code> when using Stage 3 decorators with Vite / esbuild.
</div>
`,
  },

  flow: {
    group: "Animation & Timing",
    title: "Flow & Threads",
    lead: "Orchestrate complex choreography using standard JavaScript generators: parallel with yield, sequential with yield*, plus combinators like all(), sequence(), and loop().",
    html: `
<h2>yield vs yield*</h2>
<p>This is the single most important rule in Beast Canvas animation:</p>
<ul>
  <li><code>yield task</code> — <strong>Parallel (non-blocking)</strong>: forks the animation onto a background thread and immediately moves to the next line.</li>
  <li><code>yield* task</code> — <strong>Sequential (blocking)</strong>: waits until the animation finishes before continuing.</li>
</ul>

<div class="code-block"><div class="code-head"><span>parallel-vs-sequential.ts</span></div><pre><code>// Runs rotation and scale AT THE SAME TIME, then waits for opacity to finish
yield  box.rotateTo(180, 1.0);
yield  box.scaleTo(1.4, 1.0);
yield* box.opacityTo(1, 0.6);</code></pre></div>

<h2>Flow Combinators</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Helper</th><th>Signature</th><th>Behavior</th></tr></thead>
  <tbody>
    <tr><td><code>waitFor</code></td><td class="type-cell">(seconds)</td><td>Pauses the current thread for <code>seconds</code>.</td></tr>
    <tr><td><code>all</code></td><td class="type-cell">(...tasks)</td><td>Runs all tasks in parallel until <strong>all</strong> complete.</td></tr>
    <tr><td><code>any</code></td><td class="type-cell">(...tasks)</td><td>Runs all tasks in parallel until the <strong>first</strong> finishes.</td></tr>
    <tr><td><code>chain</code></td><td class="type-cell">(...tasks)</td><td>Runs tasks sequentially one after another.</td></tr>
    <tr><td><code>sequence</code></td><td class="type-cell">(delay, ...tasks)</td><td>Starts each task staggered by <code>delay</code> seconds.</td></tr>
    <tr><td><code>loop</code></td><td class="type-cell">(count, (i) =&gt; task)</td><td>Repeats a generator factory <code>count</code> times (or <code>Infinity</code>).</td></tr>
    <tr><td><code>tweenTo</code></td><td class="type-cell">(duration, onUpdate, ease?)</td><td>Generic eased tween callback receiving <code>(eased, raw)</code>.</td></tr>
    <tr><td><code>animateAxis</code></td><td class="type-cell">(axis, to, duration, ease?)</td><td>Tweens any callable numeric axis accessor.</td></tr>
  </tbody>
</table></div>

<h2>Low-Level Thread Control</h2>
<p>Manage forked coroutines explicitly with <code>spawn()</code>, <code>join()</code>, and <code>cancel()</code>:</p>
<div class="code-block"><div class="code-head"><span>threads.ts</span></div><pre><code>const spinner = spawn(box.rotateTo(720, 4.0));
yield* waitFor(1.2);
yield* join(spinner); // or cancel(spinner) to stop early</code></pre></div>
`,
  },

  easing: {
    group: "Animation & Timing",
    title: "Easing & Motion",
    lead: "Explore built-in easing curves interactively, plus cubicBezier(), physics springs, and Bezier path following.",
    html: `
<h2>Interactive Easing Visualizer</h2>
<div class="widget">
  <div class="widget-head">
    <span class="widget-title">Easing Curve Preview</span>
    <div class="widget-controls">
      <select id="easeSelect">
        <option value="linear">Easing.linear</option>
        <option value="easeInOutCubic" selected>Easing.easeInOutCubic</option>
        <option value="easeOutCubic">Easing.easeOutCubic</option>
        <option value="easeInCubic">Easing.easeInCubic</option>
        <option value="easeOutBack">Easing.easeOutBack</option>
        <option value="easeInOutExpo">Easing.easeInOutExpo</option>
        <option value="easeOutBounce">Easing.easeOutBounce</option>
        <option value="easeOutElastic">Easing.easeOutElastic</option>
      </select>
      <button id="easePlayBtn" type="button">Replay</button>
    </div>
  </div>
  <canvas id="easeCanvas" class="easing-canvas" width="560" height="220"></canvas>
</div>

<h2>Built-in Easing &amp; Motion Helpers</h2>
<ul>
  <li><code>Easing.*</code> — <code>linear</code>, <code>easeInQuad</code>/<code>Out</code>/<code>InOut</code>, <code>Cubic</code>, <code>Quart</code>, <code>Quint</code>, <code>Sine</code>, <code>Expo</code>, <code>Circ</code>, <code>Back</code>, <code>Elastic</code>, <code>Bounce</code>.</li>
  <li><code>cubicBezier(x1, y1, x2, y2)</code> — custom CSS-style Bezier easing curve.</li>
  <li><code>spring({ stiffness, damping, mass })</code> — damped harmonic oscillator easing function.</li>
  <li><code>springTo(axis, target, options?)</code> — physics spring coroutine directly on any axis.</li>
  <li><code>followPath(shape, curve, duration, options?)</code> — moves a shape along a <code>BezierCurve</code> with optional tangent auto-rotation (<code>orientToPath</code>).</li>
</ul>

<div class="code-block"><div class="code-head"><span>motion.ts</span></div><pre><code>import { cubicBezier, followPath, springTo } from "beast-canvas";

const snappy = cubicBezier(0.22, 1, 0.36, 1);
yield* card.moveTo(0, 0, 0, 0.7, snappy);
yield* springTo(card.scale.x, 1.2, { stiffness: 220, damping: 16 });
yield* followPath(arrow, pathCurve, 2.0, { orientToPath: true });</code></pre></div>
`,
  },

  presets: {
    group: "Animation & Timing",
    title: "Animation Presets",
    lead: "Drop-in choreography generators for Manim-style writing, entrances, exits, attention cues, and text effects.",
    html: `
<h2>Preset Reference</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Preset</th><th>Use Case</th></tr></thead>
  <tbody>
    <tr><td><code>write(txt, text?, duration?, ease?)</code></td><td>Manim-style stroke-draw reveal with per-letter stagger (0→70% draws stroke, 70→100% fades stroke out &amp; fill in).</td></tr>
    <tr><td><code>unwrite(txt, duration?)</code></td><td>Reverse stroke-erase exit for <code>Txt</code>.</td></tr>
    <tr><td><code>typewriter(txt, text, duration?)</code></td><td>Character-by-character typing reveal.</td></tr>
    <tr><td><code>countTo(txt, from, to, duration?, fmt?)</code></td><td>Animated numeric counter with optional formatter.</td></tr>
    <tr><td><code>waveGlyphs(txt, amp?, duration?)</code></td><td>Staggered sinusoidal wave across characters.</td></tr>
    <tr><td><code>drawBorderThenFill(shape, duration?)</code></td><td>Draws outline stroke first, then fades in fill.</td></tr>
    <tr><td><code>fadeIn</code> / <code>fadeOut</code></td><td>Smooth opacity transitions.</td></tr>
    <tr><td><code>popIn</code> / <code>popOut</code></td><td>Elastic 3D scale (<code>x, y, z</code>) entrance/exit.</td></tr>
    <tr><td><code>pulse(shape, scale?, duration?)</code></td><td>Attention pulse animating <code>x, y, z</code> scale.</td></tr>
    <tr><td><code>bounce</code> / <code>shake</code> / <code>indicate</code></td><td>Subtle motion cues to draw viewer focus.</td></tr>
    <tr><td><code>slideIn</code> / <code>slideOut</code></td><td>Directional entry/exit (<code>"left" | "right" | "up" | "down"</code>).</td></tr>
    <tr><td><code>spin(shape, turns?, duration?)</code></td><td>Continuous Z-axis rotation.</td></tr>
  </tbody>
</table></div>
`,
  },

  "time-events": {
    group: "Animation & Timing",
    title: "Time Events",
    lead: "Use waitUntil('marker') to align animation beats with voiceovers or music — then drag markers visually on the Studio timeline.",
    html: `
<h2>How waitUntil() Works</h2>
<p>Calling <code>yield* waitUntil("apex")</code> registers a named marker on the Studio timeline. When you drag that marker in Studio, its offset is automatically persisted to <code>&lt;scene&gt;.meta</code> without touching your source code.</p>
<div class="code-block"><div class="code-head"><span>events.ts</span></div><pre><code>import { makeScene, waitUntil } from "beast-canvas";

export default makeScene("physics", function* (scene) {
  yield* t(tApex, 2.2);
  yield* waitUntil("apex");   // draggable marker on the timeline!
  yield* eqHeight.opacityTo(1, 0.5);
});</code></pre></div>
`,
  },

  tweens: {
    group: "Animation & Timing",
    title: "Shape & Camera Tweens",
    lead: "Every Shape and Camera includes convenient generator methods for common transitions.",
    html: `
<h2>Shape Methods</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Method</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>shape.moveTo(x, y, z?, duration?, ease?)</code></td><td>Tweens 3D position smoothly.</td></tr>
    <tr><td><code>shape.rotateTo(deg | [rx, ry, rz], duration?, ease?)</code></td><td>Tweens Z rotation (number) or full 3D Euler rotation (tuple).</td></tr>
    <tr><td><code>shape.scaleTo(target, duration?, ease?)</code></td><td>Uniformly tweens <code>scale.x</code>, <code>scale.y</code>, and <code>scale.z</code>.</td></tr>
    <tr><td><code>shape.fillTo(color, duration?, ease?)</code></td><td>Interpolates solid fill color via <code>Color.lerp()</code>.</td></tr>
    <tr><td><code>shape.strokeTo(color, duration?, ease?)</code></td><td>Interpolates stroke color via <code>Color.lerp()</code>.</td></tr>
    <tr><td><code>shape.opacityTo(target, duration?, ease?)</code></td><td>Tweens opacity in <code>[0, 1]</code>.</td></tr>
  </tbody>
</table></div>

<h2>Camera Methods</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Method</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>camera.moveTo(x, y, z?, duration?, ease?)</code></td><td>Smoothly moves camera position.</td></tr>
    <tr><td><code>camera.zoomTo(value, duration?, ease?)</code></td><td>Tweens orthographic <code>zoom</code> or perspective <code>fov</code>.</td></tr>
    <tr><td><code>camera.lookAtTo(x, y, z, duration?, ease?)</code></td><td>Smoothly orbits the camera target.</td></tr>
    <tr><td><code>camera.shake(intensity?, duration?)</code></td><td>Procedural camera shake impulse.</td></tr>
    <tr><td><code>camera.reset()</code></td><td>Resets camera position, rotation, and zoom.</td></tr>
  </tbody>
</table></div>
`,
  },

  "base-props": {
    group: "2D & Media Shapes",
    title: "Node & Shape Options",
    lead: "Complete reference of every shared property inherited by all 2D, 3D, Light, and Media nodes.",
    html: `
<h2>NodeOptions</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Property</th><th>Type</th><th>Default</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>name</code></td><td class="type-cell">string</td><td>Class name</td><td>Label shown in Scene Graph, BBox overlay, and Debug logs.</td></tr>
    <tr><td><code>x</code>, <code>y</code>, <code>z</code></td><td class="type-cell">SignalProp&lt;number&gt;</td><td><code>0</code></td><td>Position coordinates (+Y up, +Z toward camera).</td></tr>
    <tr><td><code>rotationX/Y/Z</code></td><td class="type-cell">number</td><td><code>0</code></td><td>Euler rotation angles in degrees.</td></tr>
    <tr><td><code>rotation</code></td><td class="type-cell">number</td><td><code>0</code></td><td>Shorthand alias for <code>rotationZ</code>.</td></tr>
    <tr><td><code>scale</code></td><td class="type-cell">number | Vector3</td><td><code>1</code></td><td>Uniform scale multiplier or per-axis <code>Vector3</code>.</td></tr>
    <tr><td><code>pivot</code></td><td class="type-cell">Vector3</td><td><code>(0,0,0)</code></td><td>Local origin around which rotation &amp; scaling occur.</td></tr>
    <tr><td><code>opacity</code></td><td class="type-cell">SignalProp&lt;number&gt;</td><td><code>1</code></td><td>Opacity in <code>[0, 1]</code>; multiplies down to children.</td></tr>
    <tr><td><code>visible</code></td><td class="type-cell">SignalProp&lt;boolean&gt;</td><td><code>true</code></td><td>Toggles visibility without removing from scene.</td></tr>
    <tr><td><code>renderOrder</code></td><td class="type-cell">number</td><td><code>0</code></td><td>Draw bias in transparent pass (lower draws earlier, e.g. <code>-10</code> for backgrounds).</td></tr>
  </tbody>
</table></div>

<h2>ShapeOptions</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Property</th><th>Type</th><th>Default</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>fill</code></td><td class="type-cell">SignalProp&lt;FillInput&gt;</td><td>white</td><td>Solid color or <code>Color.linear()</code> / <code>Color.radial()</code> gradient.</td></tr>
    <tr><td><code>stroke</code></td><td class="type-cell">SignalProp&lt;SolidColorInput&gt;</td><td>transparent</td><td>Border / outline color.</td></tr>
    <tr><td><code>lineWidth</code></td><td class="type-cell">number</td><td><code>0</code></td><td>Outline thickness in pixels.</td></tr>
    <tr><td><code>blendMode</code></td><td class="type-cell">BlendMode</td><td><code>"normal"</code></td><td><code>"normal" | "add" | "multiply" | "screen" | "subtract"</code>.</td></tr>
    <tr><td><code>mask</code></td><td class="type-cell">Shape | null</td><td><code>null</code></td><td>FBO alpha mask shape.</td></tr>
    <tr><td><code>invertMask</code></td><td class="type-cell">boolean</td><td><code>false</code></td><td>Cuts a hole using the mask instead of clipping inside.</td></tr>
    <tr><td><code>shaders</code></td><td class="type-cell">ShaderInput</td><td><code>null</code></td><td>Custom GLSL fragment shader string or <code>{ fragment, uniforms }</code>.</td></tr>
    <tr><td><code>viewMode</code></td><td class="type-cell">ViewMode | null</td><td><code>null</code></td><td>Per-object 3D mode override (<code>solid</code>, <code>solid-wire</code>, <code>wireframe</code>, <code>vertex</code>, <code>normals</code>).</td></tr>
    <tr><td><code>material</code></td><td class="type-cell">Material | null</td><td><code>null</code></td><td>Optional PBR/Phong texture map material for 3D meshes.</td></tr>
  </tbody>
</table></div>

<h2>Anchor Helpers &amp; Bounding Box</h2>
<p>Every shape provides <code>.center()</code>, <code>.top()</code>, <code>.bottom()</code>, <code>.left()</code>, <code>.right()</code>, and <code>.getBBox()</code>. For projected 3D screen bounds, use <code>BBox.fromProjectedShape(shape, worldMatrix, viewProj, width, height)</code>.</p>
`,
  },

  "shapes-2d": {
    group: "2D & Media Shapes",
    title: "2D Primitives",
    lead: "Rotation-invariant anti-aliased SDF shapes rendered directly on the GPU.",
    html: `
<h2>Rect</h2>
<p><code>width</code>, <code>height</code>, <code>radius</code> (corner radius) — all accept <code>SignalProp&lt;number&gt;</code>.</p>
<div class="code-block"><div class="code-head"><span>rect.ts</span></div><pre><code>const card = new Rect({
  width: 340,
  height: 200,
  radius: 22,
  fill: "#0f172a",
  stroke: "#38bdf8",
  lineWidth: 2,
});</code></pre></div>

<h2>Circle</h2>
<p><code>radius?: SignalProp&lt;number&gt;</code> (default <code>50</code>).</p>
<div class="code-block"><div class="code-head"><span>circle.ts</span></div><pre><code>const orb = new Circle({ radius: () => 40 + t() * 20, fill: "#f472b6" });</code></pre></div>

<h2>Triangle</h2>
<p>Equilateral or custom 3-vertex SDF triangle with crisp rounded corners.</p>

<h2>Line</h2>
<p>Supports single segments (<code>from</code>, <code>to</code>), polylines (<code>points</code>), arrowheads (<code>startArrow</code>, <code>endArrow</code>, <code>arrowSize</code>), dashing (<code>lineDash</code>), offsets, and reactive trim progress (<code>start</code>, <code>end</code>).</p>
<div class="code-block"><div class="code-head"><span>line.ts</span></div><pre><code>const vector = new Line({
  from: [0, 0],
  to: () => [vx() * 6, vy() * 6],
  endArrow: true,
  arrowSize: 15,
  stroke: "#fde68a",
  lineWidth: 4,
});</code></pre></div>

<h2>BezierCurve</h2>
<p>Cubic Bezier curve with control points <code>p0</code>, <code>p1</code>, <code>p2</code>, <code>p3</code> and tessellation <code>segments</code>. Drag handles directly in Studio Edit Mode!</p>
`,
  },

  "text-code-latex": {
    group: "2D & Media Shapes",
    title: "Txt, Code & LaTeX",
    lead: "High-DPI typography, syntax-highlighted code blocks, and full MathJax-powered LaTeX equations.",
    html: `
<h2>Txt</h2>
<p>Supports custom fonts, weights, line height, reactive <code>text</code>, and Manim-style per-letter stroke-draw animation via <code>write()</code> (<code>fillOpacity</code>, <code>strokeProgress</code>, <code>writeProgress</code>).</p>
<div class="code-block"><div class="code-head"><span>txt.ts</span></div><pre><code>const heading = new Txt({
  text: "Projectile Motion",
  fontSize: 56,
  fontWeight: 800,
  fill: "#f8fafc",
  stroke: "#38bdf8",
});
yield* write(heading, undefined, 1.3);</code></pre></div>

<h2>Code</h2>
<p>Syntax-highlighted code block with line bounding-box queries (<code>getLineBBox(line)</code>) and smooth animated code edits (<code>append()</code>, <code>replace()</code>).</p>

<h2>Latex (Powered by MathJax)</h2>
<p>Uses <code>mathjax-full</code> synchronously to convert TeX into pure SVG vector paths rasterized via <code>Path2D</code> — no webfonts, no <code>foreignObject</code>, no async flicker, and frame-exact exports.</p>
<div class="table-wrap"><table>
  <thead><tr><th>Option</th><th>Type</th><th>Default</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>tex</code></td><td class="type-cell">SignalProp&lt;string&gt;</td><td><code>"E = mc^2"</code></td><td>TeX/LaTeX string (supports <code>AllPackages</code>).</td></tr>
    <tr><td><code>fontSize</code></td><td class="type-cell">number</td><td><code>48</code></td><td>Base font size in pixels (<code>1em = 1000</code> SVG units).</td></tr>
    <tr><td><code>fill</code></td><td class="type-cell">SignalProp&lt;SolidColorInput&gt;</td><td><code>"#cdd6f4"</code></td><td>Default math color (<code>\\color{...}</code> overrides inline).</td></tr>
    <tr><td><code>padding</code></td><td class="type-cell">number</td><td><code>16</code></td><td>Transparent margin around equation.</td></tr>
    <tr><td><code>display</code></td><td class="type-cell">boolean</td><td><code>true</code></td><td>Display mode (<code>true</code>) or inline mode (<code>false</code>).</td></tr>
  </tbody>
</table></div>
<div class="code-block"><div class="code-head"><span>latex.ts</span></div><pre><code>const eq = new Latex({
  tex: String.raw\`H = \\frac{v_{0y}^{2}}{2g} = \\sum_{k=1}^{n} \\Delta h_k\`,
  fontSize: 42,
  fill: "#4ade80",
});</code></pre></div>
`,
  },

  media: {
    group: "2D & Media Shapes",
    title: "Images, SVG & Video",
    lead: "First-class WebGL2 media shapes with SDF rounded corners, border strokes, aspect-preserving sizing, contain/cover/fill scaling, and reactive sources.",
    html: `
<h2>Img</h2>
<p>Accepts URLs, data URIs, <code>HTMLImageElement</code>, <code>HTMLCanvasElement</code>, or <code>ImageBitmap</code>.</p>
<div class="table-wrap"><table>
  <thead><tr><th>Option</th><th>Type</th><th>Default</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>src</code></td><td class="type-cell">SignalProp&lt;ImageSource&gt;</td><td><code>null</code></td><td>Image URL, element, canvas, or bitmap.</td></tr>
    <tr><td><code>width</code> / <code>height</code></td><td class="type-cell">SignalProp&lt;number&gt;</td><td>auto</td><td>Auto-preserves natural aspect ratio when only one is given.</td></tr>
    <tr><td><code>radius</code></td><td class="type-cell">SignalProp&lt;number&gt;</td><td><code>0</code></td><td>SDF rounded corner clipping radius.</td></tr>
    <tr><td><code>fit</code></td><td class="type-cell">"contain" | "cover" | "fill"</td><td><code>"contain"</code></td><td>Scaling mode inside <code>[width, height]</code>.</td></tr>
    <tr><td><code>smoothing</code></td><td class="type-cell">boolean</td><td><code>true</code></td><td>Linear filtering or crisp nearest-neighbor pixel art.</td></tr>
    <tr><td><code>crossOrigin</code></td><td class="type-cell">string | null</td><td><code>"anonymous"</code></td><td>CORS setting for external URLs.</td></tr>
  </tbody>
</table></div>

<h2>Svg</h2>
<p>Renders inline <code>&lt;svg&gt;...&lt;/svg&gt;</code> markup, URLs, or data URIs at high DPI (up to <code>4096px</code>) with optional color tinting via <code>tint</code>.</p>
<div class="code-block"><div class="code-head"><span>media-demo.ts</span></div><pre><code>import { Img, Svg, Video } from "beast-canvas";

const photo = new Img({
  src: "/cover.png",
  width: 480,
  height: 300,
  radius: 18,
  fit: "cover",
  stroke: "#38bdf8",
  lineWidth: 2,
});

const icon = new Svg({
  svg: '&lt;svg viewBox="0 0 24 24"&gt;&lt;path fill="currentColor" d="M12 2L2 22h20L12 2z"/&gt;&lt;/svg&gt;',
  width: 110,
  tint: "#f472b6",
});

const clip = new Video({
  src: "/demo.mp4",
  width: 640,
  radius: 16,
  loop: true,
  muted: true,
  time: () => t(), // optional deterministic timeline scrubbing!
});</code></pre></div>

<h2>Video</h2>
<p>Streams HTML5 <code>&lt;video&gt;</code> frames directly into a WebGL2 texture (cached by URL across seeks). Methods: <code>play()</code>, <code>pause()</code>, <code>seek(seconds)</code>, <code>seekFrame(timelineSeconds)</code>, <code>setVolume(v)</code>, <code>setMuted(muted)</code>, <code>whenLoaded()</code>. Options: <code>playing</code>, <code>loop</code>, <code>muted</code>, <code>volume</code>, <code>playbackRate</code>, <code>startAt</code> (trim-in inside the video file), <code>offsetSeconds</code> (timeline start delay), <code>time</code>, <code>fit</code>, <code>radius</code>.</p>
`,
  },

  "shapes-3d": {
    group: "3D Engine & Lighting",
    title: "3D Primitives & Models",
    lead: "True WebGL2 depth-tested 3D geometry with outward CCW winding, quad-only wireframes, OBJ/STL/GLB loading, and GPU instancing.",
    html: `
<h2>Built-in 3D Primitives</h2>
<ul>
  <li><code>Cube</code> — box with quad-only wireframe overlay.</li>
  <li><code>Sphere</code> — smooth UV sphere with configurable segments.</li>
  <li><code>Torus</code> — donut ring with major/minor radius and segments.</li>
  <li><code>Cylinder</code> — capped cylinder with quad-only wireframe.</li>
  <li><code>Cone</code> — capped cone with smooth normals.</li>
  <li><code>GridFloor</code> — infinite-feel reference floor grid (excluded from hit-testing).</li>
</ul>

<h2>Standard 3D Model Loaders</h2>
<ul>
  <li><code>Mesh3D</code> — loads <code>.OBJ</code> and ASCII/Binary <code>.STL</code> via <code>parseOBJ()</code> / <code>parseSTL()</code> (<code>Uint32Array</code> indices).</li>
  <li><code>GLTFModel</code> — loads <code>.GLB</code> / <code>.GLTF</code> scenes via <code>loadGLTF()</code>, <code>parseGLB()</code>, and <code>buildGLTFGroup()</code>.</li>
  <li><code>InstancedMesh</code> — renders hundreds/thousands of copies in a single GPU draw call.</li>
</ul>
`,
  },

  lighting: {
    group: "3D Engine & Lighting",
    title: "Lights, Shadows & View Modes",
    lead: "Real-time Blinn-Phong lighting (up to 8 scene lights), 2048×2048 PCF shadows, studio IBL reflections, and per-object view modes.",
    html: `
<h2>Light Node</h2>
<p>Add <code>Light</code> objects directly into the scene graph with <code>scene.add(light)</code>:</p>
<div class="table-wrap"><table>
  <thead><tr><th>Option</th><th>Type</th><th>Description</th></tr></thead>
  <tbody>
    <tr><td><code>kind</code></td><td class="type-cell">"point" | "spot" | "directional"</td><td>Light type.</td></tr>
    <tr><td><code>intensity</code></td><td class="type-cell">number</td><td>Brightness multiplier.</td></tr>
    <tr><td><code>radius</code></td><td class="type-cell">number</td><td>Attenuation falloff distance.</td></tr>
    <tr><td><code>direction</code></td><td class="type-cell">[number, number, number]</td><td>Aim vector for <code>spot</code> / <code>directional</code>.</td></tr>
    <tr><td><code>coneAngle</code> / <code>coneSoftness</code></td><td class="type-cell">number</td><td>Spotlight cone and soft penumbra.</td></tr>
    <tr><td><code>castShadow</code> / <code>shadowBias</code></td><td class="type-cell">boolean / number</td><td>Enables 3×3 PCF shadows via 2048×2048 <code>ShadowMap</code>.</td></tr>
    <tr><td><code>showGlow</code></td><td class="type-cell">boolean</td><td>Set <code>false</code> to keep real 3D lighting while hiding the 2D bulb sprite.</td></tr>
  </tbody>
</table></div>

<h2>View Modes (Global &amp; Per-Object)</h2>
<p>Set <code>renderer.viewMode</code> globally, via the Studio dropdown, or per shape using <code>viewMode</code>: <code>"solid"</code>, <code>"solid-wire"</code>, <code>"wireframe"</code>, <code>"vertex"</code>, or <code>"normals"</code>.</p>
`,
  },

  materials: {
    group: "3D Engine & Lighting",
    title: "Materials & PBR Maps",
    lead: "Attach rich PBR/Phong texture maps and Schlick Fresnel IBL reflections to any 3D shape via the Material class.",
    html: `
<h2>Texture Map Slots</h2>
<p><code>Material</code> supports: <code>albedoMap</code> (aliases: <code>map</code>, <code>diffuseMap</code>), <code>normalMap</code>, <code>roughnessMap</code>, <code>metalnessMap</code>, <code>aoMap</code>, <code>emissiveMap</code>, <code>specularMap</code>, <code>alphaMap</code>, and <code>displacementMap</code>.</p>

<h2>Built-in Presets</h2>
<div class="code-block"><div class="code-head"><span>material.ts</span></div><pre><code>import { Material, Sphere } from "beast-canvas";

const chrome = new Sphere({
  radius: 120,
  material: Material.metallic("#cbd5e1", 0.18),
});

const clay = Material.matte("#f472b6");
const neon = Material.emissive("#38bdf8", 1.8);</code></pre></div>
`,
  },

  camera: {
    group: "3D Engine & Lighting",
    title: "Camera & Projection",
    lead: "Switch between crisp 2D orthographic framing and deep 3D perspective projection.",
    html: `
<div class="code-block"><div class="code-head"><span>camera.ts</span></div><pre><code>// Orthographic (default for 2D motion graphics)
scene.camera.projection = "orthographic";
scene.camera.zoom = 1.0;

// Perspective (ideal for 3D lighting & models)
scene.camera.projection = "perspective";
scene.camera.fov = 45;
scene.camera.lookAt(0, 0, 0);
yield* scene.camera.moveTo(260, 180, 620, 1.2);</code></pre></div>
`,
  },

  colors: {
    group: "Shaders, FX & Color",
    title: "Colors & Gradients",
    lead: "GPU-evaluated linear and radial gradients (up to 8 stops) plus solid color helpers and interpolation.",
    html: `
<div class="code-block"><div class="code-head"><span>color.ts</span></div><pre><code>import { Color } from "beast-canvas";

const c1 = Color.hex("#38bdf8");
const c2 = Color.rgba(244, 114, 182, 0.9);
const mid = Color.lerp(c1, c2, 0.5);

const linear = Color.linear({
  angle: 45,
  stops: [
    { offset: 0, color: "#06b6d4" },
    { offset: 1, color: "#6366f1" },
  ],
});

const radial = Color.radial({
  center: [0, 0],
  radius: 0.55,
  stops: [
    { offset: 0, color: "#fde68a" },
    { offset: 1, color: "#f43f5e" },
  ],
});</code></pre></div>
`,
  },

  effects: {
    group: "Shaders, FX & Color",
    title: "Effects & Post-Processing",
    lead: "Apply WebGL2 post-processing either to the entire scene (scene.effects) or to a single isolated shape (shape.fx).",
    html: `
<p>Available effects include <code>bloom(intensity, duration?)</code>, <code>blur(amount)</code>, <code>vignette(strength)</code>, <code>grain(amount)</code>, <code>glitch(strength)</code>, and <code>chromatic(offset)</code>.</p>
<div class="code-block"><div class="code-head"><span>effects.ts</span></div><pre><code>// Fullscreen post-processing
scene.effects.vignette(0.32);
yield* scene.effects.bloom(0.38, 0.3).to(0.1, 0.5);

// Per-shape isolated FBO effect (doesn't blur/glow the rest of the scene!)
orb.fx.bloom(0.85);
card.fx.blur(0.4);</code></pre></div>
<div class="callout tip">
  <div class="callout-title">Smart Playback Quality</div>
  During live Studio playback, heavy multi-tap bloom/blur passes are streamlined for smooth 60 fps. When paused or exporting, full high-quality Gaussian passes render automatically.
</div>
`,
  },

  masking: {
    group: "Shaders, FX & Color",
    title: "Masking & Blend Modes",
    lead: "Clip any shape through another shape's alpha buffer, invert masks to cut holes, and pick GPU composite blend modes.",
    html: `
<div class="code-block"><div class="code-head"><span>mask-and-blend.ts</span></div><pre><code>const hole = new Circle({ radius: 90, x: 40 });
const photo = new Img({
  src: "/scene.png",
  width: 600,
  height: 400,
  mask: hole,
  invertMask: false, // set true to punch a circular cutout
  blendMode: "screen", // "normal" | "add" | "multiply" | "screen" | "subtract"
});</code></pre></div>
`,
  },

  "custom-shaders": {
    group: "Shaders, FX & Color",
    title: "Custom GLSL Shaders",
    lead: "Attach any WebGL2 GLSL ES 3.00 fragment shader and reactive uniforms directly to any shape.",
    html: `
<div class="code-block"><div class="code-head"><span>shader.ts</span></div><pre><code>import myShader from "./myShader.glsl?raw";
import { Color, Rect, Vector2 } from "beast-canvas";

const bg = new Rect({
  width: 1920,
  height: 1080,
  renderOrder: -10,
  opacity: 0.45,
  shaders: {
    fragment: myShader,
    uniforms: {
      uPhase: () => phase(),
      uOffset: new Vector2(2, 5),
      uTint: new Color("#38bdf8"),
    },
  },
});</code></pre></div>

<h2>Built-in Uniforms &amp; Varyings</h2>
<ul>
  <li>Varyings: <code>in vec2 screenUV</code>, <code>in vec2 sourceUV</code>, <code>in vec2 destinationUV</code></li>
  <li>Output: <code>out vec4 outColor</code></li>
  <li>Uniforms: <code>time</code>, <code>deltaTime</code>, <code>framerate</code>, <code>frame</code>, <code>resolution</code>, <code>sourceTexture</code>, <code>destinationTexture</code>, <code>sourceMatrix</code>, <code>destinationMatrix</code></li>
</ul>
`,
  },

  studio: {
    group: "Studio & Export",
    title: "Studio UI & Dual Canvas",
    lead: "Studio splits rendering and interaction across two dedicated canvases for crisp exports and buttery 60 fps editing.",
    html: `
<h2>Dual-Canvas Architecture</h2>
<ul>
  <li><strong>Canvas 1 (<code>webgl2</code>)</strong> — purely draws your scene. PNG, video, and GIF exports capture directly from this canvas with zero gizmos or selection outlines.</li>
  <li><strong>Canvas 2 (<code>bitmaprenderer</code>)</strong> — layered on top via <code>InteractionCanvas</code>. Draws projected <code>BBox</code> outlines, Bezier handles, axis guides, and transform gizmos offscreen and swaps atomically with <code>transferFromImageBitmap()</code>.</li>
  <li><strong>Persisted Studio Layout</strong> — <code>timeline.zoom</code>, <code>timeline.height</code> (<code>110px–480px</code>), and per-track audio settings (<code>volume</code>, <code>muted</code>, <code>offsetSeconds</code>) auto-save to <code>.meta</code> (<code>localStorage</code> + Vite disk sync).</li>
</ul>

<h2>Essential Studio Shortcuts</h2>
<div class="table-wrap"><table>
  <thead><tr><th>Shortcut</th><th>Action</th></tr></thead>
  <tbody>
    <tr><td><code>Space</code></td><td>Play / Pause timeline</td></tr>
    <tr><td><code>E</code> / <code>Esc</code></td><td>Toggle / exit Edit Mode</td></tr>
    <tr><td>Hold <code>X</code> / <code>Y</code> / <code>Z</code></td><td>Lock Edit Mode move, rotate, or scale to one axis</td></tr>
    <tr><td><code>Delete</code> / <code>Backspace</code></td><td>Remove the selected shape</td></tr>
    <tr><td><code>Wheel</code> / <code>Alt+Drag</code></td><td>Zoom / Pan viewport (double-click to reset)</td></tr>
    <tr><td><code>Wheel</code> on timeline</td><td>Zoom timeline from <code>0.25×</code> to <code>12×</code> (shrinks/expands scenes &amp; audio)</td></tr>
    <tr><td>Drag audio waveform</td><td>Pan/shift audio clip offset horizontally in time</td></tr>
    <tr><td>Drag number fields</td><td>Horizontal scrub (<code>Shift</code> 0.1×, <code>Alt</code> 10×)</td></tr>
  </tbody>
</table></div>
`,
  },

  export: {
    group: "Studio & Export",
    title: "Video, GIF & Frame Export",
    lead: "Export frame-accurate PNG sequences (frame0001.png), high-bitrate WebCodecs WebM videos, or pure-JS GIF89a animations.",
    html: `
<ul>
  <li><strong>Resolution Multiplier</strong> — export at <code>0.5×</code>, <code>1×</code>, <code>2×</code>, or <code>4×</code> directly from the Render panel.</li>
  <li><strong>PNG Sequence</strong> — writes crisp <code>frame0001.png</code>, <code>frame0002.png</code>… directly to disk via File System Access API.</li>
  <li><strong>WebCodecs Video + Opus Audio</strong> — encodes VP9/AV1/VP8 cleanly with configurable bitrate (default 24 Mbps), mixes all unmuted timeline <code>AudioTrack</code>s via <code>OfflineAudioContext</code> → Opus Track 2 (<code>A_OPUS</code>), and awaits async <code>Video.seekFrame()</code> decoding for every frame.</li>
  <li><strong>GIF89a</strong> — pure TypeScript LZW encoder via <code>encodeGIF()</code> / <code>exportGIFBlob()</code>.</li>
  <li><strong>Audio Sync</strong> — pass <code>audio</code> (single URL/track or an array of <code>{ src, name, volume, offsetSeconds, muted }</code>) to <code>createStudio()</code> for color-coded timeline waveform lanes, drag-to-pan timing, per-track volume sliders, mute toggles, and synced play/pause/seek.</li>
  <li><strong>Unique Export Filenames</strong> — exported <code>.webm</code> videos automatically append a random 6-character suffix so repeated renders never overwrite each other.</li>
</ul>
`,
  },

  "vite-plugin": {
    group: "Studio & Export",
    title: "Vite Plugin & .meta Sync",
    lead: "Persist Studio settings, timeline range, HUD toggles, and draggable waitUntil() event offsets cleanly to disk.",
    html: `
<p>Import <code>beastCanvasMetaPlugin</code> from <code>beast-canvas/vite-plugin</code>. It provides:</p>
<ul>
  <li><code>GET/POST /__beast_meta</code> middleware writing <code>&lt;project&gt;.meta</code> and per-scene <code>&lt;scene&gt;.meta</code> files.</li>
  <li><code>server.watch.ignored: ["**/*.meta"]</code> so editing markers never triggers a page reload.</li>
  <li><code>define.PACKAGE_VERSION</code> and <code>optimizeDeps.esbuildOptions.define.PACKAGE_VERSION</code> so <code>mathjax-full</code> runs cleanly in browsers without <code>require is not defined</code>.</li>
</ul>
`,
  },
};
