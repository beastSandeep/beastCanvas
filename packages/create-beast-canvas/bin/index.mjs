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
    label: "Starter — Reactive Circle + Stroke Text + Signals",
    scene: `import {
  all,
  Circle,
  Color,
  createSignal,
  Easing,
  Line,
  makeScene,
  pulse,
  Txt,
  waitFor,
  waitUntil,
  write,
} from "beast-canvas";

export default makeScene("intro", function* (scene) {
  scene.background("#080c18");
  scene.effects.vignette(0.35);

  const radius = createSignal(1.4);
  const area = createSignal(() => Math.PI * radius() * radius());
  const accent = () => Color.lerp("#38bdf8", "#f472b6", (radius() - 1.4) / 1.6);

  const title = new Txt({
    name: "title",
    text: "Hello Beast Canvas",
    y: 360,
    fontSize: 64,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#7dd3fc",
    fillOpacity: 0,
    strokeProgress: 0,
  });

  const circle = new Circle({
    name: "circle",
    y: -20,
    radius: () => radius() * 75,
    fill: accent,
    stroke: "rgba(255,255,255,0.35)",
    lineWidth: 4,
  });

  const rLine = new Line({
    name: "radius-line",
    from: () => [circle.position.x(), circle.position.y()],
    to: () => [circle.right().x, circle.position.y()],
    lineDash: [14, 10],
    startArrow: true,
    endArrow: true,
    endOffset: 8,
    stroke: "#0b1120",
    lineWidth: 5,
  });

  const rTxt = new Txt({
    name: "r-txt",
    text: () => \`r = \${radius().toFixed(2)}\`,
    x: () => (circle.position.x() + circle.right().x) * 0.5,
    y: 12,
    fontSize: 28,
    fontWeight: 700,
    fill: "#0f172a",
  });

  const aTxt = new Txt({
    name: "a-txt",
    text: () => \`A = \${area().toFixed(2)}\`,
    y: () => circle.bottom().y - 52,
    fontSize: 40,
    fontWeight: 800,
    fill: accent,
  });

  scene.add(title, circle, rLine, rTxt, aTxt);

  // Contour-stroke write animation -> fill fade-in
  yield* write(title, undefined, 1.5, Easing.easeInOutCubic);

  // Reactive signal tween with chaining
  yield* radius(3.0, 1.8, Easing.easeInOutCubic).to(2.0, 1.4, Easing.easeInOutCubic);

  yield* waitUntil("finale");
  yield* all(
    pulse(circle, 1.12, 0.45),
    scene.effects.bloom(0.45, 0.35).to(0.12, 0.5),
  );
  yield* waitFor(0.6);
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
  math: {
    label: "Math & LaTeX — Offline Equations + Stacked Limits + Integrals",
    scene: `import {
  all,
  Easing,
  Latex,
  makeScene,
  Txt,
  waitFor,
  write,
} from "beast-canvas";

export default makeScene("math", function* (scene) {
  scene.background("#11121a");
  scene.effects.vignette(0.32);

  const title = new Txt({
    name: "title",
    text: "Offline LaTeX Engine",
    y: 360,
    fontSize: 58,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#a6e3a1",
    fillOpacity: 0,
    strokeProgress: 0,
  });

  const eq = new Latex({
    name: "equation",
    tex: "e^{i\\\\pi} + 1 = 0",
    fontSize: 72,
    fill: "#fde68a",
    opacity: 0,
  });

  scene.add(title, eq);

  yield* write(title, undefined, 1.4, Easing.easeInOutCubic);
  yield* eq.opacityTo(1, 0.5);
  yield* waitFor(0.6);
  yield* eq.edit("\\\\sum_{k=1}^{n} k = \\\\frac{n(n+1)}{2}", 0.85);
  yield* waitFor(0.8);
  yield* eq.edit("\\\\int_{0}^{\\\\infty} e^{-x^{2}} \\\\, dx = \\\\frac{\\\\sqrt{\\\\pi}}{2}", 0.9);
  yield* all(scene.effects.bloom(0.38, 0.4).to(0.1, 0.6), waitFor(1.0));
});
`,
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
  -t, --template <name>   Template: starter | 3d | math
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
  const logoSrc = path.join(__dirname, "..", "assets", "logo.jpg");
  if (fs.existsSync(logoSrc)) {
    fs.mkdirSync(path.join(root, "public"), { recursive: true });
    fs.copyFileSync(logoSrc, path.join(root, "public", "logo.jpg"));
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
    <link rel="icon" type="image/jpeg" href="/logo.jpg" />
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

  fs.writeFileSync(path.join(root, "src", "scenes", "01-intro.ts"), chosen.scene, "utf-8");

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
