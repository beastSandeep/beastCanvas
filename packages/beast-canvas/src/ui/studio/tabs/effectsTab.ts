import { PostProcess } from "../../../renderer/PostProcess";
import { makeCardSection, makeSliderRow } from "../dom";

export interface EffectsTabContext {
  drawerTitle: HTMLElement;
  drawerSub: HTMLElement;
  drawerBody: HTMLElement;
  effects: PostProcess;
  renderCurrent: () => void;
  renderDrawer: () => void;
  onPersist?: () => void;
  viewportFxEnabled?: boolean;
  renderFxEnabled?: boolean;
  pauseFxEnabled?: boolean;
  onToggleViewportFx?: () => void;
  onToggleRenderFx?: () => void;
  onTogglePauseFx?: () => void;
}

interface FxControlDef {
  label: string;
  get: () => number;
  set: (v: number) => void;
  min: number;
  max: number;
  step: number;
  def: number;
  format?: (v: number) => string;
  codeName?: string;
}

export function renderEffectsTab({
  drawerTitle,
  drawerSub,
  drawerBody,
  effects,
  renderCurrent,
  renderDrawer,
  onPersist,
  viewportFxEnabled = true,
  renderFxEnabled = true,
  pauseFxEnabled = true,
  onToggleViewportFx,
  onToggleRenderFx,
  onTogglePauseFx,
}: EffectsTabContext): void {
  drawerTitle.textContent = "Post-FX & Effects";
  drawerSub.textContent =
    !viewportFxEnabled && !pauseFxEnabled
      ? "PREVIEW OFF"
      : effects.hasActiveEffects()
        ? "ACTIVE"
        : "IDLE";

  const syncSub = () => {
    drawerSub.textContent =
      !viewportFxEnabled && !pauseFxEnabled
        ? "PREVIEW OFF"
        : effects.hasActiveEffects()
          ? "ACTIVE"
          : "IDLE";
  };

  // Top preview/render master toggle buttons (independent: Animation playback, Paused/scrub, Export render)
  const gateBar = document.createElement("div");
  gateBar.style.cssText =
    "display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;margin-bottom:10px;";
  const makeGateBtn = (label: string, on: boolean, tip: string, onClick?: () => void) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.title = tip;
    btn.textContent = `${label}: ${on ? "ON" : "OFF"}`;
    btn.style.cssText = `padding:6px 4px;border-radius:8px;font-size:10px;font-weight:700;cursor:pointer;transition:all 0.14s;border:1px solid ${
      on ? "rgba(56,189,248,0.55)" : "rgba(148,163,184,0.2)"
    };background:${on ? "rgba(56,189,248,0.18)" : "rgba(15,23,42,0.6)"};color:${
      on ? "#e0f2fe" : "#94a3b8"
    };`;
    btn.onclick = () => onClick?.();
    return btn;
  };
  gateBar.append(
    makeGateBtn(
      "Animation",
      viewportFxEnabled,
      "Show or hide post-FX & smart motion blur during live animation playback",
      onToggleViewportFx,
    ),
    makeGateBtn(
      "On Pause",
      pauseFxEnabled,
      "Show or hide post-FX & velocity motion blur on paused and scrubbed frames",
      onTogglePauseFx,
    ),
    makeGateBtn(
      "Render",
      renderFxEnabled,
      "Include or bypass post-FX & smart motion blur when exporting video / PNG frames",
      onToggleRenderFx,
    ),
  );
  drawerBody.appendChild(gateBar);

  const hint = document.createElement("div");
  hint.className = "mc-muted";
  hint.style.cssText = "font-size:10px;line-height:1.4;margin-bottom:10px;opacity:0.8;";
  hint.textContent = "Dbl-click slider or section title to reset · Ctrl/Shift+drag for fine control · Click value to type.";
  drawerBody.appendChild(hint);

  const addSection = (title: string, items: FxControlDef[]) => {
    const card = makeCardSection(title);
    const resetSection = () => {
      for (const item of items) item.set(item.def);
      syncSub();
      onPersist?.();
      renderCurrent();
      renderDrawer();
    };
    const header = card.firstElementChild as HTMLElement | null;
    if (header) {
      header.title = `Double-click to reset all ${title} controls`;
      header.style.cursor = "pointer";
      header.style.userSelect = "none";
      header.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        resetSection();
      });
    }
    card.title = `Double-click box or title to reset ${title}`;
    card.addEventListener("dblclick", (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest("input") || target.closest(".mc-row"))) return;
      resetSection();
    });
    for (const item of items) {
      const row = makeSliderRow({
        label: item.label,
        min: item.min,
        max: item.max,
        step: item.step,
        defaultValue: item.def,
        format: item.format,
        get: item.get,
        set: (val) => {
          item.set(val);
          syncSub();
          onPersist?.();
        },
        onChange: renderCurrent,
      });
      card.appendChild(row);
    }
    drawerBody.appendChild(card);
  };

  const motionDefs: FxControlDef[] = [
    {
      label: "Strength",
      get: () => effects.motionBlur(),
      set: (v) => effects.motionBlur(v),
      min: 0,
      max: 1,
      step: 0.01,
      def: 0,
      codeName: "motionBlur",
    },
    {
      label: "Angle (°)",
      get: () => effects.motionBlurAngle(),
      set: (v) => effects.motionBlurAngle(v),
      min: -180,
      max: 180,
      step: 1,
      def: 0,
      format: (v) => `${Math.round(v)}°`,
      codeName: "motionBlurAngle",
    },
    {
      label: "Samples",
      get: () => effects.motionBlurSamples(),
      set: (v) => effects.motionBlurSamples(Math.round(v)),
      min: 4,
      max: 32,
      step: 1,
      def: 12,
      format: (v) => `${Math.round(v)}`,
      codeName: "motionBlurSamples",
    },
    {
      label: "Shutter Gain",
      get: () => effects.motionBlurShutter(),
      set: (v) => effects.motionBlurShutter(v),
      min: 1,
      max: 60,
      step: 0.5,
      def: 18,
      format: (v) => `${v.toFixed(1)}×`,
      codeName: "motionBlurShutter",
    },
    {
      label: "Threshold",
      get: () => effects.motionBlurThreshold(),
      set: (v) => effects.motionBlurThreshold(v),
      min: 0,
      max: 0.05,
      step: 0.0005,
      def: 0.0008,
      format: (v) => v.toFixed(4),
      codeName: "motionBlurThreshold",
    },
    {
      label: "Max Cap",
      get: () => effects.motionBlurMax(),
      set: (v) => effects.motionBlurMax(v),
      min: 0,
      max: 1,
      step: 0.01,
      def: 1,
      codeName: "motionBlurMax",
    },
    {
      label: "Radial / Zoom",
      get: () => effects.motionBlurRadial(),
      set: (v) => effects.motionBlurRadial(v),
      min: 0,
      max: 1,
      step: 0.01,
      def: 0,
      codeName: "motionBlurRadial",
    },
  ];

  const opticalDefs: FxControlDef[] = [
    { label: "Bloom", get: () => effects.bloom(), set: (v) => effects.bloom(v), min: 0, max: 2, step: 0.02, def: 0, codeName: "bloom" },
    { label: "Gaussian Blur", get: () => effects.blur(), set: (v) => effects.blur(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "blur" },
    { label: "Chromatic", get: () => effects.chromatic(), set: (v) => effects.chromatic(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "chromatic" },
    { label: "RGB Shift", get: () => effects.rgbShift(), set: (v) => effects.rgbShift(v), min: -1, max: 1, step: 0.01, def: 0, codeName: "rgbShift" },
    { label: "Barrel Lens", get: () => effects.barrel(), set: (v) => effects.barrel(v), min: -1, max: 1, step: 0.01, def: 0, codeName: "barrel" },
    { label: "Vignette", get: () => effects.vignette(), set: (v) => effects.vignette(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "vignette" },
  ];

  const colorDefs: FxControlDef[] = [
    { label: "Brightness", get: () => effects.brightness(), set: (v) => effects.brightness(v), min: 0, max: 2, step: 0.02, def: 1, codeName: "brightness" },
    { label: "Contrast", get: () => effects.contrast(), set: (v) => effects.contrast(v), min: 0, max: 2.5, step: 0.02, def: 1, codeName: "contrast" },
    { label: "Saturation", get: () => effects.saturation(), set: (v) => effects.saturation(v), min: 0, max: 2.5, step: 0.02, def: 1, codeName: "saturation" },
    { label: "Hue (°)", get: () => effects.hue(), set: (v) => effects.hue(v), min: -180, max: 180, step: 1, def: 0, format: (v) => `${Math.round(v)}°`, codeName: "hue" },
    { label: "Grayscale", get: () => effects.grayscale(), set: (v) => effects.grayscale(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "grayscale" },
    { label: "Sepia", get: () => effects.sepia(), set: (v) => effects.sepia(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "sepia" },
    { label: "Invert", get: () => effects.invert(), set: (v) => effects.invert(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "invert" },
    { label: "Duotone", get: () => effects.duotone(), set: (v) => effects.duotone(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "duotone" },
    { label: "Posterize", get: () => effects.posterize(), set: (v) => effects.posterize(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "posterize" },
  ];

  const stylizedDefs: FxControlDef[] = [
    { label: "Film Grain", get: () => effects.grain(), set: (v) => effects.grain(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "grain" },
    { label: "Glitch", get: () => effects.glitch(), set: (v) => effects.glitch(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "glitch" },
    { label: "Scanlines", get: () => effects.scanlines(), set: (v) => effects.scanlines(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "scanlines" },
    { label: "Pixelate", get: () => effects.pixelate(), set: (v) => effects.pixelate(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "pixelate" },
    { label: "Halftone", get: () => effects.halftone(), set: (v) => effects.halftone(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "halftone" },
    { label: "Dither", get: () => effects.dither(), set: (v) => effects.dither(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "dither" },
    { label: "Outline", get: () => effects.outline(), set: (v) => effects.outline(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "outline" },
    { label: "Emboss", get: () => effects.emboss(), set: (v) => effects.emboss(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "emboss" },
    { label: "Dissolve", get: () => effects.dissolve(), set: (v) => effects.dissolve(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "dissolve" },
  ];

  const warpDefs: FxControlDef[] = [
    { label: "Mirror", get: () => effects.mirror(), set: (v) => effects.mirror(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "mirror" },
    { label: "Kaleidoscope", get: () => effects.kaleidoscope(), set: (v) => effects.kaleidoscope(v), min: 0, max: 12, step: 1, def: 0, format: (v) => `${Math.round(v)}`, codeName: "kaleidoscope" },
    { label: "Tile", get: () => effects.tile(), set: (v) => effects.tile(v), min: 1, max: 6, step: 1, def: 1, format: (v) => `${Math.round(v)}×`, codeName: "tile" },
    { label: "Infinite Zoom", get: () => effects.infiniteZoom(), set: (v) => effects.infiniteZoom(v), min: 0, max: 1, step: 0.01, def: 0, codeName: "infiniteZoom" },
  ];

  const mbStrength = effects.motionBlur();
  const mbOn = mbStrength > 0.001;
  const isManual = effects.motionBlurSmart() <= 0.5;
  const visibleMotionDefs = isManual
    ? motionDefs
    : motionDefs.filter((d) => d.codeName !== "motionBlurAngle" && d.codeName !== "motionBlurRadial");

  {
    const card = makeCardSection("Motion Blur");
    const resetMotion = () => {
      for (const item of motionDefs) item.set(item.def);
      effects.motionBlurSmart(1);
      effects.motionBlurForAll(0);
      syncSub();
      onPersist?.();
      renderCurrent();
      renderDrawer();
    };
    const header = card.firstElementChild as HTMLElement | null;
    if (header) {
      header.title = "Double-click to reset all Motion Blur controls";
      header.style.cursor = "pointer";
      header.style.userSelect = "none";
      header.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        resetMotion();
      });
    }
    card.title = "Double-click box or title to reset Motion Blur";
    card.addEventListener("dblclick", (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.closest("input") || target.closest("button") || target.closest(".mc-row"))) return;
      resetMotion();
    });

    const secondaryRows: HTMLDivElement[] = [];
    for (const item of visibleMotionDefs) {
      const row = makeSliderRow({
        label: item.label,
        min: item.min,
        max: item.max,
        step: item.step,
        defaultValue: item.def,
        format: item.format,
        get: item.get,
        set: (val) => {
          item.set(val);
          if (item.codeName === "motionBlur" && val > 0.001 && !isManual) {
            effects.motionBlurForAll(1);
          }
          syncSub();
          const on = effects.motionBlur() > 0.001;
          for (const r of secondaryRows) r.style.opacity = on ? "1" : "0.45";
          onPersist?.();
        },
        onChange: renderCurrent,
      });
      if (item.codeName !== "motionBlur") {
        row.style.opacity = mbOn ? "1" : "0.45";
        row.style.transition = "opacity 0.14s";
        secondaryRows.push(row);
      }
      card.appendChild(row);
    }

    drawerBody.appendChild(card);
  }
  addSection("Optical & Glow", opticalDefs);
  addSection("Color Grading", colorDefs);
  addSection("Stylized & Glitch", stylizedDefs);
  addSection("Symmetry & Warp", warpDefs);

  const actions = document.createElement("div");
  actions.className = "mc-dual-actions";
  actions.style.marginTop = "6px";

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "mc-btn mc-btn-render";
  copyBtn.textContent = "Copy FX Code";
  copyBtn.onclick = () => {
    const allDefs = [...motionDefs, ...opticalDefs, ...colorDefs, ...stylizedDefs, ...warpDefs];
    const lines = allDefs
      .filter((d) => Math.abs(d.get() - d.def) > 0.001 && d.codeName)
      .map((d) => `view.effects.${d.codeName}(${Number(d.get().toFixed(2))});`);
    const snippet = lines.length > 0 ? lines.join("\n") : "// Adjust an effect slider first";
    navigator.clipboard?.writeText(snippet).catch(() => {});
    copyBtn.textContent = "Copied!";
    setTimeout(() => {
      copyBtn.textContent = "Copy FX Code";
    }, 1100);
  };

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "mc-btn";
  resetBtn.style.justifyContent = "center";
  resetBtn.textContent = "Reset All FX";
  resetBtn.onclick = () => {
    effects.reset();
    onPersist?.();
    renderCurrent();
    renderDrawer();
  };

  actions.append(copyBtn, resetBtn);
  drawerBody.appendChild(actions);
}
