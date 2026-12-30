/**
 * Shared DOM micro-builders for Beast Canvas Studio drawers and inspectors.
 * Keeps toggle rows, labeled range sliders, and card sections DRY across tabs.
 */

export interface ToggleRowOptions {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  title?: string;
  /** Shows `"On"` / `"Off"` text beside the checkbox. @default false */
  showStateText?: boolean;
}

export function makeToggleRow(options: ToggleRowOptions): HTMLDivElement {
  const { label, checked, onChange, title = "", showStateText = false } = options;
  const row = document.createElement("div");
  row.className = "mc-row";
  const lbl = document.createElement("span");
  lbl.className = "mc-label";
  lbl.textContent = label;

  const chk = document.createElement("input");
  chk.type = "checkbox";
  chk.checked = checked;

  if (showStateText) {
    const wrap = document.createElement("label");
    wrap.style.display = "flex";
    wrap.style.alignItems = "center";
    wrap.style.gap = "6px";
    wrap.style.cursor = "pointer";
    wrap.title = title;
    const txt = document.createElement("span");
    txt.className = "mc-muted";
    txt.textContent = checked ? "On" : "Off";
    chk.onchange = () => {
      txt.textContent = chk.checked ? "On" : "Off";
      onChange(chk.checked);
    };
    wrap.append(chk, txt);
    row.append(lbl, wrap);
    return row;
  }

  chk.style.justifySelf = "start";
  if (title) chk.title = title;
  chk.onchange = () => onChange(chk.checked);
  row.append(lbl, chk);
  return row;
}

export interface SliderRowOptions {
  label: string;
  get: () => number;
  set: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  format?: (value: number) => string;
  readoutWidth?: number;
  onChange?: () => void;
  registerUpdater?: (fn: () => void) => void;
}

