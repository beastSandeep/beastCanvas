import { Scene } from "../../../scene/Scene";
import { BezierCurve } from "../../../shapes/2D/BezierCurve";
import { Circle } from "../../../shapes/2D/Circle";
import { Line } from "../../../shapes/2D/Line";
import { Rect } from "../../../shapes/2D/Rect";
import { SvgPath } from "../../../shapes/2D/SvgPath";
import { Triangle } from "../../../shapes/2D/Triangle";
import { Txt } from "../../../shapes/2D/Txt";
import { Cube } from "../../../shapes/3D/Cube";
import { Cone, Cylinder } from "../../../shapes/3D/Cylinder";
import { parseGLB } from "../../../shapes/3D/GLTFModel";
import { GridFloor } from "../../../shapes/3D/GridFloor";
import { Mesh3D } from "../../../shapes/3D/Mesh3D";
import { Sphere } from "../../../shapes/3D/Sphere";
import { Torus } from "../../../shapes/3D/Torus";
import { Light } from "../../../shapes/Light";
import { Shape } from "../../../shapes/Shape";
import { openPathBuilderModal } from "../../PathBuilder";
import { getShapeIcon } from "../icons";
import { makeGroupTitle } from "../widgets";

export interface GeneratorTabContext {
  drawerTitle: HTMLElement;
  drawerSub: HTMLElement;
  drawerBody: HTMLElement;
  scene: Scene;
  getSelectedShape: () => Shape | null;
  setSelectedShape: (shape: Shape | null) => void;
  nextSpawnId: () => number;
  getMouseSpawnPos: () => [number, number];
  setEditMode: (on: boolean) => void;
  syncBezierHandles: () => void;
  renderCurrent: () => void;
  renderDrawer: () => void;
}

