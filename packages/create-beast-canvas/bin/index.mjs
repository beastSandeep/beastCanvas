#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CYAN = "\x1b[36m";
const GREEN = "\x1b[32m";
const YELLOW = "\x1b[33m";
const BOLD = "\x1b[1m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

const TEMPLATES = {
  starter: {
    label: "Starter — Beast Canvas Logo (OKLCH Cube + GLSL Laser Shader)",
    scene: `import {
  all,
  Circle,
  Color,
  createSignal,
  Easing,
  Group,
  makeScene,
  Path,
  play,
  Rect,
  ShaderTexture,
  waitFor,
} from "beast-canvas";

// ---------------------------------------------------------------------------
// Palette & Theme
// ---------------------------------------------------------------------------
const BG = "#0b1120";
const WHITE = "#f8fafc";

// Axis-mapped primary colors (bright, solid, high contrast against BG)
const AXIS_X_RED = "#ff3b30"; // +X axis (bottom-right face)
const AXIS_Y_YELLOW = "#ffd60a"; // +Y axis (top face)
const AXIS_Z_BLUE = "#2563eb"; // +Z axis (bottom-left face)

const COLOR_X = new Color(AXIS_X_RED);
const COLOR_Y = new Color(AXIS_Y_YELLOW);
const COLOR_Z = new Color(AXIS_Z_BLUE);

// Distinct ultraviolet-magenta outer flow colors (separate from the cube, echoes the plasma laser)
const FLOW_VIOLET = "#8c1eff";
const FLOW_MAGENTA = "#f240eb";

// Timing constants (seconds) — total seamless loop duration
const LOOP_DURATION = 6.5;
const TURN_DURATION = 1.1; // each 120° isometric turn
const BREATHE_HALF = TURN_DURATION / 2;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Returns the perceptual OKLCH axis color for a prism face pointing at \`angleDeg\`
 * (measured in Beast Canvas Y-up coordinates with clockwise-positive \`rotation.z\`).
 *
 * Sector mapping relative to +Y (90°):
 * - 0°  (+Y, top)          -> Yellow (\`#ffd60a\`)
 * - 120° (+X, bottom-right)-> Red (\`#ff3b30\`)
 * - 240° (+Z, bottom-left) -> Royal Blue (\`#2563eb\`)
 */
function axisColorForAngle(angleDeg: number): Color {
  const rel = (((90 - angleDeg) % 360) + 360) % 360;
  if (rel < 120) return Color.mix(COLOR_Y, COLOR_X, rel / 120, "oklch");
  if (rel < 240) return Color.mix(COLOR_X, COLOR_Z, (rel - 120) / 120, "oklch");
  return Color.mix(COLOR_Z, COLOR_Y, (rel - 240) / 120, "oklch");
}

/** Builds a rounded isometric cube face \`Path\` that smoothly updates its color as \`prism\` rotates. */
function createPrismFace(
  name: string,
  points: [number, number][],
  baseAngleDeg: number,
  getRotationZ: () => number,
): Group {
  const group = new Group({ name: \`\${name}-group\` });
  group.add(
    new Path({
      name,
      points,
      radius: 12,
      closed: true,
      fill: () => axisColorForAngle(baseAngleDeg - getRotationZ()),
      stroke: BG,
      strokeWidth: 8,
    }),
  );
  return group;
}

// ---------------------------------------------------------------------------
// Custom GLSL ES 3.00 Shader: Burning Top-Y Cyclops Plasma Laser
// ---------------------------------------------------------------------------
const Y_LASER_FRAG = /* glsl */ \`
  uniform float uIntensity;

  float sdSegment(vec2 p, vec2 a, vec2 b) {
    vec2 pa = p - a, ba = b - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    return length(pa - ba * h);
  }

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.55;
    for (int i = 0; i < 3; i++) {
      v += a * noise(p);
      p *= 2.05;
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float t = uTime * 7.5;
    float power = clamp(uIntensity, 0.0, 1.3);

    // Dual rays aligned strictly to the top-left and top-right arms of the Y seam
    vec2 origin = vec2(0.0);
    float beamLen = 0.9 * clamp(power * 1.15, 0.0, 1.0);
    vec2 dirL = vec2(-0.866, 0.5);
    vec2 dirR = vec2(0.866, 0.5);

    // Outward-streaming 3-octave FBM plasma turbulence
    float alongL = max(0.0, dot(p, dirL));
    float alongR = max(0.0, dot(p, dirR));
    float n1 = fbm(vec2(r * 9.0 - t * 1.6, atan(p.y, p.x) * 4.0 + 1.7));
    float n2 = fbm(vec2(r * 18.0 - t * 2.8, atan(p.y, p.x) * 7.0 - 3.1));
    float plasma = mix(n1, n2, 0.45);
    float wobble = (plasma - 0.5) * 0.048 * smoothstep(0.02, 0.45, r) * power;

    float d = min(sdSegment(p, origin, dirL * beamLen), sdSegment(p, origin, dirR * beamLen));
    d = max(d + wobble * 0.45, 0.0018);

    // Taper beam ends outward for crisp slicing laser tips
    float tip = 1.0 - smoothstep(beamLen * 0.55, beamLen + 0.08, max(alongL, alongR));

    // Layered energy: ultraviolet outer aura, magenta hot body, incandescent white core
    float auraOuter = (0.055 / (d + 0.036)) * (0.72 + 0.55 * plasma);
    float auraMid = (0.032 / (d + 0.042)) * (0.65 + 0.5 * n2);
    float hotBody = exp(-d * 17.0) * (0.95 + 0.45 * plasma) * tip;
    float core = exp(-d * 62.0) * (1.7 + 0.35 * n2) * tip;

    // Junction ignition flare + subtle 6-point radial energy rays
    float spark = exp(-r * 6.8) * (1.35 + 0.45 * plasma);
    float rays = pow(max(0.0, sin(atan(p.y, p.x) * 6.0 + t * 0.35)), 8.0) * exp(-r * 5.2) * 0.45;

    // Soft circular fade so quad boundaries are never visible
    float mask = smoothstep(0.98, 0.48, r) * clamp(power, 0.0, 1.0);

    vec3 col = vec3(0.55, 0.12, 1.0) * auraOuter * 1.15;
    col += vec3(0.95, 0.25, 0.92) * (hotBody + auraMid * 0.65 + rays);
    col += vec3(0.96, 0.97, 1.0) * (core + spark * 0.92);
    col *= mask;

    float alpha = clamp(max(max(col.r, col.g), col.b), 0.0, 1.0);
    fragColor = vec4(clamp(col, 0.0, 1.0), alpha);
  }
\`;

// ---------------------------------------------------------------------------
// Scene Definition
// ---------------------------------------------------------------------------
export default makeScene("beast-canvas-logo", function* (view) {
  view.background(BG);

  const root = new Group({ name: "beast-canvas-emblem", scale: 1.08 });

  // Outer perimeter hexagon scaled outward for breathing room around the cube
  const outerScale = 1.38;
  const outerHexPts: [number, number][] = [
    [0, 128],
    [111, 64],
    [111, -64],
    [0, -128],
    [-111, -64],
    [-111, 64],
  ].map(([x, y]) => [x * outerScale, y * outerScale] as [number, number]);

  const outerTrack = new Path({
    name: "outer-track",
    points: outerHexPts,
    radius: 16,
    closed: true,
    fill: "transparent",
    stroke: "rgba(148, 163, 184, 0.22)",
    strokeWidth: 4,
  });

  // Two opposing slow flow ribbons tracing the outer track
  const outerFlowA = new Path({
    name: "outer-flow-a",
    points: outerHexPts,
    radius: 16,
    closed: true,
    fill: "transparent",
    stroke: FLOW_VIOLET,
    strokeWidth: 5,
    start: 0,
    end: 0.18,
  });
  const outerFlowAWrap = new Path({
    name: "outer-flow-a-wrap",
    points: outerHexPts,
    radius: 16,
    closed: true,
    fill: "transparent",
    stroke: FLOW_VIOLET,
    strokeWidth: 5,
    start: 0,
    end: 0,
  });
  const outerFlowB = new Path({
    name: "outer-flow-b",
    points: outerHexPts,
    radius: 16,
    closed: true,
    fill: "transparent",
    stroke: FLOW_MAGENTA,
    strokeWidth: 5,
    start: 0.5,
    end: 0.68,
  });
  const outerFlowBWrap = new Path({
    name: "outer-flow-b-wrap",
    points: outerHexPts,
    radius: 16,
    closed: true,
    fill: "transparent",
    stroke: FLOW_MAGENTA,
    strokeWidth: 5,
    start: 0,
    end: 0,
  });

  // Six corner dots locked to the outer hexagon vertices; pulse as a ribbon head passes
  const cornerDots = outerHexPts.map(([cx, cy], i) =>
    new Circle({
      name: \`outer-corner-dot-\${i}\`,
      x: cx,
      y: cy,
      radius: 6,
      fill: WHITE,
      stroke: BG,
      strokeWidth: 2.5,
      opacity: 0.35,
    }),
  );

  // Reactive ultraviolet-magenta plasma laser (WebGL2 GLSL ES 3.00 ShaderTexture)
  const laserIntensity = createSignal(0);
  const laserQuad = new Rect({
    name: "y-laser-shader",
    width: 520,
    height: 520,
    blendMode: "add",
    fill: new ShaderTexture(Y_LASER_FRAG, {
      width: 512,
      height: 512,
      speed: 1,
      uniforms: { uIntensity: () => laserIntensity() },
    }),
  });

  // Three-face isometric prism with smooth OKLCH axis-driven colors
  const prism = new Group({ name: "iso-prism" });
  const topGroup = createPrismFace(
    "prism-top",
    [
      [0, 128],
      [111, 64],
      [0, 0],
      [-111, 64],
    ],
    90,
    () => prism.rotation.z(),
  );
  const leftGroup = createPrismFace(
    "prism-left",
    [
      [-111, 64],
      [0, 0],
      [0, -128],
      [-111, -64],
    ],
    -150,
    () => prism.rotation.z(),
  );
  const rightGroup = createPrismFace(
    "prism-right",
    [
      [111, 64],
      [0, 0],
      [0, -128],
      [111, -64],
    ],
    -30,
    () => prism.rotation.z(),
  );

  prism.add(topGroup, leftGroup, rightGroup);
  root.add(outerTrack, outerFlowA, outerFlowAWrap, outerFlowB, outerFlowBWrap, ...cornerDots, prism, laserQuad);
  view.add(root);

  /** Updates both outer ribbons with true wrap-around segments so wires never cut at the seam. */
  const setWrappedRibbon = (main: Path, wrap: Path, startFrac: number, len: number) => {
    const s = ((startFrac % 1) + 1) % 1;
    const e = s + len;
    if (e <= 1) {
      main.start(s);
      main.end(e);
      wrap.start(0);
      wrap.end(0);
    } else {
      main.start(s);
      main.end(1);
      wrap.start(0);
      wrap.end(e - 1);
    }
  };

  const updateOuterFlow = (t: number) => {
    // Exactly 1 half-lap over LOOP_DURATION so opposite ribbons A and B match seamlessly at t=0 and t=LOOP_DURATION
    const u = ((t / (LOOP_DURATION * 2)) % 1 + 1) % 1;
    const ribbonLen = 0.18;

    setWrappedRibbon(outerFlowA, outerFlowAWrap, u, ribbonLen);
    setWrappedRibbon(outerFlowB, outerFlowBWrap, u + 0.5, ribbonLen);

    const headA = (u + ribbonLen) % 1;
    const headB = (u + 0.5 + ribbonLen) % 1;
    for (let i = 0; i < cornerDots.length; i++) {
      const cornerFrac = i / 6;
      const dA = Math.abs(headA - cornerFrac);
      const dB = Math.abs(headB - cornerFrac);
      const dist = Math.min(dA, 1 - dA, dB, 1 - dB);
      const hit = Math.max(0, 1 - dist / 0.11);
      cornerDots[i].scale(0.8 + hit * 0.8);
      cornerDots[i].opacity(0.32 + hit * 0.68);
    }
  };

  /** Helper for breathing a prism face group outward and back across 3 turns. */
  const breathe = (group: Group, dx: number, dy: number) =>
    group
      .position([dx, dy, 0], BREATHE_HALF, Easing.easeInOutSine)
      .to([0, 0, 0], BREATHE_HALF, Easing.easeInOutSine)
      .to([dx, dy, 0], BREATHE_HALF, Easing.easeInOutSine)
      .to([0, 0, 0], BREATHE_HALF, Easing.easeInOutSine)
      .to([dx, dy, 0], BREATHE_HALF, Easing.easeInOutSine)
      .to([0, 0, 0], BREATHE_HALF, Easing.easeInOutSine);

  // -------------------------------------------------------------------------
  // Seamless 6.5s Loop
  // -------------------------------------------------------------------------
  yield* all(
    // Continuous outer perimeter line flow (half-lap over 6.5s -> ribbons swap positions & colors seamlessly)
    play(LOOP_DURATION, updateOuterFlow),
    outerFlowA.stroke(FLOW_MAGENTA, LOOP_DURATION, Easing.easeInOutSine),
    outerFlowAWrap.stroke(FLOW_MAGENTA, LOOP_DURATION, Easing.easeInOutSine),
    outerFlowB.stroke(FLOW_VIOLET, LOOP_DURATION, Easing.easeInOutSine),
    outerFlowBWrap.stroke(FLOW_VIOLET, LOOP_DURATION, Easing.easeInOutSine),

    // Main choreography: 3 turns -> stillness -> crack & charge -> laser blast -> cooldown -> snap shut
    (function* () {
      // Beat 1: Three full smooth 120° turns with subtle breathing
      yield* all(
        prism.rotation
          .z(120, TURN_DURATION, Easing.easeInOutCubic)
          .to(240, TURN_DURATION, Easing.easeInOutCubic)
          .to(360, TURN_DURATION, Easing.easeInOutCubic),
        breathe(topGroup, 0, 12),
        breathe(leftGroup, -10, -6),
        breathe(rightGroup, 10, -6),
      );
      prism.rotation.z(0);

      // Dramatic stillness pause before opening
      yield* waitFor(0.28);

      // Beat 2: Ominous crack open + weak ember charge-up
      yield* all(
        topGroup.position.y(10, 0.36, Easing.easeOutCubic),
        leftGroup.position([-9, -5, 0], 0.36, Easing.easeOutCubic),
        rightGroup.position([9, -5, 0], 0.36, Easing.easeOutCubic),
        laserIntensity(0.26, 0.36, Easing.easeInOutSine),
      );
      yield* waitFor(0.2);

      // Beat 3: Explosive top-Y plasma ignition + slight scale punch
      yield* all(
        root.scale(1.14, 0.18, Easing.easeOutExpo).to(1.08, 0.32, Easing.easeOutCubic),
        topGroup.position.y(30, 0.34, Easing.easeOutExpo),
        leftGroup.position([-26, -15, 0], 0.34, Easing.easeOutExpo),
        rightGroup.position([26, -15, 0], 0.34, Easing.easeOutExpo),
        laserIntensity(1.25, 0.24, Easing.easeOutExpo),
      );

      // Watching plasma pulse hold
      yield* laserIntensity(1.0, 0.26, Easing.easeInOutSine).to(1.22, 0.24, Easing.easeInOutSine);

      // Beat 4: Cool back down to weak ember (mirrors the opening), pause, then snap shut
      yield* all(
        laserIntensity(0.24, 0.34, Easing.easeInOutCubic),
        topGroup.position.y(10, 0.36, Easing.easeInOutCubic),
        leftGroup.position([-9, -5, 0], 0.36, Easing.easeInOutCubic),
        rightGroup.position([9, -5, 0], 0.36, Easing.easeInOutCubic),
      );
      yield* waitFor(0.16);

      yield* all(
        laserIntensity(0, 0.28, Easing.easeInCubic),
        topGroup.position.y(0, 0.38, Easing.easeOutBack),
        leftGroup.position([0, 0, 0], 0.38, Easing.easeOutBack),
        rightGroup.position([0, 0, 0], 0.38, Easing.easeOutBack),
      );
      yield* waitFor(0.18);
    })(),
  );
});
`,
  },
  "3d": {
    label: "3D Studio — Blinn-Phong Multi-Light + Primitives + Materials",
    scene: `import {
  all,
  Cone,
  createSignal,
  Cube,
  Cylinder,
  Easing,
  GridFloor,
  Group,
  Light,
  makeScene,
  Material,
  popIn,
  sequence,
  Sphere,
  Torus,
  Txt,
  waitFor,
  write,
} from "beast-canvas";

export default makeScene("studio-3d", function* (scene) {
  scene.background("#070b14");
  scene.effects.vignette(0.35);

  const angle = createSignal(0);

  const title = new Txt({
    name: "title",
    text: "3D Lighting Studio",
    y: 400,
    fontSize: 54,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#38bdf8",
    fillOpacity: 0,
    strokeProgress: 0,
  });

  const lightCyan = new Light({
    name: "key-cyan",
    x: () => Math.cos(angle()) * 420,
    y: 160,
    z: () => Math.sin(angle()) * 320 + 180,
    radius: 900,
    intensity: 1.55,
    color: "#38bdf8",
    showBulb: false,
    showGlow: false,
  });

  const lightCoral = new Light({
    name: "key-coral",
    x: () => Math.cos(angle() + Math.PI) * 420,
    y: 110,
    z: () => Math.sin(angle() + Math.PI) * 320 + 180,
    radius: 900,
    intensity: 1.45,
    color: "#f43f5e",
    showBulb: false,
    showGlow: false,
  });

  const floor = new GridFloor({ name: "floor", y: -180, size: 4800, cellSize: 80, majorEvery: 4 });
  const rig = new Group({ name: "rig" });

  const sphere = new Sphere({ name: "sphere", x: -280, y: 10, radius: 80, material: Material.metallic("#e2e8f0", 0.2), scale: 0 });
  const cube = new Cube({ name: "cube", x: 0, y: 10, size: 136, rotationX: 22, rotationY: 36, fill: "#cbd5e1", scale: 0 });
  const torus = new Torus({ name: "torus", x: 280, y: 10, radius: 70, tube: 26, fill: "#e2e8f0", scale: 0 });
  const cylinder = new Cylinder({ name: "cylinder", x: -540, y: 10, radius: 56, height: 155, fill: "#cbd5e1", viewMode: "wireframe", scale: 0 });
  const cone = new Cone({ name: "cone", x: 540, y: 10, radius: 68, height: 165, fill: "#cbd5e1", viewMode: "normals", scale: 0 });

  rig.add(cylinder, sphere, cube, torus, cone);
  scene.add(floor, lightCyan, lightCoral, rig, title);

  yield write(title, undefined, 1.4, Easing.easeInOutCubic);
  yield* sequence(0.1, popIn(cylinder), popIn(sphere), popIn(cube), popIn(torus), popIn(cone));

  yield* all(
    angle(Math.PI * 2, 4.8, Easing.easeInOutCubic),
    cube.rotation.y(396, 4.8, Easing.easeInOutCubic),
    torus.rotation.x(360, 4.8, Easing.easeInOutCubic),
    torus.rotation.y(360, 4.8, Easing.easeInOutCubic),
  );
  yield* waitFor(0.6);
});
`,
  },
  physics: {
    label: "Physics — Projectile Motion + Topographic Shader + Vectors",
    assetDir: "physics",
  },
};

