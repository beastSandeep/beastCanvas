export interface ScrubOptions {
  get: () => number;
  set: (val: number) => void;
  step: number;
  min?: number;
  max?: number;
  decimals: number;
  input: HTMLInputElement;
}

export interface DrawerWidgetsDeps {
  renderCurrent: () => void;
  addValueUpdater: (fn: () => void) => void;
}

export function makeGroupTitle(text: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "mc-group-title";
  el.textContent = text;
  return el;
}

/**
 * Creates Studio drawer widget builders bound to a `renderCurrent` callback
 * and value updater registry so live playhead scrubs keep inputs synced.
 */
export function createDrawerWidgets({ renderCurrent, addValueUpdater }: DrawerWidgetsDeps) {
  function attachHorizontalScrub(handle: HTMLElement, opts: ScrubOptions): void {
    handle.classList.add("mc-scrubbable");
    handle.title =
      "Drag left/right to scrub • Shift = fine (0.1x) • Alt = fast (10x) • Double-click to type";

    handle.onpointerdown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      handle.classList.add("mc-scrubbing");
      const startX = e.clientX;
      const startVal = opts.get();
      const prevCursor = document.body.style.cursor;
      document.body.style.cursor = "ew-resize";

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const speed = ev.shiftKey ? 0.1 : ev.altKey ? 10 : 1;
        let next = startVal + dx * opts.step * speed * 0.5;
        if (opts.min !== undefined) next = Math.max(opts.min, next);
        if (opts.max !== undefined) next = Math.min(opts.max, next);
        opts.set(next);
        opts.input.value = next.toFixed(opts.decimals);
        renderCurrent();
      };

      const onUp = (ev: PointerEvent) => {
        handle.classList.remove("mc-scrubbing");
        document.body.style.cursor = prevCursor;
        try {
          handle.releasePointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
      };

      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    };

    handle.ondblclick = () => {
      opts.input.focus();
      opts.input.select();
    };

    // Also allow horizontal drag-to-scrub directly on the <input type="number"> itself
    // (drag >= 3px scrubs smoothly; plain click focuses to type normally)
    const inp = opts.input;
    inp.title = "Click to type • Drag left/right to scrub • Shift = fine (0.1x) • Alt = fast (10x)";
    inp.addEventListener("pointerdown", (e: PointerEvent) => {
      if (e.button !== 0 || document.activeElement === inp) return;
      const startX = e.clientX;
      const startVal = opts.get();
      let dragging = false;
      const prevCursor = document.body.style.cursor;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        if (!dragging) {
          if (Math.abs(dx) < 3) return;
          dragging = true;
          try {
            inp.setPointerCapture(ev.pointerId);
          } catch {
            // ignore
          }
          document.body.style.cursor = "ew-resize";
          handle.classList.add("mc-scrubbing");
          inp.blur();
        }
        ev.preventDefault();
        const speed = ev.shiftKey ? 0.1 : ev.altKey ? 10 : 1;
        let next = startVal + dx * opts.step * speed * 0.5;
        if (opts.min !== undefined) next = Math.max(opts.min, next);
        if (opts.max !== undefined) next = Math.min(opts.max, next);
        opts.set(next);
        inp.value = next.toFixed(opts.decimals);
        renderCurrent();
      };

      const onUp = (ev: PointerEvent) => {
        if (dragging) {
          ev.preventDefault();
          handle.classList.remove("mc-scrubbing");
          document.body.style.cursor = prevCursor;
          try {
            inp.releasePointerCapture(ev.pointerId);
          } catch {
            // ignore
          }
        }
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
  }

  function makeVec3Row(
    label: string,
    get: () => [number, number, number],
    set: (axis: 0 | 1 | 2, val: number) => void,
    step: number,
  ): HTMLElement {
    const row = document.createElement("div");
    row.className = "mc-row";
    const lbl = document.createElement("span");
    lbl.className = "mc-label";
    lbl.textContent = label;
    const grid = document.createElement("div");
    grid.className = "mc-vec3";
    const inputs: HTMLInputElement[] = [];
    const axes = [
      { key: "X", cls: "mc-axis-x" },
      { key: "Y", cls: "mc-axis-y" },
      { key: "Z", cls: "mc-axis-z" },
    ];

    ([0, 1, 2] as const).forEach((axis) => {
      const wrap = document.createElement("div");
      wrap.className = "mc-axis-wrap";
      const badge = document.createElement("span");
      badge.className = `mc-axis-badge ${axes[axis].cls}`;
      badge.textContent = axes[axis].key;

      const inp = document.createElement("input");
      inp.type = "number";
      inp.className = "mc-input";
      inp.step = String(step);
      inp.value = get()[axis].toFixed(1);
      inp.oninput = () => {
        const num = parseFloat(inp.value);
        if (Number.isFinite(num)) {
          set(axis, num);
          renderCurrent();
        }
      };
      wrap.append(badge, inp);
      attachHorizontalScrub(badge, {
        get: () => get()[axis],
        set: (val) => set(axis, val),
        step,
        decimals: 1,
        input: inp,
      });
      inputs.push(inp);
      grid.appendChild(wrap);
    });

    addValueUpdater(() => {
      const vals = get();
      inputs.forEach((inp, i) => {
        if (document.activeElement !== inp) {
          inp.value = vals[i].toFixed(1);
        }
      });
    });

    row.append(lbl, grid);
    return row;
  }

  function makeNumberRow(
    label: string,
    get: () => number,
    set: (val: number) => void,
    step = 0.05,
    min?: number,
    max?: number,
  ): HTMLElement {
    const row = document.createElement("div");
    row.className = "mc-row";
    const lbl = document.createElement("span");
    lbl.className = "mc-label";
    lbl.textContent = label;
    const inp = document.createElement("input");
    inp.type = "number";
    inp.className = "mc-input";
    inp.step = String(step);
    if (min !== undefined) inp.min = String(min);
    if (max !== undefined) inp.max = String(max);
    inp.value = get().toFixed(2);
    inp.oninput = () => {
      const num = parseFloat(inp.value);
      if (Number.isFinite(num)) {
        set(num);
        renderCurrent();
      }
    };
    addValueUpdater(() => {
      if (document.activeElement !== inp) {
        inp.value = get().toFixed(2);
      }
    });
    attachHorizontalScrub(lbl, {
      get,
      set,
      step,
      min,
      max,
      decimals: 2,
      input: inp,
    });
    row.append(lbl, inp);
    return row;
  }

  return { makeGroupTitle, attachHorizontalScrub, makeVec3Row, makeNumberRow };
}
