import {
  all,
  Circle,
  Color,
  createRefArray,
  createSignal,
  delay,
  Easing,
  Group,
  LensFlare,
  Line,
  makeScene,
  play,
  ProceduralTexture,
  Rect,
  Txt,
  waitFor,
  type SceneView,
  type ThreadGenerator,
} from "beast-canvas";

const KALEIDOSCOPE_FRAG = /* glsl */ `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform float uSpeed;

#define TIME        (uTime * uSpeed)
#define RESOLUTION  uResolution
#define PI          3.141592654
#define TAU         (2.0 * PI)
#define ROT(a)      mat2(cos(a), sin(a), -sin(a), cos(a))

const int max_iter = 5;

vec2 mod2(inout vec2 p, vec2 size) {
  vec2 c = floor((p + size * 0.5) / size);
  p = mod(p + size * 0.5, size) - size * 0.5;
  return c;
}

float hash(vec2 co) {
  return fract(sin(dot(co.xy, vec2(12.9898, 58.233))) * 13758.5453);
}

float box(vec2 p, vec2 b) {
  vec2 d = abs(p) - b;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}

float pmin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float pabs(float a, float k) {
  return -pmin(a, -a, k);
}

vec2 toPolar(vec2 p) {
  return vec2(length(p), atan(p.y, p.x));
}

vec2 toRect(vec2 p) {
  return vec2(p.x * cos(p.y), p.x * sin(p.y));
}

float modMirror1(inout float p, float size) {
  float halfsize = size * 0.5;
  float c = floor((p + halfsize) / size);
  p = mod(p + halfsize, size) - halfsize;
  p *= mod(c, 2.0) * 2.0 - 1.0;
  return c;
}

float smoothKaleidoscope(inout vec2 p, float sm, float rep) {
  vec2 hp = p;
  vec2 hpp = toPolar(hp);
  float rn = modMirror1(hpp.y, TAU / rep);
  float sa = PI / rep - pabs(PI / rep - abs(hpp.y), sm);
  hpp.y = sign(hpp.y) * sa;
  hp = toRect(hpp);
  p = hp;
  return rn;
}

float shape(vec2 p) {
  const float amp = 10.0;
  p += amp * sin(vec2(1.0, sqrt(0.5)) * 0.026 * TIME * TAU / amp);
  vec2 cp = p;
  vec2 np = round(p);
  cp -= np;

  float h0 = hash(np + 123.4);
  if (h0 > 0.5) {
    cp = vec2(-cp.y, cp.x);
  }

  vec2 cp0 = cp - (-0.5);
  float d0 = length(cp0) - 0.5;
  vec2 cp1 = cp - 0.5;
  float d1 = length(cp1) - 0.5;

  float d = min(d0, d1);
  d = abs(d) - 0.125;
  return d;
}

vec2 df(vec2 p, out int ii, out bool inside) {
  float sz = 0.9;
  vec2 pp = p;
  float r = 0.0;
  inside = false;
  ii = max_iter;

  for (int i = 0; i < max_iter; ++i) {
    pp = p;
    vec2 nn = mod2(pp, vec2(sz));
    vec2 cp = nn * sz;
    float d = shape(cp);
    r = sz * 0.5;

    if (abs(d) > 0.5 * sz * sqrt(2.0)) {
      ii = i;
      inside = d < 0.0;
      break;
    }

    sz /= 3.0;
  }

  float aa = 0.25 * sz;
  float d0 = box(pp, vec2(r - aa)) - aa;
  float d1 = length(pp);
  return vec2(d0, d1);
}

void main() {
  vec2 fragCoord = vUv * RESOLUTION;
  vec2 q = fragCoord / RESOLUTION.xy;
  vec2 p = -1.0 + 2.0 * q;
  vec2 pp = p;
  p.x *= RESOLUTION.x / RESOLUTION.y;
  float aa = 4.0 / RESOLUTION.y;
  vec2 op = p;

  mat2 rot = ROT(0.0125 * TIME);
  p *= rot;
  smoothKaleidoscope(p, 0.025, 34.0);
  p *= ROT(0.25 * length(op));
  p *= transpose(rot);

  int i;
  bool inside;
  vec2 d2 = df(p, i, inside);
  float ii = float(i) / float(max_iter);
  vec3 col = vec3(0.0);
  vec3 rgb = 0.5 * (1.0 + cos(0.5 * TIME - 0.5 * PI * length(p) + vec3(0.0, 1.0, 2.0) + PI * ii + (inside ? (2.0 * (dot(p, pp) + 1.0)) : 0.0)));
  rgb += 0.0025 / max(d2.y, 0.005);
  col = mix(col, rgb, smoothstep(0.0, -aa, d2.x));
  col -= vec3(0.25) * length(op);
  col *= smoothstep(1.5, 0.5, length(pp));
  col = sqrt(max(col, vec3(0.0)));

  fragColor = vec4(col, 1.0);
}
`;

class KaleidoscopeTexture extends ProceduralTexture {
  protected getFragmentShader(): string {
    return KALEIDOSCOPE_FRAG;
  }
}

interface BeatContext {
  view: SceneView;
  glowA: Circle;
  shiftGlow: (colorA: string, colorB: string, dur?: number) => ThreadGenerator;
  exitBeat: (group: Group) => ThreadGenerator;
}

