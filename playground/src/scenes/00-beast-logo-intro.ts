import {
  all,
  Color,
  Easing,
  GLContext,
  Group,
  indicate,
  Light,
  Line,
  makeScene,
  Matrix4,
  pulse,
  Shape,
  ShapeOptions,
  SolidColorInput,
  Txt,
  Vec2,
  waitFor,
  waitUntil,
  waveGlyphs,
  write,
} from "beast-canvas";

// Crisp custom WebGL2 filled polygon shard (supports inline shaders per Beast Canvas rule)
const SHARD_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPos;
uniform mat4 uMVP;
void main() {
  gl_Position = uMVP * vec4(aPos, 0.0, 1.0);
}
`;

const SHARD_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform vec4 uColor;
uniform float uOpacity;
out vec4 fragColor;
void main() {
  float a = uColor.a * uOpacity;
  if (a <= 0.001) discard;
  fragColor = vec4(uColor.rgb, a);
}
`;

interface ShardOptions extends ShapeOptions {
  /** Explicit triangle list `[v0, v1, v2, v3, v4, v5, ...]` so concave shards never spill. */
  triangles: Vec2[];
  fillColor: SolidColorInput;
}

class LogoShard extends Shape {
  private triangles: Vec2[];
  private mvp = new Matrix4();
  private program: ReturnType<GLContext["program"]> | null = null;
  private vao: ReturnType<GLContext["vertexArray"]> | null = null;
  private vertCount = 0;

  constructor(options: ShardOptions) {
    super({ ...options, fill: options.fillColor });
    this.triangles = options.triangles;
  }

  private ensureGPU(ctx: GLContext): void {
    if (this.program && this.vao) return;
    const tris: number[] = [];
    for (const v of this.triangles) {
      tris.push(v[0], v[1]);
    }
    this.vertCount = this.triangles.length;
    const vbo = ctx.buffer("vertex", new Float32Array(tris), "static");
    this.vao = ctx.vertexArray().setAttribute(0, { buffer: vbo, size: 2 });
    this.program = ctx.program(SHARD_VERT, SHARD_FRAG);
  }

  override draw(
    ctx: GLContext,
    model: Matrix4,
    viewProj: Matrix4,
    worldOpacity = this.opacity,
  ): void {
    this.ensureGPU(ctx);
    if (!this.program || !this.vao) return;
    const gl = ctx.gl;
    // Flat 2D shard — always disable backface culling so mirrored triangles never vanish
    const wasCulling = gl.isEnabled(gl.CULL_FACE);
    if (wasCulling) gl.disable(gl.CULL_FACE);

    this.mvp.set(viewProj).multiply(model);
    this.program.use();
    this.program.setUniforms({
      uMVP: this.mvp,
      uColor: Color.toRGBA(this.fill as SolidColorInput),
      uOpacity: worldOpacity,
    });
    this.vao.bind();
    gl.drawArrays(gl.TRIANGLES, 0, this.vertCount);

    if (wasCulling) gl.enable(gl.CULL_FACE);
  }
}

function closed(pts: Vec2[]): Vec2[] {
  return [...pts, pts[0]];
}

