import { GLContext } from "../../../core/GLContext";
import { Camera } from "../../../renderer/Camera";
import { makeCardSection } from "../dom";

export interface CameraTabContext {
  drawerTitle: HTMLElement;
  drawerSub: HTMLElement;
  drawerBody: HTMLElement;
  camera: Camera;
  ctx: GLContext;
  addValueUpdater: (fn: () => void) => void;
  snapshotCamIfNeeded: () => void;
  resetOrbitCam: () => void;
  syncBezierHandles: () => void;
  renderCurrent: () => void;
}

export function renderCameraTab({
  drawerTitle,
  drawerSub,
  drawerBody,
  camera,
  ctx,
  addValueUpdater,
  snapshotCamIfNeeded,
  resetOrbitCam,
  syncBezierHandles,
  renderCurrent,
}: CameraTabContext): void {
  drawerTitle.textContent = "Camera";
  drawerSub.textContent =
    camera.projection === "perspective"
      ? `${camera.fov().toFixed(0)}° FOV`
      : `${camera.zoom().toFixed(2)}× Ortho`;

  const makeSection = makeCardSection;

  const makeAxisCell = (
    axis: "X" | "Y" | "Z",
    accent: string,
    get: () => number,
    set: (v: number) => void,
    step = 1,
    decimals = 1,
  ) => {
    const wrap = document.createElement("div");
    wrap.style.cssText =
      "display:flex;align-items:center;gap:4px;padding:4px 6px;border-radius:7px;background:rgba(2,6,23,0.65);border:1px solid rgba(148,163,184,0.12);min-width:0;";
    const badge = document.createElement("span");
    badge.textContent = axis;
    badge.style.cssText = `font-size:10px;font-weight:800;font-family:'JetBrains Mono',monospace;color:${accent};flex-shrink:0;`;
    const inp = document.createElement("input");
    inp.type = "number";
    inp.step = String(step);
    inp.style.cssText =
      "width:100%;min-width:0;background:transparent;border:0;outline:0;color:#f1f5f9;text-align:right;font-family:'JetBrains Mono',monospace;font-size:11px;padding:0;";
    inp.value = get().toFixed(decimals);
    inp.oninput = () => {
      const val = Number(inp.value);
      if (Number.isFinite(val)) {
        snapshotCamIfNeeded();
        set(val);
        renderCurrent();
        syncBezierHandles();
      }
    };
    addValueUpdater(() => {
      if (document.activeElement !== inp) inp.value = get().toFixed(decimals);
    });
    wrap.append(badge, inp);
    return wrap;
  };

  const makeVecGrid = (
    getX: () => number,
    setX: (v: number) => void,
    getY: () => number,
    setY: (v: number) => void,
    getZ: () => number,
    setZ: (v: number) => void,
    step = 5,
  ) => {
    const g = document.createElement("div");
    g.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;";
    g.append(
      makeAxisCell("X", "#f87171", getX, setX, step, 0),
      makeAxisCell("Y", "#4ade80", getY, setY, step, 0),
      makeAxisCell("Z", "#38bdf8", getZ, setZ, step, 0),
    );
    return g;
  };

  // 1. Segmented Projection Switcher
  const projCard = makeSection("Projection");
  const seg = document.createElement("div");
  seg.style.cssText =
    "display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:3px;border-radius:8px;background:rgba(2,6,23,0.7);border:1px solid rgba(148,163,184,0.12);";
  const segBtns: Record<"perspective" | "orthographic", HTMLButtonElement> = {} as Record<
    "perspective" | "orthographic",
    HTMLButtonElement
  >;
  const syncSeg = () => {
    for (const mode of ["perspective", "orthographic"] as const) {
      const active = camera.projection === mode;
      segBtns[mode].style.cssText = active
        ? "padding:6px 8px;border-radius:6px;border:0;background:rgba(56,189,248,0.2);color:#38bdf8;font-size:11px;font-weight:700;cursor:pointer;"
        : "padding:6px 8px;border-radius:6px;border:0;background:transparent;color:#94a3b8;font-size:11px;font-weight:600;cursor:pointer;";
    }
    drawerSub.textContent =
      camera.projection === "perspective"
        ? `${camera.fov().toFixed(0)}° FOV`
        : `${camera.zoom().toFixed(2)}× Ortho`;
  };
  for (const mode of ["perspective", "orthographic"] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = mode === "perspective" ? "Perspective" : "Ortho";
    b.onclick = () => {
      camera.projection = mode;
      syncSeg();
      renderCurrent();
      syncBezierHandles();
    };
    segBtns[mode] = b;
    seg.appendChild(b);
  }
  syncSeg();
  projCard.appendChild(seg);

  // 2. Transform (Position & Rotation X/Y/Z grids)
  const xformCard = makeSection("Transform");
  const posLbl = document.createElement("div");
  posLbl.textContent = "Position";
  posLbl.style.cssText = "font-size:10.5px;color:#cbd5e1;margin-bottom:4px;font-weight:600;";
  const rotLbl = document.createElement("div");
  rotLbl.textContent = "Rotation (°)";
  rotLbl.style.cssText = "font-size:10.5px;color:#cbd5e1;margin:9px 0 4px;font-weight:600;";
  xformCard.append(
    posLbl,
    makeVecGrid(
      () => camera.position.x(),
      (v) => camera.position.x(v),
      () => camera.position.y(),
      (v) => camera.position.y(v),
      () => camera.position.z(),
      (v) => camera.position.z(v),
      10,
    ),
    rotLbl,
    makeVecGrid(
      () => camera.rotation.x(),
      (v) => camera.rotation.x(v),
      () => camera.rotation.y(),
      (v) => camera.rotation.y(v),
      () => camera.rotation.z(),
      (v) => camera.rotation.z(v),
      1,
    ),
  );

  // 3. Lens (FOV slider + compact 3-column Zoom/Near/Far)
  const lensCard = makeSection("Lens & Clipping");
  const fovRow = document.createElement("div");
  fovRow.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;";
  const fovLbl = document.createElement("span");
  fovLbl.textContent = "Field of View";
  fovLbl.style.cssText = "font-size:10.5px;color:#cbd5e1;font-weight:600;";
  const fovVal = document.createElement("span");
  fovVal.style.cssText =
    "font-size:11px;font-family:'JetBrains Mono',monospace;color:#38bdf8;font-weight:700;";
  fovVal.textContent = `${camera.fov().toFixed(0)}°`;
  fovRow.append(fovLbl, fovVal);

  const fovSlider = document.createElement("input");
  fovSlider.type = "range";
  fovSlider.min = "15";
  fovSlider.max = "120";
  fovSlider.step = "1";
  fovSlider.value = String(camera.fov());
  fovSlider.style.cssText =
    "width:100%;accent-color:#38bdf8;margin-bottom:10px;cursor:pointer;";
  fovSlider.oninput = () => {
    snapshotCamIfNeeded();
    camera.fov(Number(fovSlider.value));
    fovVal.textContent = `${camera.fov().toFixed(0)}°`;
    drawerSub.textContent = `${camera.fov().toFixed(0)}° FOV`;
    renderCurrent();
    syncBezierHandles();
  };
  addValueUpdater(() => {
    fovSlider.value = String(camera.fov());
    fovVal.textContent = `${camera.fov().toFixed(0)}°`;
  });

  const clipGrid = document.createElement("div");
  clipGrid.style.cssText = "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;";
  const makeMini = (
    lbl: string,
    get: () => number,
    set: (v: number) => void,
    step: number,
    dec: number,
  ) => {
    const box = document.createElement("div");
    box.style.cssText =
      "padding:4px 6px;border-radius:7px;background:rgba(2,6,23,0.65);border:1px solid rgba(148,163,184,0.12);";
    const l = document.createElement("div");
    l.textContent = lbl;
    l.style.cssText =
      "font-size:9.5px;color:#64748b;margin-bottom:2px;font-weight:600;text-transform:uppercase;";
    const inp = document.createElement("input");
    inp.type = "number";
    inp.step = String(step);
    inp.style.cssText =
      "width:100%;background:transparent;border:0;outline:0;color:#e2e8f0;font-family:'JetBrains Mono',monospace;font-size:11px;padding:0;";
    inp.value = get().toFixed(dec);
    inp.oninput = () => {
      const val = Number(inp.value);
      if (Number.isFinite(val)) {
        set(val);
        renderCurrent();
      }
    };
    addValueUpdater(() => {
      if (document.activeElement !== inp) inp.value = get().toFixed(dec);
    });
    box.append(l, inp);
    return box;
  };
  clipGrid.append(
    makeMini(
      "Zoom",
      () => camera.zoom(),
      (v) => {
        camera.zoom(Math.max(0.05, v));
      },
      0.05,
      2,
    ),
    makeMini(
      "Near",
      () => camera.near(),
      (v) => {
        camera.near(Math.max(0.01, v));
      },
      0.5,
      1,
    ),
    makeMini(
      "Far",
      () => camera.far(),
      (v) => {
        camera.far(Math.max(10, v));
      },
      100,
      0,
    ),
  );
  lensCard.append(fovRow, fovSlider, clipGrid);

  // 4. Compact LookAt Target Row
  const tgtCard = makeSection("LookAt Target");
  const tgtRow = document.createElement("div");
  tgtRow.style.cssText =
    "display:flex;align-items:center;justify-content:space-between;gap:8px;";
  const tgtReadout = document.createElement("span");
  tgtReadout.style.cssText =
    "font-family:'JetBrains Mono',monospace;font-size:11px;color:#7dd3fc;";
  const syncTgt = () => {
    tgtReadout.textContent = camera.target
      ? `(${camera.target.x().toFixed(0)}, ${camera.target.y().toFixed(0)}, ${camera.target.z().toFixed(0)})`
      : "Free rotation";
  };
  syncTgt();
  addValueUpdater(syncTgt);
  const clearTgtBtn = document.createElement("button");
  clearTgtBtn.className = "mc-btn";
  clearTgtBtn.textContent = "Clear";
  clearTgtBtn.style.cssText = "padding:3px 8px;font-size:10.5px;";
  clearTgtBtn.onclick = () => {
    camera.target = null;
    syncTgt();
    renderCurrent();
  };
  tgtRow.append(tgtReadout, clearTgtBtn);
  tgtCard.appendChild(tgtRow);

  // 5. Actions (2-col Reset/Fit + full-width Copy Code)
  const actRow = document.createElement("div");
  actRow.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;";
  const resetBtn = document.createElement("button");
  resetBtn.className = "mc-btn";
  resetBtn.style.justifyContent = "center";
  resetBtn.textContent = "Reset View";
  resetBtn.onclick = () => resetOrbitCam();
  const fitBtn = document.createElement("button");
  fitBtn.className = "mc-btn";
  fitBtn.style.justifyContent = "center";
  fitBtn.textContent = "Fit 1:1";
  fitBtn.onclick = () => {
    snapshotCamIfNeeded();
    camera.fitViewportHeight(ctx.height);
    renderCurrent();
    syncBezierHandles();
  };
  actRow.append(resetBtn, fitBtn);

  const copyBtn = document.createElement("button");
  copyBtn.className = "mc-btn";
  copyBtn.style.cssText =
    "width:100%;justify-content:center;padding:8px 10px;border-color:rgba(56,189,248,0.4);background:rgba(56,189,248,0.12);color:#38bdf8;font-weight:700;";
  copyBtn.textContent = "Copy Camera Code";
  copyBtn.onclick = () => {
    const lines = [
      `scene.camera.position.set(${camera.position.x().toFixed(1)}, ${camera.position.y().toFixed(1)}, ${camera.position.z().toFixed(1)});`,
      camera.target
        ? `scene.camera.lookAt(${camera.target.x().toFixed(1)}, ${camera.target.y().toFixed(1)}, ${camera.target.z().toFixed(1)});`
        : `scene.camera.rotation.set(${camera.rotation.x().toFixed(1)}, ${camera.rotation.y().toFixed(1)}, ${camera.rotation.z().toFixed(1)});`,
    ];
    if (camera.fov() !== 45) lines.push(`scene.camera.fov(${camera.fov().toFixed(1)});`);
    void navigator.clipboard?.writeText(lines.join("\n"));
    copyBtn.textContent = "Copied!";
    setTimeout(() => {
      copyBtn.textContent = "Copy Camera Code";
    }, 1200);
  };

  drawerBody.append(projCard, xformCard, lensCard, tgtCard, actRow, copyBtn);
}