function* beat1PrismIgnition({ view, glowA, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 1: PRISM IGNITION (0 -> 5.0s)
  // ===========================================================================
  const beat1 = new Group({ name: "beat-1-ignition" });
  const prismOuter = new Rect({
    name: "prism-outer",
    width: 260,
    height: 260,
    radius: 30,
    rotation: 45,
    scale: 0,
    fill: Color.linear({
      angle: 45,
      stops: [
        { offset: 0, color: "rgba(56, 189, 248, 0.28)" },
        { offset: 1, color: "rgba(168, 85, 247, 0.28)" },
      ],
    }),
    stroke: "#38bdf8",
    lineWidth: 5,
  });
  const prismInner = new Rect({
    name: "prism-inner",
    width: 162,
    height: 162,
    radius: 20,
    rotation: 45,
    scale: 0,
    fill: Color.linear({
      angle: 135,
      stops: [
        { offset: 0, color: "crimson" },
        { offset: 0.5, color: "#a855f7" },
        { offset: 1, color: "deepskyblue" },
      ],
    }),
    stroke: "#f8fafc",
    lineWidth: 3,
  });
  const burstRed = new Circle({
    name: "burst-red",
    radius: 56,
    scale: 0,
    fill: "crimson",
    blendMode: "add",
  });
  const burstGold = new Circle({
    name: "burst-gold",
    radius: 48,
    scale: 0,
    fill: "gold",
    blendMode: "add",
  });
  const burstCyan = new Circle({
    name: "burst-cyan",
    radius: 62,
    scale: 0,
    fill: "deepskyblue",
    blendMode: "add",
  });

  const colorText = new Color("#f43f5e");

  const wordColor = new Txt({
    name: "word-color",
    text: "COLOR",
    y: -14,
    fontSize: 184,
    fontWeight: 900,
    opacity: 0,
    scale: 0.78,
    fill: Color.linear({
      angle: 0,
      stops: [
        { offset: 0, color: colorText.saturate(-0.3).hueRotate(30) },
        { offset: 0.5, color: colorText },
        { offset: 1, color: colorText.saturate(0.2).hueRotate(-30) },
      ],
    }),
  });
  const wordSub = new Txt({
    name: "word-sub",
    text: "ONE ENGINE  ·  EVERY SPECTRUM  ·  LIVE GRADIENTS",
    y: -118,
    fontSize: 24,
    fontWeight: 700,
    opacity: 0,
    fill: "hsl(200 88% 72%)",
  });
  const prismPulse = new Circle({
    name: "prism-pulse",
    radius: 130,
    scale: 0.4,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "#38bdf8",
    lineWidth: 5,
    blendMode: "add",
  });
  const prismFlare = new LensFlare({
    name: "prism-flare",
    radius: 340,
    color: "#38bdf8",
    coreColor: "#ffffff",
    intensity: 0,
    opacity: 0,
    horizontalStreak: 1.5,
    verticalStreak: 0.65,
    streakSharpness: 56,
    blendMode: "add",
  });
  // Full-frame layered atmosphere for Beat 1 (fills 1920x1080 cleanly)
  const heroRingA = new Circle({
    name: "hero-ring-a",
    radius: 330,
    scale: 0.5,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(56, 189, 248, 0.28)",
    lineWidth: 2,
  });
  const heroRingB = new Circle({
    name: "hero-ring-b",
    radius: 470,
    scale: 0.5,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(168, 85, 247, 0.2)",
    lineWidth: 1.5,
  });
  const heroRingC = new Circle({
    name: "hero-ring-c",
    radius: 620,
    scale: 0.5,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(244, 63, 94, 0.14)",
    lineWidth: 1.5,
  });
  const heroRays: Rect[] = [];
  const heroRayGroup = new Group({ name: "hero-rays", opacity: 0.9 });
  for (let i = 0; i < 8; i++) {
    const deg = i * 45;
    const rad = (deg * Math.PI) / 180;
    const ray = new Rect({
      name: `hero-ray-${i}`,
      x: Math.cos(rad) * 290,
      y: Math.sin(rad) * 290,
      width: 68,
      height: 6,
      radius: 3,
      rotation: -deg,
      scale: 0,
      fill: Color.hsl(deg, 0.92, 0.64),
      blendMode: "add",
    });
    heroRays.push(ray);
    heroRayGroup.add(ray);
  }
  const chipLeft = new Rect({
    name: "hero-chip-left",
    x: -760,
    y: 120,
    width: 196,
    height: 112,
    radius: 22,
    opacity: 0,
    fill: Color.linear({
      angle: 135,
      stops: [
        { offset: 0, color: "#0ea5e9" },
        { offset: 1, color: "#6366f1" },
      ],
    }),
    stroke: "rgba(255, 255, 255, 0.28)",
    lineWidth: 2,
  });
  const chipRight = new Rect({
    name: "hero-chip-right",
    x: 760,
    y: -120,
    width: 196,
    height: 112,
    radius: 22,
    opacity: 0,
    fill: Color.linear({
      angle: 45,
      stops: [
        { offset: 0, color: "#f43f5e" },
        { offset: 1, color: "#f59e0b" },
      ],
    }),
    stroke: "rgba(255, 255, 255, 0.28)",
    lineWidth: 2,
  });
  const chipLeftTxt = new Txt({
    name: "hero-chip-left-txt",
    text: "OKLCH",
    x: -760,
    y: 120,
    fontSize: 22,
    fontWeight: 900,
    opacity: 0,
    fill: "#ffffff",
  });
  const chipRightTxt = new Txt({
    name: "hero-chip-right-txt",
    text: "GRADIENTS",
    x: 760,
    y: -120,
    fontSize: 20,
    fontWeight: 900,
    opacity: 0,
    fill: "#ffffff",
  });
  const heroSparks = createRefArray<Circle>();
  const heroSparkGroup = new Group({ name: "hero-sparks" });
  const sparkCoords: Array<[number, number, number, string]> = [
    [-520, 290, 9, "#38bdf8"],
    [540, 260, 7, "#facc15"],
    [-480, -270, 8, "#a855f7"],
    [510, -280, 10, "#f43f5e"],
    [-260, 340, 6, "#34d399"],
    [290, -330, 7, "#fb923c"],
  ];
  for (let i = 0; i < sparkCoords.length; i++) {
    const [sx, sy, sr, sc] = sparkCoords[i];
    heroSparkGroup.add(
      new Circle({
        ref: heroSparks,
        name: `hero-spark-${i}`,
        x: sx,
        y: sy,
        radius: sr,
        scale: 0,
        fill: sc,
        blendMode: "add",
      }),
    );
  }

  beat1.add(
    heroRingC,
    heroRingB,
    heroRingA,
    heroRayGroup,
    heroSparkGroup,
    chipLeft,
    chipRight,
    chipLeftTxt,
    chipRightTxt,
    burstRed,
    burstGold,
    burstCyan,
    prismPulse,
    prismOuter,
    prismInner,
    prismFlare,
    wordColor,
    wordSub,
  );

  // ===========================================================================
  view.add(beat1);

  // --- BEAT 1: Prism Ignition (0.0 -> 5.0s) ---
  yield play(4.8, (t) => {
    heroRayGroup.rotation.z(t * 22);
  });
  yield* all(
    prismOuter.scale(1.0, 0.85, Easing.easeOutBack),
    prismOuter.rotation.z(135, 1.6, Easing.easeOutExpo),
    delay(0.15, prismInner.scale(1.0, 0.75, Easing.easeOutBack)),
    delay(0.15, prismInner.rotation.z(-45, 1.5, Easing.easeOutExpo)),
    delay(0.1, all(heroRingA.opacity(1, 0.6, Easing.easeOutCubic), heroRingA.scale(1, 1.2, Easing.easeOutExpo))),
    delay(0.24, all(heroRingB.opacity(1, 0.65, Easing.easeOutCubic), heroRingB.scale(1, 1.35, Easing.easeOutExpo))),
    delay(0.38, all(heroRingC.opacity(1, 0.7, Easing.easeOutCubic), heroRingC.scale(1, 1.5, Easing.easeOutExpo))),
    ...heroRays.map((ray, i) => delay(0.55 + i * 0.045, ray.scale(1, 0.45, Easing.easeOutBack))),
    ...heroSparks.map((sp, i) => delay(0.7 + i * 0.06, sp.scale(1, 0.5, Easing.easeOutBack))),
    delay(
      0.8,
      all(
        prismPulse.opacity(0.95, 0.12, Easing.easeOutQuad),
        prismPulse.scale(3.4, 0.95, Easing.easeOutExpo),
        delay(0.28, prismPulse.opacity(0, 0.55, Easing.easeOutCubic)),
        prismFlare.opacity(1, 0.1, Easing.easeOutQuad),
        prismFlare.intensity(1.8, 0.18, Easing.easeOutExpo),
        delay(0.22, prismFlare.intensity(0, 0.7, Easing.easeOutCubic)),
      ),
    ),
    delay(
      0.85,
      all(
        burstRed.scale(1, 0.55, Easing.easeOutBack),
        burstRed.position([-340, 150], 1.1, Easing.easeOutExpo),
        burstGold.scale(1, 0.55, Easing.easeOutBack),
        burstGold.position([360, 120], 1.1, Easing.easeOutExpo),
        burstCyan.scale(1, 0.55, Easing.easeOutBack),
        burstCyan.position([0, -245], 1.1, Easing.easeOutExpo),
      ),
    ),
    delay(
      1.0,
      all(
        chipLeft.opacity(0.95, 0.45, Easing.easeOutCubic),
        chipLeft.position.x(-585, 0.95, Easing.easeOutExpo),
        chipLeftTxt.opacity(1, 0.45, Easing.easeOutCubic),
        chipLeftTxt.position.x(-585, 0.95, Easing.easeOutExpo),
        chipRight.opacity(0.95, 0.45, Easing.easeOutCubic),
        chipRight.position.x(585, 0.95, Easing.easeOutExpo),
        chipRightTxt.opacity(1, 0.45, Easing.easeOutCubic),
        chipRightTxt.position.x(585, 0.95, Easing.easeOutExpo),
      ),
    ),
    delay(
      1.1,
      all(
        wordColor.opacity(1, 0.3, Easing.easeOutCubic),
        wordColor.scale(1.0, 0.75, Easing.easeOutBack),
        delay(0.28, wordSub.opacity(1, 0.45, Easing.easeOutCubic)),
        delay(0.28, wordSub.position.y(-108, 0.55, Easing.easeOutExpo)),
      ),
    ),
    // Parallel continuous float/rotation as elements settle (no pause before motion)
    delay(
      1.6,
      all(
        ...heroSparks.map((sp, i) => sp.animate.random({ duration: 2.8, range: [18, 18], speed: 0.9, seed: 900 + i * 53 })),
        play(2.8, (t) => {
          prismOuter.rotation.z(135 + t * 18);
          prismInner.rotation.z(-45 - t * 28);
          prismOuter.scale(1 + Math.sin(t * 2.8) * 0.035);
          prismInner.scale(1 + Math.cos(t * 3.1) * 0.04);
          heroRingA.scale(1 + Math.sin(t * 2.4) * 0.035);
          heroRingB.scale(1 + Math.cos(t * 1.9) * 0.03);
          heroRingC.scale(1 + Math.sin(t * 1.4 + 0.8) * 0.025);
          burstRed.position([-340 + Math.cos(t * 1.4) * 18, 150 + Math.sin(t * 1.6) * 16]);
          burstGold.position([360 + Math.sin(t * 1.5) * 18, 120 + Math.cos(t * 1.3) * 16]);
          burstCyan.position([Math.sin(t * 1.3) * 20, -245 + Math.cos(t * 1.7) * 12]);
          chipLeft.position.y(120 + Math.sin(t * 2.2) * 10);
          chipLeftTxt.position.y(120 + Math.sin(t * 2.2) * 10);
          chipRight.position.y(-120 + Math.cos(t * 2.2) * 10);
          chipRightTxt.position.y(-120 + Math.cos(t * 2.2) * 10);
        }),
      ),
    ),
    glowA.scale(1.18, 4.4, Easing.easeInOutSine),
  );
  yield* exitBeat(beat1);
}

function* beat2OrbitalWheel({ view, glowA, shiftGlow, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 2: ORBITAL FORMAT WHEEL (5.0 -> 13.0s)
  // ===========================================================================
  const beat2 = new Group({ name: "beat-2-wheel", opacity: 0 });
  const wheelFormats: Array<{ code: string; tag: string; color: string }> = [
    { code: "#38bdf8", tag: "HEX", color: "#38bdf8" },
    { code: "rgb(255 95 109)", tag: "RGB", color: "rgb(255 95 109)" },
    { code: "hsl(145 75% 52%)", tag: "HSL", color: "hsl(145 75% 52%)" },
    { code: "hsv(38, 92%, 98%)", tag: "HSV", color: "hsv(38, 92%, 98%)" },
    { code: "oklch(0.68 0.22 300)", tag: "OKLCH", color: "oklch(0.68 0.22 300)" },
    { code: "rebeccapurple", tag: "NAMED", color: "rebeccapurple" },
  ];

  const wheelCore = new Circle({
    name: "wheel-core",
    radius: 124,
    fill: "#38bdf8",
    stroke: "rgba(255, 255, 255, 0.62)",
    lineWidth: 4,
  });
  const wheelOuterHalo = new Circle({
    name: "wheel-outer-halo",
    radius: 368,
    fill: "rgba(0, 0, 0, 0)",
    stroke: () => wheelCore.fillColor().withAlpha(0.28),
    lineWidth: 2,
  });
  const wheelOrbitRing = new Circle({
    name: "wheel-orbit-ring",
    radius: 300,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(148, 163, 184, 0.3)",
    lineWidth: 2,
  });
  const wheelTicks = new Group({ name: "wheel-ticks" });
  for (let i = 0; i < 12; i++) {
    const deg = i * 30;
    const rad = (deg * Math.PI) / 180;
    const major = i % 2 === 0;
    wheelTicks.add(
      new Rect({
        name: `wheel-tick-${i}`,
        x: Math.cos(rad) * 336,
        y: Math.sin(rad) * 336,
        width: major ? 20 : 10,
        height: major ? 3 : 2,
        radius: 1.5,
        rotation: -deg,
        fill: major ? "rgba(226, 232, 240, 0.45)" : "rgba(148, 163, 184, 0.24)",
      }),
    );
  }
  const wheelActiveRing = new Circle({
    name: "wheel-active-ring",
    x: 0,
    y: 300,
    radius: 56,
    scale: 0.9,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: () => wheelCore.fillColor(),
    lineWidth: 3.5,
    blendMode: "add",
  });
  const wheelPointer = new Line({
    name: "wheel-pointer",
    from: [0, 136],
    to: [0, 252],
    stroke: () => wheelCore.fillColor().withAlpha(0.85),
    lineWidth: 3,
    blendMode: "add",
  });
  const wheelCoreGlow = new Circle({
    name: "wheel-core-glow",
    radius: 162,
    fill: () => wheelCore.fillColor().withAlpha(0.18),
    blendMode: "add",
  });
  const wheelTag = createSignal("HEX");
  const wheelCode = createSignal("#38bdf8");
  const wheelTagTxt = new Txt({
    name: "wheel-tag-txt",
    text: () => wheelTag(),
    y: 0,
    fontSize: 30,
    fontWeight: 900,
    fill: () => (wheelCore.fillColor().luminance() > 0.35 ? "#050814" : "#f8fafc"),
  });
  const wheelCodePill = new Rect({
    name: "wheel-code-pill",
    y: -422,
    width: 560,
    height: 76,
    radius: 38,
    fill: "rgba(15, 23, 42, 0.62)",
    stroke: () => wheelCore.fillColor().withAlpha(0.45),
    lineWidth: 2,
  });
  const wheelCodeTxt = new Txt({
    name: "wheel-code-txt",
    text: () => wheelCode(),
    y: -422,
    fontSize: 36,
    fontWeight: 800,
    fill: "#f8fafc",
  });
  const wheelConvertedTxt = new Txt({
    name: "wheel-converted-txt",
    text: () => {
      const c = wheelCore.fillColor();
      const [l, ch, h] = c.toOKLCH();
      return `${c.toHex()}   ·   oklch(${l.toFixed(2)} ${ch.toFixed(2)} ${Math.round(h)}°)`;
    },
    y: -478,
    fontSize: 19,
    fontWeight: 600,
    fill: "rgba(148, 163, 184, 0.85)",
  });

  const satellites: Circle[] = [];
  const wheelGroup = new Group({ name: "wheel-group" });
  wheelFormats.forEach((f, i) => {
    const a = ((90 - i * 60) * Math.PI) / 180;
    const sx = Math.cos(a) * 300;
    const sy = Math.sin(a) * 300;
    wheelGroup.add(
      new Line({
        name: `wheel-spoke-${i}`,
        from: [0, 0],
        to: [sx, sy],
        stroke: "rgba(148, 163, 184, 0.2)",
        lineWidth: 1.5,
      }),
    );
    const sat = new Circle({
      name: `wheel-sat-${i}`,
      x: sx,
      y: sy,
      radius: 42,
      scale: 0,
      fill: f.color,
      stroke: "#f8fafc",
      lineWidth: 3,
    });
    satellites.push(sat);
    wheelGroup.add(sat);
  });
  beat2.add(
    wheelOuterHalo,
    wheelOrbitRing,
    wheelTicks,
    wheelPointer,
    wheelGroup,
    wheelActiveRing,
    wheelCoreGlow,
    wheelCore,
    wheelTagTxt,
    wheelCodePill,
    wheelCodeTxt,
    wheelConvertedTxt,
  );

  // ===========================================================================
  view.add(beat2);

  // --- BEAT 2: Orbital Format Wheel (5.0 -> 13.0s) ---
  beat2.scale(0.96);
  yield* all(
    beat2.opacity(1, 0.42, Easing.easeOutCubic),
    beat2.scale(1.0, 0.52, Easing.easeOutCubic),
    ...satellites.map((s, i) => delay(0.05 * i, s.scale(1.0, 0.42, Easing.easeOutBack))),
  );
  for (let i = 0; i < wheelFormats.length; i++) {
    const f = wheelFormats[i];
    wheelTag(f.tag);
    wheelCode(f.code);
    wheelActiveRing.scale(0.9);
    wheelActiveRing.opacity(0);
    yield* all(
      wheelGroup.rotation.z(i * 60, 0.68, Easing.easeOutExpo),
      wheelTicks.rotation.z(-i * 15, 0.68, Easing.easeOutExpo),
      wheelCore.fill(f.color, 0.5, Easing.easeOutCubic),
      shiftGlow(f.color, i % 2 === 0 ? "#a855f7" : "#38bdf8", 0.65),
      wheelCore.scale(1.12, 0.22, Easing.easeOutCubic).to(1.0, 0.32, Easing.easeInOutSine),
      wheelCoreGlow.scale(1.18, 0.26, Easing.easeOutCubic).to(1.0, 0.36, Easing.easeInOutSine),
      wheelTagTxt.scale(1.18, 0.18, Easing.easeOutBack).to(1.0, 0.26, Easing.easeInOutSine),
      wheelCodePill.scale(1.04, 0.18, Easing.easeOutCubic).to(1.0, 0.28, Easing.easeInOutSine),
      satellites[i].scale(1.42, 0.28, Easing.easeOutBack).to(1.0, 0.3, Easing.easeInOutSine),
      delay(
        0.18,
        all(
          wheelActiveRing.opacity(0.95, 0.12, Easing.easeOutQuad),
          wheelActiveRing.scale(1.85, 0.52, Easing.easeOutExpo),
          delay(0.18, wheelActiveRing.opacity(0, 0.34, Easing.easeOutCubic)),
        ),
      ),
    );
    yield* waitFor(0.45);
  }
  yield* exitBeat(beat2);
}

function* beat3ColorSpaceCompare({ view, glowA, shiftGlow, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 3: KINETIC sRGB vs OKLCH WIPE + SCANLINE (13.0 -> 20.0s)
  // ===========================================================================
  const beat3 = new Group({ name: "beat-3-compare", opacity: 0 });
  const cmpTitle = new Txt({
    name: "cmp-title",
    text: "CHROMA, UNBROKEN.",
    y: 315,
    fontSize: 64,
    fontWeight: 900,
    fill: Color.linear({
      angle: 0,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 0.55, color: "#34d399" },
        { offset: 1, color: "#facc15" },
      ],
    }),
  });
  const barW = 1320;
  const steps = 36;
  const segW = barW / steps;
  const srgbStrip = new Group({ name: "srgb-strip", x: -1600, y: 95 });
  const oklchStrip = new Group({ name: "oklch-strip", x: 1600, y: -115 });
  const scanLine = new Line({
    name: "cmp-scanline",
    from: [-barW / 2, -245],
    to: [-barW / 2, 235],
    stroke: "#f8fafc",
    lineWidth: 4,
    opacity: 0,
    blendMode: "add",
  });

  srgbStrip.add(
    new Txt({
      name: "srgb-lbl",
      text: "sRGB  ·  muddy gray center",
      x: -barW / 2 + 190,
      y: 86,
      fontSize: 22,
      fontWeight: 700,
      fill: "#94a3b8",
    }),
  );
  oklchStrip.add(
    new Txt({
      name: "oklch-lbl",
      text: "OKLCH  ·  vivid perceptual sweep",
      x: -barW / 2 + 225,
      y: 86,
      fontSize: 22,
      fontWeight: 800,
      fill: "#38bdf8",
    }),
  );
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    srgbStrip.add(
      new Rect({
        name: `srgb-seg-${i}`,
        x: -barW / 2 + segW * (i + 0.5),
        width: segW + 1,
        height: 112,
        fill: Color.mix("#2563eb", "#facc15", t, "srgb"),
      }),
    );
    oklchStrip.add(
      new Rect({
        name: `oklch-seg-${i}`,
        x: -barW / 2 + segW * (i + 0.5),
        width: segW + 1,
        height: 112,
        fill: Color.mix("#2563eb", "#facc15", t, "oklch"),
      }),
    );
  }
  const cmpProgress = createSignal(0);
  const scanDotSrgb = new Circle({
    name: "scan-dot-srgb",
    x: () => -barW / 2 + cmpProgress() * barW,
    y: 95,
    radius: 26,
    fill: () => Color.mix("#2563eb", "#facc15", cmpProgress(), "srgb"),
    stroke: "#f8fafc",
    lineWidth: 4,
    opacity: 0,
  });
  const scanDotOklch = new Circle({
    name: "scan-dot-oklch",
    x: () => -barW / 2 + cmpProgress() * barW,
    y: -115,
    radius: 26,
    fill: () => Color.mix("#2563eb", "#facc15", cmpProgress(), "oklch"),
    stroke: "#38bdf8",
    lineWidth: 4,
    opacity: 0,
  });
  const cmpSub = new Txt({
    name: "cmp-sub",
    text: "Perceptual lightness keeps midtones vivid  —  zero muddy gray",
    y: 256,
    fontSize: 22,
    fontWeight: 600,
    fill: "rgba(148, 163, 184, 0.88)",
  });
  const cmpStatusTxt = new Txt({
    name: "cmp-status-txt",
    text: () => {
      const p = cmpProgress();
      if (p < 0.32) return "Start: pure blue  —  both spaces match";
      if (p < 0.68) return "Midtone: sRGB turns muddy  ·  OKLCH stays vivid!";
      return "End: pure yellow  —  both converge";
    },
    y: -272,
    fontSize: 30,
    fontWeight: 800,
    opacity: 0,
    fill: () => (cmpProgress() >= 0.32 && cmpProgress() < 0.68 ? "#34d399" : "#f8fafc"),
  });
  const cmpReadoutTxt = new Txt({
    name: "cmp-readout-txt",
    text: () => {
      const p = cmpProgress();
      const srgbHex = Color.mix("#2563eb", "#facc15", p, "srgb").toHex();
      const oklchHex = Color.mix("#2563eb", "#facc15", p, "oklch").toHex();
      return `Blend ${Math.round(p * 100)}%   ·   sRGB ${srgbHex}   ·   OKLCH ${oklchHex}`;
    },
    y: -328,
    fontSize: 22,
    fontWeight: 700,
    opacity: 0,
    fill: "rgba(226, 232, 240, 0.85)",
  });
  beat3.add(cmpTitle, cmpSub, srgbStrip, oklchStrip, scanLine, scanDotSrgb, scanDotOklch, cmpStatusTxt, cmpReadoutTxt);

  // ===========================================================================
  view.add(beat3);

  // --- BEAT 3: Kinetic sRGB vs OKLCH Wipe (13.0 -> 20.0s) ---
  beat3.scale(0.94);
  yield* all(
    beat3.opacity(1, 0.35, Easing.easeOutCubic),
    beat3.scale(1.0, 0.55, Easing.easeOutExpo),
    shiftGlow("#34d399", "#facc15", 0.8),
    srgbStrip.position.x(0, 0.85, Easing.easeOutExpo),
    oklchStrip.position.x(0, 0.85, Easing.easeOutExpo),
  );
  yield* all(
    scanLine.opacity(1, 0.2, Easing.easeOutQuad),
    scanDotSrgb.opacity(1, 0.2, Easing.easeOutQuad),
    scanDotOklch.opacity(1, 0.2, Easing.easeOutQuad),
    cmpStatusTxt.opacity(1, 0.25, Easing.easeOutQuad),
    cmpReadoutTxt.opacity(1, 0.25, Easing.easeOutQuad),
    play(3.4, (t) => {
      const p = Math.sin((t / 3.4) * Math.PI * 0.5);
      cmpProgress(p);
      scanLine.position.x(-barW / 2 + p * barW);
    }),
  );
  yield* all(scanLine.opacity(0, 0.3, Easing.easeInQuad), scanDotSrgb.opacity(0, 0.3, Easing.easeInQuad), scanDotOklch.opacity(0, 0.3, Easing.easeInQuad));
  yield* waitFor(1.65);
  yield* exitBeat(beat3);
}

