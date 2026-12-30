import { Easing } from "../../../animation/easing";
import { makeCardSection } from "../dom";

export interface CurvesTabContext {
  drawerTitle: HTMLElement;
  drawerSub: HTMLElement;
  drawerBody: HTMLElement;
  getActivePresetName: () => string;
  setActivePresetName: (name: string) => void;
  getBezierP1: () => [number, number];
  setBezierP1: (p: [number, number]) => void;
  getBezierP2: () => [number, number];
  setBezierP2: (p: [number, number]) => void;
  getCurvePreviewMode: () => "position" | "rotation" | "color";
  setCurvePreviewMode: (mode: "position" | "rotation" | "color") => void;
  getCurveAnimRaf: () => number | null;
  setCurveAnimRaf: (id: number | null) => void;
  isActive: () => boolean;
}

const CURVE_PRESETS: Record<string, [number, number, number, number]> = {
  linear: [0, 0, 1, 1],
  easeInSine: [0.12, 0, 0.39, 0],
  easeOutSine: [0.61, 1, 0.88, 1],
  easeInOutSine: [0.37, 0, 0.63, 1],
  easeInQuad: [0.11, 0, 0.5, 0],
  easeOutQuad: [0.5, 1, 0.89, 1],
  easeInOutQuad: [0.45, 0, 0.55, 1],
  easeInCubic: [0.32, 0, 0.67, 0],
  easeOutCubic: [0.33, 1, 0.68, 1],
  easeInOutCubic: [0.65, 0, 0.35, 1],
  easeInQuart: [0.5, 0, 0.75, 0],
  easeOutQuart: [0.25, 1, 0.5, 1],
  easeInOutQuart: [0.76, 0, 0.24, 1],
  easeInExpo: [0.7, 0, 0.84, 0],
  easeOutExpo: [0.16, 1, 0.3, 1],
  easeInOutExpo: [0.87, 0, 0.13, 1],
  easeInBack: [0.36, 0, 0.66, -0.56],
  easeOutBack: [0.34, 1.56, 0.64, 1],
  easeInOutBack: [0.68, -0.6, 0.32, 1.6],
};

/** Evaluates a CSS/motion cubic-bezier(x1, y1, x2, y2) accurately at normalized time `x`. */
function evalCubicBezier(x: number, x1: number, y1: number, x2: number, y2: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  // Newton-Raphson with bisection fallback
  let t = x;
  for (let i = 0; i < 6; i++) {
    const u = 1 - t;
    const bx = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t - x;
    const dx = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(bx) < 1e-5) break;
    if (Math.abs(dx) < 1e-5) break;
    t = Math.max(0, Math.min(1, t - bx / dx));
  }
  const u = 1 - t;
  return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t;
}

