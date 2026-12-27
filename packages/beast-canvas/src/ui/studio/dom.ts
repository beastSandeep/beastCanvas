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
    readoutWidth = 40,
    onChange,
    registerUpdater,
  } = options;

  const row = document.createElement("div");
  row.className = "mc-row";
  const lbl = document.createElement("span");
  lbl.className = "mc-label";
  lbl.textContent = label;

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

  const readout = document.createElement("span");
  readout.className = "mc-muted";
  readout.style.fontFamily = "'JetBrains Mono', ui-monospace, monospace";
  readout.style.textAlign = "right";
  readout.textContent = get().toFixed(2);

  slider.oninput = () => {
    const val = Number(slider.value);
    set(val);
    readout.textContent = val.toFixed(2);
    onChange?.();
  };

  registerUpdater?.(() => {
    if (document.activeElement !== slider) {
      const v = get();
      slider.value = String(v);
      readout.textContent = v.toFixed(2);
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
