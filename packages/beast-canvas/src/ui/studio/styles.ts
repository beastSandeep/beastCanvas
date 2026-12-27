const STYLE_ID = "beast-canvas-studio-styles";

export function injectStyles(): void {
  const existing = document.getElementById(STYLE_ID);
  if (existing) existing.remove();

  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;700&display=swap');
    @import url('https://fonts.googleapis.com/css2?family=Roboto:wght@400;500;700&display=swap');

    .mc-root {
      /* Exact tokens from Motion Canvas packages/ui/src/index.scss */
      --theme: #33a6ff;
      --theme-light: #52bbff;
      --theme-overlay: rgba(51, 166, 255, 0.16);
      --background-color: #181818;
      --background-color-dark: #141414;
      --surface-color: #242424;
      --surface-color-light: #444444;
      --surface-color-hover: #333333;
      --border-color: var(--background-color-dark);
      --mc-accent: var(--theme);
      --mc-accent-soft: var(--theme-overlay);
      --mc-bg-deep: var(--background-color-dark);
      --mc-bg-panel: var(--background-color);
      --mc-bg-elevated: var(--surface-color);
      --mc-bg-input: var(--surface-color);
      --mc-border: #2a2a2a;
      --mc-border-strong: var(--surface-color-light);
      --mc-text: rgba(255, 255, 255, 0.87);
      --mc-text-muted: rgba(255, 255, 255, 0.6);
      --mc-text-dim: rgba(255, 255, 255, 0.38);

      --mc-drawer-w: 290px;
      --mc-timeline-h: 152px;

      display: grid;
      grid-template-rows: 1fr 4px var(--mc-timeline-h) 24px;
      grid-template-columns: 44px var(--mc-drawer-w) 4px 1fr;
      grid-template-areas:
        "rail drawer vsplit stage"
        "rail hsplit hsplit hsplit"
        "rail timeline timeline timeline"
        "footer footer footer footer";
      width: 100vw;
      height: 100vh;
      background: var(--background-color);
      color: var(--mc-text);
      font-family: 'Roboto', ui-sans-serif, system-ui, -apple-system, sans-serif;
      font-size: 12px;
      overflow: hidden;
      user-select: none;
    }
    .mc-root.mc-drawer-closed {
      grid-template-columns: 44px 0px 0px 1fr;
    }
    .mc-resizer-v {
      grid-area: vsplit;
      background: var(--background-color-dark);
      cursor: col-resize;
      transition: background 120ms;
    }
    .mc-resizer-v:hover, .mc-resizer-v.mc-dragging {
      background: var(--theme);
    }
    .mc-resizer-h {
      grid-area: hsplit;
      background: var(--background-color-dark);
      cursor: row-resize;
      transition: background 120ms;
    }
    .mc-resizer-h:hover, .mc-resizer-h.mc-dragging {
      background: var(--theme);
    }
    .mc-footer {
      grid-area: footer;
      height: 24px;
      background: var(--background-color-dark);
      border-top: 1px solid #222;
      padding: 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10px;
      color: var(--mc-text-muted);
    }
    .mc-footer-group {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .mc-root *, .mc-root *::before, .mc-root *::after {
      box-sizing: border-box;
    }

    /* Left Icon Rail */
    .mc-rail {
      grid-area: rail;
      background: #141414;
      border-right: 1px solid var(--mc-border);
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 8px 0;
      gap: 4px;
      min-height: 0;
      overflow-y: auto;
      scrollbar-width: thin;
      scrollbar-color: #3a3a3a transparent;
    }
    .mc-rail-btn {
      position: relative;
      width: 34px;
      height: 34px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--mc-text-muted);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 120ms, color 120ms;
    }
    .mc-rail-btn:hover {
      background: #232323;
      color: var(--mc-text);
    }
    .mc-rail-btn.mc-active {
      color: var(--mc-accent);
      background: var(--mc-accent-soft);
    }
    .mc-rail-btn.mc-active::before {
      content: "";
      position: absolute;
      left: -5px;
      top: 7px;
      bottom: 7px;
      width: 2.5px;
      border-radius: 0 2px 2px 0;
      background: var(--mc-accent);
    }
    .mc-rail-spacer {
      flex: 1;
    }

    /* Left Collapsible Drawer */
    .mc-drawer {
      grid-area: drawer;
      background: var(--mc-bg-panel);
      border-right: 1px solid var(--mc-border);
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
    }
    .mc-root.mc-drawer-closed .mc-drawer {
      border-right: none;
    }
    .mc-drawer-header {
      height: 38px;
      min-height: 38px;
      padding: 0 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--mc-border);
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--mc-text-muted);
    }
    .mc-drawer-body {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overflow-x: hidden;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      scrollbar-width: thin;
      scrollbar-color: #4f4f4f #161616;
    }
    .mc-drawer-body > * {
      flex-shrink: 0;
    }
    .mc-drawer-body::-webkit-scrollbar {
      width: 8px;
    }
    .mc-drawer-body::-webkit-scrollbar-track {
      background: #161616;
    }
    .mc-drawer-body::-webkit-scrollbar-thumb {
      background: #4a4a4a;
      border-radius: 999px;
      border: 2px solid #161616;
    }
    .mc-drawer-body::-webkit-scrollbar-thumb:hover {
      background: #686868;
    }

    /* Sections & Form Controls */
    .mc-group-title {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--mc-text-dim);
      padding-top: 6px;
      border-top: 1px solid var(--mc-border);
    }
    .mc-group-title:first-child {
      padding-top: 0;
      border-top: none;
    }
    .mc-row {
      display: grid;
      grid-template-columns: 72px minmax(0, 1fr);
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .mc-row > * {
      min-width: 0;
    }
    .mc-label {
      font-size: 11px;
      color: var(--mc-text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .mc-scrubbable {
      cursor: ew-resize;
      user-select: none;
      transition: color 120ms;
    }
    .mc-scrubbable:hover,
    .mc-scrubbable.mc-scrubbing {
      color: var(--mc-accent);
    }
    .mc-vec3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 4px;
    }
    .mc-axis-wrap {
      position: relative;
      display: flex;
      align-items: center;
    }
    .mc-axis-badge {
      position: absolute;
      left: 5px;
      font-size: 9px;
      font-weight: 700;
      pointer-events: auto;
      cursor: ew-resize;
      user-select: none;
      opacity: 0.85;
      padding: 2px 1px;
    }
    .mc-axis-badge:hover {
      opacity: 1;
      filter: brightness(1.25);
    }
    .mc-axis-x { color: #f87171; }
    .mc-axis-y { color: #4ade80; }
    .mc-axis-z { color: #60a5fa; }
    .mc-input, .mc-select {
      width: 100%;
      background: var(--mc-bg-input);
      border: 1px solid var(--mc-border);
      border-radius: 4px;
      color: var(--mc-text);
      padding: 4px 6px;
      font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      outline: none;
      transition: border-color 120ms;
    }
    .mc-input[type="number"] {
      cursor: ew-resize;
    }
    .mc-input[type="number"]:focus {
      cursor: text;
    }
    .mc-studio input[type="number"]::-webkit-inner-spin-button,
    .mc-studio input[type="number"]::-webkit-outer-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
    .mc-studio input[type="number"] {
      -moz-appearance: textfield;
      appearance: textfield;
    }
    .mc-timeline-collapsed .mc-tracks-shell {
      display: none !important;
    }
    .mc-timeline-collapsed.mc-timeline {
      height: auto !important;
      min-height: 0 !important;
      flex: 0 0 auto !important;
    }
    .mc-axis-wrap .mc-input {
      padding-left: 15px;
    }
    .mc-input:hover, .mc-select:hover {
      border-color: var(--mc-border-strong);
    }
    .mc-input:focus, .mc-select:focus {
      border-color: var(--mc-accent);
    }

    /* Scene Tree */
    .mc-tree {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .mc-tree-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 5px 8px;
      border-radius: 4px;
      cursor: pointer;
      color: var(--mc-text);
      gap: 6px;
      font-size: 12px;
    }
    .mc-tree-item:hover {
      background: var(--mc-bg-elevated);
    }
    .mc-tree-item.mc-selected {
      background: var(--mc-accent-soft);
      color: #fff;
      box-shadow: inset 2px 0 0 var(--mc-accent);
    }
    .mc-tree-name {
      display: flex;
      align-items: center;
      gap: 6px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mc-tree-type {
      font-size: 9px;
      font-family: ui-monospace, monospace;
      color: var(--mc-text-dim);
      text-transform: uppercase;
    }
    .mc-eye-btn {
      background: transparent;
      border: none;
      color: var(--mc-text-muted);
      cursor: pointer;
      padding: 2px;
      display: flex;
      align-items: center;
      border-radius: 3px;
    }
    .mc-eye-btn:hover {
      color: #fff;
      background: #2f2f2f;
    }
    .mc-eye-btn.mc-hidden {
      opacity: 0.4;
    }

    /* Debug Stats Cards */
    .mc-stat-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .mc-stat-card {
      background: var(--mc-bg-input);
      border: 1px solid var(--mc-border);
      border-radius: 6px;
      padding: 8px;
    }
    .mc-stat-k {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--mc-text-dim);
      margin-bottom: 3px;
    }
    .mc-stat-v {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 14px;
      font-weight: 600;
      color: var(--mc-text);
    }
    .mc-muted {
      color: var(--mc-text-dim);
      font-size: 11px;
      line-height: 1.45;
    }

    /* Center Viewport Stage */
    .mc-stage {
      grid-area: stage;
      display: flex;
      flex-direction: column;
      background: var(--mc-bg-deep);
      position: relative;
      overflow: hidden;
    }
    .mc-stage-bar {
      min-height: 38px;
      height: auto;
      padding: 6px 14px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 12px;
      background: #141414;
      border-bottom: 1px solid var(--mc-border);
    }
    .mc-stage-title {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      font-weight: 500;
      color: var(--mc-text);
    }
    .mc-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      background: var(--mc-accent);
    }
    .mc-badge {
      padding: 2px 7px;
      border-radius: 4px;
      background: #222;
      border: 1px solid #303030;
      font-family: ui-monospace, monospace;
      font-size: 10px;
      color: var(--mc-text-muted);
      white-space: nowrap;
      flex-shrink: 0;
      font-variant-numeric: tabular-nums;
      line-height: 1.4;
    }
    .mc-canvas-area {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      overflow: hidden;
      background-image:
        radial-gradient(rgba(185, 185, 185, 0.67) 1px, transparent 1px);
      background-size: 20px 20px;
    }
    .mc-canvas-wrap {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      overflow: hidden;
      box-shadow: 0 18px 50px rgba(0, 0, 0, 0.65), 0 0 0 1px #2b2b2b;
      max-width: 100%;
      max-height: 100%;
    }
    /* Motion Canvas-style viewport HUD overlays */
    .mc-hud-overlay {
      position: absolute;
      inset: 0;
      pointer-events: none;
      z-index: 4;
    }
    .mc-hud-grid {
      position: absolute;
      inset: 0;
      background-image:
        linear-gradient(to right, rgba(255, 255, 255, 0.08) 1px, transparent 1px),
        linear-gradient(to bottom, rgba(255, 255, 255, 0.08) 1px, transparent 1px);
      background-size: 50px 50px;
      display: none;
    }
    .mc-hud-grid::after {
      content: "";
      position: absolute;
      inset: 0;
      background:
        linear-gradient(to right, transparent calc(50% - 0.5px), rgba(51, 166, 255, 0.38) calc(50% - 0.5px), rgba(51, 166, 255, 0.38) calc(50% + 0.5px), transparent calc(50% + 0.5px)),
        linear-gradient(to bottom, transparent calc(50% - 0.5px), rgba(51, 166, 255, 0.38) calc(50% - 0.5px), rgba(51, 166, 255, 0.38) calc(50% + 0.5px), transparent calc(50% + 0.5px));
    }
    .mc-hud-safe {
      position: absolute;
      inset: 5%;
      border: 1px dashed rgba(255, 255, 255, 0.25);
      display: none;
    }
    .mc-hud-safe::after {
      content: "";
      position: absolute;
      inset: 5.5%;
      border: 1px dashed rgba(51, 166, 255, 0.35);
    }
    .mc-bezier-overlay {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 6;
    }
    .mc-canvas-wrap canvas.mc-interaction-canvas {
      position: absolute;
      inset: 0;
      width: 100% !important;
      height: 100% !important;
      max-width: none !important;
      max-height: none !important;
      z-index: 6;
      pointer-events: auto;
      touch-action: none;
    }
    .mc-bezier-handle {
      pointer-events: auto;
      cursor: grab;
      stroke: #0f0f0f;
      stroke-width: 1.5;
    }
    .mc-bezier-handle:active {
      cursor: grabbing;
    }
    .mc-edit-badge {
      padding: 2px 7px;
      border-radius: 4px;
      background: rgba(51, 166, 255, 0.18);
      border: 1px solid var(--theme);
      color: var(--theme-light);
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.04em;
      display: none;
    }
    .mc-top-hud {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      color: var(--mc-text-muted);
    }
    .mc-stage-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
      min-width: 0;
    }
    .mc-badge-mouse {
      width: 158px;
      text-align: center;
      color: #e2e8f0;
      border-color: #3a3a3a;
    }
    .mc-badge-zoom {
      width: 48px;
      text-align: center;
    }
    .mc-badge-res {
      width: 82px;
      text-align: center;
    }
    .mc-badge-stats {
      width: 144px;
      text-align: center;
    }
    .mc-curve-svg {
      width: 100%;
      height: 190px;
      background: #121212;
      border: 1px solid var(--mc-border);
      border-radius: 6px;
      touch-action: none;
    }
    .mc-code-box {
      background: #111;
      border: 1px solid var(--mc-border);
      border-radius: 5px;
      padding: 8px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      line-height: 1.45;
      color: #c9e6ff;
      white-space: pre-wrap;
      word-break: break-word;
      user-select: text;
      max-height: 140px;
      overflow-y: auto;
    }
    .mc-curve-preview-stage {
      position: relative;
      height: 44px;
      border-radius: 5px;
      background: #121212;
      border: 1px solid var(--mc-border);
      display: flex;
      align-items: center;
      padding: 0 14px;
      overflow: hidden;
    }
    .mc-curve-dot {
      width: 20px;
      height: 20px;
      border-radius: 4px;
      background: var(--theme);
      box-shadow: 0 0 10px rgba(51, 166, 255, 0.45);
      will-change: transform, background-color;
    }
    .mc-del-btn {
      background: transparent;
      border: none;
      color: var(--mc-text-dim);
      cursor: pointer;
      padding: 0 4px;
      font-size: 13px;
      line-height: 1;
      border-radius: 3px;
    }
    .mc-del-btn:hover {
      color: #f87171;
      background: rgba(248, 113, 113, 0.14);
    }
    .mc-shortcut-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 4px 0;
      border-bottom: 1px solid #232323;
      font-size: 11px;
      color: var(--mc-text-muted);
      gap: 8px;
    }
    .mc-shortcut-row:last-child {
      border-bottom: none;
    }
    .mc-kbd {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 10px;
      color: var(--mc-text);
      background: #242424;
      border: 1px solid #3a3a3a;
      border-bottom-width: 2px;
      border-radius: 4px;
      padding: 1px 6px;
      white-space: nowrap;
    }
    .mc-gen-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .mc-stage-toggle {
      appearance: none;
      background: #202020;
      border: 1px solid #303030;
      color: var(--mc-text-muted);
      border-radius: 4px;
      padding: 2px 7px;
      font-size: 10px;
      font-weight: 500;
      cursor: pointer;
      transition: background 120ms, color 120ms, border-color 120ms;
    }
    .mc-stage-toggle:hover {
      background: #2a2a2a;
      color: var(--mc-text);
    }
    .mc-stage-toggle.mc-active {
      background: var(--theme-overlay);
      border-color: var(--theme);
      color: var(--theme-light);
    }
    .mc-close-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #202020;
      border: 1px solid #3c2628;
      color: #fca5a5;
      border-radius: 4px;
      padding: 2px 8px;
      font-size: 10px;
      font-weight: 600;
      cursor: pointer;
      transition: background 120ms, color 120ms, border-color 120ms;
    }
    .mc-close-btn:hover {
      background: #7f1d1d;
      border-color: #ef4444;
      color: #ffffff;
    }
    .mc-closed-screen {
      width: 100vw;
      height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #141414;
      color: rgba(255, 255, 255, 0.87);
      font-family: 'Roboto', ui-sans-serif, system-ui, -apple-system, sans-serif;
    }
    .mc-closed-card {
      background: #1e1e1e;
      border: 1px solid #2e2e2e;
      border-radius: 10px;
      padding: 24px 32px;
      text-align: center;
      max-width: 420px;
    }
    .mc-canvas-wrap canvas {
      display: block;
      max-width: 100%;
      max-height: calc(100vh - var(--mc-timeline-h) - 104px);
      width: auto !important;
      height: auto !important;
      object-fit: contain;
    }

    /* Bottom Timeline (Motion Canvas style) */
    .mc-timeline {
      grid-area: timeline;
      background: var(--mc-bg-panel);
      border-top: 1px solid var(--mc-border);
      display: flex;
      flex-direction: column;
    }
    .mc-transport {
      height: 40px;
      min-height: 40px;
      padding: 0 12px;
      display: grid;
      grid-template-columns: 1fr auto 1fr;
      align-items: center;
      border-bottom: 1px solid var(--mc-border);
      background: #171717;
    }
    .mc-transport-left {
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
    }
    .mc-time {
      color: var(--mc-text);
      font-weight: 600;
    }
    .mc-frame {
      color: var(--mc-text-muted);
    }
    .mc-transport-center {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .mc-transport-right {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 8px;
    }
    .mc-ctrl {
      appearance: none;
      background: transparent;
      border: 1px solid transparent;
      color: var(--mc-text-muted);
      width: 28px;
      height: 28px;
      border-radius: 5px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: background 120ms, color 120ms, border-color 120ms;
    }
    .mc-ctrl:hover {
      background: #272727;
      color: var(--mc-text);
    }
    .mc-ctrl.mc-active {
      color: var(--mc-accent);
      background: var(--mc-accent-soft);
    }
    .mc-ctrl-play {
      width: 30px;
      height: 30px;
      background: #262626;
      border-color: #363636;
      color: #fff;
    }
    .mc-ctrl-play:hover {
      background: #333;
      border-color: #4a4a4a;
    }
    .mc-btn {
      appearance: none;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #242424;
      border: 1px solid #353535;
      color: var(--mc-text);
      padding: 4px 10px;
      border-radius: 5px;
      font-size: 11px;
      font-weight: 500;
      cursor: pointer;
      transition: background 120ms, border-color 120ms;
    }
    .mc-btn:hover {
      background: #2e2e2e;
      border-color: #464646;
    }

    /* Scrollable, Zoomable Multi-Track Timeline (Motion Canvas style) */
    .mc-tracks-shell {
      flex: 1;
      display: grid;
      grid-template-columns: 110px 1fr;
      overflow: hidden;
      background: var(--background-color);
    }
    .mc-track-headers {
      border-right: 1px solid var(--mc-border);
      background: var(--background-color-dark);
      display: flex;
      flex-direction: column;
      z-index: 2;
    }
    .mc-th-ruler {
      height: 28px;
      border-bottom: 1px solid var(--mc-border);
      padding: 0 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 9px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      color: var(--mc-text-dim);
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .mc-th-row {
      height: 36px;
      border-bottom: 1px solid #222;
      padding: 0 10px;
      display: flex;
      align-items: center;
      font-size: 11px;
      color: var(--mc-text-muted);
      font-weight: 500;
    }
    .mc-timeline-scroll {
      position: relative;
      overflow-x: auto;
      overflow-y: hidden;
      background: var(--background-color);
      cursor: ew-resize;
    }
    .mc-timeline-scroll::-webkit-scrollbar {
      height: 8px;
      background: var(--background-color-dark);
    }
    .mc-timeline-scroll::-webkit-scrollbar-thumb {
      background: rgba(255, 255, 255, 0.2);
      border-radius: 999px;
    }
    .mc-timeline-scroll.mc-panning {
      cursor: grabbing;
    }
    .mc-track-lanes {
      position: relative;
      display: flex;
      flex-direction: column;
      height: 100%;
    }
    .mc-ruler {
      position: relative;
      height: 28px;
      border-bottom: 1px solid var(--mc-border);
      background: var(--background-color-dark);
      overflow: hidden;
    }
    .mc-tick {
      position: absolute;
      bottom: 0;
      width: 1px;
      background: rgba(255, 255, 255, 0.14);
      pointer-events: none;
    }
    .mc-tick.mc-major {
      height: 100%;
      background: rgba(255, 255, 255, 0.08);
    }
    .mc-tick.mc-minor {
      height: 6px;
      background: rgba(255, 255, 255, 0.12);
    }
    .mc-tick-label {
      position: absolute;
      top: 5px;
      transform: translateX(4px);
      font-size: 10px;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      color: rgba(255, 255, 255, 0.54);
      pointer-events: none;
      white-space: nowrap;
    }
    .mc-lane {
      position: relative;
      height: 36px;
      border-bottom: 1px solid #222;
      background: var(--surface-color);
    }
    .mc-scene-clip {
      position: absolute;
      top: 5px;
      bottom: 5px;
      border-radius: 4px;
      padding: 0 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 11px;
      font-weight: 600;
      color: rgba(255, 255, 255, 0.92);
      border: 1px solid rgba(255, 255, 255, 0.14);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      transition: filter 120ms, border-color 120ms;
    }
    .mc-scene-clip:hover {
      filter: brightness(1.18);
    }
    .mc-scene-clip.mc-current {
      border-color: rgba(255, 255, 255, 0.55);
    }
    .mc-clip-dur {
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9px;
      opacity: 0.72;
      margin-left: 6px;
    }
    .mc-expand {
      flex-shrink: 0;
      border: 1px solid var(--mc-border);
      border-radius: 5px;
      background: #1c1c1c;
    }
    .mc-expand summary {
      list-style: none;
      cursor: pointer;
      padding: 6px 10px;
      font-size: 11px;
      font-weight: 600;
      color: var(--mc-text);
      background: #202020;
      border-radius: 4px 4px 0 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--mc-border);
    }
    .mc-expand summary::-webkit-details-marker {
      display: none;
    }
    .mc-expand summary::after {
      content: "▾";
      font-size: 10px;
      color: var(--mc-text-muted);
    }
    .mc-expand:not([open]) summary::after {
      content: "▸";
    }
    .mc-expand:not([open]) summary {
      border-bottom: none;
      border-radius: 4px;
    }
    .mc-expand-body {
      padding: 9px 10px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .mc-btn-render {
      width: 100%;
      justify-content: center;
      background: var(--theme);
      border-color: var(--theme-light);
      color: #0b1018;
      font-weight: 700;
      padding: 6px 10px;
    }
    .mc-btn-render:hover {
      background: var(--theme-light);
    }
    .mc-btn-render.mc-abort {
      background: #e13238;
      border-color: #f87171;
      color: #fff;
    }
    .mc-progress {
      height: 4px;
      border-radius: 999px;
      background: #2a2a2a;
      overflow: hidden;
    }
    .mc-progress-fill {
      height: 100%;
      width: 0%;
      background: var(--theme);
      transition: width 80ms linear;
    }
    .mc-color-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .mc-color-swatch {
      width: 24px;
      height: 22px;
      padding: 0;
      border: 1px solid var(--mc-border);
      border-radius: 4px;
      background: transparent;
      cursor: pointer;
    }
    .mc-range-band {
      position: absolute;
      top: 0;
      bottom: 0;
      background: rgba(51, 166, 255, 0.14);
      border-left: 2px solid var(--theme);
      border-right: 2px solid var(--theme);
      pointer-events: none;
      z-index: 3;
      display: none;
    }
    .mc-playhead {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 2px;
      background: var(--theme);
      pointer-events: none;
      z-index: 6;
      box-shadow: 0 0 8px rgba(51, 166, 255, 0.55);
    }
    .mc-playhead::before {
      content: attr(data-frame);
      position: absolute;
      top: 0;
      left: 50%;
      transform: translateX(-50%);
      background: var(--theme);
      color: #0b0e14;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9px;
      font-weight: 700;
      line-height: 15px;
      padding: 0 5px;
      border-radius: 0 0 4px 4px;
      white-space: nowrap;
    }
    .mc-event-lane {
      position: relative;
      height: 24px;
      border-bottom: 1px solid #222;
      background: #161616;
    }
    .mc-event-span {
      position: absolute;
      top: 0;
      bottom: 0;
      background: rgba(230, 167, 0, 0.16);
      border-left: 1px dashed rgba(230, 167, 0, 0.5);
      pointer-events: none;
      z-index: 2;
    }
    .mc-event-marker {
      position: absolute;
      top: 0;
      bottom: 0;
      width: 1px;
      border-left: 1.5px solid rgba(230, 167, 0, 0.78);
      z-index: 4;
      pointer-events: none;
    }
    .mc-event-pill {
      position: absolute;
      top: 30px;
      left: 0;
      transform: translateX(-50%);
      padding: 1px 7px;
      border-radius: 3px;
      background: #e6a700;
      color: #141414;
      font-family: 'JetBrains Mono', ui-monospace, monospace;
      font-size: 9px;
      font-weight: 700;
      line-height: 16px;
      white-space: nowrap;
      pointer-events: auto;
      cursor: ew-resize;
      box-shadow: 0 1px 5px rgba(0, 0, 0, 0.55);
      z-index: 5;
    }
    .mc-event-pill::before {
      content: "";
      position: absolute;
      top: -4px;
      left: 50%;
      transform: translateX(-50%) rotate(45deg);
      width: 7px;
      height: 7px;
      background: #e6a700;
      z-index: -1;
    }
    .mc-event-pill:hover {
      background: #fbbf24;
    }
    .mc-event-pill:hover::before {
      background: #fbbf24;
    }
    .mc-dual-actions {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
  `;
  document.head.appendChild(style);
}