export function makeSliderRow(options: SliderRowOptions): HTMLDivElement {
  const {
    label,
    get,
    set,
    min,
    max,
    step = 0.01,
    defaultValue,
    format,
    readoutWidth = 48,
    onChange,
    registerUpdater,
  } = options;

  const decimals = Math.max(0, Math.min(4, step < 1 ? (String(step).split(".")[1]?.length ?? 2) : 0));
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  const formatVal = (v: number) => (format ? format(v) : v.toFixed(Math.max(decimals, step >= 1 ? 0 : 2)));

  const row = document.createElement("div");
  row.className = "mc-row";
  const lbl = document.createElement("span");
  lbl.className = "mc-label";
  lbl.textContent = label;
  if (defaultValue !== undefined) {
    lbl.title = `Double-click to reset to ${formatVal(defaultValue)}`;
    lbl.style.cursor = "default";
  }

  const wrap = document.createElement("div");
  wrap.style.display = "grid";
  wrap.style.gridTemplateColumns = `1fr ${readoutWidth}px`;
  wrap.style.gap = "6px";
  wrap.style.alignItems = "center";

  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = String(min);
  slider.max = String(max);
  slider.step = String(step);
  slider.value = String(get());
  slider.style.width = "100%";
  slider.title =
    defaultValue !== undefined
      ? "Drag to adjust · Ctrl/Shift+drag for fine control · Double-click to reset"
      : "Drag to adjust · Ctrl/Shift+drag for fine control";

  const readout = document.createElement("input");
  readout.type = "text";
  readout.inputMode = "decimal";
  readout.value = formatVal(get());
  readout.title = "Click to type exact value · Arrow keys nudge (Ctrl/Shift for fine)";
  readout.style.cssText =
    "width:100%;box-sizing:border-box;background:transparent;border:1px solid transparent;border-radius:4px;color:#cbd5e1;font-family:'JetBrains Mono',ui-monospace,monospace;font-size:11px;text-align:right;padding:2px 4px;outline:none;transition:border-color 0.12s,background 0.12s;";

  readout.onmouseenter = () => {
    if (document.activeElement !== readout) {
      readout.style.borderColor = "rgba(148,163,184,0.28)";
      readout.style.background = "rgba(15,23,42,0.55)";
    }
  };
  readout.onmouseleave = () => {
    if (document.activeElement !== readout) {
      readout.style.borderColor = "transparent";
      readout.style.background = "transparent";
    }
  };
  readout.onfocus = () => {
    readout.value = String(Number(get().toFixed(Math.max(decimals, 3))));
    readout.style.borderColor = "rgba(56,189,248,0.65)";
    readout.style.background = "rgba(15,23,42,0.85)";
    readout.select();
  };

  const syncVisuals = (v: number) => {
    slider.value = String(v);
    if (document.activeElement !== readout) {
      readout.value = formatVal(v);
    }
  };

  const applyValue = (raw: number) => {
    const val = clamp(raw);
    set(val);
    syncVisuals(get());
    onChange?.();
  };

  const commitTyped = () => {
    const cleaned = readout.value.trim().replace(/[°×x%]+$/i, "");
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) {
      applyValue(parsed);
    } else {
      readout.value = formatVal(get());
    }
  };

  readout.onblur = () => {
    commitTyped();
    readout.style.borderColor = "transparent";
    readout.style.background = "transparent";
  };

  readout.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      readout.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      readout.value = formatVal(get());
      readout.blur();
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const dir = e.key === "ArrowUp" ? 1 : -1;
      const mult = e.ctrlKey || e.metaKey ? 0.05 : e.shiftKey ? 0.1 : e.altKey ? 10 : 1;
      const delta = step >= 1 && mult < 1 ? 1 : step * mult;
      applyValue(get() + dir * delta);
      readout.value = String(Number(get().toFixed(Math.max(decimals, 3))));
    }
  };

  slider.oninput = () => {
    const val = Number(slider.value);
    set(val);
    readout.value = formatVal(get());
    onChange?.();
  };

  // Fine control: Ctrl/Meta = 0.05x, Shift = 0.1x relative scrubbing on pointerdown
  slider.addEventListener("pointerdown", (e) => {
    if (!(e.ctrlKey || e.metaKey || e.shiftKey)) return;
    e.preventDefault();
    const startX = e.clientX;
    const startVal = get();
    const rect = slider.getBoundingClientRect();
    const width = Math.max(80, rect.width);
    const range = max - min;
    const fineScale = e.ctrlKey || e.metaKey ? 0.05 : 0.1;
    const prevStep = slider.step;
    if (step < 1) slider.step = "any";
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = "ew-resize";

    const onMove = (me: PointerEvent) => {
      const liveScale = me.ctrlKey || me.metaKey ? 0.05 : me.shiftKey ? 0.1 : fineScale;
      const dx = me.clientX - startX;
      const raw = startVal + (dx / width) * range * liveScale;
      applyValue(step >= 1 ? Math.round(raw / step) * step : raw);
    };

    const onUp = () => {
      slider.step = prevStep;
      document.body.style.cursor = prevCursor;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  });

  if (defaultValue !== undefined) {
    const resetToDefault = (e: MouseEvent) => {
      e.preventDefault();
      applyValue(defaultValue);
    };
    slider.addEventListener("dblclick", resetToDefault);
    lbl.addEventListener("dblclick", resetToDefault);
  }

  registerUpdater?.(() => {
    if (document.activeElement !== slider && document.activeElement !== readout) {
      syncVisuals(get());
    }
  });

  wrap.append(slider, readout);
  row.append(lbl, wrap);
  return row;
}

export function makeCardSection(title: string): HTMLDivElement {
  const card = document.createElement("div");
  card.style.cssText =
    "padding:10px;border-radius:10px;border:1px solid rgba(148,163,184,0.14);background:rgba(15,23,42,0.52);margin-bottom:10px;";
  const h = document.createElement("div");
  h.textContent = title;
  h.style.cssText =
    "font-size:10px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#94a3b8;margin-bottom:8px;";
  card.appendChild(h);
  return card;
}