export function renderGeneratorTab(ctx: GeneratorTabContext): void {
  const { drawerTitle, drawerSub, drawerBody, scene } = ctx;
  drawerTitle.textContent = "Object Generator";
  drawerSub.textContent = `${scene.shapes.length} nodes`;

  const copyText = (text: string, btn: HTMLButtonElement, origLabel: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    btn.textContent = "Copied!";
    setTimeout(() => {
      btn.textContent = origLabel;
    }, 1100);
  };

  const generateShapeCode = (s: Shape): string => {
    const cls = s.constructor.name;
    const varName = (s.name || cls.toLowerCase()).replace(/[^a-zA-Z0-9_]/g, "_");
    const props: string[] = [];
    if (s.name) props.push(`  name: "${s.name}"`);
    if (s.position.x() !== 0) props.push(`  x: ${Math.round(s.position.x())}`);
    if (s.position.y() !== 0) props.push(`  y: ${Math.round(s.position.y())}`);
    if (s.position.z() !== 0) props.push(`  z: ${Math.round(s.position.z())}`);
    if (s.rotation.x() !== 0) props.push(`  rotationX: ${Math.round(s.rotation.x())}`);
    if (s.rotation.y() !== 0) props.push(`  rotationY: ${Math.round(s.rotation.y())}`);
    if (s.rotation.z() !== 0) props.push(`  rotationZ: ${Math.round(s.rotation.z())}`);
    if (s.opacity() !== 1) props.push(`  opacity: ${Number(s.opacity().toFixed(2))}`);
    const rec = s as unknown as Record<string, unknown>;
    for (const key of ["width", "height", "depth", "radius", "tube", "strokeWidth"]) {
      if (typeof rec[key] === "number") props.push(`  ${key}: ${rec[key]}`);
    }
    if (s.viewMode) props.push(`  viewMode: "${s.viewMode}"`);
    if (s instanceof Light) {
      props.push(`  kind: "${s.kind}"`);
      props.push(`  intensity: ${s.intensity()}`);
      props.push(`  falloff: ${s.falloff()}`);
      if (!s.showGlow) props.push(`  showGlow: false`);
      if (s.kind === "spot") props.push(`  coneAngle: ${s.coneAngle()}`);
    }
    if (s instanceof BezierCurve) {
      props.push(`  p0: [${s.p0[0]}, ${s.p0[1]}]`);
      props.push(`  p1: [${s.p1[0]}, ${s.p1[1]}]`);
      props.push(`  p2: [${s.p2[0]}, ${s.p2[1]}]`);
      props.push(`  p3: [${s.p3[0]}, ${s.p3[1]}]`);
    }
    if (s instanceof SvgPath) {
      props.push(`  d: "${s.d}"`);
      props.push(`  viewBox: [${s.viewBox.join(", ")}]`);
    }
    if (typeof rec.fill === "string") props.push(`  fill: "${rec.fill}"`);
    if (typeof rec.stroke === "string") props.push(`  stroke: "${rec.stroke}"`);
    return `const ${varName} = new ${cls}({\n${props.join(",\n")}\n});`;
  };

  const spawnShape = (kind: string) => {
    ctx.setEditMode(true);
    const name = `${kind.toLowerCase()}_${ctx.nextSpawnId()}`;
    const [x, y] = ctx.getMouseSpawnPos();
    let created: Shape;
    if (kind === "Rect")
      created = new Rect({ name, x, y, width: 140, height: 100, radius: 14, fill: "#33a6ff" });
    else if (kind === "Circle")
      created = new Circle({ name, x, y, radius: 55, fill: "#f43f5e" });
    else if (kind === "Triangle")
      created = new Triangle({ name, x, y, width: 110, height: 95, fill: "#10b981" });
    else if (kind === "Line")
      created = new Line({
        name,
        from: [x - 80, y],
        to: [x + 80, y],
        stroke: "#facc15",
        strokeWidth: 4,
      });
    else if (kind === "BezierCurve")
      created = new BezierCurve({ name, x, y, stroke: "#33a6ff", strokeWidth: 5 });
    else if (kind === "Cube")
      created = new Cube({
        name,
        x,
        y,
        size: 100,
        rotationX: 20,
        rotationY: 30,
        fill: "#818cf8",
      });
    else if (kind === "Sphere")
      created = new Sphere({ name, x, y, radius: 68, fill: "#38bdf8" });
    else if (kind === "Torus")
      created = new Torus({
        name,
        x,
        y,
        radius: 64,
        tube: 24,
        rotationX: 28,
        rotationY: 20,
        fill: "#ec4899",
      });
    else if (kind === "Cylinder")
      created = new Cylinder({
        name,
        x,
        y,
        radius: 52,
        height: 130,
        rotationX: 18,
        fill: "#22d3ee",
      });
    else if (kind === "Cone")
      created = new Cone({
        name,
        x,
        y,
        radius: 60,
        height: 140,
        rotationX: 16,
        fill: "#f59e0b",
      });
    else if (kind === "Txt")
      created = new Txt({ name, x, y, text: "Hello", fontSize: 56, fill: "#f8fafc" });
    else if (kind === "Light")
      created = new Light({ name, x, y, radius: 260, intensity: 1.0, color: "#ffe8a3" });
    else created = new GridFloor({ name, y: -150, size: 2200, cellSize: 50, majorEvery: 4 });
    scene.add(created);
    ctx.setSelectedShape(created);
    console.log(`[studio] Added ${kind} "${name}" at (${x}, ${y})`);
    ctx.renderCurrent();
    ctx.syncBezierHandles();
    ctx.renderDrawer();
  };

  drawerBody.appendChild(makeGroupTitle("Create Object"));
  const grid = document.createElement("div");
  grid.className = "mc-gen-grid";
  for (const kind of [
    "Rect",
    "Circle",
    "Triangle",
    "Line",
    "BezierCurve",
    "Txt",
    "Cube",
    "Sphere",
    "Torus",
    "Cylinder",
    "Cone",
    "Light",
    "GridFloor",
  ]) {
    const btn = document.createElement("button");
    btn.className = "mc-btn";
    btn.style.justifyContent = "flex-start";
    btn.title = `Add a new ${kind} to the scene`;
    btn.innerHTML = `${getShapeIcon(kind)}<span>${kind}</span>`;
    btn.onclick = () => spawnShape(kind);
    grid.appendChild(btn);
  }
  drawerBody.appendChild(grid);

  const penBuilderBtn = document.createElement("button");
  penBuilderBtn.className = "mc-btn mc-btn-render";
  penBuilderBtn.style.width = "100%";
  penBuilderBtn.style.justifyContent = "center";
  penBuilderBtn.style.marginTop = "6px";
  penBuilderBtn.title = "Open the interactive Pen Tool Path Builder to draw complex Bezier paths";
  penBuilderBtn.textContent = "Pen Path Builder (Draw Custom Path)";
  penBuilderBtn.onclick = () => {
    ctx.setEditMode(true);
    openPathBuilderModal({
      onAddToScene: (res) => {
        const name = `path_${ctx.nextSpawnId()}`;
        const created = new SvgPath({
          name,
          d: res.d,
          viewBox: res.viewBox,
          width: res.width,
          height: res.height,
          fill: res.fill,
          stroke: res.stroke,
          strokeWidth: res.strokeWidth,
        });
        scene.add(created);
        ctx.setSelectedShape(created);
        console.log(`[studio] Added SvgPath "${name}" from Pen Path Builder`);
        ctx.renderCurrent();
        ctx.syncBezierHandles();
        ctx.renderDrawer();
      },
    });
  };
  drawerBody.appendChild(penBuilderBtn);

  const modelBtn = document.createElement("button");
  modelBtn.className = "mc-btn";
  modelBtn.style.width = "100%";
  modelBtn.style.justifyContent = "center";
  modelBtn.style.marginTop = "4px";
  modelBtn.title = "Import a .OBJ, .STL, .GLB, or .GLTF 3D model into the scene";
  modelBtn.textContent = "Import 3D Model (.obj / .stl / .glb)";
  modelBtn.onclick = () => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".obj,.stl,.glb,.gltf";
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      try {
        const baseName = file.name
          .replace(/\.(obj|stl|glb|gltf)$/i, "")
          .replace(/[^a-zA-Z0-9_-]/g, "_");
        const lower = file.name.toLowerCase();
        let loaded: Shape;
        if (lower.endsWith(".glb")) {
          loaded = await parseGLB(await file.arrayBuffer(), { name: baseName, size: 220 });
        } else if (lower.endsWith(".stl")) {
          loaded = Mesh3D.fromSTL(await file.arrayBuffer(), {
            name: baseName,
            size: 220,
            fill: "#cbd5e1",
          });
        } else {
          loaded = Mesh3D.fromOBJ(await file.text(), {
            name: baseName,
            size: 220,
            fill: "#cbd5e1",
          });
        }
        scene.add(loaded);
        ctx.setSelectedShape(loaded);
        ctx.setEditMode(true);
        console.log(`[studio] Loaded ${file.name}`);
        ctx.renderCurrent();
        ctx.syncBezierHandles();
        ctx.renderDrawer();
      } catch (err) {
        console.error("[studio] Failed to import 3D model:", err);
      }
    };
    picker.click();
  };
  drawerBody.appendChild(modelBtn);

  drawerBody.appendChild(makeGroupTitle("Code Output"));
  const codeBox = document.createElement("pre");
  codeBox.className = "mc-code-box";
  const selected = ctx.getSelectedShape();
  const selectedCode = selected
    ? `${generateShapeCode(selected)}\nscene.add(${(selected.name || selected.constructor.name.toLowerCase()).replace(/[^a-zA-Z0-9_]/g, "_")});`
    : "// Select or spawn a shape to generate code";
  codeBox.textContent = selectedCode;
  drawerBody.appendChild(codeBox);

  const copyRow = document.createElement("div");
  copyRow.className = "mc-dual-actions";
  const copyShapeBtn = document.createElement("button");
  copyShapeBtn.className = "mc-btn mc-btn-render";
  copyShapeBtn.textContent = "Copy Shape";
  copyShapeBtn.onclick = () => copyText(selectedCode, copyShapeBtn, "Copy Shape");

  const copySceneBtn = document.createElement("button");
  copySceneBtn.className = "mc-btn";
  copySceneBtn.style.justifyContent = "center";
  copySceneBtn.textContent = "Copy Scene";
  copySceneBtn.onclick = () => {
    const names = new Set<string>();
    const bodies: string[] = [];
    const vars: string[] = [];
    for (const s of scene.shapes) {
      names.add(s.constructor.name);
      bodies.push(generateShapeCode(s));
      vars.push((s.name || s.constructor.name.toLowerCase()).replace(/[^a-zA-Z0-9_]/g, "_"));
    }
    const full = `import { ${Array.from(names).join(", ")}, makeScene } from "beast-canvas";\n\nexport default makeScene(function* (scene) {\n${bodies
      .map((b) =>
        b
          .split("\n")
          .map((l) => `  ${l}`)
          .join("\n"),
      )
      .join("\n\n")}\n\n  scene.add(${vars.join(", ")});\n});\n`;
    copyText(full, copySceneBtn, "Copy Scene");
  };
  copyRow.append(copyShapeBtn, copySceneBtn);
  drawerBody.appendChild(copyRow);
}
