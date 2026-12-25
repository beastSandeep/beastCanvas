export interface PathNode {
  x: number;
  y: number;
  inX: number;
  inY: number;
  outX: number;
  outY: number;
  smooth: boolean;
}

export interface PathBuilderResult {
  d: string;
  viewBox: [number, number, number, number];
  width: number;
  height: number;
  fill: string;
  stroke: string;
  lineWidth: number;
  closed: boolean;
  code: string;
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

/** Converts an array of Bezier `PathNode`s into a clean SVG `d` string. */
export function buildSvgPathD(nodes: PathNode[], closed: boolean): string {
  if (nodes.length === 0) return "";
  const parts: string[] = [`M ${r1(nodes[0].x)} ${r1(nodes[0].y)}`];
  const segCount = closed ? nodes.length : nodes.length - 1;
  for (let i = 0; i < segCount; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % nodes.length];
    const aHasOut = Math.hypot(a.outX - a.x, a.outY - a.y) > 0.25;
    const bHasIn = Math.hypot(b.inX - b.x, b.inY - b.y) > 0.25;
    if (!aHasOut && !bHasIn) {
      parts.push(`L ${r1(b.x)} ${r1(b.y)}`);
    } else {
      parts.push(
        `C ${r1(a.outX)} ${r1(a.outY)}, ${r1(b.inX)} ${r1(b.inY)}, ${r1(b.x)} ${r1(b.y)}`,
      );
    }
  }
  if (closed && nodes.length > 2) parts.push("Z");
  return parts.join(" ");
}

