export interface PathNode {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  smooth: boolean;
  /** Optional per-vertex corner rounding radius (px) for sharp corners. */
  radius?: number;
}

export type MirrorMode = "off" | "x" | "y" | "xy";
export type CodeExportFormat = "path-points" | "path-fluent" | "path-data" | "svg-path" | "raw-d";

export interface PathBuilderResult {
  d: string;
  viewBox: [number, number, number, number];
  width: number;
  height: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  closed: boolean;
  code: string;
  format: CodeExportFormat;
}

export interface PathBuilderOptions {
  onAddToScene: (result: PathBuilderResult) => void;
  onClose?: () => void;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function elSvg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/** Expands `nodes` with optional mirror copies across X (`x=0`), Y (`y=0`), or both. */
function expandMirroredNodes(nodes: PathNode[], mirror: MirrorMode): PathNode[][] {
  if (nodes.length === 0) return [];
  const flipX = (n: PathNode): PathNode => ({
    ...n,
    x: -n.x,
    inX: -n.inX,
    outX: -n.outX,
  });
  const flipY = (n: PathNode): PathNode => ({
    ...n,
    y: -n.y,
    inY: -n.inY,
    outY: -n.outY,
  });
  const groups: PathNode[][] = [nodes];
  if (mirror === "x" || mirror === "xy") groups.push(nodes.map(flipX));
  if (mirror === "y" || mirror === "xy") groups.push(nodes.map(flipY));
  if (mirror === "xy") groups.push(nodes.map((n) => flipY(flipX(n))));
  return groups;
}

/** Converts a single polyline/Bezier `PathNode[]` chain into an SVG `d` string with optional corner fillets. */
export function buildSvgPathD(nodes: PathNode[], closed: boolean): string {
  if (nodes.length === 0) return "";
  const n = nodes.length;

  const fillets: Array<{ start: [number, number]; end: [number, number]; corner: [number, number] } | null> =
    nodes.map((curr, i) => {
      const rad = Math.max(0, curr.radius ?? 0);
      const hasIn = Math.hypot(curr.inX - curr.x, curr.inY - curr.y) > 0.25;
      const hasOut = Math.hypot(curr.outX - curr.x, curr.outY - curr.y) > 0.25;
      const canRound = rad > 0 && !hasIn && !hasOut && (closed ? n >= 3 : i > 0 && i < n - 1);
      if (!canRound) return null;
      const prev = nodes[(i - 1 + n) % n];
      const next = nodes[(i + 1) % n];
      const v1x = prev.x - curr.x;
      const v1y = prev.y - curr.y;
      const v2x = next.x - curr.x;
      const v2y = next.y - curr.y;
      const l1 = Math.hypot(v1x, v1y);
      const l2 = Math.hypot(v2x, v2y);
      if (l1 < 1e-4 || l2 < 1e-4) return null;
      const r = Math.min(rad, l1 * 0.48, l2 * 0.48);
      return {
        start: [curr.x + (v1x / l1) * r, curr.y + (v1y / l1) * r],
        end: [curr.x + (v2x / l2) * r, curr.y + (v2y / l2) * r],
        corner: [curr.x, curr.y],
      };
    });

  const f0 = fillets[0];
  const parts: string[] = [f0 ? `M ${r1(f0.end[0])} ${r1(f0.end[1])}` : `M ${r1(nodes[0].x)} ${r1(nodes[0].y)}`];
  const segCount = closed ? n : n - 1;

  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const bIdx = (i + 1) % n;
    const b = nodes[bIdx];
    const fb = fillets[bIdx];
    const tx = fb ? fb.start[0] : b.x;
    const ty = fb ? fb.start[1] : b.y;
    const aHasOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 0.25;
    const bHasIn = Math.hypot(b.inX - b.x, b.inY - b.y) > 0.25;

    if (!aHasOut && !bHasIn) {
      parts.push(`L ${r1(tx)} ${r1(ty)}`);
    } else {
      parts.push(`C ${r1(a.outX)} ${r1(a.outY)}, ${r1(b.inX)} ${r1(b.inY)}, ${r1(tx)} ${r1(ty)}`);
    }
    if (fb) {
      parts.push(`Q ${r1(fb.corner[0])} ${r1(fb.corner[1])}, ${r1(fb.end[0])} ${r1(fb.end[1])}`);
    }
  }
  if (closed && n > 2) parts.push("Z");
  return parts.join(" ");
}

function buildCombinedD(nodes: PathNode[], closed: boolean, mirror: MirrorMode): string {
  return expandMirroredNodes(nodes, mirror)
    .map((g) => buildSvgPathD(g, closed))
    .filter(Boolean)
    .join(" ");
}