export function renderCurvesTab(ctx: CurvesTabContext): void {
  const { drawerTitle, drawerSub, drawerBody } = ctx;
  drawerTitle.textContent = "Easing Curves";
  drawerSub.textContent = ctx.getActivePresetName();

  let previewDurationMs = 1400;
  let localMode: "position" | "rotation" | "scale" | "color" = ctx.getCurvePreviewMode();

  // --- Preset & Utility Bar ---
  const presetCard = makeCardSection("Preset & Actions");
  const presetSel = document.createElement("select");
  presetSel.className = "mc-select";
  presetSel.style.width = "100%";
  const customOpt = document.createElement("option");
  customOpt.value = "custom";
  customOpt.textContent = "custom";
  presetSel.appendChild(customOpt);
  for (const name of Object.keys(CURVE_PRESETS)) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    presetSel.appendChild(opt);
  }
  presetSel.value = ctx.getActivePresetName() in CURVE_PRESETS ? ctx.getActivePresetName() : "custom";

  const toolRow = document.createElement("div");
  toolRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;margin-top:8px;";
  const makeMiniBtn = (label: string, tip: string, onClick: () => void) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mc-btn";
    btn.textContent = label;
    btn.title = tip;
    btn.style.cssText = "justify-content:center;padding:5px 4px;font-size:10px;font-weight:700;";
    btn.onclick = onClick;
    return btn;
  };
  presetCard.append(presetSel, toolRow);

  // --- Interactive SVG Curve Editor ---
  const graphCard = makeCardSection("Bezier Editor");
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("viewBox", "0 0 240 260");
  svg.classList.add("mc-curve-svg");
  svg.style.width = "100%";
  svg.style.display = "block";
  svg.style.overflow = "visible";
  svg.style.userSelect = "none";

  const padX = 28;
  const padY = 28;
  const w = 240 - padX * 2;
  const h = 260 - padY * 2;
  let viewMinY = -0.2;
  let viewMaxY = 1.2;

  const updateViewRange = () => {
    const p1 = ctx.getBezierP1();
    const p2 = ctx.getBezierP2();
    const lo = Math.min(0, p1[1], p2[1]);
    const hi = Math.max(1, p1[1], p2[1]);
    const pad = Math.max(0.2, (hi - lo) * 0.12);
    viewMinY = lo - pad;
    viewMaxY = hi + pad;
  };
  updateViewRange();

  const toSvg = (x: number, y: number): [number, number] => [
    padX + x * w,
    padY + ((viewMaxY - y) / Math.max(0.001, viewMaxY - viewMinY)) * h,
  ];
  const fromSvg = (sx: number, sy: number, snap: boolean): [number, number] => {
    let bx = Math.max(0, Math.min(1, (sx - padX) / w));
    let by = viewMaxY - ((sy - padY) / h) * (viewMaxY - viewMinY);
    if (snap) {
      bx = Math.round(bx * 20) / 20;
      by = Math.round(by * 20) / 20;
    }
    return [bx, by];
  };

  // Dynamic grid group (redrawn whenever view range auto-zooms)
  const gridGroup = document.createElementNS(svgNS, "g");
  svg.appendChild(gridGroup);
  const redrawGrid = () => {
    while (gridGroup.firstChild) gridGroup.removeChild(gridGroup.firstChild);
    for (let i = 0; i <= 4; i++) {
      const t = i / 4;
      const [gx] = toSvg(t, 0);
      const [, gyTop] = toSvg(0, 1);
      const [, gyBot] = toSvg(0, 0);
      const vLine = document.createElementNS(svgNS, "line");
      vLine.setAttribute("x1", String(gx));
      vLine.setAttribute("y1", String(gyTop));
      vLine.setAttribute("x2", String(gx));
      vLine.setAttribute("y2", String(gyBot));
      vLine.setAttribute("stroke", i === 0 || i === 4 ? "rgba(148,163,184,0.4)" : "rgba(148,163,184,0.14)");
      gridGroup.appendChild(vLine);

      const [, gy] = toSvg(0, t);
      const hLine = document.createElementNS(svgNS, "line");
      hLine.setAttribute("x1", String(padX));
      hLine.setAttribute("y1", String(gy));
      hLine.setAttribute("x2", String(padX + w));
      hLine.setAttribute("y2", String(gy));
      hLine.setAttribute("stroke", i === 0 || i === 4 ? "rgba(148,163,184,0.4)" : "rgba(148,163,184,0.14)");
      gridGroup.appendChild(hLine);
    }
  };

  // Linear diagonal reference
  const diag = document.createElementNS(svgNS, "line");
  const [d0x, d0y] = toSvg(0, 0);
  const [d1x, d1y] = toSvg(1, 1);
  diag.setAttribute("x1", String(d0x));
  diag.setAttribute("y1", String(d0y));
  diag.setAttribute("x2", String(d1x));
  diag.setAttribute("y2", String(d1y));
  diag.setAttribute("stroke", "rgba(148,163,184,0.22)");
  diag.setAttribute("stroke-dasharray", "3 4");

  const line1 = document.createElementNS(svgNS, "line");
  line1.setAttribute("stroke", "rgba(248,113,113,0.65)");
  line1.setAttribute("stroke-width", "1.5");
  line1.setAttribute("stroke-dasharray", "3 3");

  const line2 = document.createElementNS(svgNS, "line");
  line2.setAttribute("stroke", "rgba(74,222,128,0.65)");
  line2.setAttribute("stroke-width", "1.5");
  line2.setAttribute("stroke-dasharray", "3 3");

  const path = document.createElementNS(svgNS, "path");
  path.setAttribute("fill", "none");
  path.setAttribute("stroke", "#38bdf8");
  path.setAttribute("stroke-width", "2.75");
  path.setAttribute("stroke-linecap", "round");

  const trackerDot = document.createElementNS(svgNS, "circle");
  trackerDot.setAttribute("r", "4.5");
  trackerDot.setAttribute("fill", "#f8fafc");
  trackerDot.setAttribute("stroke", "#38bdf8");
  trackerDot.setAttribute("stroke-width", "2");

  const h1 = document.createElementNS(svgNS, "circle");
  h1.setAttribute("r", "6.5");
  h1.setAttribute("fill", "#f87171");
  h1.setAttribute("stroke", "#0f172a");
  h1.setAttribute("stroke-width", "2");
  h1.style.cursor = "grab";

  const h2 = document.createElementNS(svgNS, "circle");
  h2.setAttribute("r", "6.5");
  h2.setAttribute("fill", "#4ade80");
  h2.setAttribute("stroke", "#0f172a");
  h2.setAttribute("stroke-width", "2");
  h2.style.cursor = "grab";

  svg.append(diag, line1, line2, path, trackerDot, h1, h2);
  graphCard.title = "Drag red/green handles · Hold Shift/Ctrl to snap to 0.05 · Dbl-click to reset";

  // Editable coordinate inputs (x1, y1, x2, y2)
  const coordGrid = document.createElement("div");
  coordGrid.style.cssText = "display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-top:8px;";
  const makeCoord = (label: string, color: string, getVal: () => number, setVal: (v: number) => void, min: number, max: number) => {
    const wrap = document.createElement("label");
    wrap.style.cssText = "display:flex;flex-direction:column;gap:2px;font-size:9px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;";
    wrap.style.color = color;
    wrap.textContent = label;
    const inp = document.createElement("input");
    inp.type = "text";
    inp.inputMode = "decimal";
    inp.value = getVal().toFixed(2);
    inp.style.cssText =
      "width:100%;box-sizing:border-box;background:rgba(2,6,23,0.65);border:1px solid rgba(148,163,184,0.22);border-radius:5px;color:#e2e8f0;font-family:'JetBrains Mono',ui-monospace,monospace;font-size:11px;padding:3px 5px;text-align:center;outline:none;";
    inp.onchange = () => {
      const n = Number(inp.value);
      if (Number.isFinite(n)) {
        setVal(Math.max(min, Math.min(max, n)));
        ctx.setActivePresetName("custom");
        presetSel.value = "custom";
        drawerSub.textContent = "custom";
        updateCurveSVG();
      } else {
        inp.value = getVal().toFixed(2);
      }
    };
    wrap.appendChild(inp);
    return { wrap, inp };
  };

  const cX1 = makeCoord("x1", "#f87171", () => ctx.getBezierP1()[0], (v) => ctx.setBezierP1([v, ctx.getBezierP1()[1]]), 0, 1);
  const cY1 = makeCoord("y1", "#f87171", () => ctx.getBezierP1()[1], (v) => ctx.setBezierP1([ctx.getBezierP1()[0], v]), -10, 10);
  const cX2 = makeCoord("x2", "#4ade80", () => ctx.getBezierP2()[0], (v) => ctx.setBezierP2([v, ctx.getBezierP2()[1]]), 0, 1);
  const cY2 = makeCoord("y2", "#4ade80", () => ctx.getBezierP2()[1], (v) => ctx.setBezierP2([ctx.getBezierP2()[0], v]), -10, 10);
  coordGrid.append(cX1.wrap, cY1.wrap, cX2.wrap, cY2.wrap);

  const hint = document.createElement("div");
  hint.className = "mc-muted";
  hint.style.cssText = "font-size:10px;margin-top:6px;opacity:0.75;";
  hint.textContent = "Hold Shift/Ctrl while dragging to snap · Dbl-click graph to reset.";

  graphCard.append(svg, coordGrid, hint);

  // --- Code Export Card ---
  const codeCard = makeCardSection("Code Export");
  const codeBox = document.createElement("pre");
  codeBox.className = "mc-code-box";
  codeBox.style.margin = "0 0 8px 0";

  const copyRow = document.createElement("div");
  copyRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;";
  const makeCopyBtn = (label: string, getText: () => string) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mc-btn";
    btn.textContent = label;
    btn.style.cssText = "justify-content:center;padding:5px 4px;font-size:10px;font-weight:700;";
    btn.onclick = () => {
      navigator.clipboard?.writeText(getText()).catch(() => {});
      const prev = btn.textContent;
      btn.textContent = "Copied!";
      setTimeout(() => {
        btn.textContent = prev;
      }, 1000);
    };
    return btn;
  };
  const getNums = () => {
    const p1 = ctx.getBezierP1();
    const p2 = ctx.getBezierP2();
    return `${p1[0].toFixed(2)}, ${p1[1].toFixed(2)}, ${p2[0].toFixed(2)}, ${p2[1].toFixed(2)}`;
  };
  copyRow.append(
    makeCopyBtn("Copy Ease", () => codeBox.textContent ?? ""),
    makeCopyBtn("Copy Lib Fn", () => {
      const name = ctx.getActivePresetName();
      if (name in Easing && name !== "custom") {
        return `import { Easing } from "beast-canvas";\n\nconst ease = Easing.${name};\n// yield* shape.position.x(400, 0.8, ease);`;
      }
      return `import { cubicBezier } from "beast-canvas";\n\nconst customEase = cubicBezier(${getNums()});\n// yield* shape.position.x(400, 0.8, customEase);`;
    }),
    makeCopyBtn("Copy CSS", () => `cubic-bezier(${getNums()})`),
  );
  codeCard.append(codeBox, copyRow);

  const updateCurveSVG = (reframe = true) => {
    if (reframe) {
      updateViewRange();
      redrawGrid();
    }
    const [nd0x, nd0y] = toSvg(0, 0);
    const [nd1x, nd1y] = toSvg(1, 1);
    diag.setAttribute("x1", String(nd0x));
    diag.setAttribute("y1", String(nd0y));
    diag.setAttribute("x2", String(nd1x));
    diag.setAttribute("y2", String(nd1y));
    const p1 = ctx.getBezierP1();
    const p2 = ctx.getBezierP2();
    const [s0x, s0y] = toSvg(0, 0);
    const [s1x, s1y] = toSvg(p1[0], p1[1]);
    const [s2x, s2y] = toSvg(p2[0], p2[1]);
    const [s3x, s3y] = toSvg(1, 1);
    line1.setAttribute("x1", String(s0x));
    line1.setAttribute("y1", String(s0y));
    line1.setAttribute("x2", String(s1x));
    line1.setAttribute("y2", String(s1y));
    line2.setAttribute("x1", String(s3x));
    line2.setAttribute("y1", String(s3y));
    line2.setAttribute("x2", String(s2x));
    line2.setAttribute("y2", String(s2y));
    path.setAttribute("d", `M ${s0x} ${s0y} C ${s1x} ${s1y}, ${s2x} ${s2y}, ${s3x} ${s3y}`);
    h1.setAttribute("cx", String(s1x));
    h1.setAttribute("cy", String(s1y));
    h2.setAttribute("cx", String(s2x));
    h2.setAttribute("cy", String(s2y));

    if (document.activeElement !== cX1.inp) cX1.inp.value = p1[0].toFixed(2);
    if (document.activeElement !== cY1.inp) cY1.inp.value = p1[1].toFixed(2);
    if (document.activeElement !== cX2.inp) cX2.inp.value = p2[0].toFixed(2);
    if (document.activeElement !== cY2.inp) cY2.inp.value = p2[1].toFixed(2);

    const name = ctx.getActivePresetName();
    codeBox.textContent = name in Easing && name !== "custom" ? `Easing.${name}` : `cubicBezier(${getNums()})`;
  };

  toolRow.append(
    makeMiniBtn("Invert", "Reverse curve direction (flip in/out)", () => {
      const p1 = ctx.getBezierP1();
      const p2 = ctx.getBezierP2();
      ctx.setBezierP1([1 - p2[0], 1 - p2[1]]);
      ctx.setBezierP2([1 - p1[0], 1 - p1[1]]);
      ctx.setActivePresetName("custom");
      presetSel.value = "custom";
      drawerSub.textContent = "custom";
      updateCurveSVG();
    }),
    makeMiniBtn("Mirror Y", "Flip overshoot across diagonal", () => {
      const p1 = ctx.getBezierP1();
      const p2 = ctx.getBezierP2();
      ctx.setBezierP1([p1[1] < 0 || p1[1] > 1 ? p1[0] : p1[1], p1[0]]);
      ctx.setBezierP2([p2[1] < 0 || p2[1] > 1 ? p2[0] : p2[1], p2[0]]);
      ctx.setActivePresetName("custom");
      presetSel.value = "custom";
      drawerSub.textContent = "custom";
      updateCurveSVG();
    }),
    makeMiniBtn("Reset", "Reset to easeInOutCubic", () => {
      const p = CURVE_PRESETS.easeInOutCubic;
      ctx.setActivePresetName("easeInOutCubic");
      ctx.setBezierP1([p[0], p[1]]);
      ctx.setBezierP2([p[2], p[3]]);
      presetSel.value = "easeInOutCubic";
      drawerSub.textContent = "easeInOutCubic";
      updateCurveSVG();
    }),
  );

  svg.addEventListener("dblclick", () => {
    const p = CURVE_PRESETS.easeInOutCubic;
    ctx.setActivePresetName("easeInOutCubic");
    ctx.setBezierP1([p[0], p[1]]);
    ctx.setBezierP2([p[2], p[3]]);
    presetSel.value = "easeInOutCubic";
    drawerSub.textContent = "easeInOutCubic";
    updateCurveSVG();
  });

  const attachHandleDrag = (el: SVGCircleElement, idx: 0 | 1) => {
    el.onpointerdown = (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      const onMove = (ev: PointerEvent) => {
        const rect = svg.getBoundingClientRect();
        const sx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 240;
        const sy = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 260;
        const [bx, by] = fromSvg(sx, sy, ev.shiftKey || ev.ctrlKey || ev.metaKey);
        if (idx === 0) ctx.setBezierP1([bx, by]);
        else ctx.setBezierP2([bx, by]);
        ctx.setActivePresetName("custom");
        presetSel.value = "custom";
        drawerSub.textContent = "custom";
        updateCurveSVG(false);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        updateCurveSVG(true);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };
  };
  attachHandleDrag(h1, 0);
  attachHandleDrag(h2, 1);

  presetSel.onchange = () => {
    const next = presetSel.value;
    if (next === "custom") return;
    ctx.setActivePresetName(next);
    const p = CURVE_PRESETS[next];
    if (p) {
      ctx.setBezierP1([p[0], p[1]]);
      ctx.setBezierP2([p[2], p[3]]);
    }
    drawerSub.textContent = next;
    updateCurveSVG();
  };

  // --- Live Motion Preview Card ---
  const previewCard = makeCardSection("Live Motion Preview");
  const modeBar = document.createElement("div");
  modeBar.style.cssText =
    "display:grid;grid-template-columns:repeat(4,1fr);gap:3px;padding:3px;border-radius:8px;background:rgba(2,6,23,0.6);border:1px solid rgba(148,163,184,0.14);margin-bottom:8px;";
  const modeBtns: { mode: "position" | "rotation" | "scale" | "color"; el: HTMLButtonElement }[] = [];
  const syncModeBtns = () => {
    for (const item of modeBtns) {
      const active = item.mode === localMode;
      item.el.style.cssText = `padding:4px 2px;border-radius:6px;border:none;font-size:10px;font-weight:700;cursor:pointer;${
        active
          ? "background:rgba(56,189,248,0.22);color:#e0f2fe;box-shadow:inset 0 0 0 1px rgba(56,189,248,0.45);"
          : "background:transparent;color:#94a3b8;"
      }`;
    }
  };
  for (const [m, label] of [
    ["position", "Pos"],
    ["rotation", "Rot"],
    ["scale", "Scale"],
    ["color", "Color"],
  ] as const) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.onclick = () => {
      localMode = m;
      if (m !== "scale") ctx.setCurvePreviewMode(m);
      syncModeBtns();
    };
    modeBtns.push({ mode: m, el: btn });
    modeBar.appendChild(btn);
  }
  syncModeBtns();

  const durRow = document.createElement("div");
  durRow.className = "mc-row";
  durRow.style.marginBottom = "8px";
  const durLbl = document.createElement("span");
  durLbl.className = "mc-label";
  durLbl.textContent = "Duration";
  const durWrap = document.createElement("div");
  durWrap.style.cssText = "display:grid;grid-template-columns:1fr 38px;gap:6px;align-items:center;";
  const durSlider = document.createElement("input");
  durSlider.type = "range";
  durSlider.min = "0.4";
  durSlider.max = "3";
  durSlider.step = "0.1";
  durSlider.value = "1.4";
  const durVal = document.createElement("span");
  durVal.className = "mc-muted";
  durVal.style.cssText = "font-family:'JetBrains Mono',ui-monospace,monospace;text-align:right;font-size:11px;";
  durVal.textContent = "1.4s";
  durSlider.oninput = () => {
    const sec = Number(durSlider.value);
    previewDurationMs = sec * 1000;
    durVal.textContent = `${sec.toFixed(1)}s`;
  };
  durWrap.append(durSlider, durVal);
  durRow.append(durLbl, durWrap);

  const previewStage = document.createElement("div");
  previewStage.className = "mc-curve-preview-stage";
  previewStage.style.position = "relative";

  // Linear ghost reference dot (so easing acceleration is immediately visible)
  const ghostDot = document.createElement("div");
  ghostDot.className = "mc-curve-dot";
  ghostDot.style.cssText =
    "position:absolute;opacity:0.25;background:#94a3b8;pointer-events:none;transform:translateX(0px);";

  const previewDot = document.createElement("div");
  previewDot.className = "mc-curve-dot";
  previewDot.style.position = "relative";
  previewStage.append(ghostDot, previewDot);

  previewCard.append(modeBar, durRow, previewStage);

  const prevRaf = ctx.getCurveAnimRaf();
  if (prevRaf !== null) cancelAnimationFrame(prevRaf);
  const startMs = performance.now();
  const animateDot = (now: number) => {
    if (!ctx.isActive()) {
      ctx.setCurveAnimRaf(null);
      return;
    }
    const raw = ((now - startMs) / previewDurationMs) % 1;
    const p1 = ctx.getBezierP1();
    const p2 = ctx.getBezierP2();
    const p = evalCubicBezier(raw, p1[0], p1[1], p2[0], p2[1]);

    // Move live tracker dot directly along SVG curve
    const [tx, ty] = toSvg(raw, p);
    trackerDot.setAttribute("cx", String(tx));
    trackerDot.setAttribute("cy", String(ty));

    if (localMode === "position") {
      const maxShift = Math.max(40, previewStage.clientWidth - 48);
      ghostDot.style.display = "block";
      ghostDot.style.transform = `translateX(${raw * maxShift}px)`;
      previewDot.style.transform = `translateX(${p * maxShift}px)`;
      previewDot.style.backgroundColor = "#38bdf8";
      previewDot.style.borderRadius = "999px";
    } else if (localMode === "rotation") {
      ghostDot.style.display = "none";
      previewDot.style.transform = `translateX(84px) rotate(${p * 360}deg)`;
      previewDot.style.backgroundColor = "#a78bfa";
      previewDot.style.borderRadius = "4px";
    } else if (localMode === "scale") {
      ghostDot.style.display = "none";
      const s = 0.4 + Math.max(0, p) * 1.1;
      previewDot.style.transform = `translateX(84px) scale(${s})`;
      previewDot.style.backgroundColor = "#34d399";
      previewDot.style.borderRadius = "999px";
    } else {
      ghostDot.style.display = "none";
      const cp = Math.max(0, Math.min(1, p));
      const r = Math.round(56 + (244 - 56) * cp);
      const g = Math.round(189 + (63 - 189) * cp);
      const b = Math.round(248 + (94 - 248) * cp);
      previewDot.style.transform = "translateX(84px)";
      previewDot.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
      previewDot.style.borderRadius = "999px";
    }
    ctx.setCurveAnimRaf(requestAnimationFrame(animateDot));
  };
  ctx.setCurveAnimRaf(requestAnimationFrame(animateDot));

  updateCurveSVG();
  drawerBody.append(presetCard, graphCard, previewCard, codeCard);
}