function computePathBounds(nodes: PathNode[], pad = 16): {
  viewBox: [number, number, number, number];
  width: number;
  height: number;
} {
  if (nodes.length === 0) {
    return { viewBox: [-100, -100, 200, 200], width: 200, height: 200 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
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

/**
 * Opens an interactive Adobe Pen Tool–inspired vector **Path Builder** modal inside Studio.
 * Supports smooth & corner anchors, symmetric/broken Bezier handles (`Alt`), live preview,
 * snap-to-grid, undo (`Ctrl+Z`), one-click `SvgPath` insertion, and TypeScript code copy.
 */
export function openPathBuilderModal(options: PathBuilderOptions): { close: () => void } {
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:9999;background:rgba(5,8,16,0.78);backdrop-filter:blur(6px);" +
    "display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif;color:#e2e8f0;";

  const panel = document.createElement("div");
  panel.style.cssText =
    "width:min(1040px,94vw);height:min(700px,90vh);background:#0f131c;border:1px solid #283044;" +
    "border-radius:14px;box-shadow:0 24px 70px rgba(0,0,0,0.65);display:flex;flex-direction:column;overflow:hidden;";

  // Header
  const header = document.createElement("div");
  header.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;padding:12px 16px;" +
    "border-bottom:1px solid #1f2636;background:#131826;";
  const titleWrap = document.createElement("div");
  titleWrap.innerHTML =
    '<div style="font-size:14px;font-weight:700;letter-spacing:-0.01em;">Pen Path Builder</div>' +
    '<div style="font-size:11px;color:#7c8aa5;margin-top:2px;">Click: corner · Click+Drag: smooth curve · Alt: break handle · Click 1st point: close · P/V: tools · Del: remove</div>';
  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.textContent = "×";
  closeBtn.title = "Close (Esc)";
  closeBtn.style.cssText =
    "width:28px;height:28px;border-radius:7px;border:1px solid #2a3348;background:#1a2030;" +
    "color:#cbd5e1;font-size:18px;line-height:1;cursor:pointer;";
  header.append(titleWrap, closeBtn);

  // Body split: toolbar + canvas + right inspector
  const body = document.createElement("div");
  body.style.cssText = "flex:1;min-height:0;display:grid;grid-template-columns:1fr 260px;";

  // Canvas wrap
  const canvasWrap = document.createElement("div");
  canvasWrap.style.cssText =
    "position:relative;background:#0a0d14;overflow:hidden;user-select:none;touch-action:none;";

  const vbSize = { w: 760, h: 560 };
  const svg = elSvg("svg", {
    viewBox: `${-vbSize.w / 2} ${-vbSize.h / 2} ${vbSize.w} ${vbSize.h}`,
    width: "100%",
    height: "100%",
  });
  svg.style.cssText = "display:block;width:100%;height:100%;cursor:crosshair;";

  // Background grid
  const gridLayer = elSvg("g", { opacity: "0.45" });
  const step = 40;
  for (let x = -400; x <= 400; x += step) {
    gridLayer.appendChild(
      elSvg("line", {
        x1: x, y1: -320, x2: x, y2: 320,
        stroke: x === 0 ? "#38bdf8" : "#1e2638",
        "stroke-width": x === 0 ? 1.2 : 1,
      }),
    );
  }
  for (let y = -320; y <= 320; y += step) {
    gridLayer.appendChild(
      elSvg("line", {
        x1: -400, y1: y, x2: 400, y2: y,
        stroke: y === 0 ? "#38bdf8" : "#1e2638",
        "stroke-width": y === 0 ? 1.2 : 1,
      }),
    );
  }

  const shapePath = elSvg("path", { fill: "rgba(56,189,248,0.22)", stroke: "#38bdf8", "stroke-width": 3, "stroke-linejoin": "round", "stroke-linecap": "round" });
  const previewPath = elSvg("path", { fill: "none", stroke: "#38bdf8", "stroke-width": 1.5, "stroke-dasharray": "5 5", opacity: "0.7" });
  const handleLayer = elSvg("g");
  svg.append(gridLayer, shapePath, previewPath, handleLayer);
  canvasWrap.appendChild(svg);

  // Right sidebar inspector
  const side = document.createElement("div");
  side.style.cssText =
    "border-left:1px solid #1f2636;background:#111622;padding:12px;display:flex;flex-direction:column;gap:10px;overflow-y:auto;";

  const makeLabel = (txt: string) => {
    const l = document.createElement("div");
    l.textContent = txt;
    l.style.cssText = "font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748b;margin-top:4px;";
    return l;
  };
  const makeBtn = (txt: string, active = false) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = txt;
    b.style.cssText =
      `padding:6px 10px;border-radius:7px;font-size:12px;font-weight:600;cursor:pointer;border:1px solid ${active ? "#38bdf8" : "#273045"};` +
      `background:${active ? "rgba(56,189,248,0.18)" : "#181e2c"};color:${active ? "#7dd3fc" : "#cbd5e1"};`;
    return b;
  };

  let nodes: PathNode[] = [];
  const undoStack: Array<{ nodes: PathNode[]; closed: boolean }> = [];
  let tool: "pen" | "select" = "pen";
  let closed = false;
  let selectedIdx = -1;
  let snapEnabled = true;
  let useFill = true;
  let fillColor = "#38bdf8";
  let strokeColor = "#e2e8f0";
  let lineWidth = 3;
  let hoverPos: { x: number; y: number } | null = null;
  let drag:
    | null
    | { kind: "new"; idx: number }
    | { kind: "anchor"; idx: number }
    | { kind: "in" | "out"; idx: number } = null;

  const pushUndo = () => {
    undoStack.push({
      closed,
      nodes: nodes.map((n) => ({ ...n })),
    });
    if (undoStack.length > 60) undoStack.shift();
  };

  const snap = (v: number) => (snapEnabled ? Math.round(v / 10) * 10 : Math.round(v * 10) / 10);

  const clientToSvg = (e: PointerEvent): { x: number; y: number } => {
    const rect = svg.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * vbSize.w;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * vbSize.h;
    return { x: snap(x), y: snap(y) };
  };

  const toolRow = document.createElement("div");
  toolRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
  const penBtn = makeBtn("Pen (P)", true);
  const selBtn = makeBtn("Select (V)", false);
  toolRow.append(penBtn, selBtn);

  const optRow = document.createElement("div");
  optRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
  const closeToggle = makeBtn("Open", false);
  const snapToggle = makeBtn("Snap: On", true);
  optRow.append(closeToggle, snapToggle);

  const ptActionRow = document.createElement("div");
  ptActionRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
  const smoothBtn = makeBtn("Toggle Smooth");
  const delPtBtn = makeBtn("Delete Pt");
  ptActionRow.append(smoothBtn, delPtBtn);

  const styleWrap = document.createElement("div");
  styleWrap.style.cssText = "display:flex;flex-direction:column;gap:6px;";

  const fillRow = document.createElement("label");
  fillRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;font-size:12px;gap:8px;";
  const fillLeft = document.createElement("span");
  fillLeft.style.cssText = "display:inline-flex;align-items:center;gap:6px;";
  const fillCheck = document.createElement("input");
  fillCheck.type = "checkbox";
  fillCheck.checked = useFill;
  fillLeft.append(fillCheck, document.createTextNode("Fill"));
  const fillInput = document.createElement("input");
  fillInput.type = "color";
  fillInput.value = fillColor;
  fillInput.style.cssText = "width:36px;height:22px;border:none;background:none;cursor:pointer;";
  fillRow.append(fillLeft, fillInput);

  const strokeRow = document.createElement("label");
  strokeRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;font-size:12px;gap:8px;";
  strokeRow.append(document.createTextNode("Stroke"));
  const strokeInput = document.createElement("input");
  strokeInput.type = "color";
  strokeInput.value = strokeColor;
  strokeInput.style.cssText = "width:36px;height:22px;border:none;background:none;cursor:pointer;";
  strokeRow.appendChild(strokeInput);

  const lwRow = document.createElement("label");
  lwRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;font-size:12px;gap:8px;";
  const lwLbl = document.createElement("span");
  lwLbl.textContent = `Width: ${lineWidth}`;
  const lwInput = document.createElement("input");
  lwInput.type = "range";
  lwInput.min = "0";
  lwInput.max = "20";
  lwInput.step = "0.5";
  lwInput.value = String(lineWidth);
  lwInput.style.width = "110px";
  lwRow.append(lwLbl, lwInput);

  styleWrap.append(fillRow, strokeRow, lwRow);

  const actionRow = document.createElement("div");
  actionRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;";
  const undoBtn = makeBtn("Undo (Ctrl+Z)");
  const clearBtn = makeBtn("Clear");
  actionRow.append(undoBtn, clearBtn);

  const codePreview = document.createElement("pre");
  codePreview.style.cssText =
    "margin:0;padding:8px;border-radius:8px;background:#090c12;border:1px solid #1e2636;" +
    "font-family:'JetBrains Mono',monospace;font-size:10.5px;color:#93c5fd;max-height:92px;overflow:auto;white-space:pre-wrap;word-break:break-all;";

  const addBtn = makeBtn("Add SvgPath to Scene", true);
  addBtn.style.width = "100%";
  const copyCodeBtn = makeBtn("Copy SvgPath Code");
  copyCodeBtn.style.width = "100%";
  const copyDBtn = makeBtn("Copy SVG d String");
  copyDBtn.style.width = "100%";

  side.append(
    makeLabel("Tool"),
    toolRow,
    makeLabel("Path Options"),
    optRow,
    ptActionRow,
    makeLabel("Style"),
    styleWrap,
    makeLabel("History"),
    actionRow,
    makeLabel("SVG Path Data"),
    codePreview,
    addBtn,
    copyCodeBtn,
    copyDBtn,
  );

  body.append(canvasWrap, side);
  panel.append(header, body);
  overlay.appendChild(panel);
  document.body.appendChild(overlay);

  const buildResult = (): PathBuilderResult => {
    const d = buildSvgPathD(nodes, closed);
    const { viewBox, width, height } = computePathBounds(nodes, Math.max(12, lineWidth * 2 + 8));
    const finalFill = useFill ? fillColor : "transparent";
    const code =
      `const path = new SvgPath({\n` +
      `  name: "custom-path",\n` +
      `  d: "${d}",\n` +
      `  viewBox: [${viewBox.join(", ")}],\n` +
      `  width: ${width},\n` +
      `  height: ${height},\n` +
      `  fill: "${finalFill}",\n` +
      `  stroke: "${strokeColor}",\n` +
      `  lineWidth: ${lineWidth},\n` +
      `});\nscene.add(path);`;
    return { d, viewBox, width, height, fill: finalFill, stroke: strokeColor, lineWidth, closed, code };
  };

  const render = () => {
    penBtn.style.borderColor = tool === "pen" ? "#38bdf8" : "#273045";
    penBtn.style.background = tool === "pen" ? "rgba(56,189,248,0.18)" : "#181e2c";
    selBtn.style.borderColor = tool === "select" ? "#38bdf8" : "#273045";
    selBtn.style.background = tool === "select" ? "rgba(56,189,248,0.18)" : "#181e2c";
    svg.style.cursor = tool === "pen" ? "crosshair" : "default";
    closeToggle.textContent = closed ? "Closed" : "Open";
    snapToggle.textContent = snapEnabled ? "Snap: On" : "Snap: Off";

    const d = buildSvgPathD(nodes, closed);
    shapePath.setAttribute("d", d);
    shapePath.setAttribute("fill", useFill && closed ? fillColor : useFill ? `${fillColor}33` : "none");
    shapePath.setAttribute("stroke", strokeColor);
    shapePath.setAttribute("stroke-width", String(lineWidth));

    // Live rubber-band preview when using Pen tool on an open path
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

    // Draw handles and anchors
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
            : { x: n.x - 5, y: n.y - 5, width: 10, height: 10, rx: 1.5 }),
          fill: isFirstCloseTarget ? "#22c55e" : isSel ? "#38bdf8" : "#f8fafc",
          stroke: "#0f172a", "stroke-width": 1.5,
          "data-kind": "anchor", "data-idx": i,
          style: "cursor:move;",
        }),
      );
    });

    codePreview.textContent = d || "// Click on the canvas to place your first anchor point";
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
      const node: PathNode = {
        x: pt.x, y: pt.y,
        inX: pt.x, inY: pt.y,
        outX: pt.x, outY: pt.y,
        smooth: false,
      };
      nodes.push(node);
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
      if (tool === "pen" && !closed && nodes.length > 0) render();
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
    nodes = prev.nodes;
    closed = prev.closed;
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
  smoothBtn.onclick = () => {
    const n = nodes[selectedIdx];
    if (!n) return;
    pushUndo();
    n.smooth = !n.smooth;
    if (!n.smooth) {
      n.inX = n.x; n.inY = n.y; n.outX = n.x; n.outY = n.y;
    } else {
      n.inX = n.x - 40; n.inY = n.y; n.outX = n.x + 40; n.outY = n.y;
    }
    render();
  };
  delPtBtn.onclick = deleteSelected;
  undoBtn.onclick = doUndo;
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
    lineWidth = Number(lwInput.value);
    lwLbl.textContent = `Width: ${lineWidth}`;
    render();
  };

  const close = () => {
    window.removeEventListener("keydown", onKey);
    overlay.remove();
    options.onClose?.();
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") { close(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); doUndo(); return; }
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
  const copyFeedback = (btn: HTMLButtonElement, text: string, orig: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    btn.textContent = "Copied!";
    setTimeout(() => { btn.textContent = orig; }, 1100);
  };
  copyCodeBtn.onclick = () => copyFeedback(copyCodeBtn, buildResult().code, "Copy SvgPath Code");
  copyDBtn.onclick = () => copyFeedback(copyDBtn, buildSvgPathD(nodes, closed), "Copy SVG d String");

  render();
  return { close };
}