function* beat4ColorMixCollision({ view, glowA, shiftGlow, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 4: SPIRAL COLLISION -> color-mix() SHOCKWAVE (20.0 -> 26.5s)
  // ===========================================================================
  const beat4 = new Group({ name: "beat-4-collision", opacity: 0 });
  const orbCrimson = new Circle({ name: "orb-crimson", radius: 96, fill: "crimson" });
  const orbGold = new Circle({ name: "orb-gold", radius: 96, fill: "gold" });
  const shockRing = new Circle({
    name: "shock-ring",
    radius: 120,
    scale: 0.4,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "#fde68a",
    lineWidth: 10,
    blendMode: "add",
  });
  const mixFlare = new LensFlare({
    name: "mix-flare",
    radius: 360,
    color: "#ff6b35",
    coreColor: "#ffffff",
    intensity: 0,
    opacity: 0,
    horizontalStreak: 1.4,
    verticalStreak: 0.9,
    streakSharpness: 60,
    blendMode: "add",
  });
  const mixedBadge = new Rect({
    name: "mixed-badge",
    width: 300,
    height: 300,
    radius: 68,
    rotation: 45,
    scale: 0,
    fill: "color-mix(in oklch, crimson 45%, gold)",
    stroke: "#fde68a",
    lineWidth: 5,
  });
  const mixLabel = new Txt({
    name: "mix-label",
    text: "color-mix(in oklch, crimson 45%, gold)",
    y: -275,
    fontSize: 36,
    fontWeight: 900,
    opacity: 0,
    fill: "#f8fafc",
  });
  const shockRing2 = new Circle({
    name: "shock-ring-2",
    radius: 110,
    scale: 0.35,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "#fb7185",
    lineWidth: 5,
    blendMode: "add",
  });
  const orbCrimsonGlow = new Circle({
    name: "orb-crimson-glow",
    radius: 138,
    fill: "rgba(220, 20, 60, 0.22)",
    blendMode: "add",
  });
  const orbGoldGlow = new Circle({
    name: "orb-gold-glow",
    radius: 138,
    fill: "rgba(255, 215, 0, 0.2)",
    blendMode: "add",
  });
  const mixedHalo = new Rect({
    name: "mixed-halo",
    width: 390,
    height: 390,
    radius: 96,
    rotation: 22.5,
    scale: 0,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(253, 230, 138, 0.35)",
    lineWidth: 2.5,
  });
  const mixFormula = new Group({ name: "mix-formula", y: -398, opacity: 0, scale: 0.85 });
  mixFormula.add(
    new Circle({ name: "mf-a", x: -136, radius: 20, fill: "crimson", stroke: "#f8fafc", lineWidth: 2.5 }),
    new Txt({ name: "mf-plus", text: "+", x: -78, fontSize: 28, fontWeight: 800, fill: "rgba(248, 250, 252, 0.72)" }),
    new Circle({ name: "mf-b", x: -20, radius: 20, fill: "gold", stroke: "#f8fafc", lineWidth: 2.5 }),
    new Txt({ name: "mf-eq", text: "=", x: 38, fontSize: 28, fontWeight: 800, fill: "rgba(248, 250, 252, 0.72)" }),
    new Rect({
      name: "mf-out",
      x: 112,
      width: 72,
      height: 40,
      radius: 20,
      fill: "color-mix(in oklch, crimson 45%, gold)",
      stroke: "#fde68a",
      lineWidth: 2.5,
    }),
  );
  const mixIntroTitle = new Txt({
    name: "mix-intro-title",
    text: "COLOR-MIX()",
    y: 356,
    fontSize: 58,
    fontWeight: 900,
    fill: Color.linear({
      angle: 0,
      stops: [
        { offset: 0, color: "crimson" },
        { offset: 1, color: "gold" },
      ],
    }),
  });
  const mixIntroSub = new Txt({
    name: "mix-intro-sub",
    text: "Combining crimson (45%) + gold (55%) in perceptual OKLCH space",
    y: 294,
    fontSize: 22,
    fontWeight: 600,
    fill: "rgba(226, 232, 240, 0.8)",
  });
  const orbCrimsonLbl = new Txt({
    name: "orb-crimson-lbl",
    text: "crimson",
    fontSize: 22,
    fontWeight: 800,
    fill: "#ffffff",
  });
  const orbGoldLbl = new Txt({
    name: "orb-gold-lbl",
    text: "gold",
    fontSize: 22,
    fontWeight: 800,
    fill: "#1e1b0a",
  });
  const mixSub = new Txt({
    name: "mix-sub",
    text: "Two colors blended seamlessly in perceptual OKLCH space",
    y: -332,
    fontSize: 22,
    fontWeight: 600,
    opacity: 0,
    fill: "rgba(226, 232, 240, 0.78)",
  });
  beat4.add(
    mixIntroTitle,
    mixIntroSub,
    orbCrimsonGlow,
    orbGoldGlow,
    orbCrimson,
    orbGold,
    orbCrimsonLbl,
    orbGoldLbl,
    shockRing,
    shockRing2,
    mixedHalo,
    mixedBadge,
    mixFlare,
    mixLabel,
    mixSub,
    mixFormula,
  );

  // ===========================================================================
  view.add(beat4);

  // --- BEAT 4: Spiral Collision -> color-mix() Shockwave (20.0 -> 26.5s) ---
  orbCrimson.position([400, 0]);
  orbGold.position([-400, 0]);
  orbCrimsonLbl.position([400, 0]);
  orbGoldLbl.position([-400, 0]);
  orbCrimsonGlow.position([400, 0]);
  orbGoldGlow.position([-400, 0]);
  beat4.scale(0.96);
  yield* all(beat4.opacity(1, 0.42, Easing.easeOutCubic), beat4.scale(1.0, 0.52, Easing.easeOutCubic), shiftGlow("crimson", "gold", 0.8));
  yield* play(1.9, (t) => {
    const p = t / 1.9;
    const ease = p * p;
    const r = 400 * (1 - ease);
    const angle = p * Math.PI * 3.6;
    const cx = Math.cos(angle) * r;
    const cy = Math.sin(angle) * r;
    const tx = Math.cos(angle - 0.16) * (r + 16);
    const ty = Math.sin(angle - 0.16) * (r + 16);
    orbCrimson.position([cx, cy]);
    orbGold.position([-cx, -cy]);
    orbCrimsonLbl.position([cx, cy]);
    orbGoldLbl.position([-cx, -cy]);
    orbCrimsonGlow.position([tx, ty]);
    orbGoldGlow.position([-tx, -ty]);
    orbCrimson.scale(1 - p * 0.15 + Math.sin(p * Math.PI * 4) * 0.06);
    orbGold.scale(1 - p * 0.15 + Math.cos(p * Math.PI * 4) * 0.06);
  });
  yield* all(
    orbCrimson.opacity(0, 0.14, Easing.easeInQuad),
    orbGold.opacity(0, 0.14, Easing.easeInQuad),
    orbCrimsonLbl.opacity(0, 0.12, Easing.easeInQuad),
    orbGoldLbl.opacity(0, 0.12, Easing.easeInQuad),
    orbCrimsonGlow.opacity(0, 0.18, Easing.easeInQuad),
    orbGoldGlow.opacity(0, 0.18, Easing.easeInQuad),
    orbCrimson.scale(0.3, 0.14, Easing.easeInQuad),
    orbGold.scale(0.3, 0.14, Easing.easeInQuad),
    shockRing.opacity(1, 0.12, Easing.easeOutQuad),
    shockRing.scale(4.4, 0.85, Easing.easeOutExpo),
    delay(0.22, shockRing.opacity(0, 0.55, Easing.easeOutCubic)),
    delay(0.1, shockRing2.opacity(0.9, 0.14, Easing.easeOutQuad)),
    delay(0.1, shockRing2.scale(3.6, 0.9, Easing.easeOutExpo)),
    delay(0.36, shockRing2.opacity(0, 0.5, Easing.easeOutCubic)),
    mixFlare.opacity(1, 0.1, Easing.easeOutQuad),
    mixFlare.intensity(2.2, 0.2, Easing.easeOutExpo),
    delay(0.2, mixFlare.intensity(0, 0.65, Easing.easeOutCubic)),
    mixedHalo.opacity(1, 0.35, Easing.easeOutCubic),
    mixedHalo.scale(1.0, 0.72, Easing.easeOutBack),
    mixedBadge.scale(1.0, 0.65, Easing.easeOutBack),
    mixedBadge.rotation.z(0, 0.9, Easing.easeOutExpo),
    delay(0.2, mixLabel.opacity(1, 0.4, Easing.easeOutCubic)),
    delay(0.32, mixSub.opacity(1, 0.45, Easing.easeOutCubic)),
    delay(0.42, all(mixFormula.opacity(1, 0.4, Easing.easeOutCubic), mixFormula.scale(1.0, 0.5, Easing.easeOutBack))),
  );
  yield* play(2.5, (t) => {
    mixedBadge.scale(1 + Math.sin(t * 2.4) * 0.04);
    mixedHalo.rotation.z(22.5 + t * 18);
    mixedHalo.scale(1 + Math.cos(t * 2.0) * 0.035);
  });
  yield* exitBeat(beat4);
}

function* beat5LinearGradients({ view, glowA, shiftGlow, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 5: LINEAR GRADIENT LAB (26.5 -> 35.5s)
  // ===========================================================================
  const beat5Linear = new Group({ name: "beat-5-linear-gradients", opacity: 0 });
  const linPresets: Array<{
    name: string;
    angle: number;
    stops: Array<{ offset: number; color: string }>;
  }> = [
    {
      name: "CYBER OCEAN  ·  0°",
      angle: 0,
      stops: [
        { offset: 0, color: "#06b6d4" },
        { offset: 0.5, color: "#3b82f6" },
        { offset: 1, color: "#8b5cf6" },
      ],
    },
    {
      name: "SUNSET OKLCH  ·  45°",
      angle: 45,
      stops: [
        { offset: 0, color: "oklch(0.62 0.25 18)" },
        { offset: 0.5, color: "oklch(0.74 0.20 55)" },
        { offset: 1, color: "oklch(0.86 0.17 95)" },
      ],
    },
    {
      name: "AURORA BOREALIS  ·  90°",
      angle: 90,
      stops: [
        { offset: 0, color: "#0f766e" },
        { offset: 0.45, color: "#22d3ee" },
        { offset: 1, color: "#a855f7" },
      ],
    },
    {
      name: "NEON MIAMI  ·  135°",
      angle: 135,
      stops: [
        { offset: 0, color: "deeppink" },
        { offset: 0.5, color: "#a855f7" },
        { offset: 1, color: "deepskyblue" },
      ],
    },
    {
      name: "SOLAR PRISM  ·  180°",
      angle: 180,
      stops: [
        { offset: 0, color: "crimson" },
        { offset: 0.35, color: "darkorange" },
        { offset: 0.7, color: "gold" },
        { offset: 1, color: "#f8fafc" },
      ],
    },
  ];
  const linLabel = createSignal(linPresets[0].name);
  const linTitle = new Txt({
    name: "lin-title",
    text: "LINEAR GRADIENTS",
    y: 345,
    fontSize: 58,
    fontWeight: 900,
    fill: Color.linear({
      angle: 0,
      stops: [
        { offset: 0, color: "#06b6d4" },
        { offset: 0.5, color: "#818cf8" },
        { offset: 1, color: "#f472b6" },
      ],
    }),
  });
  const linCard = new Rect({
    name: "lin-card",
    y: 20,
    width: 980,
    height: 410,
    radius: 44,
    fill: Color.linear({ angle: linPresets[0].angle, stops: linPresets[0].stops }),
    stroke: "rgba(255, 255, 255, 0.42)",
    lineWidth: 3,
  });
  const linAxisLine = new Line({
    name: "lin-axis-line",
    from: [-320, 0],
    to: [320, 0],
    y: 20,
    stroke: "rgba(255, 255, 255, 0.7)",
    lineWidth: 3,
    endArrow: true,
    arrowSize: 16,
  });
  const linMeta = new Txt({
    name: "lin-meta",
    text: () => linLabel(),
    y: -275,
    fontSize: 34,
    fontWeight: 800,
    fill: "#f8fafc",
  });
  const linSub = new Txt({
    name: "lin-sub",
    text: "Color.linear({ angle, stops })  —  GPU-evaluated, up to 8 stops",
    y: -332,
    fontSize: 22,
    fill: "hsl(212 24% 72%)",
  });
  beat5Linear.add(linTitle, linCard, linAxisLine, linMeta, linSub);

  // ===========================================================================
  view.add(beat5Linear);

  // --- BEAT 5: Linear Gradient Lab (26.5 -> 35.5s) ---
  beat5Linear.scale(0.96);
  yield* all(beat5Linear.opacity(1, 0.42, Easing.easeOutCubic), beat5Linear.scale(1.0, 0.52, Easing.easeOutCubic), linCard.scale(1.0, 0.5, Easing.easeOutBack));
  for (let i = 0; i < linPresets.length; i++) {
    const p = linPresets[i];
    linLabel(p.name);
    yield* all(
      linCard.fill(Color.linear({ angle: p.angle, stops: p.stops }), 0.72, Easing.easeInOutCubic),
      shiftGlow(p.stops[0].color, p.stops[p.stops.length - 1].color, 0.72),
      linAxisLine.rotation.z(-p.angle, 0.72, Easing.easeOutExpo),
      linCard.scale(1.03, 0.28, Easing.easeOutCubic).to(1.0, 0.34, Easing.easeInOutSine),
      linMeta.scale(1.06, 0.18, Easing.easeOutCubic).to(1.0, 0.26, Easing.easeInOutSine),
    );
    yield* waitFor(0.85);
  }
  yield* exitBeat(beat5Linear);
}

function* beat6RadialGradients({ view, glowA, shiftGlow, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 6: RADIAL GRADIENT ORBS (35.5 -> 43.5s)
  // ===========================================================================
  const beat6Radial = new Group({ name: "beat-6-radial-gradients", opacity: 0 });
  const radTitle = new Txt({
    name: "rad-title",
    text: "RADIAL GRADIENTS",
    y: 350,
    fontSize: 58,
    fontWeight: 900,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.55,
      stops: [
        { offset: 0, color: "#fef08a" },
        { offset: 0.55, color: "#fb923c" },
        { offset: 1, color: "#f43f5e" },
      ],
    }),
  });
  const radMeta = createSignal("Color.radial({ center: [-0.15, 0.15], radius: 0.65 })");
  const radPresets = [
    {
      label: "SOLAR ECLIPSE",
      stops: [
        { offset: 0, color: "#fef9c3" },
        { offset: 0.35, color: "#f97316" },
        { offset: 0.75, color: "#be123c" },
        { offset: 1, color: "#1e0518" },
      ],
    },
    {
      label: "ELECTRIC PLASMA",
      stops: [
        { offset: 0, color: "#ffffff" },
        { offset: 0.3, color: "#38bdf8" },
        { offset: 0.68, color: "#7c3aed" },
        { offset: 1, color: "#090418" },
      ],
    },
    {
      label: "EMERALD CORE",
      stops: [
        { offset: 0, color: "#dcfce7" },
        { offset: 0.35, color: "#34d399" },
        { offset: 0.72, color: "#047857" },
        { offset: 1, color: "#021814" },
      ],
    },
    {
      label: "VELVET ROSE",
      stops: [
        { offset: 0, color: "#ffe4e6" },
        { offset: 0.35, color: "#fb7185" },
        { offset: 0.72, color: "#9f1239" },
        { offset: 1, color: "#14040a" },
      ],
    },
  ];
  const radHero = new Circle({
    name: "rad-hero",
    y: 12,
    radius: 215,
    fill: Color.radial({ center: [-0.14, 0.14], radius: 0.65, stops: radPresets[0].stops }),
    stroke: "rgba(255, 255, 255, 0.25)",
    lineWidth: 2,
  });
  const radSatA = new Circle({
    name: "rad-sat-a",
    x: 380,
    y: 12,
    radius: 74,
    fill: Color.radial({
      center: [-0.16, 0.16],
      radius: 0.62,
      stops: [
        { offset: 0, color: "#fee6e0" },
        { offset: 0.4, color: "#38bdf8" },
        { offset: 1, color: "#0c4a6e" },
      ],
    }),
  });
  const radSatB = new Circle({
    name: "rad-sat-b",
    x: Math.cos(2.1) * 430,
    y: 12 + Math.sin(2.1) * 210,
    radius: 62,
    fill: Color.radial({
      center: [-0.16, 0.16],
      radius: 0.62,
      stops: [
        { offset: 0, color: "#fae8ff" },
        { offset: 0.4, color: "#d946ef" },
        { offset: 1, color: "#4a044e" },
      ],
    }),
  });
  const radSatC = new Circle({
    name: "rad-sat-c",
    x: Math.cos(4.2) * 350,
    y: 12 + Math.sin(4.2) * 170,
    radius: 56,
    fill: Color.radial({
      center: [-0.16, 0.16],
      radius: 0.62,
      stops: [
        { offset: 0, color: "#fef3c7" },
        { offset: 0.4, color: "#f59e0b" },
        { offset: 1, color: "#451a03" },
      ],
    }),
  });
  const radMetaTxt = new Txt({
    name: "rad-meta",
    text: () => radMeta(),
    y: -305,
    fontSize: 32,
    fontWeight: 800,
    fill: "#f8fafc",
  });
  const radOrbitA = new Circle({
    name: "rad-orbit-a",
    y: 12,
    radius: 375,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(148, 163, 184, 0.16)",
    lineWidth: 1.5,
  });
  const radSub = new Txt({
    name: "rad-sub",
    text: "Off-center focal glow with smooth multi-stop falloff",
    y: -358,
    fontSize: 21,
    fontWeight: 600,
    fill: "rgba(148, 163, 184, 0.85)",
  });
  beat6Radial.add(radOrbitA, radTitle, radHero, radSatA, radSatB, radSatC, radMetaTxt, radSub);

  // ===========================================================================
  view.add(beat6Radial);

  // --- BEAT 6: Radial Gradient Orbs (35.5 -> 43.5s) ---
  beat6Radial.scale(0.92);
  yield* all(beat6Radial.opacity(1, 0.4, Easing.easeOutCubic), beat6Radial.scale(1.0, 0.55, Easing.easeOutExpo));
  yield play(7.2, (t) => {
    radSatA.position([Math.cos(t * 0.9) * 380, 12 + Math.sin(t * 0.9) * 190]);
    radSatB.position([Math.cos(t * 1.15 + 2.1) * 430, 12 + Math.sin(t * 1.15 + 2.1) * 210]);
    radSatC.position([Math.cos(t * 0.8 + 4.2) * 350, 12 + Math.sin(t * 0.8 + 4.2) * 170]);
    radSatA.scale(0.92 + Math.sin(t * 2.1) * 0.12);
    radSatB.scale(0.92 + Math.cos(t * 1.7 + 1.0) * 0.12);
    radSatC.scale(0.92 + Math.sin(t * 2.5 + 2.2) * 0.12);
    radHero.scale(1 + Math.sin(t * 2.2) * 0.045);
  });
  for (const p of radPresets) {
    radMeta(`${p.label}  ·  Color.radial()`);
    yield* all(
      radHero.fill(Color.radial({ center: [-0.14, 0.14], radius: 0.65, stops: p.stops }), 0.9, Easing.easeInOutCubic),
      radMetaTxt.scale(1.06, 0.2, Easing.easeOutCubic).to(1.0, 0.28, Easing.easeInOutSine),
      shiftGlow(p.stops[1].color, p.stops[2].color, 0.9),
    );
    yield* waitFor(0.9);
  }
  yield* exitBeat(beat6Radial);
}

function* beat7LivingSpectrum({ view, glowA, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 7: CONCENTRIC LIVING SPECTRUM (43.5 -> 52.5s)
  // ===========================================================================
  const beat7 = new Group({ name: "beat-7-spectrum", opacity: 0 });
  const cmdLabel = createSignal("core.fill.hue(220)");
  const ringOuter = new Rect({
    name: "ring-outer",
    width: 440,
    height: 440,
    radius: 110,
    rotation: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "#38bdf8",
    lineWidth: 6,
  });
  const ringMid = new Rect({
    name: "ring-mid",
    width: 320,
    height: 320,
    radius: 80,
    rotation: 45,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "#f43f5e",
    lineWidth: 8,
  });
  const specCore = new Circle({
    name: "spec-core",
    radius: 118,
    fill: "#f43f5e",
    stroke: "#ffffff",
    lineWidth: 4,
  });
  const cmdTxt = new Txt({
    name: "cmd-txt",
    text: () => cmdLabel(),
    y: -340,
    fontSize: 44,
    fontWeight: 900,
    fill: "#f8fafc",
  });
  const hexTxt = new Txt({
    name: "hex-txt",
    text: () => {
      const c = specCore.fillColor();
      return `${c.toHex()}   ·   oklch(${c
        .toOKLCH()
        .slice(0, 3)
        .map((n, i) => (i === 2 ? Math.round(n) + "°" : n.toFixed(2)))
        .join(" ")})`;
    },
    y: -400,
    fontSize: 22,
    fontWeight: 600,
    fill: "hsl(212 25% 74%)",
  });
  const ringHalo = new Rect({
    name: "ring-halo",
    width: 560,
    height: 560,
    radius: 160,
    rotation: 22.5,
    fill: "rgba(0, 0, 0, 0)",
    stroke: () => specCore.fillColor().withAlpha(0.28),
    lineWidth: 2,
  });
  const specSub = new Txt({
    name: "spec-sub",
    text: "Live signal color methods  ·  hue  ·  saturate  ·  contrast  ·  mix",
    y: 350,
    fontSize: 22,
    fontWeight: 600,
    fill: "rgba(148, 163, 184, 0.85)",
  });
  beat7.add(ringHalo, ringOuter, ringMid, specCore, cmdTxt, hexTxt, specSub);

  // ===========================================================================
  view.add(beat7);

  // --- BEAT 7: Concentric Living Spectrum (43.5 -> 52.5s) ---
  beat7.scale(0.88);
  yield* all(beat7.opacity(1, 0.35, Easing.easeOutCubic), beat7.scale(1.0, 0.55, Easing.easeOutExpo));
  yield play(8.2, (t) => {
    ringHalo.rotation.z(22.5 + t * 14);
    ringOuter.rotation.z(t * 26);
    ringMid.rotation.z(45 - t * 38);
    specCore.scale(1 + Math.sin(t * 4.5) * 0.055);
  });
  cmdLabel("core.fill.hue(220)");
  yield* all(specCore.fill.hue(220, 1.0, Easing.easeInOutCubic), ringMid.stroke.hue(220, 1.0, Easing.easeInOutCubic));
  cmdLabel("core.fill.saturate(0.35)");
  yield* specCore.fill.saturate(0.35, 0.85, Easing.easeOutCubic);
  cmdLabel("core.fill.desaturate(0.65)");
  yield* specCore.fill.desaturate(0.65, 0.85, Easing.easeInOutCubic);
  cmdLabel("core.fill.saturate(0.65)");
  yield* specCore.fill.saturate(0.65, 0.85, Easing.easeInOutCubic);
  cmdLabel("core.fill.contrast(1.8)");
  yield* specCore.fill.contrast(1.8, 0.85, Easing.easeInOutSine);
  cmdLabel("core.fill.r(1.0) & core.fill.g(0.15)");
  yield* all(
    specCore.fill.r(1.0, 0.95, Easing.easeInOutCubic),
    specCore.fill.g(0.15, 0.95, Easing.easeInOutCubic),
    ringOuter.stroke.hue(340, 0.95, Easing.easeInOutCubic),
  );
  cmdLabel('core.fill.mix("deepskyblue", 0.75, oklch)');
  yield* specCore.fill.mix("deepskyblue", 0.75, 1.0, Easing.easeInOutCubic, "oklch");
  cmdLabel("core.fill.hueRotate(180)");
  yield* specCore.fill.hueRotate(180, 1.0, Easing.easeInOutCubic);
  cmdLabel("core.fill.lighten(0.18)");
  yield* specCore.fill.lighten(0.18, 0.85, Easing.easeOutCubic);
  yield* exitBeat(beat7);
}

function* beat8KaleidoscopeShader({ view, glowA, exitBeat }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 8: SHADER KALEIDOSCOPE SYMPHONY (52.5 -> 57.0s)
  // ===========================================================================
  const kaleidoTex = new KaleidoscopeTexture({
    width: 960,
    height: 540,
    speed: 1.0,
    wrap: "clamp",
  });
  const beat8Kaleido = new Group({ name: "beat-8-kaleidoscope", opacity: 0, scale: 1.06 });
  const kaleidoRect = new Rect({
    name: "kaleido-shader-rect",
    width: 1920,
    height: 1080,
    fill: kaleidoTex,
  });
  const kaleidoCaption = new Txt({
    name: "kaleido-caption",
    text: "SPECTRUM IN MOTION",
    y: 0,
    fontSize: 56,
    fontWeight: 900,
    opacity: 0,
    fill: "#ffffff",
    blendMode: "difference",
  });
  beat8Kaleido.add(kaleidoRect, kaleidoCaption);

  // ===========================================================================
  view.add(beat8Kaleido);

  // --- BEAT 8: Shader Kaleidoscope Symphony (52.5 -> 57.0s) ---
  yield* all(
    beat8Kaleido.opacity(1, 0.55, Easing.easeOutCubic),
    beat8Kaleido.scale(1.0, 0.9, Easing.easeOutExpo),
    delay(0.65, kaleidoCaption.opacity(1, 0.55, Easing.easeOutCubic)),
  );
  yield* waitFor(6.5);
  yield* exitBeat(beat8Kaleido);
}

function* beat9Outro({ view, glowA, shiftGlow }: BeatContext): ThreadGenerator {
  void glowA;
  // BEAT 9: CINEMA OUTRO (57.0 -> 60.5s)
  // ===========================================================================
  const beat9 = new Group({ name: "beat-9-outro", opacity: 0 });
  const outroDot = new Circle({
    name: "outro-dot",
    radius: 22,
    scale: 0,
    fill: "#38bdf8",
    blendMode: "add",
  });
  const outroTitle = new Txt({
    name: "outro-title",
    text: "BEAST CANVAS",
    y: 44,
    fontSize: 102,
    fontWeight: 900,
    scale: 0.88,
    fill: Color.linear({
      angle: 0,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 0.48, color: "#e2e8f0" },
        { offset: 1, color: "#f472b6" },
      ],
    }),
  });
  const outroTag = new Txt({
    name: "outro-tag",
    text: "COLOR & GRADIENT ENGINE   ·   v0.4",
    y: -48,
    fontSize: 28,
    fontWeight: 700,
    fill: "hsl(200 88% 72%)",
  });
  const outroRing = new Circle({
    name: "outro-ring",
    radius: 95,
    scale: 0.3,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "#38bdf8",
    lineWidth: 4,
    blendMode: "add",
  });
  const outroFlare = new LensFlare({
    name: "outro-flare",
    radius: 300,
    color: "#38bdf8",
    coreColor: "#ffffff",
    intensity: 0,
    opacity: 0,
    horizontalStreak: 1.8,
    verticalStreak: 0.4,
    streakSharpness: 70,
    blendMode: "add",
  });
  const outroHaloA = new Circle({
    name: "outro-halo-a",
    radius: 340,
    scale: 0.5,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(56, 189, 248, 0.25)",
    lineWidth: 2,
  });
  const outroHaloB = new Circle({
    name: "outro-halo-b",
    radius: 470,
    scale: 0.5,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "rgba(244, 114, 182, 0.2)",
    lineWidth: 1.5,
  });
  const outroTicks = new Group({ name: "outro-ticks", opacity: 0 });
  for (let i = 0; i < 8; i++) {
    const deg = i * 45;
    const rad = (deg * Math.PI) / 180;
    outroTicks.add(
      new Rect({
        name: `outro-tick-${i}`,
        x: Math.cos(rad) * 395,
        y: Math.sin(rad) * 395,
        width: 48,
        height: 4,
        radius: 2,
        rotation: -deg,
        fill: Color.mix("#38bdf8", "#f472b6", i / 7, "oklch"),
        blendMode: "add",
      }),
    );
  }
  const outroRing2 = new Circle({
    name: "outro-ring-2",
    radius: 110,
    scale: 0.3,
    opacity: 0,
    fill: "rgba(0, 0, 0, 0)",
    stroke: "#f472b6",
    lineWidth: 3.5,
    blendMode: "add",
  });
  const outroBar = new Rect({
    name: "outro-bar",
    y: -14,
    width: 460,
    height: 4,
    radius: 2,
    scale: [0, 1],
    fill: Color.linear({
      angle: 0,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 0.5, color: "#a855f7" },
        { offset: 1, color: "#f472b6" },
      ],
    }),
  });
  const outroOrbs = createRefArray<Circle>();
  const outroOrbGroup = new Group({ name: "outro-orbs", opacity: 0 });
  const orbDefs: Array<[number, number, number, string]> = [
    [-540, 240, 18, "#38bdf8"],
    [560, 210, 14, "#818cf8"],
    [-490, -240, 16, "#a855f7"],
    [520, -230, 20, "#f472b6"],
  ];
  orbDefs.forEach(([ox, oy, or, oc], i) => {
    outroOrbGroup.add(new Circle({ ref: outroOrbs, name: `outro-orb-${i}`, x: ox, y: oy, radius: or, fill: oc, opacity: 0.72, blendMode: "add" }));
  });
  beat9.add(outroOrbGroup, outroHaloB, outroHaloA, outroTicks, outroRing, outroRing2, outroDot, outroFlare, outroTitle, outroBar, outroTag);
  view.add(beat9);

  // --- BEAT 9: Cinema Outro (57.0 -> 60.5s) ---
  outroTitle.position.y(22);
  outroTag.position.y(-68);
  outroTag.opacity(0);
  yield all(...outroOrbs.map((o, i) => o.animate.random({ range: [28, 24], speed: 0.75, seed: 1200 + i * 71 })));
  yield play(4.2, (t) => {
    outroTicks.rotation.z(t * 16);
    outroHaloA.scale(1 + Math.sin(t * 2.1) * 0.03);
    outroHaloB.scale(1 + Math.cos(t * 1.7) * 0.025);
  });
  yield* all(
    beat9.opacity(1, 0.45, Easing.easeOutCubic),
    shiftGlow("#38bdf8", "#f472b6", 1.0),
    outroDot.scale(1.0, 0.32, Easing.easeOutBack).to(0, 0.35, Easing.easeInQuad),
    outroRing.opacity(0.95, 0.14, Easing.easeOutQuad),
    outroRing.scale(4.6, 1.15, Easing.easeOutExpo),
    delay(0.32, outroRing.opacity(0, 0.75, Easing.easeOutCubic)),
    delay(0.14, outroRing2.opacity(0.85, 0.14, Easing.easeOutQuad)),
    delay(0.14, outroRing2.scale(3.8, 1.05, Easing.easeOutExpo)),
    delay(0.42, outroRing2.opacity(0, 0.7, Easing.easeOutCubic)),
    delay(0.1, all(outroHaloA.opacity(1, 0.6, Easing.easeOutCubic), outroHaloA.scale(1.0, 1.1, Easing.easeOutExpo))),
    delay(0.22, all(outroHaloB.opacity(1, 0.65, Easing.easeOutCubic), outroHaloB.scale(1.0, 1.25, Easing.easeOutExpo))),
    delay(0.26, outroTicks.opacity(0.85, 0.55, Easing.easeOutCubic)),
    delay(0.3, outroOrbGroup.opacity(1, 0.6, Easing.easeOutCubic)),
    outroFlare.opacity(1, 0.1, Easing.easeOutQuad),
    outroFlare.intensity(2.1, 0.22, Easing.easeOutExpo),
    delay(0.24, outroFlare.intensity(0, 0.8, Easing.easeOutCubic)),
    delay(0.14, all(outroTitle.scale(1.0, 0.8, Easing.easeOutExpo), outroTitle.position.y(46, 0.75, Easing.easeOutExpo))),
    delay(0.28, outroBar.scale([1, 1], 0.65, Easing.easeOutExpo)),
    delay(0.36, all(outroTag.opacity(1, 0.45, Easing.easeOutCubic), outroTag.position.y(-54, 0.55, Easing.easeOutExpo))),
  );
  yield* play(2.2, (t) => {
    outroTitle.scale(1 + Math.sin(t * 1.6) * 0.015);
  });
  view.remove(beat9);
}