export default makeScene("beast-logo-intro", function* (scene) {
  scene.background("#141418");
  scene.effects.vignette(0.32);

  // Subtle ambient rim lights matching logo palette
  const glowCyan = new Light({
    name: "glow-cyan",
    kind: "point",
    x: -70,
    y: 120,
    radius: 420,
    intensity: 0.0,
    falloff: 2.2,
    color: "#38bdf8",
    showBulb: false,
  });

  const glowCoral = new Light({
    name: "glow-coral",
    kind: "point",
    x: 110,
    y: 30,
    radius: 400,
    intensity: 0.0,
    falloff: 2.2,
    color: "#f43f5e",
    showBulb: false,
  });

  // 100% mathematically symmetric faceted geometry across y = 0:
  const cyanPts: Vec2[] = [
    [-124, 152],
    [-156, 98],
    [-92, 0],
    [-80, 108],
    [82, 0],
    [-28, 120],
  ];
  const violetPts: Vec2[] = cyanPts.map(([x, y]) => [x, -y]);

  const coralPts: Vec2[] = [
    [22, 106],
    [68, 66],
    [186, 0],
    [68, -66],
    [22, -106],
    [110, 0],
  ];

  // Clean explicit non-overlapping triangles (guaranteed zero concave spill)
  const cyanTris: Vec2[] = [
    [-124, 152], [-156, 98], [-92, 0],
    [-124, 152], [-92, 0], [-80, 108],
    [-124, 152], [-80, 108], [-28, 120],
    [-80, 108], [82, 0], [-28, 120],
  ];
  // Exact vertical mirror of cyanTris for mathematical symmetry
  const violetTris: Vec2[] = cyanTris.map(([x, y]) => [x, -y]);

  const coralTris: Vec2[] = [
    [22, 106], [110, 0], [68, 66],
    [68, 66], [110, 0], [186, 0],
    [186, 0], [110, 0], [68, -66],
    [68, -66], [110, 0], [22, -106],
  ];

  const emblem = new Group({ name: "logo-emblem", x: 0, y: 65 });

  // Stroke outlines (drawn first via endTo)
  const cyanStroke = new Line({
    name: "cyan-stroke",
    points: closed(cyanPts),
    start: 0,
    end: 0,
    stroke: "#38bdf8",
    lineWidth: 4,
  });
  const violetStroke = new Line({
    name: "violet-stroke",
    points: closed(violetPts),
    start: 0,
    end: 0,
    stroke: "#818cf8",
    lineWidth: 4,
  });
  const coralStroke = new Line({
    name: "coral-stroke",
    points: closed(coralPts),
    start: 0,
    end: 0,
    stroke: "#f43f5e",
    lineWidth: 4,
  });

  // Solid vibrant shard fills (fade in after strokes finish)
  const cyanFill = new LogoShard({
    name: "cyan-fill",
    triangles: cyanTris,
    fillColor: "#38bdf8",
    opacity: 0,
  });
  const violetFill = new LogoShard({
    name: "violet-fill",
    triangles: violetTris,
    fillColor: "#818cf8",
    opacity: 0,
  });
  const coralFill = new LogoShard({
    name: "coral-fill",
    triangles: coralTris,
    fillColor: "#f43f5e",
    opacity: 0,
  });

  emblem.add(violetFill, cyanFill, coralFill, violetStroke, cyanStroke, coralStroke);

  // Wordmark revealed with slow, luxurious Manim-style contour stroke -> fill write()
  const wordmark = new Txt({
    name: "wordmark",
    text: "",
    y: -175,
    fontSize: 64,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#7dd3fc",
    fillOpacity: 0,
    strokeProgress: 0,
  });

  scene.add(glowCyan, glowCoral, emblem, wordmark);

  // Stage 1: Gracefully draw all three faceted outline strokes
  yield* all(
    cyanStroke.endTo(1, 1.35, Easing.easeInOutCubic),
    violetStroke.endTo(1, 1.4, Easing.easeInOutCubic),
    coralStroke.endTo(1, 1.45, Easing.easeInOutCubic),
  );

  // Stage 2: Smoothly fade fills IN while outline strokes soften out + slow Manim Write
  yield* waitUntil("fill-reveal");
  yield write(wordmark, "Beast Canvas", 2.4, Easing.easeInOutCubic);
  yield* all(
    cyanFill.opacityTo(1, 1.0, Easing.easeOutCubic),
    violetFill.opacityTo(1, 1.1, Easing.easeOutCubic),
    coralFill.opacityTo(1, 1.15, Easing.easeOutCubic),
    cyanStroke.opacityTo(0, 0.8),
    violetStroke.opacityTo(0, 0.8),
    coralStroke.opacityTo(0, 0.8),
    glowCyan.intensityTo(0.45, 1.0),
    glowCoral.intensityTo(0.4, 1.0),
  );
  yield* waitFor(1.25);

  // Stage 3: Gentle emblem pulse + Manim wave & indicate across the wordmark
  const glyphs = wordmark.split();
  scene.remove(wordmark);
  scene.add(...glyphs);
  yield* all(
    pulse(emblem, 1.05, 0.45),
    scene.effects.bloom(0.32, 0.4).to(0.14, 0.6),
    waveGlyphs(glyphs, 18, 0.95),
  );
  yield* indicate(glyphs[0], "#38bdf8", 1.18, 0.5);
  yield* waitFor(0.8);
});