function computePathBounds(
  groups: PathNode[][],
  pad = 16,
): { viewBox: [number, number, number, number]; width: number; height: number } {
  const flat = groups.flat();
  if (flat.length === 0) {
    return { viewBox: [-100, -100, 200, 200], width: 200, height: 200 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of flat) {
    for (const [x, y] of [
      [n.x, n.y],
      [n.inX, n.inY],
      [n.outX, n.outY],
    ]) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  const w = Math.max(20, Math.ceil(maxX - minX + pad * 2));
  const h = Math.max(20, Math.ceil(maxY - minY + pad * 2));
  return {
    viewBox: [Math.floor(minX - pad), Math.floor(minY - pad), w, h],
    width: w,
    height: h,
  };
}

/** Formats Beast Canvas TypeScript code in any of 5 export styles (Y-up for `Path`). */
function formatExportCode(
  format: CodeExportFormat,
  nodes: PathNode[],
  closed: boolean,
  mirror: MirrorMode,
  fill: string,
  stroke: string,
  strokeWidth: number,
): string {
  const groups = expandMirroredNodes(nodes, mirror);
  const d = buildCombinedD(nodes, closed, mirror);
  const { viewBox, width, height } = computePathBounds(groups, Math.max(12, strokeWidth * 2 + 8));

  if (format === "raw-d") return d || "// Place points to generate SVG path data";

  if (format === "svg-path") {
    return (
      `const path = new SvgPath({\n` +
      `  name: "custom-path",\n` +
      `  d: "${d}",\n` +
      `  viewBox: [${viewBox.join(", ")}],\n` +
      `  width: ${width},\n` +
      `  height: ${height},\n` +
      `  fill: "${fill}",\n` +
      `  stroke: "${stroke}",\n` +
      `  strokeWidth: ${strokeWidth},\n` +
      `});\nview.add(path);`
    );
  }

  // Flip Y for Beast Canvas world Y-up coordinate space on Path exports
  const yUpGroups = groups.map((g) =>
    g.map((n) => ({
      ...n,
      y: -n.y,
      inY: -n.inY,
      outY: -n.outY,
    })),
  );
  const dYUp = yUpGroups.map((g) => buildSvgPathD(g, closed)).filter(Boolean).join(" ");

  if (format === "path-data") {
    return (
      `const path = new Path({\n` +
      `  name: "custom-path",\n` +
      `  data: "${dYUp}",\n` +
      `  fill: "${fill}",\n` +
      `  stroke: "${stroke}",\n` +
      `  strokeWidth: ${strokeWidth},\n` +
      `});\nview.add(path);`
    );
  }

  if (format === "path-fluent") {
    const lines: string[] = [
      `const path = new Path({`,
      `  fill: "${fill}",`,
      `  stroke: "${stroke}",`,
      `  strokeWidth: ${strokeWidth},`,
      `})`,
    ];
    for (const g of yUpGroups) {
      if (g.length === 0) continue;
      lines.push(`  .startAt(${r1(g[0].x)}, ${r1(g[0].y)})`);
      const segs = closed ? g.length : g.length - 1;
      for (let i = 0; i < segs; i++) {
        const a = g[i];
        const b = g[(i + 1) % g.length];
        const aOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 0.25;
        const bIn = Math.hypot(b.inX - b.x, b.inY - b.y) > 0.25;
        if (!aOut && !bIn) {
          lines.push(`  .lineTo(${r1(b.x)}, ${r1(b.y)})`);
        } else {
          lines.push(
            `  .cubicTo(${r1(a.outX)}, ${r1(a.outY)}, ${r1(b.inX)}, ${r1(b.inY)}, ${r1(b.x)}, ${r1(b.y)})`,
          );
        }
      }
      if (closed && g.length > 2) lines.push(`  .close()`);
    }
    lines.push(`;\nview.add(path);`);
    return lines.join("\n");
  }

  // Default: "path-points" — cleanest code-first Pen Tool representation!
  const formatPt = (n: PathNode): string => {
    const hasIn = Math.hypot(n.inX - n.x, n.inY - n.y) > 0.25;
    const hasOut = Math.hypot(n.outX - n.x, n.outY - n.y) > 0.25;
    const rad = Math.max(0, n.radius ?? 0);
    if (!hasIn && !hasOut && rad === 0) {
      return `    [${r1(n.x)}, ${r1(n.y)}],`;
    }
    const fields: string[] = [`at: [${r1(n.x)}, ${r1(n.y)}]`];
    if (rad > 0 && !hasIn && !hasOut) fields.push(`radius: ${r1(rad)}`);
    if (hasIn) fields.push(`in: [${r1(n.inX - n.x)}, ${r1(n.inY - n.y)}]`);
    if (hasOut) fields.push(`out: [${r1(n.outX - n.x)}, ${r1(n.outY - n.y)}]`);
    return `    { ${fields.join(", ")} },`;
  };

  if (yUpGroups.length === 1) {
    const body = yUpGroups[0].map(formatPt).join("\n");
    return (
      `const path = new Path({\n` +
      `  points: [\n${body}\n  ],\n` +
      (closed ? `  closed: true,\n` : "") +
      `  fill: "${fill}",\n` +
      `  stroke: "${stroke}",\n` +
      `  strokeWidth: ${strokeWidth},\n` +
      `});\nview.add(path);`
    );
  }

  // Mirrored multi-subpath falls back cleanly to combined Path `data`
  return formatExportCode("path-data", nodes, closed, mirror, fill, stroke, strokeWidth);
}

/**
 * Opens the upgraded interactive Adobe/Figma-inspired **Pen Path Builder** modal inside Studio.
 * Supports smooth/corner anchors, per-vertex corner rounding, live **Mirror (X / Y / XY)** symmetry,
 * Flip H / Flip V / Center / Reverse transforms, Undo/Redo, snap-to-grid, live coordinate readout,
 * and 5 copyable code formats (`Path points`, `Path fluent`, `Path data`, `SvgPath`, `SVG d`).
 */
export function openPathBuilderModal(options: PathBuilderOptions): { close: () => void } {
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:rgba(5,8,16,0.8);backdrop-filter:blur(8px);" +
    "display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif;color:#e2e8f0;";

  const panel = document.createElement("div");
  panel.style.cssText =
    "width:min(1160px,95vw);height:min(760px,92vh);background:#0f131c;border:1px solid #283044;" +
    "border-radius:14px;box-shadow:0 28px 80px rgba(0,0,0,0.7);display:flex;flex-direction:column;overflow:hidden;";

  // Header
  const header = document.createElement("div");
  header.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;padding:11px 16px;" +
    "border-bottom:1px solid #1f2636;background:#131826;";
  const titleWrap = document.createElement("div");
  titleWrap.innerHTML =
    '<div style="font-size:14px;font-weight:700;letter-spacing:-0.01em;">Pen Path Builder</div>' +
    '<div style="font-size:11px;color:#7c8aa5;margin-top:2px;">Click: corner · Drag: smooth curve · Alt: break handle · Click 1st pt: close · P/V: tools · Ctrl+Z/Shift+Z: undo/redo · Del: remove</div>';
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "×";
  closeBtn.title = "Close (Esc)";
  closeBtn.style.cssText =
    "width:28px;height:28px;border-radius:7px;border:1px solid #2a3348;background:#1a2030;" +
    "color:#cbd5e1;font-size:18px;line-height:1;cursor:pointer;";
  header.append(titleWrap, closeBtn);

  // Body split: canvas + wider right inspector with code viewer
  const body = document.createElement("div");
  body.style.cssText = "flex:1;min-height:0;display:grid;grid-template-columns:1fr 310px;";

  // Canvas wrap
  const canvasWrap = document.createElement("div");
  canvasWrap.style.cssText =
    "position:relative;background:#090c13;overflow:hidden;user-select:none;touch-action:none;";

  const vbSize = { w: 800, h: 600 };
  const svg = elSvg("svg", {
    viewBox: `${-vbSize.w / 2} ${-vbSize.h / 2} ${vbSize.w} ${vbSize.h}`,
    width: "100%",
    height: "100%",
  });
  svg.style.cssText = "display:block;width:100%;height:100%;cursor:crosshair;";

  // Background grid
  const gridLayer = elSvg("g", { opacity: "0.45" });
  const step = 40;
  for (let x = -440; x <= 440; x += step) {
    gridLayer.appendChild(
      elSvg("line", {
        x1: x, y1: -340, x2: x, y2: 340,
        stroke: x === 0 ? "#38bdf8" : "#1e2638",
        "stroke-width": x === 0 ? 1.2 : 1,
      }),
    );
  }
  for (let y = -340; y <= 340; y += step) {
    gridLayer.appendChild(
      elSvg("line", {
        x1: -440, y1: y, x2: 440, y2: y,
        stroke: y === 0 ? "#38bdf8" : "#1e2638",
        "stroke-width": y === 0 ? 1.2 : 1,
      }),
    );
  }

  // Live mirror guide axes
  const mirrorAxisX = elSvg("line", {
    x1: 0, y1: -340, x2: 0, y2: 340,
    stroke: "#f472b6", "stroke-width": 1.6, "stroke-dasharray": "6 5", opacity: "0",
  });
  const mirrorAxisY = elSvg("line", {
    x1: -440, y1: 0, x2: 440, y2: 0,
    stroke: "#34d399", "stroke-width": 1.6, "stroke-dasharray": "6 5", opacity: "0",
  });

  const mirrorLayer = elSvg("g", { opacity: "0.82" });
  const shapePath = elSvg("path", {
    fill: "rgba(56,189,248,0.22)",
    stroke: "#38bdf8",
    "stroke-width": 3,
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
  });
  const previewPath = elSvg("path", {
    fill: "none",
    stroke: "#38bdf8",
    "stroke-width": 1.5,
    "stroke-dasharray": "5 5",
    opacity: "0.7",
  });
  const handleLayer = elSvg("g");
  svg.append(gridLayer, mirrorAxisX, mirrorAxisY, mirrorLayer, shapePath, previewPath, handleLayer);

  const hudBadge = document.createElement("div");
  hudBadge.style.cssText =
    "position:absolute;left:12px;bottom:10px;padding:4px 8px;border-radius:6px;background:rgba(15,19,28,0.82);" +
    "border:1px solid #263046;font-family:'JetBrains Mono',monospace;font-size:10.5px;color:#94a3b8;pointer-events:none;";
  hudBadge.textContent = "0 pts · (0, 0)";
  canvasWrap.append(svg, hudBadge);

  // Right sidebar inspector
  const side = document.createElement("div");
  side.style.cssText =
    "border-left:1px solid #1f2636;background:#111622;padding:11px;display:flex;flex-direction:column;gap:8px;overflow-y:auto;";

  const makeLabel = (txt: string) => {
    const l = document.createElement("div");
    l.textContent = txt;
    l.style.cssText =
      "font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;margin-top:3px;";
    return l;
  };
  const makeBtn = (txt: string, active = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = txt;
    b.style.cssText =
      `padding:5px 8px;border-radius:7px;font-size:11.5px;font-weight:600;cursor:pointer;border:1px solid ${active ? "#38bdf8" : "#273045"};` +
      `background:${active ? "rgba(56,189,248,0.18)" : "#181e2c"};color:${active ? "#7dd3fc" : "#cbd5e1"};`;
    return b;
  };
  const setBtnActive = (b: HTMLButtonElement, active: boolean) => {
    b.style.borderColor = active ? "#38bdf8" : "#273045";
    b.style.background = active ? "rgba(56,189,248,0.18)" : "#181e2c";
    b.style.color = active ? "#7dd3fc" : "#cbd5e1";
  };

  let nodes: PathNode[] = [];
  const undoStack: Array<{ nodes: PathNode[]; closed: boolean }> = [];
  const redoStack: Array<{ nodes: PathNode[]; closed: boolean }> = [];
  let tool: "pen" | "select" = "pen";
  let mirror: MirrorMode = "off";
  let exportFormat: CodeExportFormat = "path-points";
  let closed = false;
  let selectedIdx = -1;
  let snapEnabled = true;
  let useFill = true;
  let fillColor = "#38bdf8";
  let strokeColor = "#e2e8f0";
  let strokeWidth = 3;
  let hoverPos: { x: number; y: number } | null = null;
  let drag:
    | null
    | { kind: "new"; idx: number }
    | { kind: "anchor"; idx: number }
    | { kind: "in" | "out"; idx: number } = null;

  const cloneNodes = (arr: PathNode[]) => arr.map((n) => ({ ...n }));
  const pushUndo = () => {
    undoStack.push({ closed, nodes: cloneNodes(nodes) });
    if (undoStack.length > 80) undoStack.shift();
    redoStack.length = 0;
  };

  const snap = (v: number) => (snapEnabled ? Math.round(v / 10) * 10 : Math.round(v * 10) / 10);

  const clientToSvg = (e: PointerEvent): { x: number; y: number } => {
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * vbSize.w;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * vbSize.h;
    return { x: snap(x), y: snap(y) };
  };

  // Tool & options
  const toolRow = document.createElement("div");
  toolRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:5px;";
  const penBtn = makeBtn("Pen (P)", true);
  const selBtn = makeBtn("Select (V)", false);
  toolRow.append(penBtn, selBtn);

  // Mirror symmetry selector
  const mirrorRow = document.createElement("div");
  mirrorRow.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:4px;";
  const mirrorBtns: Record<MirrorMode, HTMLButtonElement> = {
    off: makeBtn("Off", true),
    x: makeBtn("X", false),
    y: makeBtn("Y", false),
    xy: makeBtn("XY", false),
  };
  (["off", "x", "y", "xy"] as const).forEach((mode) => {
    mirrorBtns[mode].title = mode === "off" ? "No mirror" : `Mirror symmetry: ${mode.toUpperCase()}`;
    mirrorBtns[mode].onclick = () => {
      mirror = mode;
      render();
    };
    mirrorRow.appendChild(mirrorBtns[mode]);
  });

  // Quick path transforms
  const xformRow = document.createElement("div");
  xformRow.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:4px;";
  const flipHBtn = makeBtn("Flip H");
  const flipVBtn = makeBtn("Flip V");
  const centerBtn = makeBtn("Center");
  const reverseBtn = makeBtn("Rev");
  xformRow.append(flipHBtn, flipVBtn, centerBtn, reverseBtn);

  const optRow = document.createElement("div");
  optRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:5px;";
  const closeToggle = makeBtn("Open", false);
  const snapToggle = makeBtn("Snap: On", true);
  optRow.append(closeToggle, snapToggle);

  // Selected point inspector
  const ptActionRow = document.createElement("div");
  ptActionRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:5px;";
  const smoothBtn = makeBtn("Smooth / Corner");
  const delPtBtn = makeBtn("Delete Pt");
  ptActionRow.append(smoothBtn, delPtBtn);

  const radRow = document.createElement("label");
  radRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;font-size:11.5px;gap:8px;";
  const radLbl = document.createElement("span");
  radLbl.textContent = "Corner R: 0";
  const radInput = document.createElement("input");
  radInput.type = "range";
  radInput.min = "0";
  radInput.max = "80";
  radInput.step = "2";
  radInput.value = "0";
  radInput.style.width = "145px";
  radRow.append(radLbl, radInput);

  // Style
  const styleWrap = document.createElement("div");
  styleWrap.style.cssText = "display:flex;flex-direction:column;gap:5px;";

  const fillRow = document.createElement("label");
  fillRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;font-size:11.5px;gap:8px;";
  const fillLeft = document.createElement("span");
  fillLeft.style.cssText = "display:inline-flex;align-items:center;gap:6px;";
  const fillCheck = document.createElement("input");
  fillCheck.type = "checkbox";
  fillCheck.checked = useFill;
  fillLeft.append(fillCheck, document.createTextNode("Fill"));
  const fillInput = document.createElement("input");
  fillInput.type = "color";
  fillInput.value = fillColor;
  fillInput.style.cssText = "width:34px;height:20px;border:none;background:none;cursor:pointer;";
  fillRow.append(fillLeft, fillInput);

  const strokeRow = document.createElement("label");
  strokeRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;font-size:11.5px;gap:8px;";
  strokeRow.append(document.createTextNode("Stroke"));
  const strokeInput = document.createElement("input");
  strokeInput.type = "color";
  strokeInput.value = strokeColor;
  strokeInput.style.cssText = "width:34px;height:20px;border:none;background:none;cursor:pointer;";
  strokeRow.appendChild(strokeInput);

  const lwRow = document.createElement("label");
  lwRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;font-size:11.5px;gap:8px;";
  const lwLbl = document.createElement("span");
  lwLbl.textContent = `Width: ${strokeWidth}`;
  const lwInput = document.createElement("input");
  lwInput.type = "range";
  lwInput.min = "0";
  lwInput.max = "20";
  lwInput.step = "0.5";
  lwInput.value = String(strokeWidth);
  lwInput.style.width = "145px";
  lwRow.append(lwLbl, lwInput);
  styleWrap.append(fillRow, strokeRow, lwRow);

  // History
  const actionRow = document.createElement("div");
  actionRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px;";
  const undoBtn = makeBtn("Undo");
  const redoBtn = makeBtn("Redo");
  const clearBtn = makeBtn("Clear");
  actionRow.append(undoBtn, redoBtn, clearBtn);

  // Code export format switcher + live preview
  const formatSelect = document.createElement("select");
  formatSelect.style.cssText =
    "width:100%;padding:5px 8px;border-radius:7px;border:1px solid #273045;background:#181e2c;" +
    "color:#e2e8f0;font-size:11.5px;font-weight:600;cursor:pointer;";
  const formatItems: Array<[CodeExportFormat, string]> = [
    ["path-points", "Path ({ points: [...] })"],
    ["path-fluent", "Path fluent (.startAt().cubicTo())"],
    ["path-data", "Path ({ data: \"...\" })"],
    ["svg-path", "SvgPath ({ d, viewBox })"],
    ["raw-d", "Raw SVG d string"],
  ];
  for (const [val, label] of formatItems) {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = label;
    formatSelect.appendChild(opt);
  }
  formatSelect.onchange = () => {
    exportFormat = formatSelect.value as CodeExportFormat;
    render();
  };

  const codePreview = document.createElement("pre");
  codePreview.style.cssText =
    "margin:0;padding:8px;border-radius:8px;background:#090c12;border:1px solid #1e2636;" +
    "font-family:'JetBrains Mono',monospace;font-size:10px;color:#93c5fd;min-height:92px;max-height:140px;" +
    "overflow:auto;white-space:pre;line-height:1.45;";

  const footerBtns = document.createElement("div");
  footerBtns.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:5px;";
  const copyCodeBtn = makeBtn("Copy Code");
  const addBtn = makeBtn("Add to Scene", true);
  footerBtns.append(copyCodeBtn, addBtn);

  side.append(
    makeLabel("Tool"),
    toolRow,
    makeLabel("Mirror Symmetry"),
    mirrorRow,
    makeLabel("Transform"),
    xformRow,
    makeLabel("Path Options"),
    optRow,
    ptActionRow,
    radRow,
    makeLabel("Style"),
    styleWrap,
    makeLabel("History"),
    actionRow,
    makeLabel("Code Export"),
    formatSelect,
    codePreview,
    footerBtns,
  );

  body.append(canvasWrap, side);
  panel.append(header, body);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  const buildResult = (): PathBuilderResult => {
    const groups = expandMirroredNodes(nodes, mirror);
    const d = buildCombinedD(nodes, closed, mirror);
    const { viewBox, width, height } = computePathBounds(groups, Math.max(12, strokeWidth * 2 + 8));
    const finalFill = useFill ? fillColor : "transparent";
    const code = formatExportCode(exportFormat, nodes, closed, mirror, finalFill, strokeColor, strokeWidth);
    return {
      d,
      viewBox,
      width,
      height,
      fill: finalFill,
      stroke: strokeColor,
      strokeWidth,
      closed,
      code,
      format: exportFormat,
    };
  };

  const render = () => {
    setBtnActive(penBtn, tool === "pen");
    setBtnActive(selBtn, tool === "select");
    (["off", "x", "y", "xy"] as const).forEach((m) => setBtnActive(mirrorBtns[m], mirror === m));
    svg.style.cursor = tool === "pen" ? "crosshair" : "default";
    closeToggle.textContent = closed ? "Closed" : "Open";
    snapToggle.textContent = snapEnabled ? "Snap: On" : "Snap: Off";

    mirrorAxisX.setAttribute("opacity", mirror === "x" || mirror === "xy" ? "0.75" : "0");
    mirrorAxisY.setAttribute("opacity", mirror === "y" || mirror === "xy" ? "0.75" : "0");

    const groups = expandMirroredNodes(nodes, mirror);
    const primaryD = groups[0] ? buildSvgPathD(groups[0], closed) : "";
    const fillAttr = useFill && closed ? fillColor : useFill ? `${fillColor}33` : "none";
    shapePath.setAttribute("d", primaryD);
    shapePath.setAttribute("fill", fillAttr);
    shapePath.setAttribute("stroke", strokeColor);
    shapePath.setAttribute("stroke-width", String(strokeWidth));

    while (mirrorLayer.firstChild) mirrorLayer.removeChild(mirrorLayer.firstChild);
    for (let gi = 1; gi < groups.length; gi++) {
      mirrorLayer.appendChild(
        elSvg("path", {
          d: buildSvgPathD(groups[gi], closed),
          fill: fillAttr,
          stroke: strokeColor,
          "stroke-width": strokeWidth,
          "stroke-linejoin": "round",
          "stroke-linecap": "round",
        }),
      );
    }

    // Selected point corner radius readout
    const sel = nodes[selectedIdx];
    const selRad = sel ? Math.max(0, sel.radius ?? 0) : 0;
    radInput.value = String(selRad);
    radInput.disabled = !sel || sel.smooth;
    radLbl.textContent = sel ? `Corner R: ${selRad}` : "Corner R: —";

    // Live rubber-band preview when drawing an open path
    if (tool === "pen" && !closed && nodes.length > 0 && hoverPos && !drag) {
      const last = nodes[nodes.length - 1];
      const hasOut = Math.hypot(last.outX - last.x, last.outY - last.y) > 0.25;
      previewPath.setAttribute(
        "d",
        hasOut
          ? `M ${last.x} ${last.y} C ${last.outX} ${last.outY}, ${hoverPos.x} ${hoverPos.y}, ${hoverPos.x} ${hoverPos.y}`
          : `M ${last.x} ${last.y} L ${hoverPos.x} ${hoverPos.y}`,
      );
    } else {
      previewPath.setAttribute("d", "");
    }

    // Anchors & handles
    while (handleLayer.firstChild) handleLayer.removeChild(handleLayer.firstChild);
    nodes.forEach((n, i) => {
      const isSel = i === selectedIdx;
      const showHandles = isSel || i === nodes.length - 1 || tool === "select";
      if (showHandles) {
        for (const kind of ["in", "out"] as const) {
          const hx = kind === "in" ? n.inX : n.outX;
          const hy = kind === "in" ? n.inY : n.outY;
          if (Math.hypot(hx - n.x, hy - n.y) > 0.5) {
            handleLayer.appendChild(
              elSvg("line", {
                x1: n.x, y1: n.y, x2: hx, y2: hy,
                stroke: "#60a5fa", "stroke-width": 1.2, opacity: "0.85",
              }),
            );
            handleLayer.appendChild(
              elSvg("circle", {
                cx: hx, cy: hy, r: 4.5,
                fill: "#0f172a", stroke: "#38bdf8", "stroke-width": 1.6,
                "data-kind": kind, "data-idx": i,
                style: "cursor:pointer;",
              }),
            );
          }
        }
      }
      const isFirstCloseTarget =
        tool === "pen" && !closed && nodes.length >= 2 && i === 0 && hoverPos &&
        Math.hypot(hoverPos.x - n.x, hoverPos.y - n.y) < 14;
      handleLayer.appendChild(
        elSvg(n.smooth ? "circle" : "rect", {
          ...(n.smooth
            ? { cx: n.x, cy: n.y, r: isFirstCloseTarget ? 7 : 5.5 }
            : { x: n.x - 5, y: n.y - 5, width: 10, height: 10, rx: (n.radius ?? 0) > 0 ? 3 : 1.5 }),
          fill: isFirstCloseTarget ? "#22c55e" : isSel ? "#38bdf8" : "#f8fafc",
          stroke: "#0f172a", "stroke-width": 1.5,
          "data-kind": "anchor", "data-idx": i,
          style: "cursor:move;",
        }),
      );
    });

    const hx = hoverPos ? hoverPos.x : 0;
    const hy = hoverPos ? -hoverPos.y : 0;
    hudBadge.textContent = `${nodes.length} pt${nodes.length === 1 ? "" : "s"}${mirror !== "off" ? ` · mirror ${mirror.toUpperCase()}` : ""} · (${hx}, ${hy})`;

    codePreview.textContent =
      nodes.length === 0
        ? "// Click on the canvas to place your first anchor point"
        : formatExportCode(
            exportFormat,
            nodes,
            closed,
            mirror,
            useFill ? fillColor : "transparent",
            strokeColor,
            strokeWidth,
          );
  };

  svg.addEventListener("pointerdown", (e) => {
    const target = e.target as Element | null;
    const kind = target?.getAttribute("data-kind") as "anchor" | "in" | "out" | null;
    const idxAttr = target?.getAttribute("data-idx");
    const idx = idxAttr !== null && idxAttr !== undefined ? Number(idxAttr) : -1;
    const pt = clientToSvg(e);

    if (kind === "in" || kind === "out") {
      pushUndo();
      selectedIdx = idx;
      drag = { kind, idx };
      svg.setPointerCapture(e.pointerId);
      render();
      return;
    }

    if (kind === "anchor" && idx >= 0) {
      if (tool === "pen" && !closed && idx === 0 && nodes.length >= 2) {
        pushUndo();
        closed = true;
        selectedIdx = 0;
        render();
        return;
      }
      pushUndo();
      selectedIdx = idx;
      drag = { kind: "anchor", idx };
      svg.setPointerCapture(e.pointerId);
      render();
      return;
    }

    if (tool === "pen" && !closed) {
      pushUndo();
      nodes.push({
        x: pt.x, y: pt.y,
        inX: pt.x, inY: pt.y,
        outX: pt.x, outY: pt.y,
        smooth: false,
        radius: 0,
      });
      selectedIdx = nodes.length - 1;
      drag = { kind: "new", idx: selectedIdx };
      svg.setPointerCapture(e.pointerId);
      render();
    } else {
      selectedIdx = -1;
      render();
    }
  });

  svg.addEventListener("pointermove", (e) => {
    const pt = clientToSvg(e);
    hoverPos = pt;
    if (!drag) {
      render();
      return;
    }
    const n = nodes[drag.idx];
    if (!n) return;
    if (drag.kind === "new") {
      const dx = pt.x - n.x;
      const dy = pt.y - n.y;
      if (Math.hypot(dx, dy) > 2) {
        n.smooth = true;
        n.outX = pt.x;
        n.outY = pt.y;
        n.inX = n.x - dx;
        n.inY = n.y - dy;
      }
    } else if (drag.kind === "anchor") {
      const dx = pt.x - n.x;
      const dy = pt.y - n.y;
      n.x = pt.x;
      n.y = pt.y;
      n.inX += dx;
      n.inY += dy;
      n.outX += dx;
      n.outY += dy;
    } else if (drag.kind === "out") {
      n.outX = pt.x;
      n.outY = pt.y;
      if (n.smooth && !e.altKey) {
        n.inX = n.x - (pt.x - n.x);
        n.inY = n.y - (pt.y - n.y);
      } else if (e.altKey) {
        n.smooth = false;
      }
    } else if (drag.kind === "in") {
      n.inX = pt.x;
      n.inY = pt.y;
      if (n.smooth && !e.altKey) {
        n.outX = n.x - (pt.x - n.x);
        n.outY = n.y - (pt.y - n.y);
      } else if (e.altKey) {
        n.smooth = false;
      }
    }
    render();
  });

  svg.addEventListener("pointerup", () => {
    drag = null;
    render();
  });

  const doUndo = () => {
    const prev = undoStack.pop();
    if (!prev) return;
    redoStack.push({ closed, nodes: cloneNodes(nodes) });
    nodes = prev.nodes;
    closed = prev.closed;
    selectedIdx = Math.min(selectedIdx, nodes.length - 1);
    render();
  };

  const doRedo = () => {
    const next = redoStack.pop();
    if (!next) return;
    undoStack.push({ closed, nodes: cloneNodes(nodes) });
    nodes = next.nodes;
    closed = next.closed;
    selectedIdx = Math.min(selectedIdx, nodes.length - 1);
    render();
  };

  const deleteSelected = () => {
    if (selectedIdx < 0 || selectedIdx >= nodes.length) return;
    pushUndo();
    nodes.splice(selectedIdx, 1);
    selectedIdx = Math.min(selectedIdx, nodes.length - 1);
    if (nodes.length < 3) closed = false;
    render();
  };

  penBtn.onclick = () => { tool = "pen"; render(); };
  selBtn.onclick = () => { tool = "select"; render(); };
  closeToggle.onclick = () => {
    if (nodes.length < 3) return;
    pushUndo();
    closed = !closed;
    render();
  };
  snapToggle.onclick = () => { snapEnabled = !snapEnabled; render(); };
  flipHBtn.onclick = () => {
    if (nodes.length === 0) return;
    pushUndo();
    nodes = nodes.map((n) => ({ ...n, x: -n.x, inX: -n.inX, outX: -n.outX }));
    render();
  };
  flipVBtn.onclick = () => {
    if (nodes.length === 0) return;
    pushUndo();
    nodes = nodes.map((n) => ({ ...n, y: -n.y, inY: -n.inY, outY: -n.outY }));
    render();
  };
  centerBtn.onclick = () => {
    if (nodes.length === 0) return;
    pushUndo();
    const { viewBox } = computePathBounds([nodes], 0);
    const cx = viewBox[0] + viewBox[2] * 0.5;
    const cy = viewBox[1] + viewBox[3] * 0.5;
    nodes = nodes.map((n) => ({
      ...n,
      x: r1(n.x - cx), y: r1(n.y - cy),
      inX: r1(n.inX - cx), inY: r1(n.inY - cy),
      outX: r1(n.outX - cx), outY: r1(n.outY - cy),
    }));
    render();
  };
  reverseBtn.onclick = () => {
    if (nodes.length < 2) return;
    pushUndo();
    nodes = nodes.reverse().map((n) => ({
      ...n,
      inX: n.outX, inY: n.outY,
      outX: n.inX, outY: n.inY,
    }));
    render();
  };
  smoothBtn.onclick = () => {
    const n = nodes[selectedIdx];
    if (!n) return;
    pushUndo();
    n.smooth = !n.smooth;
    if (!n.smooth) {
      n.inX = n.x; n.inY = n.y; n.outX = n.x; n.outY = n.y;
    } else {
      n.radius = 0;
      n.inX = n.x - 40; n.inY = n.y; n.outX = n.x + 40; n.outY = n.y;
    }
    render();
  };
  radInput.oninput = () => {
    const n = nodes[selectedIdx];
    if (!n || n.smooth) return;
    n.radius = Number(radInput.value);
    render();
  };
  delPtBtn.onclick = deleteSelected;
  undoBtn.onclick = doUndo;
  redoBtn.onclick = doRedo;
  clearBtn.onclick = () => {
    if (nodes.length === 0) return;
    pushUndo();
    nodes = [];
    closed = false;
    selectedIdx = -1;
    render();
  };
  fillCheck.onchange = () => { useFill = fillCheck.checked; render(); };
  fillInput.oninput = () => { fillColor = fillInput.value; render(); };
  strokeInput.oninput = () => { strokeColor = strokeInput.value; render(); };
  lwInput.oninput = () => {
    strokeWidth = Number(lwInput.value);
    lwLbl.textContent = `Width: ${strokeWidth}`;
    render();
  };

  const close = () => {
    window.removeEventListener("keydown", onKey);
    overlay.remove();
    options.onClose?.();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { close(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) doRedo();
      else doUndo();
      return;
    }
    if (e.key.toLowerCase() === "p") { tool = "pen"; render(); }
    if (e.key.toLowerCase() === "v") { tool = "select"; render(); }
    if (e.key === "Backspace" || e.key === "Delete") deleteSelected();
  };
  window.addEventListener("keydown", onKey);

  closeBtn.onclick = close;
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) close();
  });

  addBtn.onclick = () => {
    if (nodes.length < 2) return;
    options.onAddToScene(buildResult());
    close();
  };
  copyCodeBtn.onclick = () => {
    const code = buildResult().code;
    navigator.clipboard?.writeText(code).catch(() => {});
    copyCodeBtn.textContent = "Copied!";
    setTimeout(() => { copyCodeBtn.textContent = "Copy Code"; }, 1100);
  };

  render();
  return { close };
}