export default makeScene("color-showcase", function* (view) {
  view.background("#0d1534");

  // Layered breathing cinema glow behind the entire 60s film
  const glowA = new Circle({
    name: "ambient-glow-a",
    radius: 860,
    opacity: 0.34,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 0.45, color: "rgba(56, 189, 248, 0.14)" },
        { offset: 1, color: "rgba(5, 8, 20, 0)" },
      ],
    }),
    blendMode: "add",
  });
  const glowB = new Circle({
    name: "ambient-glow-b",
    x: 260,
    y: -140,
    radius: 580,
    opacity: 0.22,
    fill: Color.radial({
      center: [0, 0],
      radius: 0.5,
      stops: [
        { offset: 0, color: "#f43f5e" },
        { offset: 0.55, color: "rgba(244, 63, 94, 0.08)" },
        { offset: 1, color: "rgba(5, 8, 20, 0)" },
      ],
    }),
    blendMode: "add",
  });
  view.add(glowA, glowB);

  yield glowA.animate.random({
    speed: 0.1,
  });
  yield glowB.animate.random({
    speed: 0.1,
  });

  const dots = createRefArray<Circle>();

  // Subtle geometric dot grid for motion parallax depth
  const bgGrid = new Group({ name: "bg-grid", opacity: 0.2 });
  for (let gx = -800; gx <= 800; gx += 160) {
    for (let gy = -480; gy <= 480; gy += 160) {
      bgGrid.add(
        new Circle({
          ref: dots,
          name: `dot-${gx}-${gy}`,
          x: gx,
          y: gy,
          radius: 2.5,
          fill: "#94a3b8",
        }),
      );
    }
  }
  view.add(bgGrid);

  yield all(
    ...dots.map((d, i) =>
      d.animate.random({
        range: [26, 22],
        speed: 0.42,
        seed: i * 137 + 19,
      }),
    ),
  );

  // Minimalist modern cinema bottom progress bar (no corner counter text)
  const hudProgress = createSignal(0);
  const hudGroup = new Group({ name: "modern-hud", opacity: 0.72 });
  const hudBarBg = new Rect({
    name: "hud-bar-bg",
    y: -492,
    width: 1520,
    height: 4,
    radius: 2,
    fill: "rgba(148, 163, 184, 0.2)",
  });
  const hudBarFill = new Rect({
    name: "hud-bar-fill",
    x: () => -760 + (1520 * hudProgress()) / 2,
    y: -492,
    width: () => Math.max(4, 1520 * hudProgress()),
    height: 4,
    radius: 2,
    fill: Color.linear({
      angle: 0,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 0.5, color: "#a855f7" },
        { offset: 1, color: "#f43f5e" },
      ],
    }),
  });
  hudGroup.add(hudBarBg, hudBarFill);
  view.add(hudGroup);

  // Subtle ambient helper to shift the cinema backdrop glows smoothly across beats
  const shiftGlow = (colorA: string, colorB: string, dur = 0.9) =>
    all(
      glowA.fill(
        Color.radial({
          center: [0, 0],
          radius: 0.5,
          stops: [
            { offset: 0, color: colorA },
            { offset: 0.45, color: new Color(colorA).withAlpha(0.14) },
            { offset: 1, color: "rgba(5, 8, 20, 0)" },
          ],
        }),
        dur,
        Easing.easeInOutCubic,
      ),
      glowB.fill(
        Color.radial({
          center: [0, 0],
          radius: 0.5,
          stops: [
            { offset: 0, color: colorB },
            { offset: 0.55, color: new Color(colorB).withAlpha(0.1) },
            { offset: 1, color: "rgba(5, 8, 20, 0)" },
          ],
        }),
        dur,
        Easing.easeInOutCubic,
      ),
    );

  // ===========================================================================

  const exitBeat = function* (group: Group): ThreadGenerator {
    yield* all(
      group.opacity(0, 0.36, Easing.easeInOutSine),
      group.scale(1.04, 0.36, Easing.easeInOutSine),
      glowA.opacity(0.56, 0.18, Easing.easeOutSine).to(0.34, 0.18, Easing.easeInOutSine),
    );
    view.remove(group);
  };

  const ctx: BeatContext = { view, glowA, shiftGlow, exitBeat };

  // Smooth global progress bar running in background across the ~60s film
  yield play(60, (t) => {
    hudProgress(Math.min(1, t / 60));
  });

  // Comment out any beat below to debug or iterate on a single section
  yield* beat1PrismIgnition(ctx);
  yield* beat2OrbitalWheel(ctx);
  yield* beat3ColorSpaceCompare(ctx);
  yield* beat4ColorMixCollision(ctx);
  yield* beat5LinearGradients(ctx);
  yield* beat6RadialGradients(ctx);
  yield* beat7LivingSpectrum(ctx);
  yield* beat8KaleidoscopeShader(ctx);
  yield* beat9Outro(ctx);
});