function parseArgs(argv) {
  let targetDir = "";
  let template = "";
  let yes = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-y" || arg === "--yes") {
      yes = true;
    } else if (arg === "-t" || arg === "--template") {
      template = argv[++i] ?? "";
    } else if (arg.startsWith("--template=")) {
      template = arg.slice("--template=".length);
    } else if (arg === "-h" || arg === "--help") {
      console.log(`
${BOLD}${CYAN}create-beast-canvas${RESET} — Scaffold a Beast Canvas WebGL2 project

${BOLD}Usage:${RESET}
  npm create beast-canvas@latest [project-name] [options]

${BOLD}Options:${RESET}
  -t, --template <name>   Template: starter | 3d | physics
  -y, --yes               Accept defaults without prompting
  -h, --help              Show this help message
`);
      process.exit(0);
    } else if (!arg.startsWith("-") && !targetDir) {
      targetDir = arg;
    }
  }
  return { targetDir, template, yes };
}

function safePkgName(dirName) {
  return (
    path
      .basename(dirName)
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, "-")
      .replace(/^-+|-+$/g, "") || "beast-canvas-app"
  );
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  console.log(`\n${BOLD}${CYAN}Beast Canvas${RESET} ${DIM}— Code-to-Animation WebGL2 Studio${RESET}\n`);

  let projectDir = args.targetDir;
  let templateKey = args.template;

  if (!args.yes && (!projectDir || !templateKey)) {
    const rl = readline.createInterface({ input, output });
    try {
      if (!projectDir) {
        const answer = await rl.question(`${BOLD}Project name${RESET} ${DIM}(my-beast-video)${RESET}: `);
        projectDir = answer.trim() || "my-beast-video";
      }
      if (!templateKey || !(templateKey in TEMPLATES)) {
        const keys = Object.keys(TEMPLATES);
        console.log(`\n${BOLD}Choose a template:${RESET}`);
        keys.forEach((k, idx) => {
          console.log(`  ${CYAN}${idx + 1}${RESET}) ${k} ${DIM}— ${TEMPLATES[k].label}${RESET}`);
        });
        const pick = await rl.question(`${BOLD}Template${RESET} ${DIM}(1)${RESET}: `);
        const num = parseInt(pick.trim(), 10);
        templateKey =
          pick.trim() in TEMPLATES
            ? pick.trim()
            : keys[(Number.isFinite(num) && num >= 1 && num <= keys.length ? num : 1) - 1];
      }
    } finally {
      rl.close();
    }
  }

  projectDir = projectDir || "my-beast-video";
  templateKey = templateKey && templateKey in TEMPLATES ? templateKey : "starter";

  const root = path.resolve(process.cwd(), projectDir);
  if (fs.existsSync(root) && fs.readdirSync(root).length > 0) {
    console.error(`${YELLOW}Directory "${projectDir}" already exists and is not empty.${RESET}`);
    process.exit(1);
  }

  const pkgName = safePkgName(projectDir);
  const chosen = TEMPLATES[templateKey];

  fs.mkdirSync(path.join(root, "src", "scenes"), { recursive: true });
  const logoSrc = path.join(__dirname, "..", "assets", "logo.png");
  if (fs.existsSync(logoSrc)) {
    fs.mkdirSync(path.join(root, "public"), { recursive: true });
    fs.copyFileSync(logoSrc, path.join(root, "public", "logo.png"));
  }

  fs.writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify(
      {
        name: pkgName,
        version: "0.1.0",
        private: true,
        type: "module",
        scripts: {
          dev: "vite",
          build: "vite build",
          typecheck: "tsc --noEmit",
          preview: "vite preview",
        },
        dependencies: {
          "beast-canvas": "^0.2.1",
        },
        devDependencies: {
          typescript: "^5.6.0",
          vite: "^7.0.0",
        },
      },
      null,
      2,
    ) + "\n",
    "utf-8",
  );

  fs.writeFileSync(
    path.join(root, "tsconfig.json"),
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2020",
          module: "ESNext",
          moduleResolution: "Bundler",
          lib: ["ES2020", "DOM", "DOM.Iterable"],
          types: ["vite/client"],
          strict: true,
          skipLibCheck: true,
          experimentalDecorators: true,
          useDefineForClassFields: false,
          noEmit: true,
        },
        include: ["src"],
      },
      null,
      2,
    ) + "\n",
    "utf-8",
  );

  fs.writeFileSync(
    path.join(root, "vite.config.ts"),
    `import { defineConfig } from "vite";
import { beastCanvasMetaPlugin } from "beast-canvas/vite-plugin";

export default defineConfig({
  plugins: [beastCanvasMetaPlugin({ metaDir: "src/scenes" })],
  server: {
    port: 5173,
    open: true,
  },
});
`,
    "utf-8",
  );

  fs.writeFileSync(
    path.join(root, "index.html"),
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/png" href="/logo.png" />
    <title>${pkgName} — Beast Canvas Studio</title>
    <style>
      html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #141414; }
    </style>
  </head>
  <body>
    <canvas id="beast-canvas"></canvas>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
`,
    "utf-8",
  );

  fs.writeFileSync(
    path.join(root, "src", "main.ts"),
    `import { createStudio } from "beast-canvas";
import intro from "./scenes/01-intro";

createStudio({
  canvas: "#beast-canvas",
  scenes: [intro],
  width: 1920,
  height: 1080,
  previewScale: 0.5,
  dpr: 2,
  fps: 60,
  debug: true,
  background: "#0b1120",
  title: "${pkgName}",
});
`,
    "utf-8",
  );

  if (chosen.assetDir) {
    const srcDir = path.join(__dirname, "..", "assets", chosen.assetDir);
    fs.cpSync(srcDir, path.join(root, "src", "scenes"), { recursive: true });
  } else {
    fs.writeFileSync(path.join(root, "src", "scenes", "01-intro.ts"), chosen.scene, "utf-8");
  }

  fs.writeFileSync(
    path.join(root, ".gitignore"),
    `node_modules\ndist\n*.local\n`,
    "utf-8",
  );

  fs.writeFileSync(
    path.join(root, "README.md"),
    `# ${pkgName}

Created with **Beast Canvas** (\`${templateKey}\` template).

## Quick Start

\`\`\`bash
npm install
npm run dev
\`\`\`

## Commands

- \`npm run dev\` — Start Beast Canvas Studio with live \`.meta\` file sync
- \`npm run typecheck\` — Run TypeScript type checking
- \`npm run build\` — Bundle for production

## Studio Tips

- Press **Space** to play/pause, **E** for Edit Mode, **Delete** to remove a selected shape
- Drag **labels or number inputs left/right** to scrub values (**Shift** = fine, **Alt** = fast)
- Switch 3D view modes (**Solid / Wireframe / Vertex / Normals**) from the top bar or per object via \`viewMode\`
- Press **?** inside Studio for the full keyboard shortcuts panel
`,
    "utf-8",
  );

  console.log(`${GREEN}✔ Created${RESET} ${BOLD}${projectDir}${RESET} using template ${CYAN}${templateKey}${RESET}\n`);
  console.log(`Next steps:\n`);
  console.log(`  ${CYAN}cd ${projectDir}${RESET}`);
  console.log(`  ${CYAN}npm install${RESET}`);
  console.log(`  ${CYAN}npm run dev${RESET}\n`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
