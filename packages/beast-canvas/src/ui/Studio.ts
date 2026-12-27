import { Easing } from "../animation/easing";
import { Thread } from "../animation/Thread";
import { setActiveTimeEventTracker, TimeEventTracker } from "../animation/timeEvents";
import { BBox, getShapeWorldMatrix } from "../core/BBox";
import { GLContext } from "../core/GLContext";
import { isWebGPUSupported, WebGPUContext } from "../core/WebGPUContext";
import { ParticleSystem } from "../particles/ParticleSystem";
import { Camera } from "../renderer/Camera";
import { Renderer } from "../renderer/Renderer";
import { createSceneView, SceneDefinition } from "../scene/makeScene";
import { Scene } from "../scene/Scene";
import { BezierCurve } from "../shapes/2D/BezierCurve";
import { Circle } from "../shapes/2D/Circle";
import { Line } from "../shapes/2D/Line";
import { Rect } from "../shapes/2D/Rect";
import { SvgPath } from "../shapes/2D/SvgPath";
import { Triangle } from "../shapes/2D/Triangle";
import { Txt } from "../shapes/2D/Txt";
import { clearVideoCache, Video } from "../shapes/2D/Video";
import { Cube } from "../shapes/3D/Cube";
import { Cone, Cylinder } from "../shapes/3D/Cylinder";
import { parseGLB } from "../shapes/3D/GLTFModel";
import { Mesh3D } from "../shapes/3D/Mesh3D";
import { Sphere } from "../shapes/3D/Sphere";
import { Torus } from "../shapes/3D/Torus";
import { GridFloor } from "../shapes/3D/GridFloor";
import { Group } from "../shapes/Group";
import { Light } from "../shapes/Light";
import { Null } from "../procedural/Null";
import { Shape } from "../shapes/Shape";
import {
  createDefaultMeta,
  loadMetaFromDisk,
  loadMetaFromStorage,
  saveMetaToStorage,
  StudioMetaData,
  syncMetaToDisk,
} from "./meta";
import { BEAST_LOGO_DATA_URL } from "./logo";
import { AudioTrack } from "./AudioTrack";
import { openPathBuilderModal } from "./PathBuilder";
import { InteractionCanvas, InteractionHandle } from "./InteractionCanvas";
import {
  exportFramesSequence,
  exportVideoWebCodecs,
  isFileSystemAccessSupported,
  isWebCodecsSupported,
  pickExportDirectory,
  WebCodecType,
} from "./VideoExporter";

import { makeCardSection, makeSliderRow, makeToggleRow as makeDomToggleRow } from "./studio/dom";
import {
  formatTime,
  getShapeNumericProps,
  isNormalizedEntry,
  measureScene,
  resolveContainer,
} from "./studio/helpers";
import { getShapeIcon, ICONS } from "./studio/icons";
import { injectStyles } from "./studio/styles";
import {
  NormalizedScene,
  SCENE_COLORS,
  SidebarTab,
  StudioAudioConfig,
  StudioAudioInput,
  StudioHandle,
  StudioOptions,
  StudioSceneEntry,
  StudioSceneInput,
} from "./studio/types";

export type {
  StudioAudioConfig,
  StudioAudioInput,
  StudioHandle,
  StudioOptions,
  StudioSceneEntry,
  StudioSceneInput,
};

/**
 * Mounts a zero-dependency, Motion Canvas-style Studio Editor with:
 * - Left icon rail + collapsible drawer (Video Settings, Scene Graph, Inspector, Debug)
 * - Center matte preview stage hosting the WebGL2 `<canvas>`
 * - Multi-track bottom timeline with time ruler, scene clips, playback speed, and draggable playhead
 */
export function createStudio(options: StudioOptions): StudioHandle {
  injectStyles();

  const {
    container,
    canvas: canvasInput,
    scenes: rawScenes,
    width = 800,
    height = 600,
    background = "#0b1120",
    previewScale: initialPreviewScale,
    msaaSamples: initialMsaaSamples,
    projection = "perspective",
    fov = 45,
    fps: initialFps = 60,
    debug = true,
    showDebugOverlay = true,
    autoPlay = false,
    loop: initialLoop = true,
    audio: audioOption,
    audioVolume = 0.85,
    title = "Beast Canvas",
    maxMeasureSeconds = 120,
    ...glOptions
  } = options;

  if (!rawScenes.length) {
    throw new Error("createStudio() requires at least one scene.");
  }

  // Load saved `.meta` state from localStorage (Motion Canvas-style persistence)
  const defaultMeta = createDefaultMeta(
    typeof background === "string" ? background : "#0b1120",
    width,
    height,
    initialFps,
    initialPreviewScale ?? glOptions.dpr ?? 1,
  );
  const savedMeta = loadMetaFromStorage(title);
  let fps = savedMeta?.preview?.fps ?? defaultMeta.preview.fps;
  let loop = initialLoop;
  let playing = autoPlay;
  let speed = 1;
  let currentTime = 0;
  let activeSceneIdx = -1;
  let selectedShape: Shape | null = null;
  const collapsedNodes = new Set<Shape>();
  let activeThread: Thread | null = null;
  let activeTab: SidebarTab = "video";
  let drawerOpen = true;
  let rafId: number | null = null;
  let lastFrameMs = 0;
  let measuredFps = 0;
  let accumulator = 0;
  let bgColorHex = savedMeta?.shared?.background ?? defaultMeta.shared.background;
  let previewScale = savedMeta?.preview?.scale ?? defaultMeta.preview.scale;
  let renderFps = savedMeta?.rendering?.fps ?? defaultMeta.rendering.fps;
  let renderScale = savedMeta?.rendering?.scale ?? defaultMeta.rendering.scale;
  let renderWidth = width;
  let renderHeight = height;
  let exportCodec: WebCodecType = savedMeta?.rendering?.codec ?? defaultMeta.rendering.codec;
  let exportBitrateMbps = savedMeta?.rendering?.bitrateMbps ?? defaultMeta.rendering.bitrateMbps;
  let hudVisible = savedMeta?.hud?.visible ?? defaultMeta.hud.visible;
  let hudGrid = savedMeta?.hud?.grid ?? defaultMeta.hud.grid;
  let hudSafe = savedMeta?.hud?.safeArea ?? defaultMeta.hud.safeArea;
  let hudNulls = savedMeta?.hud?.nulls ?? defaultMeta.hud.nulls ?? true;
  let hudObjects = savedMeta?.hud?.objects ?? defaultMeta.hud.objects ?? false;
  let hudAxes = savedMeta?.hud?.axes ?? defaultMeta.hud.axes ?? false;
  let msaaSamples =
    initialMsaaSamples ?? savedMeta?.webgl?.msaaSamples ?? defaultMeta.webgl.msaaSamples;
  let depthTest = savedMeta?.webgl?.depthTest ?? defaultMeta.webgl.depthTest;
  let alphaBlend = savedMeta?.webgl?.alphaBlend ?? defaultMeta.webgl.alphaBlend;
  let cullFace = savedMeta?.webgl?.cullFace ?? defaultMeta.webgl.cullFace;
  let mouseWorldX = 0;
  let mouseWorldY = 0;
  let mouseInsideCanvas = false;
  let bezierP1: [number, number] = [0.42, 0];
  let bezierP2: [number, number] = [0.58, 1];
  let activePresetName = "easeInOutCubic";
  let curvePreviewMode: "position" | "rotation" | "color" = "position";
  let curveAnimRaf: number | null = null;
  let spawnCounter = 1;
  let viewZoom = 1;
  let viewPanX = 0;
  let viewPanY = 0;
  let editMode = false;
  const initWidth = savedMeta?.shared?.size?.[0] ?? width;
  const initHeight = savedMeta?.shared?.size?.[1] ?? height;
  let exportDirHandle: FileSystemDirectoryHandle | null = null;
  let isRenderingVideo = false;
  let renderAbort: AbortController | null = null;
  let renderStatusText = "";
  let renderProgressPct = 0;

  // Build normalized scene timeline with persisted `.meta` time event offsets
  const scenes: NormalizedScene[] = rawScenes.map((entry, idx) => {
    const def = isNormalizedEntry(entry) ? entry.scene : entry;
    const name =
      (isNormalizedEntry(entry) ? entry.name : undefined) ?? def.name ?? `scene-${idx + 1}`;
    const savedEvents = savedMeta?.scenes?.[name]?.timeEvents;
    const tracker = new TimeEventTracker(savedEvents);
    const { duration, events } = measureScene(def, fps, maxMeasureSeconds, tracker);
    return {
      name,
      definition: def,
      duration,
      startTime: 0,
      endTime: duration,
      color: SCENE_COLORS[idx % SCENE_COLORS.length],
      tracker,
      events,
    };
  });

  const buildMetaSnapshot = (): StudioMetaData => {
    const sceneMeta: StudioMetaData["scenes"] = {};
    for (const sc of scenes) {
      sceneMeta[sc.name] = { timeEvents: sc.tracker.exportOffsets() };
    }
    const audioMeta: Record<string, { volume: number; muted: boolean; offsetSeconds: number }> = {};
    for (const entry of audioEntries) {
      audioMeta[entry.label] = {
        volume: Number(entry.track.volume.toFixed(3)),
        muted: entry.track.muted,
        offsetSeconds: Number(entry.track.offsetSeconds.toFixed(2)),
      };
    }
    return {
      version: 1,
      shared: {
        background: bgColorHex,
        size: [ctx.width, ctx.height],
        range: [rangeStart, rangeEnd],
      },
      preview: { fps, scale: previewScale },
      rendering: {
        fps: renderFps,
        scale: renderScale,
        codec: exportCodec,
        bitrateMbps: exportBitrateMbps,
      },
      hud: {
        visible: hudVisible,
        grid: hudGrid,
        safeArea: hudSafe,
        nulls: hudNulls,
        objects: hudObjects,
        axes: hudAxes,
      },
      webgl: { msaaSamples, depthTest, alphaBlend, cullFace },
      timeline: { zoom: Number(timelineScale.toFixed(3)), height: Math.round(timelineHeight) },
      audio: audioMeta,
      scenes: sceneMeta,
    };
  };
  const persistMeta = () => {
    if (isRenderingVideo) return;
    const snap = buildMetaSnapshot();
    saveMetaToStorage(title, snap);
    syncMetaToDisk(title, snap);
  };
  let totalDuration = 1 / fps;
  const recomputeTimeline = () => {
    let cursor = 0;
    for (const sc of scenes) {
      const { duration, events } = measureScene(sc.definition, fps, maxMeasureSeconds, sc.tracker);
      sc.duration = duration;
      sc.events = events;
      sc.startTime = cursor;
      sc.endTime = cursor + duration;
      cursor += duration;
    }
    totalDuration = Math.max(1 / fps, cursor);
  };
  recomputeTimeline();

  // --- Root Shell ---
  const host = resolveContainer(container);
  let timelineHeight = Math.max(110, Math.min(480, savedMeta?.timeline?.height ?? 152));
  const root = document.createElement("div");
  root.className = "mc-root";
  root.style.setProperty("--mc-timeline-h", `${timelineHeight}px`);

  // --- Left Icon Rail ---
  const rail = document.createElement("nav");
  rail.className = "mc-rail";

  const railButtons: Record<SidebarTab, HTMLButtonElement> = {
    video: document.createElement("button"),
    camera: document.createElement("button"),
    hierarchy: document.createElement("button"),
    inspector: document.createElement("button"),
    generator: document.createElement("button"),
    curves: document.createElement("button"),
    debug: document.createElement("button"),
    shortcuts: document.createElement("button"),
  };
  const tabMeta: { id: SidebarTab; title: string; icon: string }[] = [
    { id: "video", title: "Video Settings", icon: ICONS.video },
    { id: "camera", title: "Camera Controls & Live Readout", icon: ICONS.camera },
    { id: "hierarchy", title: "Scene Graph", icon: ICONS.hierarchy },
    { id: "inspector", title: "Properties", icon: ICONS.inspector },
    { id: "generator", title: "Object Generator & Code", icon: ICONS.generator },
    { id: "curves", title: "Easing Curves", icon: ICONS.curves },
    { id: "debug", title: "Debug & Stats", icon: ICONS.debug },
    { id: "shortcuts", title: "Keyboard Shortcuts (?)", icon: ICONS.shortcuts },
  ];
  for (const meta of tabMeta) {
    const btn = railButtons[meta.id];
    btn.className = `mc-rail-btn${meta.id === activeTab ? " mc-active" : ""}`;
    btn.title = meta.title;
    btn.innerHTML = meta.icon;
    btn.onclick = () => {
      if (activeTab === meta.id) {
        drawerOpen = !drawerOpen;
      } else {
        activeTab = meta.id;
        drawerOpen = true;
      }
      root.classList.toggle("mc-drawer-closed", !drawerOpen);
      for (const k of Object.keys(railButtons) as SidebarTab[]) {
        railButtons[k].classList.toggle("mc-active", drawerOpen && k === activeTab);
      }
      renderDrawer();
    };
    rail.appendChild(btn);
  }

  const railSpacer = document.createElement("div");
  railSpacer.className = "mc-rail-spacer";
  rail.appendChild(railSpacer);

  const railExportBtn = document.createElement("button");
  railExportBtn.className = "mc-rail-btn";
  railExportBtn.title = "Export Frame (PNG)";
  railExportBtn.innerHTML = ICONS.export;
  rail.appendChild(railExportBtn);

  // --- Left Drawer ---
  const drawer = document.createElement("aside");
  drawer.className = "mc-drawer";
  const drawerHeader = document.createElement("div");
  drawerHeader.className = "mc-drawer-header";
  const drawerTitle = document.createElement("span");
  const drawerSub = document.createElement("span");
  drawerSub.style.fontFamily = "ui-monospace, monospace";
  drawerSub.style.fontSize = "10px";
  drawerHeader.append(drawerTitle, drawerSub);
  const drawerBody = document.createElement("div");
  drawerBody.className = "mc-drawer-body";
  drawer.append(drawerHeader, drawerBody);

  // --- Center Stage ---
  const stage = document.createElement("main");
  stage.className = "mc-stage";

  const stageBar = document.createElement("div");
  stageBar.className = "mc-stage-bar";
  const stageTitle = document.createElement("div");
  stageTitle.className = "mc-stage-title";
  const stageDot = document.createElement("span");
  stageDot.style.display = "inline-flex";
  stageDot.style.alignItems = "center";
  stageDot.innerHTML = `<img src="${BEAST_LOGO_DATA_URL}" width="20" height="20" alt="Beast Canvas" style="border-radius:4px;display:block;object-fit:cover;" />`;
  // Ensure every consumer app gets the Beast Canvas favicon automatically if none is set
  if (!document.querySelector('link[rel="icon"]')) {
    const iconLink = document.createElement("link");
    iconLink.rel = "icon";
    iconLink.type = "image/jpeg";
    iconLink.href = BEAST_LOGO_DATA_URL;
    document.head.appendChild(iconLink);
  }
  const stageBrand = document.createElement("span");
  stageBrand.textContent = title;
  const stageSceneBadge = document.createElement("span");
  stageSceneBadge.className = "mc-badge";
  const stageTransBadge = document.createElement("span");
  stageTransBadge.className = "mc-badge";
  stageTransBadge.style.cssText =
    "display:none;background:rgba(167,139,250,0.2);border:1px solid rgba(167,139,250,0.55);color:#ddd6fe;font-weight:700;";
  stageTitle.append(stageDot, stageBrand, stageSceneBadge, stageTransBadge);

  const stageRight = document.createElement("div");
  stageRight.className = "mc-stage-right";

  const editModeBadge = document.createElement("span");
  editModeBadge.className = "mc-edit-badge";
  editModeBadge.textContent = "EDIT · Esc to exit";

  const editModeBtn = document.createElement("button");
  editModeBtn.className = "mc-stage-toggle";
  editModeBtn.textContent = "Edit";
  editModeBtn.title =
    "Toggle Edit Mode (E) — pauses animation, enables click-to-select & Bezier handles (Esc to exit)";

  const hudGridBtn = document.createElement("button");
  hudGridBtn.className = `mc-stage-toggle${hudGrid ? " mc-active" : ""}`;
  hudGridBtn.textContent = "Grid";
  hudGridBtn.title = "Toggle viewport grid & center crosshair";

  const hudSafeBtn = document.createElement("button");
  hudSafeBtn.className = `mc-stage-toggle${hudSafe ? " mc-active" : ""}`;
  hudSafeBtn.textContent = "Safe";
  hudSafeBtn.title = "Toggle action/title safe area guides";

  const hudNullsBtn = document.createElement("button");
  hudNullsBtn.className = `mc-stage-toggle${hudNulls ? " mc-active" : ""}`;
  hudNullsBtn.textContent = "Nulls";
  hudNullsBtn.title = "Toggle Null controller gizmos & labels (overlay only, excluded from export)";

  const hudObjectsBtn = document.createElement("button");
  hudObjectsBtn.className = `mc-stage-toggle${hudObjects ? " mc-active" : ""}`;
  hudObjectsBtn.textContent = "Objects";
  hudObjectsBtn.title = "Toggle object origins, outlines, lights & labels (overlay only)";

  const hudAxesBtn = document.createElement("button");
  hudAxesBtn.className = `mc-stage-toggle${hudAxes ? " mc-active" : ""}`;
  hudAxesBtn.textContent = "Axes";
  hudAxesBtn.title = "Toggle world X/Y center axes (overlay only)";

  const hudToggleBtn = document.createElement("button");
  hudToggleBtn.className = `mc-stage-toggle${hudVisible ? " mc-active" : ""}`;
  hudToggleBtn.textContent = "HUD";
  hudToggleBtn.title = "Toggle top bar mouse & frame HUD";

  const topHud = document.createElement("div");
  topHud.className = "mc-top-hud";
  const mouseBadge = document.createElement("span");
  mouseBadge.className = "mc-badge mc-badge-mouse";
  mouseBadge.title = "Live cursor coordinates in world space (center origin)";
  mouseBadge.textContent = "X: —  Y: —";
  const viewZoomBadge = document.createElement("span");
  viewZoomBadge.className = "mc-badge mc-badge-zoom";
  viewZoomBadge.title =
    "Viewport zoom (Wheel to zoom, Middle-drag / Alt+drag to pan, Dbl-click to reset)";
  viewZoomBadge.textContent = "100%";
  const resBadge = document.createElement("span");
  resBadge.className = "mc-badge mc-badge-res";
  resBadge.title = "Preview canvas resolution";
  resBadge.textContent = `${initWidth} × ${initHeight}`;
  const liveStatsBadge = document.createElement("span");
  liveStatsBadge.className = "mc-badge mc-badge-stats";
  liveStatsBadge.title = "Draw calls and frame render time";
  liveStatsBadge.textContent = "0 draws · 0.00ms";
  topHud.append(mouseBadge, viewZoomBadge, resBadge, liveStatsBadge);

  const updateMouseBadge = () => {
    if (!mouseInsideCanvas) {
      mouseBadge.textContent = heldAxis ? `X: —  Y: —  [${heldAxis.toUpperCase()}]` : "X: —  Y: —";
      return;
    }
    mouseBadge.textContent = heldAxis
      ? `X: ${mouseWorldX}  Y: ${mouseWorldY}  [${heldAxis.toUpperCase()}]`
      : `X: ${mouseWorldX}  Y: ${mouseWorldY}`;
  };

  const viewModeSel = document.createElement("select");
  viewModeSel.className = "mc-select";
  viewModeSel.style.width = "auto";
  viewModeSel.style.padding = "2px 6px";
  viewModeSel.style.fontSize = "11px";
  viewModeSel.title =
    "3D View Mode: Solid (Blinn-Phong lit), Wireframe mesh, Vertex points, or Normals";
  (
    [
      ["solid", "Solid"],
      ["solid-wire", "Solid + Wire"],
      ["wireframe", "Wireframe"],
      ["vertex", "Vertex"],
      ["normals", "Normals"],
    ] as const
  ).forEach(([val, lbl]) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = lbl;
    viewModeSel.appendChild(opt);
  });
  viewModeSel.onchange = () => {
    renderer.viewMode = viewModeSel.value as
      "solid" | "solid-wire" | "wireframe" | "vertex" | "normals";
    syncBezierHandles();
    renderCurrent();
  };

  const closeStudioBtn = document.createElement("button");
  closeStudioBtn.className = "mc-close-btn";
  closeStudioBtn.title = "Stop dev server and clear GPU & memory";
  closeStudioBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg><span>Close</span>`;

  let orbitMode = false;
  let orbitingCam = false;
  let panningCam = false;
  let orbitStartX = 0;
  let orbitStartY = 0;
  let savedCamPos: [number, number, number] | null = null;
  let savedCamRot: [number, number, number] | null = null;
  let savedCamTarget: [number, number, number] | null = null;

  const snapshotCamIfNeeded = () => {
    if (savedCamPos) return;
    savedCamPos = [camera.position.x(), camera.position.y(), camera.position.z()];
    savedCamRot = [camera.rotation.x(), camera.rotation.y(), camera.rotation.z()];
    savedCamTarget = camera.target
      ? [camera.target.x(), camera.target.y(), camera.target.z()]
      : null;
  };

  const resetOrbitCam = () => {
    if (savedCamPos && savedCamRot) {
      camera.position.set(savedCamPos[0], savedCamPos[1], savedCamPos[2]);
      camera.rotation.set(savedCamRot[0], savedCamRot[1], savedCamRot[2]);
      camera.target = savedCamTarget
        ? (camera.target?.set(savedCamTarget[0], savedCamTarget[1], savedCamTarget[2]) ?? null)
        : null;
    } else {
      camera.fitViewportHeight(ctx.height);
      camera.position.x(0);
      camera.position.y(0);
      camera.rotation.set(0, 0, 0);
      camera.target = null;
    }
    savedCamPos = null;
    savedCamRot = null;
    savedCamTarget = null;
    renderCurrent();
    syncBezierHandles();
  };

  const orbitCamBtn = document.createElement("button");
  orbitCamBtn.className = "mc-stage-toggle";
  orbitCamBtn.textContent = "Orbit";
  orbitCamBtn.title =
    "Toggle 3D Camera Orbit mode (Left-drag: Orbit, Shift-drag: Pan, Wheel: Dolly; or Right-drag anytime)";
  orbitCamBtn.onclick = () => {
    orbitMode = !orbitMode;
    orbitCamBtn.classList.toggle("mc-active", orbitMode);
    canvasArea.style.cursor = orbitMode ? "grab" : "";
  };

  const resetCamBtn = document.createElement("button");
  resetCamBtn.className = "mc-stage-toggle";
  resetCamBtn.textContent = "Reset";
  resetCamBtn.title = "Reset 3D camera & viewport zoom/pan (or Double-click canvas)";
  resetCamBtn.onclick = () => {
    viewZoom = 1;
    viewPanX = 0;
    viewPanY = 0;
    applyViewTransform();
    resetOrbitCam();
  };

  stageRight.append(
    viewModeSel,
    orbitCamBtn,
    resetCamBtn,
    editModeBadge,
    editModeBtn,
    hudToggleBtn,
    topHud,
    closeStudioBtn,
  );
  stageBar.append(stageTitle, stageRight);

  const canvasArea = document.createElement("div");
  canvasArea.className = "mc-canvas-area";
  canvasArea.style.backgroundColor = bgColorHex;
  const canvasWrap = document.createElement("div");
  canvasWrap.className = "mc-canvas-wrap";

  let canvasEl: HTMLCanvasElement;
  if (typeof canvasInput === "string") {
    const found = document.querySelector<HTMLCanvasElement>(canvasInput);
    if (!found) throw new Error(`Canvas not found: "${canvasInput}"`);
    canvasEl = found;
  } else if (canvasInput instanceof HTMLCanvasElement) {
    canvasEl = canvasInput;
  } else {
    canvasEl = document.createElement("canvas");
  }

  // Track live mouse coordinates over canvas for Top Bar HUD + direct drag-to-move selected shape
  // Viewport zoom (wheel) & pan (middle-drag / Alt+left-drag)
  let draggingShape = false;
  let isDraggingGizmo = false;
  let heldAxis: "x" | "y" | "z" | null = null;
  let dragStartShapeZ = 0;
  let dragStartMouseX = 0;
  let panningView = false;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let panViewStartX = 0;
  let panViewStartY = 0;
  let panViewOrigX = 0;
  let panViewOrigY = 0;

  const applyViewTransform = () => {
    canvasWrap.style.transform = `translate(${viewPanX}px, ${viewPanY}px) scale(${viewZoom})`;
    viewZoomBadge.textContent = `${Math.round(viewZoom * 100)}%`;
  };

  canvasArea.addEventListener("contextmenu", (e) => e.preventDefault());

  canvasArea.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (orbitMode) {
        snapshotCamIfNeeded();
        camera.dollyBy(e.deltaY * 0.85);
        renderCurrent();
        syncBezierHandles();
        return;
      }
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      viewZoom = Math.max(0.25, Math.min(4, viewZoom * factor));
      applyViewTransform();
    },
    { passive: false },
  );

  canvasArea.addEventListener("dblclick", () => {
    viewZoom = 1;
    viewPanX = 0;
    viewPanY = 0;
    applyViewTransform();
    if (orbitMode || savedCamPos) resetOrbitCam();
  });

  canvasArea.addEventListener("pointerdown", (e) => {
    // Right-drag or Left-drag in Orbit mode orbits/pans the real 3D camera
    if (e.button === 2 || (orbitMode && e.button === 0)) {
      e.preventDefault();
      snapshotCamIfNeeded();
      orbitStartX = e.clientX;
      orbitStartY = e.clientY;
      if (e.shiftKey) {
        panningCam = true;
      } else {
        orbitingCam = true;
      }
      canvasArea.style.cursor = "grabbing";
      canvasArea.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      e.preventDefault();
      panningView = true;
      panViewStartX = e.clientX;
      panViewStartY = e.clientY;
      panViewOrigX = viewPanX;
      panViewOrigY = viewPanY;
      canvasArea.style.cursor = "grabbing";
      canvasArea.setPointerCapture(e.pointerId);
      return;
    }
    // Left-clicking the backdrop outside the canvas clears selection
    if (e.button === 0 && e.target === canvasArea && selectedShape) {
      selectedShape = null;
      syncBezierHandles();
      if (drawerOpen) renderDrawer();
    }
  });
  canvasArea.addEventListener("pointermove", (e) => {
    if (orbitingCam) {
      const dx = e.clientX - orbitStartX;
      const dy = e.clientY - orbitStartY;
      orbitStartX = e.clientX;
      orbitStartY = e.clientY;
      camera.orbitBy(dx * 0.45, dy * 0.45);
      renderCurrent();
      syncBezierHandles();
      return;
    }
    if (panningCam) {
      const dx = e.clientX - orbitStartX;
      const dy = e.clientY - orbitStartY;
      orbitStartX = e.clientX;
      orbitStartY = e.clientY;
      camera.panBy(dx * 1.4, dy * 1.4);
      renderCurrent();
      syncBezierHandles();
      return;
    }
    if (panningView) {
      viewPanX = panViewOrigX + (e.clientX - panViewStartX);
      viewPanY = panViewOrigY + (e.clientY - panViewStartY);
      applyViewTransform();
    }
  });
  canvasArea.addEventListener("pointerup", () => {
    if (orbitingCam || panningCam) {
      orbitingCam = false;
      panningCam = false;
      canvasArea.style.cursor = orbitMode ? "grab" : "";
    }
    if (panningView) {
      panningView = false;
      canvasArea.style.cursor = orbitMode ? "grab" : "";
    }
  });

  // Dedicated Canvas 2 (`bitmaprenderer`) layered over Canvas 1 (`webgl2`) for all interactions & gizmos
  const interactionCanvas = new InteractionCanvas();
  const overlayEl = interactionCanvas.canvas;
  let activeGizmoHud: string | null = null;

  const setEditMode = (next: boolean) => {
    editMode = next;
    editModeBtn.classList.toggle("mc-active", editMode);
    editModeBadge.style.display = editMode ? "inline-block" : "none";
    if (editMode) {
      playing = false;
      audioTrack?.stop();
      updateTimelineUI();
    }
    syncBezierHandles();
  };
  editModeBtn.onclick = () => setEditMode(!editMode);

  const drawRoundedRect = (
    c2d: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
  ) => {
    const rr = Math.min(r, w * 0.5, h * 0.5);
    c2d.beginPath();
    c2d.moveTo(x + rr, y);
    c2d.arcTo(x + w, y, x + w, y + h, rr);
    c2d.arcTo(x + w, y + h, x, y + h, rr);
    c2d.arcTo(x, y + h, x, y, rr);
    c2d.arcTo(x, y, x + w, y, rr);
    c2d.closePath();
  };

  const drawSceneGizmos = (
    c2d: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D,
    toScreenFn: (wx: number, wy: number) => [number, number],
  ) => {
    const vm = renderer.viewMode;
    const showViewOverlay = vm !== "solid";

    // 1. World X / Y center axes
    if (hudAxes) {
      const [ox, oy] = toScreenFn(0, 0);
      c2d.save();
      c2d.lineWidth = 1.2;
      c2d.strokeStyle = "rgba(248,113,113,0.5)";
      c2d.beginPath();
      c2d.moveTo(0, oy);
      c2d.lineTo(ctx.width, oy);
      c2d.stroke();
      c2d.strokeStyle = "rgba(74,222,128,0.5)";
      c2d.beginPath();
      c2d.moveTo(ox, 0);
      c2d.lineTo(ox, ctx.height);
      c2d.stroke();
      c2d.fillStyle = "#f8fafc";
      c2d.beginPath();
      c2d.arc(ox, oy, 3.5, 0, Math.PI * 2);
      c2d.fill();
      c2d.font = "700 10px 'JetBrains Mono', ui-monospace, monospace";
      c2d.fillStyle = "#f87171";
      c2d.fillText("+X", ctx.width - 22, oy - 6);
      c2d.fillStyle = "#4ade80";
      c2d.fillText("+Y", ox + 6, 14);
      c2d.restore();
    }

    if (!hudNulls && !hudObjects && !showViewOverlay) return;

    const viewProj =
      hudObjects || showViewOverlay ? camera.getViewProjection(ctx.width, ctx.height) : null;

    const visit = (node: Shape) => {
      if (!node.visible) return;
      const wx = node.position.x();
      const wy = node.position.y();
      const [sx, sy] = toScreenFn(wx, wy);

      // Enhanced Null controller gizmo: dashed ring, rotated X/Y axes, diamond core & coordinate pill
      if (hudNulls && (node instanceof Null || node.name === "Null")) {
        const rotRad = (-node.rotation.z() * Math.PI) / 180;
        c2d.save();
        c2d.translate(sx, sy);

        // Outer dashed locator ring
        c2d.save();
        c2d.setLineDash([4, 4]);
        c2d.strokeStyle = "rgba(244,114,182,0.75)";
        c2d.lineWidth = 1.4;
        c2d.beginPath();
        c2d.arc(0, 0, 22, 0, Math.PI * 2);
        c2d.stroke();
        c2d.restore();

        // Rotated local X/Y axes
        c2d.save();
        c2d.rotate(rotRad);
        c2d.strokeStyle = "#f87171";
        c2d.lineWidth = 2;
        c2d.beginPath();
        c2d.moveTo(0, 0);
        c2d.lineTo(30, 0);
        c2d.stroke();
        c2d.strokeStyle = "#4ade80";
        c2d.beginPath();
        c2d.moveTo(0, 0);
        c2d.lineTo(0, -30);
        c2d.stroke();
        c2d.restore();

        // Glowing diamond core
        c2d.strokeStyle = "#f472b6";
        c2d.fillStyle = "rgba(244,114,182,0.28)";
        c2d.lineWidth = 1.8;
        c2d.beginPath();
        c2d.moveTo(0, -11);
        c2d.lineTo(11, 0);
        c2d.lineTo(0, 11);
        c2d.lineTo(-11, 0);
        c2d.closePath();
        c2d.fill();
        c2d.stroke();

        // Center pin
        c2d.fillStyle = "#fdf2f8";
        c2d.beginPath();
        c2d.arc(0, 0, 2.4, 0, Math.PI * 2);
        c2d.fill();

        // Label + live coordinate pill
        const label = `${node.name || "Null"} (${Math.round(wx)}, ${Math.round(wy)})`;
        c2d.font = "700 10px 'JetBrains Mono', ui-monospace, monospace";
        const tw = c2d.measureText(label).width;
        drawRoundedRect(c2d, 16, -26, tw + 10, 16, 4);
        c2d.fillStyle = "rgba(15,23,42,0.88)";
        c2d.fill();
        c2d.strokeStyle = "rgba(244,114,182,0.65)";
        c2d.lineWidth = 1;
        c2d.stroke();
        c2d.fillStyle = "#f9a8d4";
        c2d.textAlign = "left";
        c2d.textBaseline = "middle";
        c2d.fillText(label, 21, -18);
        c2d.restore();
      } else if (node instanceof Light && (hudObjects || showViewOverlay)) {
        c2d.save();
        c2d.strokeStyle = "#fde047";
        c2d.fillStyle = "rgba(253,224,71,0.22)";
        c2d.lineWidth = 1.5;
        c2d.beginPath();
        c2d.arc(sx, sy, 9, 0, Math.PI * 2);
        c2d.fill();
        c2d.stroke();
        c2d.font = "700 10px 'JetBrains Mono', ui-monospace, monospace";
        c2d.fillStyle = "#fef08a";
        c2d.textAlign = "left";
        c2d.textBaseline = "middle";
        c2d.fillText(node.name || "Light", sx + 13, sy - 8);
        c2d.restore();
      } else if (!(node instanceof Group) && (hudObjects || showViewOverlay) && viewProj) {
        const box = BBox.fromProjectedShape(
          node as unknown as Parameters<typeof BBox.fromProjectedShape>[0],
          getShapeWorldMatrix(node),
          viewProj,
          ctx.width,
          ctx.height,
        );
        c2d.save();
        if (vm === "wireframe" || vm === "solid-wire") {
          c2d.strokeStyle = "rgba(56,189,248,0.88)";
          c2d.lineWidth = 1.25;
          c2d.strokeRect(box.x, box.y, Math.max(2, box.width), Math.max(2, box.height));
          c2d.beginPath();
          c2d.moveTo(box.x, box.y);
          c2d.lineTo(box.x + box.width, box.y + box.height);
          c2d.stroke();
        } else if (vm === "vertex") {
          c2d.fillStyle = "#38bdf8";
          const pts: Array<[number, number]> = [
            [box.x, box.y],
            [box.x + box.width, box.y],
            [box.x + box.width, box.y + box.height],
            [box.x, box.y + box.height],
            [sx, sy],
          ];
          for (const [px, py] of pts) {
            c2d.beginPath();
            c2d.arc(px, py, 2.5, 0, Math.PI * 2);
            c2d.fill();
          }
        } else if (vm === "normals") {
          c2d.strokeStyle = "#f87171";
          c2d.lineWidth = 1.4;
          c2d.beginPath();
          c2d.moveTo(sx, sy);
          c2d.lineTo(sx + 16, sy);
          c2d.stroke();
          c2d.strokeStyle = "#4ade80";
          c2d.beginPath();
          c2d.moveTo(sx, sy);
          c2d.lineTo(sx, sy - 16);
          c2d.stroke();
          c2d.fillStyle = "#60a5fa";
          c2d.beginPath();
          c2d.arc(sx, sy, 3, 0, Math.PI * 2);
          c2d.fill();
        } else if (hudObjects) {
          c2d.setLineDash([3, 3]);
          c2d.strokeStyle = "rgba(56,189,248,0.45)";
          c2d.lineWidth = 1;
          c2d.strokeRect(box.x, box.y, Math.max(2, box.width), Math.max(2, box.height));
          c2d.setLineDash([]);
          c2d.strokeStyle = "rgba(56,189,248,0.8)";
          c2d.beginPath();
          c2d.moveTo(sx - 5, sy);
          c2d.lineTo(sx + 5, sy);
          c2d.moveTo(sx, sy - 5);
          c2d.lineTo(sx, sy + 5);
          c2d.stroke();
          if (node.name && node.name !== node.constructor.name) {
            c2d.font = "500 9px 'JetBrains Mono', ui-monospace, monospace";
            c2d.fillStyle = "rgba(186,230,253,0.9)";
            c2d.textAlign = "left";
            c2d.textBaseline = "bottom";
            c2d.fillText(node.name, box.x + 2, box.y - 2);
          }
        }
        c2d.restore();
      }

      for (const child of node.children) visit(child);
    };

    for (const rootShape of scene.shapes) visit(rootShape);

    if (showViewOverlay) {
      c2d.save();
      const tag = `VIEW: ${vm.toUpperCase()}`;
      c2d.font = "700 10px 'JetBrains Mono', ui-monospace, monospace";
      const tw = c2d.measureText(tag).width;
      drawRoundedRect(c2d, 10, 10, tw + 14, 20, 4);
      c2d.fillStyle = "rgba(15,23,42,0.85)";
      c2d.fill();
      c2d.strokeStyle = "#38bdf8";
      c2d.lineWidth = 1;
      c2d.stroke();
      c2d.fillStyle = "#7dd3fc";
      c2d.textAlign = "left";
      c2d.textBaseline = "middle";
      c2d.fillText(tag, 17, 20);
      c2d.restore();
    }
  };

  const syncBezierHandles = () => {
    const toScreen = (wx: number, wy: number): [number, number] => [
      ctx.width * 0.5 + wx,
      ctx.height * 0.5 - wy,
    ];

    if (!selectedShape) {
      activeGizmoHud = null;
      if (!hudNulls && !hudObjects && !hudAxes && renderer.viewMode === "solid") {
        interactionCanvas.clear();
        return;
      }
      interactionCanvas.present(ctx.width, ctx.height, (c2d) => {
        c2d.lineJoin = "round";
        c2d.lineCap = "round";
        drawSceneGizmos(c2d, toScreen);
      });
      return;
    }

    const shape = selectedShape;
    const cx = shape.position.x();
    const cy = shape.position.y();

    const pBox = BBox.fromProjectedShape(
      shape as unknown as Parameters<typeof BBox.fromProjectedShape>[0],
      getShapeWorldMatrix(shape),
      camera.getViewProjection(ctx.width, ctx.height),
      ctx.width,
      ctx.height,
    );

    interactionCanvas.present(ctx.width, ctx.height, (c2d, _vw, _vh, registerHandle) => {
      c2d.lineJoin = "round";
      c2d.lineCap = "round";
      drawSceneGizmos(c2d, toScreen);

      // If Edit Mode is OFF, draw crisp projected BBox selection outline + corner squares + name/size labels
      if (!editMode) {
        const pad = 4;
        const bx = pBox.x - pad;
        const by = pBox.y - pad;
        const bw = Math.max(8, pBox.width + pad * 2);
        const bh = Math.max(8, pBox.height + pad * 2);

        drawRoundedRect(c2d, bx, by, bw, bh, 2);
        c2d.fillStyle = "rgba(51,166,255,0.06)";
        c2d.fill();
        c2d.save();
        c2d.setLineDash([6, 4]);
        c2d.strokeStyle = "rgba(51,166,255,0.85)";
        c2d.lineWidth = 1.5;
        c2d.stroke();
        c2d.restore();

        const hs = 6;
        const corners: Array<[number, number]> = [
          [bx, by],
          [bx + bw, by],
          [bx + bw, by + bh],
          [bx, by + bh],
        ];
        for (const [px, py] of corners) {
          c2d.fillStyle = "#0b1120";
          c2d.strokeStyle = "#52bbff";
          c2d.lineWidth = 1.5;
          c2d.fillRect(px - hs * 0.5, py - hs * 0.5, hs, hs);
          c2d.strokeRect(px - hs * 0.5, py - hs * 0.5, hs, hs);
        }

        c2d.font = "700 13px 'JetBrains Mono', ui-monospace, monospace";
        c2d.fillStyle = "#52bbff";
        c2d.textAlign = "left";
        c2d.textBaseline = "bottom";
        c2d.fillText(`${shape.name || shape.constructor.name}`, bx + 2, by - 5);

        c2d.font = "500 11px 'JetBrains Mono', ui-monospace, monospace";
        c2d.fillStyle = "rgba(148,163,184,0.95)";
        c2d.textAlign = "center";
        c2d.textBaseline = "top";
        c2d.fillText(
          `${Math.round(pBox.width)} × ${Math.round(pBox.height)}`,
          bx + bw * 0.5,
          by + bh + 6,
        );
        return;
      }

      // --- BezierCurve dedicated control handles ---
      if (shape instanceof BezierCurve) {
        const curve = shape;
        const s0 = toScreen(cx + curve.p0[0], cy + curve.p0[1]);
        const s1 = toScreen(cx + curve.p1[0], cy + curve.p1[1]);
        const s2 = toScreen(cx + curve.p2[0], cy + curve.p2[1]);
        const s3 = toScreen(cx + curve.p3[0], cy + curve.p3[1]);

        c2d.save();
        c2d.setLineDash([4, 3]);
        c2d.strokeStyle = "rgba(255,255,255,0.48)";
        c2d.lineWidth = 1.25;
        c2d.beginPath();
        c2d.moveTo(s0[0], s0[1]);
        c2d.lineTo(s1[0], s1[1]);
        c2d.moveTo(s3[0], s3[1]);
        c2d.lineTo(s2[0], s2[1]);
        c2d.stroke();
        c2d.restore();

        const handleDefs: {
          key: "p0" | "p1" | "p2" | "p3";
          pos: [number, number];
          color: string;
        }[] = [
          { key: "p0", pos: s0, color: "#33a6ff" },
          { key: "p1", pos: s1, color: "#f87171" },
          { key: "p2", pos: s2, color: "#4ade80" },
          { key: "p3", pos: s3, color: "#33a6ff" },
        ];
        for (const def of handleDefs) {
          c2d.beginPath();
          c2d.arc(def.pos[0], def.pos[1], 6.5, 0, Math.PI * 2);
          c2d.fillStyle = def.color;
          c2d.fill();
          c2d.strokeStyle = "#0b1120";
          c2d.lineWidth = 1.6;
          c2d.stroke();

          registerHandle({
            id: `bezier:${def.key}`,
            cursor: "grab",
            hitTest: (sx, sy) => Math.hypot(sx - def.pos[0], sy - def.pos[1]) <= 11,
            onDrag: (wx, wy) => {
              curve[def.key] = [
                Math.round(wx - curve.position.x()),
                Math.round(wy - curve.position.y()),
              ];
              return `${def.key.toUpperCase()}: ${curve[def.key][0]}, ${curve[def.key][1]}`;
            },
          });
        }
        return;
      }

      // --- Upgraded Pro Transform Gizmo on `bitmaprenderer` Canvas ---
      const bx = pBox.x;
      const by = pBox.y;
      const bw = Math.max(12, pBox.width);
      const bh = Math.max(12, pBox.height);
      const ox = bx + bw * 0.5;
      const oy = by + bh * 0.5;

      const startX = cx;
      const startY = cy;
      const startZ = shape.position.z();
      const startSx = shape.scale.x();
      const startSy = shape.scale.y();
      const startSz = shape.scale.z();
      const startRx = shape.rotation.x();
      const startRy = shape.rotation.y();
      const startDist = Math.max(12, Math.hypot(bw * 0.5, bh * 0.5));
      const baseHalfW = Math.max(6, bw * 0.5);
      const baseHalfH = Math.max(6, bh * 0.5);

      // Optional Blender-style axis-lock guide line while holding X / Y / Z
      if (heldAxis) {
        c2d.save();
        c2d.setLineDash([8, 6]);
        c2d.lineWidth = 1.25;
        if (heldAxis === "x") {
          c2d.strokeStyle = "rgba(248,113,113,0.55)";
          c2d.beginPath();
          c2d.moveTo(0, oy);
          c2d.lineTo(ctx.width, oy);
          c2d.stroke();
        } else if (heldAxis === "y") {
          c2d.strokeStyle = "rgba(74,222,128,0.55)";
          c2d.beginPath();
          c2d.moveTo(ox, 0);
          c2d.lineTo(ox, ctx.height);
          c2d.stroke();
        } else {
          c2d.strokeStyle = "rgba(96,165,250,0.55)";
          c2d.beginPath();
          c2d.arc(ox, oy, Math.max(bw, bh) * 0.65 + 36, 0, Math.PI * 2);
          c2d.stroke();
        }
        c2d.restore();
      }

      // Subtle tinted BBox frame
      drawRoundedRect(c2d, bx, by, bw, bh, 2);
      c2d.fillStyle = "rgba(56,189,248,0.05)";
      c2d.fill();
      c2d.save();
      c2d.setLineDash([6, 3]);
      c2d.strokeStyle = "rgba(56,189,248,0.82)";
      c2d.lineWidth = 1.4;
      c2d.stroke();
      c2d.restore();

      // Subtle rotation guide ring
      const rotRadius = Math.min(Math.max(bw, bh) * 0.5 + 28, 180);
      c2d.save();
      c2d.setLineDash([3, 4]);
      c2d.strokeStyle = "rgba(251,191,36,0.28)";
      c2d.lineWidth = 1;
      c2d.beginPath();
      c2d.arc(ox, oy, rotRadius, 0, Math.PI * 2);
      c2d.stroke();
      c2d.restore();

      // 4 Corner Scale Handles (Shift locks uniform aspect ratio)
      const cornerDefs: Array<{ x: number; y: number; cursor: string }> = [
        { x: bx, y: by, cursor: "nwse-resize" },
        { x: bx + bw, y: by, cursor: "nesw-resize" },
        { x: bx + bw, y: by + bh, cursor: "nwse-resize" },
        { x: bx, y: by + bh, cursor: "nesw-resize" },
      ];
      cornerDefs.forEach((c, idx) => {
        drawRoundedRect(c2d, c.x - 5.5, c.y - 5.5, 11, 11, 2);
        c2d.fillStyle = "#a78bfa";
        c2d.fill();
        c2d.strokeStyle = "#0b1120";
        c2d.lineWidth = 1.5;
        c2d.stroke();

        registerHandle({
          id: `gizmo:corner:${idx}`,
          cursor: c.cursor,
          hitTest: (sx, sy) => Math.abs(sx - c.x) <= 9 && Math.abs(sy - c.y) <= 9,
          onDrag: (wx, wy, swx, _swy, ev) => {
            if (heldAxis === "x") {
              const fx = Math.max(0.1, Math.abs(wx - cx) / baseHalfW);
              shape.scale.x(Number((startSx * fx).toFixed(2)));
              return `Scale X: ${(startSx * fx).toFixed(2)}×`;
            }
            if (heldAxis === "y") {
              const fy = Math.max(0.1, Math.abs(wy - cy) / baseHalfH);
              shape.scale.y(Number((startSy * fy).toFixed(2)));
              return `Scale Y: ${(startSy * fy).toFixed(2)}×`;
            }
            if (heldAxis === "z") {
              const fz = Math.max(0.1, 1 + (wx - swx) / 140);
              shape.scale.z(Number((startSz * fz).toFixed(2)));
              return `Scale Z: ${(startSz * fz).toFixed(2)}×`;
            }
            if (ev.shiftKey) {
              const curDist = Math.max(8, Math.hypot(wx - cx, wy - cy));
              const factor = Math.max(0.1, curDist / startDist);
              shape.scale.x(Number((startSx * factor).toFixed(2)));
              shape.scale.y(Number((startSy * factor).toFixed(2)));
              return `Scale: ${(startSx * factor).toFixed(2)}× (uniform)`;
            }
            const fx = Math.max(0.1, Math.abs(wx - cx) / baseHalfW);
            const fy = Math.max(0.1, Math.abs(wy - cy) / baseHalfH);
            shape.scale.x(Number((startSx * fx).toFixed(2)));
            shape.scale.y(Number((startSy * fy).toFixed(2)));
            return `Scale: ${(startSx * fx).toFixed(2)}×, ${(startSy * fy).toFixed(2)}×`;
          },
        });
      });

      // 4 Edge Midpoint Axis-Scale Bars
      const edgeDefs: Array<{ x: number; y: number; axis: "x" | "y"; cursor: string }> = [
        { x: bx + bw, y: oy, axis: "x", cursor: "ew-resize" },
        { x: bx, y: oy, axis: "x", cursor: "ew-resize" },
        { x: ox, y: by, axis: "y", cursor: "ns-resize" },
        { x: ox, y: by + bh, axis: "y", cursor: "ns-resize" },
      ];
      edgeDefs.forEach((ed, idx) => {
        const w = ed.axis === "x" ? 6 : 16;
        const h = ed.axis === "x" ? 16 : 6;
        drawRoundedRect(c2d, ed.x - w * 0.5, ed.y - h * 0.5, w, h, 2);
        c2d.fillStyle = ed.axis === "x" ? "#f87171" : "#4ade80";
        c2d.fill();
        c2d.strokeStyle = "#0b1120";
        c2d.lineWidth = 1.2;
        c2d.stroke();

        registerHandle({
          id: `gizmo:edge:${idx}`,
          cursor: ed.cursor,
          hitTest: (sx, sy) =>
            Math.abs(sx - ed.x) <= w * 0.5 + 6 && Math.abs(sy - ed.y) <= h * 0.5 + 6,
          onDrag: (wx, wy) => {
            if (ed.axis === "x") {
              const fx = Math.max(0.1, Math.abs(wx - cx) / baseHalfW);
              shape.scale.x(Number((startSx * fx).toFixed(2)));
              return `Scale X: ${(startSx * fx).toFixed(2)}×`;
            }
            const fy = Math.max(0.1, Math.abs(wy - cy) / baseHalfH);
            shape.scale.y(Number((startSy * fy).toFixed(2)));
            return `Scale Y: ${(startSy * fy).toFixed(2)}×`;
          },
        });
      });

      // X-axis Move arrow (Red)
      const axisLen = 62;
      c2d.strokeStyle = "#f87171";
      c2d.lineWidth = 2.6;
      c2d.beginPath();
      c2d.moveTo(ox, oy);
      c2d.lineTo(ox + axisLen, oy);
      c2d.stroke();
      c2d.fillStyle = "#f87171";
      c2d.beginPath();
      c2d.moveTo(ox + axisLen + 12, oy);
      c2d.lineTo(ox + axisLen - 2, oy - 6.5);
      c2d.lineTo(ox + axisLen - 2, oy + 6.5);
      c2d.closePath();
      c2d.fill();
      c2d.strokeStyle = "#0b1120";
      c2d.lineWidth = 1.2;
      c2d.stroke();

      registerHandle({
        id: "gizmo:x",
        cursor: "ew-resize",
        hitTest: (sx, sy) => sx >= ox + 12 && sx <= ox + axisLen + 16 && Math.abs(sy - oy) <= 10,
        onDrag: (wx, _wy, swx) => {
          const nx = Math.round(startX + (wx - swx));
          shape.position.x(nx);
          return `Move X: ${nx} px  (Δ${nx - Math.round(startX)})`;
        },
      });

      // Y-axis Move arrow (Green)
      c2d.strokeStyle = "#4ade80";
      c2d.lineWidth = 2.6;
      c2d.beginPath();
      c2d.moveTo(ox, oy);
      c2d.lineTo(ox, oy - axisLen);
      c2d.stroke();
      c2d.fillStyle = "#4ade80";
      c2d.beginPath();
      c2d.moveTo(ox, oy - axisLen - 12);
      c2d.lineTo(ox - 6.5, oy - axisLen + 2);
      c2d.lineTo(ox + 6.5, oy - axisLen + 2);
      c2d.closePath();
      c2d.fill();
      c2d.strokeStyle = "#0b1120";
      c2d.lineWidth = 1.2;
      c2d.stroke();

      registerHandle({
        id: "gizmo:y",
        cursor: "ns-resize",
        hitTest: (sx, sy) => sy <= oy - 12 && sy >= oy - axisLen - 16 && Math.abs(sx - ox) <= 10,
        onDrag: (_wx, wy, _swx, swy) => {
          const ny = Math.round(startY + (wy - swy));
          shape.position.y(ny);
          return `Move Y: ${ny} px  (Δ${ny - Math.round(startY)})`;
        },
      });

      // Rotate Handle (Amber circle above bounding box; Shift snaps to 15°)
      const rotY = by - 32;
      c2d.strokeStyle = "rgba(251,191,36,0.85)";
      c2d.lineWidth = 1.6;
      c2d.beginPath();
      c2d.moveTo(ox, by);
      c2d.lineTo(ox, rotY);
      c2d.stroke();
      c2d.beginPath();
      c2d.arc(ox, rotY, 7, 0, Math.PI * 2);
      c2d.fillStyle = "#fbbf24";
      c2d.fill();
      c2d.strokeStyle = "#0b1120";
      c2d.lineWidth = 1.5;
      c2d.stroke();

      registerHandle({
        id: "gizmo:rot",
        cursor: "grab",
        hitTest: (sx, sy) => Math.hypot(sx - ox, sy - rotY) <= 11,
        onDrag: (wx, wy, swx, swy, ev) => {
          if (heldAxis === "x") {
            let deg = startRx + (wy - swy) * 0.7;
            deg = ev.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
            shape.rotation.x(deg);
            return `Rotate X: ${deg}°${ev.shiftKey ? " (snap)" : ""}`;
          }
          if (heldAxis === "y") {
            let deg = startRy + (wx - swx) * 0.7;
            deg = ev.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
            shape.rotation.y(deg);
            return `Rotate Y: ${deg}°${ev.shiftKey ? " (snap)" : ""}`;
          }
          let deg = (Math.atan2(wy - cy, wx - cx) * 180) / Math.PI - 90;
          deg = ev.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
          shape.rotation.z(deg);
          return `Rotate Z: ${deg}°${ev.shiftKey ? " (snap)" : ""}`;
        },
      });

      // Free XY Center Handle (respects held X / Y / Z axis lock!)
      drawRoundedRect(c2d, ox - 7, oy - 7, 14, 14, 3);
      c2d.fillStyle = "rgba(56,189,248,0.88)";
      c2d.fill();
      c2d.strokeStyle = "#0b1120";
      c2d.lineWidth = 1.5;
      c2d.stroke();

      registerHandle({
        id: "gizmo:center",
        cursor: "move",
        hitTest: (sx, sy) => Math.abs(sx - ox) <= 11 && Math.abs(sy - oy) <= 11,
        onDrag: (wx, wy, swx, swy) => {
          const dx = wx - swx;
          const dy = wy - swy;
          if (heldAxis === "x") {
            const nx = Math.round(startX + dx);
            shape.position.x(nx);
            return `Lock X: ${nx} px (Δ${Math.round(dx)})`;
          }
          if (heldAxis === "y") {
            const ny = Math.round(startY + dy);
            shape.position.y(ny);
            return `Lock Y: ${ny} px (Δ${Math.round(dy)})`;
          }
          if (heldAxis === "z") {
            const nz = Math.round(startZ + dx * 1.5);
            shape.position.z(nz);
            return `Lock Z: ${nz} px (Δ${Math.round(dx * 1.5)})`;
          }
          const nx = Math.round(startX + dx);
          const ny = Math.round(startY + dy);
          shape.position.x(nx);
          shape.position.y(ny);
          return `Pos: ${nx}, ${ny} px`;
        },
      });

      // Crisp live HUD pill drawn on Canvas 2
      const hudText =
        activeGizmoHud ??
        `${shape.name || shape.constructor.name}  •  ${Math.round(pBox.width)} × ${Math.round(pBox.height)}`;
      c2d.font = "700 12px 'JetBrains Mono', ui-monospace, monospace";
      const tw = c2d.measureText(hudText).width;
      const pw = tw + 16;
      const ph = 22;
      const px = ox - pw * 0.5;
      const py = by + bh + 10;
      drawRoundedRect(c2d, px, py, pw, ph, 6);
      c2d.fillStyle = "rgba(11,17,32,0.88)";
      c2d.fill();
      c2d.strokeStyle = "rgba(56,189,248,0.45)";
      c2d.lineWidth = 1;
      c2d.stroke();
      c2d.fillStyle = "#e0f2fe";
      c2d.textAlign = "center";
      c2d.textBaseline = "middle";
      c2d.fillText(hudText, ox, py + ph * 0.5);
    });
  };

  const hitTestShape = (wx: number, wy: number): Shape | null => {
    const svgX = ctx.width * 0.5 + wx;
    const svgY = ctx.height * 0.5 - wy;
    const vp = camera.getViewProjection(ctx.width, ctx.height);

    // Collect all visible leaf shapes recursively (so Group children are clickable!)
    const leaves: Shape[] = [];
    const walk = (node: Shape) => {
      if (!node.visible || node.opacity() <= 0.001) return;
      if (!(node instanceof Group) && !(node instanceof GridFloor)) {
        leaves.push(node);
      }
      for (const child of node.children) walk(child);
    };
    for (const rootShape of scene.shapes) walk(rootShape);

    for (let i = leaves.length - 1; i >= 0; i--) {
      const s = leaves[i];
      const box = BBox.fromProjectedShape(
        s as unknown as Parameters<typeof BBox.fromProjectedShape>[0],
        getShapeWorldMatrix(s),
        vp,
        ctx.width,
        ctx.height,
      ).expand(8);
      if (svgX >= box.left && svgX <= box.right && svgY >= box.bottom && svgY <= box.top) {
        return s;
      }
    }
    return null;
  };

  // All pointer interaction runs on Canvas 2 (`bitmaprenderer` overlay),
  // leaving Canvas 1 (`webgl2`) strictly for rendering & clean exports.
  let activeHandle: InteractionHandle | null = null;
  let handleStartWx = 0;
  let handleStartWy = 0;

  const toOverlayCoords = (e: PointerEvent) => {
    const rect = overlayEl.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width);
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height);
    return {
      sx: nx * ctx.width,
      sy: ny * ctx.height,
      wx: (nx - 0.5) * ctx.width,
      wy: (0.5 - ny) * ctx.height,
    };
  };

  overlayEl.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || e.altKey || isDraggingGizmo) return;
    const { sx, sy, wx, wy } = toOverlayCoords(e);

    // 1. Check active gizmo / Bezier handles registered on the bitmaprenderer canvas first
    if (editMode && selectedShape) {
      const handle = interactionCanvas.hitTestHandle(sx, sy);
      if (handle) {
        e.stopPropagation();
        e.preventDefault();
        activeHandle = handle;
        isDraggingGizmo = true;
        handleStartWx = wx;
        handleStartWy = wy;
        overlayEl.style.cursor = handle.cursor === "grab" ? "grabbing" : handle.cursor;
        const onMove = (ev: PointerEvent) => {
          if (!activeHandle) return;
          const pt = toOverlayCoords(ev);
          mouseWorldX = Math.round(pt.wx);
          mouseWorldY = Math.round(pt.wy);
          mouseInsideCanvas = true;
          updateMouseBadge();
          const msg = activeHandle.onDrag(pt.wx, pt.wy, handleStartWx, handleStartWy, ev);
          activeGizmoHud = typeof msg === "string" ? msg : null;
          for (const fn of valueUpdaters) fn();
          renderCurrent();
        };
        const onUp = () => {
          activeHandle = null;
          activeGizmoHud = null;
          isDraggingGizmo = false;
          overlayEl.style.cursor = "";
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", onUp);
          window.removeEventListener("pointercancel", onUp);
          syncBezierHandles();
          if (activeTab === "generator" && drawerOpen) renderDrawer();
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
        return;
      }
    }

    // 2. Hit-test scene shapes (recursive across Groups via projected BBox)
    const hit = hitTestShape(wx, wy);
    if (!hit) {
      if (selectedShape) {
        selectedShape = null;
        syncBezierHandles();
        if (drawerOpen) renderDrawer();
      }
      return;
    }

    if (hit !== selectedShape) {
      selectedShape = hit;
      syncBezierHandles();
      if (drawerOpen) renderDrawer();
    }

    // Only allow direct drag-to-move when Edit Mode is active
    if (!editMode) return;
    dragOffsetX = hit.position.x() - wx;
    dragOffsetY = hit.position.y() - wy;
    dragStartShapeZ = hit.position.z();
    dragStartMouseX = wx;
    draggingShape = true;
    overlayEl.setPointerCapture(e.pointerId);
    overlayEl.style.cursor = "grabbing";
  });

  overlayEl.addEventListener("pointermove", (e) => {
    const { sx, sy, wx, wy } = toOverlayCoords(e);
    mouseWorldX = Math.round(wx);
    mouseWorldY = Math.round(wy);
    mouseInsideCanvas = true;
    updateMouseBadge();

    if (draggingShape && selectedShape) {
      if (heldAxis === "x") {
        selectedShape.position.x(Math.round(mouseWorldX + dragOffsetX));
      } else if (heldAxis === "y") {
        selectedShape.position.y(Math.round(mouseWorldY + dragOffsetY));
      } else if (heldAxis === "z") {
        selectedShape.position.z(
          Math.round(dragStartShapeZ + (mouseWorldX - dragStartMouseX) * 1.5),
        );
      } else {
        selectedShape.position.x(Math.round(mouseWorldX + dragOffsetX));
        selectedShape.position.y(Math.round(mouseWorldY + dragOffsetY));
      }
      for (const fn of valueUpdaters) fn();
      renderCurrent();
      if (activeTab === "generator" && drawerOpen) renderDrawer();
      return;
    }

    if (!isDraggingGizmo && editMode && selectedShape) {
      const hovered = interactionCanvas.hitTestHandle(sx, sy);
      overlayEl.style.cursor = hovered ? hovered.cursor : "";
    } else if (!isDraggingGizmo) {
      overlayEl.style.cursor = "";
    }
  });

  overlayEl.addEventListener("pointerup", () => {
    if (draggingShape) {
      draggingShape = false;
      overlayEl.style.cursor = "";
    }
  });

  overlayEl.addEventListener("pointerleave", () => {
    mouseInsideCanvas = false;
    updateMouseBadge();
    if (!isDraggingGizmo && !draggingShape) {
      overlayEl.style.cursor = "";
    }
  });

  // Viewport guides only (NO floating HUD pill inside preview window)
  const hudOverlay = document.createElement("div");
  hudOverlay.className = "mc-hud-overlay";
  const hudGridEl = document.createElement("div");
  hudGridEl.className = "mc-hud-grid";
  const hudSafeEl = document.createElement("div");
  hudSafeEl.className = "mc-hud-safe";
  hudOverlay.append(hudGridEl, hudSafeEl);

  const syncHudOverlay = () => {
    hudGridEl.style.display = hudGrid ? "block" : "none";
    hudSafeEl.style.display = hudSafe ? "block" : "none";
    topHud.style.display = hudVisible ? "flex" : "none";
    hudGridBtn.classList.toggle("mc-active", hudGrid);
    hudSafeBtn.classList.toggle("mc-active", hudSafe);
    hudNullsBtn.classList.toggle("mc-active", hudNulls);
    hudObjectsBtn.classList.toggle("mc-active", hudObjects);
    hudAxesBtn.classList.toggle("mc-active", hudAxes);
    hudToggleBtn.classList.toggle("mc-active", hudVisible);
  };
  syncHudOverlay();

  canvasWrap.append(canvasEl, hudOverlay, interactionCanvas.canvas);
  interactionCanvas.resize(initWidth, initHeight);

  // Optional transparent WebGPU compute overlay canvas layered above WebGL2 & below interactionCanvas
  let studioGpuCanvas: HTMLCanvasElement | null = null;
  let studioGpuCtx: WebGPUContext | null = null;
  let studioGpuHadContent = false;
  if (isWebGPUSupported()) {
    studioGpuCanvas = document.createElement("canvas");
    studioGpuCanvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
    studioGpuCanvas.width = canvasEl.width;
    studioGpuCanvas.height = canvasEl.height;
    canvasWrap.insertBefore(studioGpuCanvas, hudOverlay);
    void WebGPUContext.create(studioGpuCanvas, {
      dpr: options.dpr ?? (window.devicePixelRatio || 1),
      alphaMode: "premultiplied",
    })
      .then((gpu) => {
        studioGpuCtx = gpu;
        gpu.resize(initWidth, initHeight);
        renderCurrent();
      })
      .catch(() => {
        studioGpuCanvas?.remove();
        studioGpuCanvas = null;
      });
  }
  canvasArea.appendChild(canvasWrap);
  stage.append(stageBar, canvasArea);

  // --- Bottom Timeline ---
  const timeline = document.createElement("section");
  timeline.className = "mc-timeline";

  const transport = document.createElement("div");
  transport.className = "mc-transport";

  const tLeft = document.createElement("div");
  tLeft.className = "mc-transport-left";
  const timeEl = document.createElement("span");
  timeEl.className = "mc-time";
  const frameEl = document.createElement("span");
  frameEl.className = "mc-frame";
  tLeft.append(timeEl, frameEl);

  const tCenter = document.createElement("div");
  tCenter.className = "mc-transport-center";

  const startBtn = document.createElement("button");
  startBtn.className = "mc-ctrl";
  startBtn.title = "Restart (R / Home)";
  startBtn.innerHTML = ICONS.skipStart;

  const prevBtn = document.createElement("button");
  prevBtn.className = "mc-ctrl";
  prevBtn.title = "Previous Frame (←)";
  prevBtn.innerHTML = ICONS.prevFrame;

  const playBtn = document.createElement("button");
  playBtn.className = "mc-ctrl mc-ctrl-play";
  playBtn.title = "Play / Pause (Space)";
  playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;

  const nextBtn = document.createElement("button");
  nextBtn.className = "mc-ctrl";
  nextBtn.title = "Next Frame (→)";
  nextBtn.innerHTML = ICONS.nextFrame;

  const endBtn = document.createElement("button");
  endBtn.className = "mc-ctrl";
  endBtn.title = "Go to End (End)";
  endBtn.innerHTML = ICONS.skipEnd;

  const loopBtn = document.createElement("button");
  loopBtn.className = `mc-ctrl${loop ? " mc-active" : ""}`;
  loopBtn.title = "Toggle Loop";
  loopBtn.innerHTML = ICONS.loop;

  tCenter.append(startBtn, prevBtn, playBtn, nextBtn, endBtn, loopBtn);

  const tRight = document.createElement("div");
  tRight.className = "mc-transport-right";

  const speedSelect = document.createElement("select");
  speedSelect.className = "mc-select";
  speedSelect.style.width = "62px";
  speedSelect.title = "Playback speed";
  for (const s of [0.25, 0.5, 1, 2]) {
    const opt = document.createElement("option");
    opt.value = String(s);
    opt.textContent = `${s}x`;
    if (s === 1) opt.selected = true;
    speedSelect.appendChild(opt);
  }

  const fpsSelect = document.createElement("select");
  fpsSelect.className = "mc-select";
  fpsSelect.style.width = "70px";
  for (const rate of [24, 30, 60, 120]) {
    const opt = document.createElement("option");
    opt.value = String(rate);
    opt.textContent = `${rate} fps`;
    if (rate === fps) opt.selected = true;
    fpsSelect.appendChild(opt);
  }

  const makePlaylineBtn = (label: string, title: string, onClick: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "mc-stage-toggle";
    b.textContent = label;
    b.title = title;
    b.onclick = onClick;
    return b;
  };
  const fitZoomBtn = makePlaylineBtn("Fit", "Reset viewport & timeline zoom (100%)", () => {
    viewZoom = 1;
    viewPanX = 0;
    viewPanY = 0;
    applyViewTransform();
    applyTimelineScale(1);
  });
  viewZoomBadge.style.cursor = "pointer";
  viewZoomBadge.onclick = () => {
    viewZoom = 1;
    viewPanX = 0;
    viewPanY = 0;
    applyViewTransform();
  };
  tRight.append(fitZoomBtn, speedSelect, fpsSelect);
  transport.append(tLeft, tCenter, tRight);

  // Multi-track scrollable & zoomable lanes (Motion Canvas style)
  const tracksShell = document.createElement("div");
  tracksShell.className = "mc-tracks-shell";

  const trackHeaders = document.createElement("div");
  trackHeaders.className = "mc-track-headers";
  const thRuler = document.createElement("div");
  thRuler.className = "mc-th-ruler";
  const zoomBadge = document.createElement("span");
  zoomBadge.textContent = "1.0x";
  thRuler.innerHTML = `<span>Frames</span>`;
  thRuler.appendChild(zoomBadge);
  const thEvents = document.createElement("div");
  thEvents.className = "mc-th-row";
  thEvents.style.height = "24px";
  thEvents.style.fontSize = "10px";
  thEvents.textContent = "Events";
  const thScenes = document.createElement("div");
  thScenes.className = "mc-th-row";
  thScenes.textContent = "Scenes";
  trackHeaders.append(thRuler, thEvents, thScenes);

  // --- Multi-Audio Tracks (waveform, mute, volume slider, drag-to-pan offset) ---
  interface StudioAudioEntry {
    track: AudioTrack;
    label: string;
    lane: HTMLDivElement;
    canvas: HTMLCanvasElement;
    clipLabel: HTMLSpanElement;
    muteBtn: HTMLButtonElement;
    volSlider: HTMLInputElement;
    color: string;
  }

  const audioPalette = ["#38bdf8", "#f472b6", "#4ade80", "#fbbf24", "#a78bfa"];
  const rawAudioInputs: StudioAudioInput[] = audioOption
    ? Array.isArray(audioOption)
      ? audioOption
      : [audioOption]
    : [];

  const audioEntries: StudioAudioEntry[] = [];
  const audioLanes: HTMLDivElement[] = [];

  const drawEntryWaveform = (entry: StudioAudioEntry) => {
    const w = Math.max(
      80,
      entry.lane.clientWidth || trackLanes.clientWidth || timelineScroll.clientWidth || 600,
    );
    const h = 44;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (entry.canvas.width !== Math.round(w * dpr) || entry.canvas.height !== Math.round(h * dpr)) {
      entry.canvas.width = Math.round(w * dpr);
      entry.canvas.height = Math.round(h * dpr);
    }
    const c2d = entry.canvas.getContext("2d");
    if (!c2d) return;
    c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    c2d.clearRect(0, 0, w, h);

    const { track } = entry;
    if (!track.loaded || track.peaks.length === 0) {
      entry.clipLabel.textContent = `${entry.label} · Loading…`;
      return;
    }

    const offsetStr =
      Math.abs(track.offsetSeconds) > 0.01
        ? ` · ${track.offsetSeconds >= 0 ? "+" : ""}${track.offsetSeconds.toFixed(2)}s`
        : "";
    entry.clipLabel.textContent = `${entry.label} (${track.duration.toFixed(1)}s)${offsetStr}`;

    const peaks = track.peaks;
    const audioDur = Math.max(0.01, track.duration);
    const visibleDur = Math.max(0.01, totalDuration);
    const playedPx = Math.min(w, (currentTime / visibleDur) * w);
    const midY = h * 0.56;
    const maxAmp = h * 0.34 * (track.muted ? 0.4 : Math.max(0.2, track.volume));
    const bars = Math.min(peaks.length, Math.max(60, Math.floor(w / 2.5)));

    // Clip highlight region based on offsetSeconds
    const clipStartPx = (track.offsetSeconds / visibleDur) * w;
    const clipEndPx = ((track.offsetSeconds + audioDur) / visibleDur) * w;
    const rx = Math.max(0, clipStartPx);
    const rw = Math.max(0, Math.min(w, clipEndPx) - rx);
    if (rw > 1) {
      c2d.fillStyle = `${entry.color}18`;
      c2d.fillRect(rx, 2, rw, h - 4);
      c2d.fillStyle = `${entry.color}66`;
      c2d.fillRect(rx, 2, 2, h - 4);
    }

    for (let i = 0; i < bars; i++) {
      const px = (i / bars) * w;
      const tSec = (i / bars) * visibleDur - track.offsetSeconds;
      if (tSec < 0 || tSec > audioDur) continue;
      const peakIdx = Math.min(peaks.length - 1, Math.floor((tSec / audioDur) * peaks.length));
      const amp = Math.max(1.1, peaks[peakIdx] * maxAmp);
      const isPlayed = px <= playedPx;
      c2d.fillStyle = track.muted
        ? "rgba(100,116,139,0.28)"
        : isPlayed
          ? entry.color
          : `${entry.color}66`;
      c2d.fillRect(px, midY - amp, 1.8, amp * 2);
    }
  };

  const drawAudioWaveform = () => {
    for (const entry of audioEntries) drawEntryWaveform(entry);
  };

  const syncSceneVideos = (timelineSec: number, isPlaying: boolean) => {
    const walk = (node: Shape) => {
      if (node instanceof Video) {
        node.syncWithTimeline(timelineSec, isPlaying);
      }
      for (const child of node.children) walk(child);
    };
    for (const rootShape of scene.shapes) walk(rootShape);
  };

  const audioTrack = {
    play(sec: number) {
      for (const entry of audioEntries) entry.track.play(sec);
      syncSceneVideos(sec, true);
    },
    stop() {
      for (const entry of audioEntries) entry.track.stop();
      syncSceneVideos(currentTime, false);
    },
  };

  rawAudioInputs.forEach((input, idx) => {
    const color = audioPalette[idx % audioPalette.length];
    const isCfg = typeof input === "object" && input !== null && !(input instanceof AudioTrack);
    const src = isCfg ? input.src : input;
    const track = src instanceof AudioTrack ? src : new AudioTrack();
    track.setVolume(isCfg ? (input.volume ?? audioVolume) : audioVolume);
    track.offsetSeconds = isCfg ? (input.offsetSeconds ?? 0) : 0;
    if (isCfg && input.muted) track.setMuted(true);

    const fallbackName =
      typeof src === "string"
        ? decodeURIComponent(src.split("/").pop()?.split("?")[0] ?? `Audio ${idx + 1}`)
        : track.name || `Audio ${idx + 1}`;
    const label = isCfg && input.name ? input.name : fallbackName;

    // Restore persisted audio state (volume, muted, offsetSeconds) from `.meta`
    const savedAudio = savedMeta?.audio?.[label];
    if (savedAudio) {
      if (typeof savedAudio.volume === "number") track.setVolume(savedAudio.volume);
      if (typeof savedAudio.muted === "boolean") track.setMuted(savedAudio.muted);
      if (typeof savedAudio.offsetSeconds === "number")
        track.offsetSeconds = savedAudio.offsetSeconds;
    }

    // Header row with label, mute button, and volume slider
    const thAudio = document.createElement("div");
    thAudio.className = "mc-th-row";
    thAudio.style.cssText =
      "height:44px;display:flex;flex-direction:column;justify-content:center;gap:2px;padding:3px 6px;";

    const topRow = document.createElement("div");
    topRow.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:4px;";
    const nameEl = document.createElement("span");
    nameEl.style.cssText = `font-size:9.5px;font-weight:700;color:${color};overflow:hidden;text-overflow:ellipsis;white-space:nowrap;`;
    nameEl.textContent = label;
    nameEl.title = label;

    const muteBtn = document.createElement("button");
    muteBtn.type = "button";
    muteBtn.textContent = "M";
    muteBtn.title = "Mute / Unmute track";
    muteBtn.style.cssText = `appearance:none;border:1px solid ${track.muted ? "#f87171" : "#383838"};background:#1e1e1e;color:${track.muted ? "#f87171" : "#94a3b8"};border-radius:3px;font-size:8.5px;font-weight:700;padding:0 4px;cursor:pointer;flex-shrink:0;`;
    topRow.append(nameEl, muteBtn);

    const volSlider = document.createElement("input");
    volSlider.type = "range";
    volSlider.min = "0";
    volSlider.max = "100";
    volSlider.value = String(Math.round(track.volume * 100));
    volSlider.title = `Volume: ${Math.round(track.volume * 100)}%`;
    volSlider.style.cssText = `width:100%;height:10px;accent-color:${color};cursor:pointer;margin:0;`;
    thAudio.append(topRow, volSlider);
    trackHeaders.appendChild(thAudio);

    // Waveform lane with drag-to-pan offsetSeconds
    const lane = document.createElement("div");
    lane.className = "mc-lane";
    lane.style.cssText =
      "height:44px;position:relative;background:rgba(15,23,42,0.45);cursor:grab;user-select:none;";
    lane.title = "Drag horizontally to pan/shift this audio clip in time";

    const waveCanvas = document.createElement("canvas");
    waveCanvas.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;";
    const clipLabel = document.createElement("span");
    clipLabel.style.cssText = `position:absolute;left:8px;top:3px;font-size:9px;font-family:'JetBrains Mono',ui-monospace,monospace;color:${color};opacity:0.85;pointer-events:none;white-space:nowrap;`;
    lane.append(waveCanvas, clipLabel);

    const entry: StudioAudioEntry = {
      track,
      label,
      lane,
      canvas: waveCanvas,
      clipLabel,
      muteBtn,
      volSlider,
      color,
    };
    audioEntries.push(entry);
    audioLanes.push(lane);

    muteBtn.onclick = () => {
      const nextMuted = !track.muted;
      track.setMuted(nextMuted);
      muteBtn.style.color = nextMuted ? "#f87171" : "#94a3b8";
      muteBtn.style.borderColor = nextMuted ? "#f87171" : "#383838";
      drawEntryWaveform(entry);
      persistMeta();
    };

    volSlider.oninput = () => {
      const v = Number(volSlider.value) / 100;
      track.setVolume(v);
      volSlider.title = `Volume: ${volSlider.value}%`;
      drawEntryWaveform(entry);
      persistMeta();
    };

    // Horizontal drag directly on audio lane pans offsetSeconds
    lane.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || e.shiftKey) return;
      e.stopPropagation();
      const startX = e.clientX;
      const startOffset = track.offsetSeconds;
      const pxWidth = Math.max(80, lane.clientWidth || trackLanes.clientWidth || 600);
      lane.style.cursor = "grabbing";
      const onMove = (ev: PointerEvent) => {
        const dtSec = ((ev.clientX - startX) / pxWidth) * totalDuration;
        track.offsetSeconds = Number((startOffset + dtSec).toFixed(2));
        drawEntryWaveform(entry);
        if (playing) track.play(currentTime);
      };
      const onUp = () => {
        lane.style.cursor = "grab";
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        persistMeta();
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });

    if (typeof src === "string" && src.trim()) {
      void track
        .loadURL(src)
        .then(() => {
          drawEntryWaveform(entry);
          if (playing) track.play(currentTime);
        })
        .catch(() => {
          clipLabel.textContent = `${label} · Failed to load`;
        });
    } else {
      drawEntryWaveform(entry);
    }
  });

  const timelineScroll = document.createElement("div");
  timelineScroll.className = "mc-timeline-scroll";
  timelineScroll.title =
    "Drag: scrub · Wheel: zoom · Shift+Drag: loop range · Middle-drag: pan · Dbl-click: fit";

  const trackLanes = document.createElement("div");
  trackLanes.className = "mc-track-lanes";

  const ruler = document.createElement("div");
  ruler.className = "mc-ruler";

  const eventLane = document.createElement("div");
  eventLane.className = "mc-event-lane";

  const sceneLane = document.createElement("div");
  sceneLane.className = "mc-lane";
  const clipEls: HTMLDivElement[] = [];
  for (const sc of scenes) {
    const clip = document.createElement("div");
    clip.className = "mc-scene-clip";
    clip.style.left = `calc(${(sc.startTime / totalDuration) * 100}% + 2px)`;
    clip.style.width = `calc(${(sc.duration / totalDuration) * 100}% - 4px)`;
    clip.style.background = `${sc.color}30`;
    clip.style.borderColor = `${sc.color}77`;
    clip.innerHTML = `<span>${sc.name}</span><span class="mc-clip-dur">${sc.duration.toFixed(1)}s</span>`;
    sceneLane.appendChild(clip);
    clipEls.push(clip);
  }

  const rangeBand = document.createElement("div");
  rangeBand.className = "mc-range-band";

  const eventLayer = document.createElement("div");
  eventLayer.style.position = "absolute";
  eventLayer.style.inset = "0";
  eventLayer.style.pointerEvents = "none";

  const playhead = document.createElement("div");
  playhead.className = "mc-playhead";
  playhead.setAttribute("data-frame", "0");

  trackLanes.append(ruler, eventLane, sceneLane, ...audioLanes, eventLayer, rangeBand, playhead);
  drawAudioWaveform();
  timelineScroll.appendChild(trackLanes);
  tracksShell.append(trackHeaders, timelineScroll);
  timeline.append(transport, tracksShell);

  // Timeline zoom & loop range state (restored from `.meta`)
  let timelineScale = Math.max(0.25, Math.min(12, savedMeta?.timeline?.zoom ?? 1));
  trackLanes.style.width = `${timelineScale * 100}%`;
  zoomBadge.textContent = `${timelineScale.toFixed(1)}x`;
  let rangeStart: number | null = savedMeta?.shared?.range?.[0] ?? null;
  let rangeEnd: number | null = savedMeta?.shared?.range?.[1] ?? null;

  function renderRulerTicks(): void {
    ruler.innerHTML = "";
    const totalFrames = Math.max(1, Math.round(totalDuration * fps));
    const trackPx = Math.max(300, timelineScroll.clientWidth * timelineScale);
    const pxPerFrame = trackPx / totalFrames;
    // Power-of-2 adaptive density just like Motion Canvas Timeline.tsx
    const rawStep = 56 / Math.max(0.01, pxPerFrame);
    const majorFrames = Math.max(1, Math.pow(2, Math.ceil(Math.log2(rawStep))));
    const minorFrames = Math.max(1, Math.floor(majorFrames / 4));

    for (let f = 0; f <= totalFrames; f += minorFrames) {
      const pct = (f / totalFrames) * 100;
      const isMajor = f % majorFrames === 0;
      const tick = document.createElement("div");
      tick.className = `mc-tick ${isMajor ? "mc-major" : "mc-minor"}`;
      tick.style.left = `${pct}%`;
      ruler.appendChild(tick);
      if (isMajor && pct < 98) {
        const lbl = document.createElement("span");
        lbl.className = "mc-tick-label";
        lbl.style.left = `${pct}%`;
        lbl.textContent = `${f}f`;
        ruler.appendChild(lbl);
      }
    }
  }

  function applyTimelineScale(nextScale: number, anchorClientX?: number): void {
    const clamped = Math.max(0.25, Math.min(12, nextScale));
    const rect = timelineScroll.getBoundingClientRect();
    const anchorX = anchorClientX !== undefined ? anchorClientX - rect.left : rect.width / 2;
    const prevWidth = trackLanes.offsetWidth || rect.width;
    const ratio = (timelineScroll.scrollLeft + anchorX) / Math.max(1, prevWidth);

    timelineScale = clamped;
    trackLanes.style.width = `${timelineScale * 100}%`;
    zoomBadge.textContent = `${timelineScale.toFixed(1)}x`;
    renderRulerTicks();
    drawAudioWaveform();

    const newWidth = trackLanes.offsetWidth || rect.width * timelineScale;
    timelineScroll.scrollLeft = Math.max(0, ratio * newWidth - anchorX);
    persistMeta();
  }

  function refreshSceneClipsAndEvents(): void {
    scenes.forEach((sc, i) => {
      const clip = clipEls[i];
      if (!clip) return;
      clip.style.left = `calc(${(sc.startTime / totalDuration) * 100}% + 2px)`;
      clip.style.width = `calc(${(sc.duration / totalDuration) * 100}% - 4px)`;
      clip.innerHTML = `<span>${sc.name}</span><span class="mc-clip-dur">${sc.duration.toFixed(1)}s</span>`;
    });

    eventLayer.innerHTML = "";
    for (const sc of scenes) {
      for (const ev of sc.events) {
        const startPct = Math.max(
          0,
          Math.min(100, ((sc.startTime + ev.initialTime) / totalDuration) * 100),
        );
        const widthPct = Math.max(0, Math.min(100 - startPct, (ev.offset / totalDuration) * 100));
        const markerTime = sc.startTime + ev.initialTime + ev.offset;
        const pct = Math.max(0, Math.min(100, (markerTime / totalDuration) * 100));

        // Translucent duration span (matching Motion Canvas labelClipStart)
        if (ev.offset > 0.001) {
          const span = document.createElement("div");
          span.className = "mc-event-span";
          span.style.left = `${startPct}%`;
          span.style.width = `${widthPct}%`;
          eventLayer.appendChild(span);
        }

        const marker = document.createElement("div");
        marker.className = "mc-event-marker";
        marker.style.left = `${pct}%`;

        const pill = document.createElement("div");
        pill.className = "mc-event-pill";
        pill.textContent = ev.offset > 0.01 ? `${ev.name} +${ev.offset.toFixed(1)}s` : ev.name;
        pill.title = `${ev.name} · Frame ${Math.round(markerTime * fps)} (+${ev.offset.toFixed(2)}s)\nDrag: adjust offset · Middle-click: seek · Dbl-click: reset`;
        pill.onpointerdown = (e) => {
          e.stopPropagation();
          e.preventDefault();
          if (e.button === 1) {
            seek(markerTime);
            return;
          }
          pill.setPointerCapture(e.pointerId);
          const onMove = (evMove: PointerEvent) => {
            const rect = trackLanes.getBoundingClientRect();
            const frac = Math.max(
              0,
              Math.min(1, (evMove.clientX - rect.left) / Math.max(1, rect.width)),
            );
            const targetSceneTime = frac * totalDuration - sc.startTime;
            const nextOffset = Math.max(0, targetSceneTime - ev.initialTime);
            sc.tracker.setOffset(ev.name, nextOffset);
            recomputeTimeline();
            renderRulerTicks();
            drawAudioWaveform();
            refreshSceneClipsAndEvents();
            updateRangeBand();
            seek(Math.min(currentTime, totalDuration));
            persistMeta();
          };
          const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
        };
        pill.ondblclick = (e) => {
          e.stopPropagation();
          sc.tracker.setOffset(ev.name, 0);
          recomputeTimeline();
          renderRulerTicks();
          drawAudioWaveform();
          refreshSceneClipsAndEvents();
          updateRangeBand();
          seek(Math.min(currentTime, totalDuration));
          persistMeta();
        };

        marker.appendChild(pill);
        eventLayer.appendChild(marker);
      }
    }
  }

  function updateRangeBand(): void {
    if (rangeStart === null || rangeEnd === null || rangeEnd <= rangeStart) {
      rangeBand.style.display = "none";
      return;
    }
    rangeBand.style.display = "block";
    rangeBand.style.left = `${(rangeStart / totalDuration) * 100}%`;
    rangeBand.style.width = `${((rangeEnd - rangeStart) / totalDuration) * 100}%`;
  }

  // --- Split Resizers & Footer (Motion Canvas layout) ---
  const vSplit = document.createElement("div");
  vSplit.className = "mc-resizer-v";
  vSplit.title = "Drag to resize sidebar";

  const hSplit = document.createElement("div");
  hSplit.className = "mc-resizer-h";
  hSplit.title = "Drag to resize timeline";

  const footer = document.createElement("footer");
  footer.className = "mc-footer";
  const footerLeft = document.createElement("div");
  footerLeft.className = "mc-footer-group";
  const footerScene = document.createElement("span");
  const footerStats = document.createElement("span");
  footerLeft.append(footerScene, footerStats);

  const footerRight = document.createElement("div");
  footerRight.className = "mc-footer-group";
  footerRight.innerHTML = `<span>Space Play</span><span>←/→ Frame</span><span>R Restart</span>`;
  footer.append(footerLeft, footerRight);

  vSplit.onpointerdown = (e) => {
    e.preventDefault();
    vSplit.classList.add("mc-dragging");
    const onMove = (ev: PointerEvent) => {
      const raw = ev.clientX - 44;
      if (raw < 90) {
        drawerOpen = false;
        root.classList.add("mc-drawer-closed");
        for (const k of Object.keys(railButtons) as SidebarTab[]) {
          railButtons[k].classList.remove("mc-active");
        }
        return;
      }
      if (!drawerOpen) {
        drawerOpen = true;
        root.classList.remove("mc-drawer-closed");
        railButtons[activeTab]?.classList.add("mc-active");
      }
      const next = Math.max(180, Math.min(520, raw));
      root.style.setProperty("--mc-drawer-w", `${next}px`);
    };
    const onUp = () => {
      vSplit.classList.remove("mc-dragging");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  hSplit.onpointerdown = (e) => {
    e.preventDefault();
    hSplit.classList.add("mc-dragging");
    const onMove = (ev: PointerEvent) => {
      const raw = window.innerHeight - ev.clientY - 24;
      if (raw < 60) {
        timeline.classList.add("mc-timeline-collapsed");
        return;
      }
      timeline.classList.remove("mc-timeline-collapsed");
      timelineHeight = Math.max(110, Math.min(480, raw));
      root.style.setProperty("--mc-timeline-h", `${timelineHeight}px`);
    };
    const onUp = () => {
      hSplit.classList.remove("mc-dragging");
      persistMeta();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  root.append(rail, drawer, vSplit, stage, hSplit, timeline, footer);
  host.appendChild(root);

  // --- Initialize WebGL2 Engine ---
  const ctx = new GLContext(canvasEl, glOptions);
  ctx.resize(initWidth, initHeight, previewScale);
  const renderer = new Renderer(ctx, {
    debug,
    showDebugOverlay,
    msaaSamples,
    depthTest,
    alphaBlend,
    cullFace,
  });

  hudGridBtn.onclick = () => {
    hudGrid = !hudGrid;
    syncHudOverlay();
    persistMeta();
  };
  hudSafeBtn.onclick = () => {
    hudSafe = !hudSafe;
    syncHudOverlay();
    persistMeta();
  };
  hudNullsBtn.onclick = () => {
    hudNulls = !hudNulls;
    syncHudOverlay();
    syncBezierHandles();
    persistMeta();
  };
  hudObjectsBtn.onclick = () => {
    hudObjects = !hudObjects;
    syncHudOverlay();
    syncBezierHandles();
    persistMeta();
  };
  hudAxesBtn.onclick = () => {
    hudAxes = !hudAxes;
    syncHudOverlay();
    syncBezierHandles();
    persistMeta();
  };
  hudToggleBtn.onclick = () => {
    hudVisible = !hudVisible;
    syncHudOverlay();
    persistMeta();
  };

  let scene = new Scene();
  let camera = new Camera({ projection, fov });
  camera.fitViewportHeight(ctx.height);

  let valueUpdaters: (() => void)[] = [];

  function findSceneIndex(t: number): number {
    for (let i = 0; i < scenes.length; i++) {
      if (t < scenes[i].endTime || i === scenes.length - 1) return i;
    }
    return 0;
  }

  let lastHierarchySig = "";
  const computeHierarchySig = (nodes: Shape[]): string => {
    let sig = "";
    const walk = (list: Shape[]) => {
      for (const n of list) {
        sig += `${n.name}:${n.children.length}|`;
        if (n.children.length > 0) walk(n.children);
      }
    };
    walk(nodes);
    return sig;
  };

  function renderCurrent(): void {
    // Initialize WebGPU compute particles BEFORE renderer.render() so reactive labels
    // see "webgpu" immediately and WebGL2 skips double-drawing even on frame 0 / export
    const gpuParticles: ParticleSystem[] = [];
    if (studioGpuCtx && studioGpuCanvas) {
      if (studioGpuCanvas.width !== canvasEl.width || studioGpuCanvas.height !== canvasEl.height) {
        studioGpuCanvas.width = canvasEl.width;
        studioGpuCanvas.height = canvasEl.height;
        studioGpuCtx.resize(ctx.width, ctx.height);
      }
      const collectParticles = (nodes: Shape[]) => {
        for (const n of nodes) {
          if (n instanceof ParticleSystem && n.visible) gpuParticles.push(n);
          if (n.children.length > 0) collectParticles(n.children);
        }
      };
      collectParticles(scene.shapes);
      for (const ps of gpuParticles) {
        if (!ps.hasWebGPU()) ps.initWebGPU(studioGpuCtx);
      }
    }

    // Skip heavy multi-tap bloom/blur during live playback; render full quality when paused or exporting
    const highQuality = !playing || isRenderingVideo;
    renderer.render(scene, camera, currentTime, highQuality);

    // Execute live WebGPU compute particles onto the transparent overlay canvas when available
    if (studioGpuCtx && studioGpuCanvas) {
      if (gpuParticles.length > 0) {
        studioGpuCanvas.style.display = "block";
        const vp = camera.getViewProjection(ctx.width, ctx.height);
        for (const ps of gpuParticles) {
          ps.renderWebGPU(vp, ps.opacity(), 0);
        }
        studioGpuHadContent = true;
      } else {
        studioGpuCanvas.style.display = "none";
        if (studioGpuHadContent) {
          const enc = studioGpuCtx.device.createCommandEncoder();
          const pass = enc.beginRenderPass({
            colorAttachments: [
              {
                view: studioGpuCtx.context.getCurrentTexture().createView(),
                clearValue: { r: 0, g: 0, b: 0, a: 0 },
                loadOp: "clear",
                storeOp: "store",
              },
            ],
          });
          pass.end();
          studioGpuCtx.device.queue.submit([enc.finish()]);
          studioGpuHadContent = false;
        }
      }
    }
    syncBezierHandles();
    const stats = renderer.debug.getStats();
    const err = stats.errors > 0 ? ` · ${stats.errors} err` : "";
    const summary = `${stats.drawCalls} draws · ${stats.frameTimeMs.toFixed(2)}ms${err}`;
    liveStatsBadge.textContent = summary;
    footerScene.textContent = `Scene: ${scenes[activeSceneIdx]?.name ?? "-"}`;
    const activeTrans = scene.variables.get("__transition__");
    if (activeTrans) {
      stageTransBadge.style.display = "inline-flex";
      stageTransBadge.textContent = `⇄ ${activeTrans}`;
    } else {
      stageTransBadge.style.display = "none";
    }
    const mins = Math.floor(currentTime / 60);
    const secs = (currentTime % 60).toFixed(2).padStart(5, "0");
    const timeStr = `${String(mins).padStart(2, "0")}:${secs}`;
    const displayFps = playing && measuredFps > 0 ? measuredFps.toFixed(1) : String(fps);
    footerStats.textContent = `${timeStr} · ${displayFps} fps · ${summary}`;
    if (hudVisible) {
      updateMouseBadge();
    }
    if ((activeTab === "debug" || activeTab === "camera") && drawerOpen) {
      for (const fn of valueUpdaters) fn();
    } else if (activeTab === "hierarchy" && drawerOpen) {
      const sig = computeHierarchySig(scene.shapes);
      if (sig !== lastHierarchySig) {
        lastHierarchySig = sig;
        if (selectedShape) {
          let stillPresent = false;
          const findNode = (list: Shape[]) => {
            for (const n of list) {
              if (n === selectedShape) {
                stillPresent = true;
                return;
              }
              if (n.children.length > 0) findNode(n.children);
            }
          };
          findNode(scene.shapes);
          if (!stillPresent) selectedShape = null;
        }
        renderDrawer();
      }
    }
  }

  function updateTimelineUI(): void {
    const pct = Math.min(100, Math.max(0, (currentTime / totalDuration) * 100));
    const curFrame = Math.round(currentTime * fps);
    const totFrames = Math.round(totalDuration * fps);
    playhead.style.left = `${pct}%`;
    playhead.setAttribute("data-frame", String(curFrame));
    timeEl.textContent = `${formatTime(currentTime)} / ${formatTime(totalDuration)}`;
    frameEl.textContent = `F ${curFrame} / ${totFrames}`;
    playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;

    clipEls.forEach((el, i) => {
      el.classList.toggle("mc-current", i === activeSceneIdx);
    });
  }

  function makeGroupTitle(text: string): HTMLElement {
    const el = document.createElement("div");
    el.className = "mc-group-title";
    el.textContent = text;
    return el;
  }

  function attachHorizontalScrub(
    handle: HTMLElement,
    opts: {
      get: () => number;
      set: (val: number) => void;
      step: number;
      min?: number;
      max?: number;
      decimals: number;
      input: HTMLInputElement;
    },
  ): void {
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

    valueUpdaters.push(() => {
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
    valueUpdaters.push(() => {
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

  function renderDrawer(): void {
    valueUpdaters = [];
    drawerBody.innerHTML = "";

    if (activeTab === "video") {
      drawerTitle.textContent = "Video Settings";
      drawerSub.textContent = `${ctx.width}×${ctx.height}`;

      const makeExpand = (heading: string, open = true) => {
        const det = document.createElement("details");
        det.className = "mc-expand";
        det.open = open;
        const sum = document.createElement("summary");
        sum.textContent = heading;
        const body = document.createElement("div");
        body.className = "mc-expand-body";
        det.append(sum, body);
        return { det, body };
      };

      // 1. Shared (Background, Size, Range)
      const shared = makeExpand("Shared", true);
      const bgRow = document.createElement("div");
      bgRow.className = "mc-row";
      const bgLbl = document.createElement("span");
      bgLbl.className = "mc-label";
      bgLbl.textContent = "Background";
      const bgWrap = document.createElement("div");
      bgWrap.className = "mc-color-row";
      const bgPicker = document.createElement("input");
      bgPicker.type = "color";
      bgPicker.className = "mc-color-swatch";
      bgPicker.value = bgColorHex.startsWith("#") ? bgColorHex : "#0b1120";
      bgPicker.title = "Editor stage background color (behind the canvas)";
      const bgHexInput = document.createElement("input");
      bgHexInput.type = "text";
      bgHexInput.className = "mc-input";
      bgHexInput.value = bgColorHex;
      const applyBg = (val: string) => {
        bgColorHex = val;
        canvasArea.style.backgroundColor = val;
        persistMeta();
      };
      bgPicker.oninput = () => {
        bgHexInput.value = bgPicker.value;
        applyBg(bgPicker.value);
      };
      bgHexInput.onchange = () => applyBg(bgHexInput.value);
      bgWrap.append(bgPicker, bgHexInput);
      bgRow.append(bgLbl, bgWrap);

      const rangeRow = document.createElement("div");
      rangeRow.className = "mc-row";
      const rLbl = document.createElement("span");
      rLbl.className = "mc-label";
      rLbl.textContent = "Range (s)";
      const rGrid = document.createElement("div");
      rGrid.style.display = "grid";
      rGrid.style.gridTemplateColumns = "1fr 1fr";
      rGrid.style.gap = "4px";
      const rStartWrap = document.createElement("div");
      rStartWrap.className = "mc-axis-wrap";
      const rStartBadge = document.createElement("span");
      rStartBadge.className = "mc-axis-badge mc-axis-x";
      rStartBadge.textContent = "S";
      const rStart = document.createElement("input");
      rStart.type = "number";
      rStart.className = "mc-input";
      rStart.step = "0.1";
      rStart.min = "0";
      rStart.max = totalDuration.toFixed(2);
      rStart.value = (rangeStart ?? 0).toFixed(2);
      rStartWrap.append(rStartBadge, rStart);

      const rEndWrap = document.createElement("div");
      rEndWrap.className = "mc-axis-wrap";
      const rEndBadge = document.createElement("span");
      rEndBadge.className = "mc-axis-badge mc-axis-y";
      rEndBadge.textContent = "E";
      const rEnd = document.createElement("input");
      rEnd.type = "number";
      rEnd.className = "mc-input";
      rEnd.step = "0.1";
      rEnd.min = "0";
      rEnd.max = totalDuration.toFixed(2);
      rEnd.value = (rangeEnd ?? totalDuration).toFixed(2);
      rEndWrap.append(rEndBadge, rEnd);

      const applyRange = () => {
        const s = Math.max(0, Math.min(totalDuration, Number(rStart.value) || 0));
        const e = Math.max(s, Math.min(totalDuration, Number(rEnd.value) || totalDuration));
        rangeStart = s <= 0 && e >= totalDuration ? null : s;
        rangeEnd = s <= 0 && e >= totalDuration ? null : e;
        updateRangeBand();
        persistMeta();
      };
      rStart.onchange = applyRange;
      rEnd.onchange = applyRange;
      attachHorizontalScrub(rStartBadge, {
        get: () => rangeStart ?? 0,
        set: (v) => {
          rStart.value = v.toFixed(2);
          applyRange();
        },
        step: 0.05,
        min: 0,
        max: totalDuration,
        decimals: 2,
        input: rStart,
      });
      attachHorizontalScrub(rEndBadge, {
        get: () => rangeEnd ?? totalDuration,
        set: (v) => {
          rEnd.value = v.toFixed(2);
          applyRange();
        },
        step: 0.05,
        min: 0,
        max: totalDuration,
        decimals: 2,
        input: rEnd,
      });
      rGrid.append(rStartWrap, rEndWrap);
      rangeRow.append(rLbl, rGrid);

      const sizeRow = document.createElement("div");
      sizeRow.className = "mc-row";
      const sLbl = document.createElement("span");
      sLbl.className = "mc-label";
      sLbl.textContent = "Size (px)";
      const sGrid = document.createElement("div");
      sGrid.style.display = "grid";
      sGrid.style.gridTemplateColumns = "1fr 1fr";
      sGrid.style.gap = "4px";
      const wWrap = document.createElement("div");
      wWrap.className = "mc-axis-wrap";
      const wBadge = document.createElement("span");
      wBadge.className = "mc-axis-badge mc-axis-x";
      wBadge.textContent = "W";
      const wInp = document.createElement("input");
      wInp.type = "number";
      wInp.className = "mc-input";
      wInp.step = "2";
      wInp.value = String(ctx.width);
      wWrap.append(wBadge, wInp);

      const hWrap = document.createElement("div");
      hWrap.className = "mc-axis-wrap";
      const hBadge = document.createElement("span");
      hBadge.className = "mc-axis-badge mc-axis-y";
      hBadge.textContent = "H";
      const hInp = document.createElement("input");
      hInp.type = "number";
      hInp.className = "mc-input";
      hInp.step = "2";
      hInp.value = String(ctx.height);
      hWrap.append(hBadge, hInp);

      const applySize = () => {
        const nw = Math.max(64, Math.round(Number(wInp.value) || width));
        const nh = Math.max(64, Math.round(Number(hInp.value) || height));
        ctx.resize(nw, nh);
        camera.fitViewportHeight(ctx.height);
        resBadge.textContent = `${nw} × ${nh}`;
        drawerSub.textContent = `${nw}×${nh}`;
        renderCurrent();
        persistMeta();
      };
      wInp.onchange = applySize;
      hInp.onchange = applySize;
      attachHorizontalScrub(wBadge, {
        get: () => ctx.width,
        set: (v) => {
          wInp.value = String(Math.round(v));
          applySize();
        },
        step: 8,
        min: 64,
        decimals: 0,
        input: wInp,
      });
      attachHorizontalScrub(hBadge, {
        get: () => ctx.height,
        set: (v) => {
          hInp.value = String(Math.round(v));
          applySize();
        },
        step: 8,
        min: 64,
        decimals: 0,
        input: hInp,
      });
      sGrid.append(wWrap, hWrap);
      sizeRow.append(sLbl, sGrid);

      shared.body.append(bgRow, sizeRow, rangeRow);

      // 2. Preview (distinct live viewport settings)
      const preview = makeExpand("Preview", true);
      const pFpsRow = document.createElement("div");
      pFpsRow.className = "mc-row";
      const pFpsLbl = document.createElement("span");
      pFpsLbl.className = "mc-label";
      pFpsLbl.textContent = "Frame rate";
      const pFpsSel = document.createElement("select");
      pFpsSel.className = "mc-select";
      for (const rate of [24, 30, 60, 120]) {
        const opt = document.createElement("option");
        opt.value = String(rate);
        opt.textContent = `${rate} fps`;
        if (rate === fps) opt.selected = true;
        pFpsSel.appendChild(opt);
      }
      pFpsSel.onchange = () => {
        fps = Number(pFpsSel.value) || 60;
        fpsSelect.value = String(fps);
        renderRulerTicks();
        drawAudioWaveform();
        updateTimelineUI();
        persistMeta();
      };
      pFpsRow.append(pFpsLbl, pFpsSel);

      const pScaleRow = document.createElement("div");
      pScaleRow.className = "mc-row";
      const pScaleLbl = document.createElement("span");
      pScaleLbl.className = "mc-label";
      pScaleLbl.textContent = "Resolution";
      const pScaleSel = document.createElement("select");
      pScaleSel.className = "mc-select";
      for (const sc of [0.25, 0.5, 1, 2]) {
        const opt = document.createElement("option");
        opt.value = String(sc);
        opt.textContent = `${sc}x (${Math.round(ctx.width * sc)}×${Math.round(ctx.height * sc)})`;
        if (sc === previewScale) opt.selected = true;
        pScaleSel.appendChild(opt);
      }
      pScaleSel.onchange = () => {
        previewScale = Number(pScaleSel.value) || 1;
        ctx.resize(ctx.width, ctx.height, previewScale);
        camera.fitViewportHeight(ctx.height);
        resBadge.textContent = `${ctx.width} × ${ctx.height} (${previewScale}x)`;
        resBadge.title = `Preview backing store: ${ctx.pixelWidth}×${ctx.pixelHeight} px`;
        renderCurrent();
        persistMeta();
      };
      pScaleRow.append(pScaleLbl, pScaleSel);

      preview.body.append(pFpsRow, pScaleRow);

      // 3. Rendering (dual Video + Frames export via native File System API)
      const rendering = makeExpand("Rendering", true);
      const dirRow = document.createElement("div");
      dirRow.className = "mc-row";
      const dirLbl = document.createElement("span");
      dirLbl.className = "mc-label";
      dirLbl.textContent = "Folder";
      const dirBtn = document.createElement("button");
      dirBtn.className = "mc-btn";
      dirBtn.style.width = "100%";
      dirBtn.style.justifyContent = "center";
      dirBtn.textContent = exportDirHandle ? `📁 ${exportDirHandle.name}` : "Choose Folder...";
      dirBtn.disabled = !isFileSystemAccessSupported();
      dirBtn.onclick = async () => {
        try {
          exportDirHandle = await pickExportDirectory();
          dirBtn.textContent = `📁 ${exportDirHandle.name}`;
        } catch {
          // User cancelled picker
        }
      };
      dirRow.append(dirLbl, dirBtn);

      const rFpsRow = document.createElement("div");
      rFpsRow.className = "mc-row";
      const rFpsLbl = document.createElement("span");
      rFpsLbl.className = "mc-label";
      rFpsLbl.textContent = "Frame rate";
      const rFpsSel = document.createElement("select");
      rFpsSel.className = "mc-select";
      for (const rate of [24, 30, 60, 120]) {
        const opt = document.createElement("option");
        opt.value = String(rate);
        opt.textContent = `${rate} fps`;
        if (rate === renderFps) opt.selected = true;
        rFpsSel.appendChild(opt);
      }
      rFpsSel.onchange = () => {
        renderFps = Number(rFpsSel.value) || 60;
        persistMeta();
      };
      rFpsRow.append(rFpsLbl, rFpsSel);

      const rScaleRow = document.createElement("div");
      rScaleRow.className = "mc-row";
      const rScaleLbl = document.createElement("span");
      rScaleLbl.className = "mc-label";
      rScaleLbl.textContent = "Render Size";
      const rSizeGrid = document.createElement("div");
      rSizeGrid.style.display = "grid";
      rSizeGrid.style.gridTemplateColumns = "1fr 1fr";
      rSizeGrid.style.gap = "4px";
      const rwWrap = document.createElement("div");
      rwWrap.className = "mc-axis-wrap";
      const rwBadge = document.createElement("span");
      rwBadge.className = "mc-axis-badge mc-axis-x";
      rwBadge.textContent = "W";
      const rwInp = document.createElement("input");
      rwInp.type = "number";
      rwInp.className = "mc-input";
      rwInp.step = "2";
      rwInp.title = "Independent export width (px)";
      rwInp.value = String(renderWidth);
      rwWrap.append(rwBadge, rwInp);

      const rhWrap = document.createElement("div");
      rhWrap.className = "mc-axis-wrap";
      const rhBadge = document.createElement("span");
      rhBadge.className = "mc-axis-badge mc-axis-y";
      rhBadge.textContent = "H";
      const rhInp = document.createElement("input");
      rhInp.type = "number";
      rhInp.className = "mc-input";
      rhInp.step = "2";
      rhInp.title = "Independent export height (px)";
      rhInp.value = String(renderHeight);
      rhWrap.append(rhBadge, rhInp);

      const rMultRow = document.createElement("div");
      rMultRow.className = "mc-row";
      const rMultLbl = document.createElement("span");
      rMultLbl.className = "mc-label";
      rMultLbl.textContent = "Scale";
      const rMultSel = document.createElement("select");
      rMultSel.className = "mc-select";
      rMultSel.title = "Export resolution multiplier (persisted in .meta)";
      const rMultValues = [0.25, 0.5, 1, 2];
      const refreshRenderScaleOptions = () => {
        rMultSel.innerHTML = "";
        for (const sc of rMultValues) {
          const opt = document.createElement("option");
          opt.value = String(sc);
          const ow = Math.round(renderWidth * sc);
          const oh = Math.round(renderHeight * sc);
          opt.textContent = `${sc}x (${ow}×${oh})`;
          if (Math.abs(sc - renderScale) < 1e-3) opt.selected = true;
          rMultSel.appendChild(opt);
        }
      };
      refreshRenderScaleOptions();
      rMultSel.onchange = () => {
        renderScale = Number(rMultSel.value) || 1;
        persistMeta();
      };
      rMultRow.append(rMultLbl, rMultSel);

      rwInp.onchange = () => {
        renderWidth = Math.max(64, Math.round(Number(rwInp.value) || width));
        refreshRenderScaleOptions();
      };
      rhInp.onchange = () => {
        renderHeight = Math.max(64, Math.round(Number(rhInp.value) || height));
        refreshRenderScaleOptions();
      };
      attachHorizontalScrub(rwBadge, {
        get: () => renderWidth,
        set: (v) => {
          renderWidth = Math.max(64, Math.round(v));
          rwInp.value = String(renderWidth);
          refreshRenderScaleOptions();
        },
        step: 8,
        min: 64,
        decimals: 0,
        input: rwInp,
      });
      attachHorizontalScrub(rhBadge, {
        get: () => renderHeight,
        set: (v) => {
          renderHeight = Math.max(64, Math.round(v));
          rhInp.value = String(renderHeight);
          refreshRenderScaleOptions();
        },
        step: 8,
        min: 64,
        decimals: 0,
        input: rhInp,
      });
      rSizeGrid.append(rwWrap, rhWrap);
      rScaleRow.append(rScaleLbl, rSizeGrid);

      const codecRow = document.createElement("div");
      codecRow.className = "mc-row";
      const codecLbl = document.createElement("span");
      codecLbl.className = "mc-label";
      codecLbl.textContent = "Codec";
      const codecSel = document.createElement("select");
      codecSel.className = "mc-select";
      for (const c of ["vp9", "vp8", "av1"] as const) {
        const opt = document.createElement("option");
        opt.value = c;
        opt.textContent = `${c.toUpperCase()} (WebM)`;
        if (c === exportCodec) opt.selected = true;
        codecSel.appendChild(opt);
      }
      codecSel.onchange = () => {
        exportCodec = codecSel.value as WebCodecType;
        persistMeta();
      };
      codecRow.append(codecLbl, codecSel);

      const bitrateRow = makeNumberRow(
        "Mbps",
        () => exportBitrateMbps,
        (v) => {
          exportBitrateMbps = Math.max(1, Math.min(80, v));
          persistMeta();
        },
        1,
        1,
        80,
      );

      const progressWrap = document.createElement("div");
      progressWrap.className = "mc-progress";
      progressWrap.style.display = isRenderingVideo ? "block" : "none";
      const progressFill = document.createElement("div");
      progressFill.className = "mc-progress-fill";
      progressFill.style.width = `${renderProgressPct}%`;
      progressWrap.appendChild(progressFill);

      const statusEl = document.createElement("div");
      statusEl.className = "mc-muted";
      statusEl.textContent = renderStatusText;

      let activeExportComposite: HTMLCanvasElement | null = null;
      let activeExportCompositeCtx: CanvasRenderingContext2D | null = null;

      const renderFrameForExport = async (t: number) => {
        seek(t, true);
        // Wait for any embedded Video shapes to finish decoding their target frame
        const videos: Video[] = [];
        const walkVideos = (node: Shape) => {
          if (node instanceof Video) videos.push(node);
          for (const child of node.children) walkVideos(child);
        };
        for (const rootShape of scene.shapes) walkVideos(rootShape);
        if (videos.length > 0) {
          await Promise.all(videos.map((v) => v.seekFrame(t)));
          renderCurrent();
        }
        // Ensure GPU finishes rasterizing before WebCodecs / toBlob reads pixels
        ctx.gl.finish();

        // Composite WebGL2 base + live WebGPU compute overlay for export capture
        if (activeExportComposite && activeExportCompositeCtx) {
          const w = canvasEl.width;
          const h = canvasEl.height;
          if (activeExportComposite.width !== w || activeExportComposite.height !== h) {
            activeExportComposite.width = w;
            activeExportComposite.height = h;
          }
          activeExportCompositeCtx.globalCompositeOperation = "source-over";
          activeExportCompositeCtx.clearRect(0, 0, w, h);
          activeExportCompositeCtx.drawImage(canvasEl, 0, 0, w, h);
          if (studioGpuCanvas && studioGpuHadContent) {
            activeExportCompositeCtx.drawImage(studioGpuCanvas, 0, 0, w, h);
          }
        }
      };

      const runExport = async (mode: "video" | "frames") => {
        if (isRenderingVideo) {
          renderAbort?.abort();
          return;
        }
        if (!exportDirHandle && isFileSystemAccessSupported()) {
          try {
            exportDirHandle = await pickExportDirectory();
            dirBtn.textContent = `📁 ${exportDirHandle.name}`;
          } catch {
            return;
          }
        }
        if (mode === "frames" && !exportDirHandle) {
          renderStatusText = "Please choose an export directory first.";
          statusEl.textContent = renderStatusText;
          return;
        }

        playing = false;
        isRenderingVideo = true;
        renderAbort = new AbortController();
        renderProgressPct = 0;
        renderStatusText =
          mode === "frames" ? "Exporting PNG sequence..." : "Starting WebCodecs encoder...";
        progressWrap.style.display = "block";
        statusEl.textContent = renderStatusText;
        renderVideoBtn.classList.add("mc-abort");
        renderVideoBtn.textContent = "Abort";
        renderFramesBtn.disabled = true;

        const rStartSec = rangeStart ?? 0;
        const rEndSec = rangeEnd ?? totalDuration;
        const prevW = ctx.width;
        const prevH = ctx.height;

        if (renderWidth !== prevW || renderHeight !== prevH || renderScale !== previewScale) {
          ctx.resize(renderWidth, renderHeight, renderScale);
          camera.fitViewportHeight(ctx.height);
        }

        // Start export cleanly at frame 0 before engaging O(N) forward stepping
        seek(rStartSec, false);

        if (studioGpuCtx && studioGpuCanvas) {
          activeExportComposite = document.createElement("canvas");
          activeExportComposite.width = canvasEl.width;
          activeExportComposite.height = canvasEl.height;
          activeExportCompositeCtx = activeExportComposite.getContext("2d");
        }
        const exportCanvas = activeExportComposite ?? canvasEl;

        try {
          if (mode === "frames" && exportDirHandle) {
            const count = await exportFramesSequence({
              canvas: exportCanvas,
              fps: renderFps,
              startTime: rStartSec,
              endTime: rEndSec,
              prefix: "frame",
              directoryHandle: exportDirHandle,
              signal: renderAbort.signal,
              renderFrame: renderFrameForExport,
              onProgress: (frame, total) => {
                renderProgressPct = (frame / total) * 100;
                renderStatusText = `Frame ${frame} / ${total} (${renderProgressPct.toFixed(0)}%)`;
                progressFill.style.width = `${renderProgressPct}%`;
                statusEl.textContent = renderStatusText;
                updateTimelineUI();
              },
            });
            renderStatusText = `Saved ${count} PNG frames to "${exportDirHandle.name}".`;
          } else {
            const audioSources = audioEntries
              .map((e) => {
                const buffer = e.track.getAudioBuffer();
                if (!buffer) return null;
                return {
                  buffer,
                  volume: e.track.volume,
                  offsetSeconds: e.track.offsetSeconds,
                  muted: e.track.muted,
                };
              })
              .filter((x): x is NonNullable<typeof x> => x !== null);

            await exportVideoWebCodecs({
              canvas: exportCanvas,
              fps: renderFps,
              startTime: rStartSec,
              endTime: rEndSec,
              codec: exportCodec,
              bitrate: exportBitrateMbps * 1_000_000,
              filename: `${title.toLowerCase().replace(/\s+/g, "-")}-${exportCodec}-${Math.random().toString(36).slice(2, 8)}.webm`,
              directoryHandle: exportDirHandle,
              audioSources,
              signal: renderAbort.signal,
              renderFrame: renderFrameForExport,
              onProgress: (frame, total) => {
                renderProgressPct = (frame / total) * 100;
                renderStatusText = `Encoding ${frame} / ${total} (${renderProgressPct.toFixed(0)}%)`;
                progressFill.style.width = `${renderProgressPct}%`;
                statusEl.textContent = renderStatusText;
                updateTimelineUI();
              },
            });
            renderStatusText = exportDirHandle
              ? `Saved ${exportCodec.toUpperCase()} WebM to "${exportDirHandle.name}".`
              : `Saved ${exportCodec.toUpperCase()} WebM.`;
          }
        } catch (err) {
          renderStatusText = err instanceof Error ? err.message : String(err);
        } finally {
          if (renderWidth !== prevW || renderHeight !== prevH || renderScale !== previewScale) {
            ctx.resize(prevW, prevH, previewScale);
            camera.fitViewportHeight(ctx.height);
            renderCurrent();
          }
          if (activeExportComposite) {
            activeExportComposite.width = 0;
            activeExportComposite.height = 0;
            activeExportComposite = null;
            activeExportCompositeCtx = null;
          }
          isRenderingVideo = false;
          renderAbort = null;
          renderVideoBtn.classList.remove("mc-abort");
          renderVideoBtn.textContent = "Video (WebM)";
          renderFramesBtn.disabled = !isFileSystemAccessSupported();
          statusEl.textContent = renderStatusText;
          progressWrap.style.display = "none";
          updateTimelineUI();
        }
      };

      const dualRow = document.createElement("div");
      dualRow.className = "mc-dual-actions";
      const renderVideoBtn = document.createElement("button");
      renderVideoBtn.className = `mc-btn mc-btn-render${isRenderingVideo ? " mc-abort" : ""}`;
      renderVideoBtn.textContent = isRenderingVideo ? "Abort" : "Video (WebM)";
      renderVideoBtn.disabled = !isWebCodecsSupported();
      renderVideoBtn.onclick = () => runExport("video");

      const renderFramesBtn = document.createElement("button");
      renderFramesBtn.className = "mc-btn";
      renderFramesBtn.style.justifyContent = "center";
      renderFramesBtn.style.fontWeight = "600";
      renderFramesBtn.textContent = "Frames (PNG)";
      renderFramesBtn.disabled = !isFileSystemAccessSupported() || isRenderingVideo;
      renderFramesBtn.onclick = () => runExport("frames");
      dualRow.append(renderVideoBtn, renderFramesBtn);

      const pngBtn = document.createElement("button");
      pngBtn.className = "mc-btn";
      pngBtn.style.width = "100%";
      pngBtn.style.justifyContent = "center";
      pngBtn.textContent = "Snapshot Frame (PNG)";
      pngBtn.onclick = exportPNG;

      rendering.body.append(
        dirRow,
        rFpsRow,
        rScaleRow,
        rMultRow,
        codecRow,
        bitrateRow,
        progressWrap,
        statusEl,
        dualRow,
        pngBtn,
      );

      // 4. WebGL2 / FBO Anti-Aliasing & Pipeline State
      const webglSec = makeExpand("WebGL2 / FBO", true);
      const msaaRow = document.createElement("div");
      msaaRow.className = "mc-row";
      const msaaLbl = document.createElement("span");
      msaaLbl.className = "mc-label";
      msaaLbl.textContent = "MSAA (FBO)";
      const msaaSel = document.createElement("select");
      msaaSel.className = "mc-select";
      msaaSel.title = `Offscreen MSAA Framebuffer resolve (GPU max: ${renderer.maxSamples}x)`;
      const sampleChoices = [0, 2, 4, 8].filter((n) => n === 0 || n <= renderer.maxSamples);
      for (const n of sampleChoices) {
        const opt = document.createElement("option");
        opt.value = String(n);
        opt.textContent = n === 0 ? "Off (Direct)" : `${n}x MSAA`;
        if (n === renderer.msaaSamples) opt.selected = true;
        msaaSel.appendChild(opt);
      }
      const glStatus = document.createElement("div");
      glStatus.className = "mc-muted";
      const refreshGlStatus = () => {
        glStatus.textContent =
          renderer.msaaSamples > 0
            ? `FBO MSAA ${renderer.msaaSamples}x (${ctx.pixelWidth}×${ctx.pixelHeight}) · max ${renderer.maxSamples}x`
            : `Direct screen render · max MSAA ${renderer.maxSamples}x`;
      };
      msaaSel.onchange = () => {
        msaaSamples = Number(msaaSel.value) || 0;
        renderer.msaaSamples = msaaSamples;
        refreshGlStatus();
        renderCurrent();
        persistMeta();
      };
      msaaRow.append(msaaLbl, msaaSel);

      const makeToggleRow = (
        label: string,
        titleText: string,
        initial: boolean,
        onChange: (checked: boolean) => void,
      ) =>
        makeDomToggleRow({
          label,
          title: titleText,
          checked: initial,
          showStateText: true,
          onChange: (checked) => {
            onChange(checked);
            renderCurrent();
            persistMeta();
          },
        });

      const depthRow = makeToggleRow(
        "Depth Test",
        "Toggle gl.DEPTH_TEST for 3D occlusion",
        depthTest,
        (v) => {
          depthTest = v;
          renderer.depthTest = v;
        },
      );
      const blendRow = makeToggleRow(
        "Alpha Blend",
        "Toggle gl.BLEND alpha compositing",
        alphaBlend,
        (v) => {
          alphaBlend = v;
          renderer.alphaBlend = v;
        },
      );
      const cullRow = makeToggleRow(
        "Cull Back",
        "Toggle gl.CULL_FACE backface culling",
        cullFace,
        (v) => {
          cullFace = v;
          renderer.cullFace = v;
        },
      );

      refreshGlStatus();
      webglSec.body.append(msaaRow, depthRow, blendRow, cullRow, glStatus);

      // 5. WebGL2 Post-Processing Effects (Bloom, Grain, Glitch, Vignette, Blur, Chromatic)
      const effectsSec = makeExpand("Effects (Post-Process)", false);
      const makeEffectSlider = (
        label: string,
        get: () => number,
        set: (v: number) => void,
        min: number,
        max: number,
        step = 0.01,
      ) =>
        makeSliderRow({
          label,
          get,
          set,
          min,
          max,
          step,
          readoutWidth: 40,
          onChange: renderCurrent,
          registerUpdater: (fn) => valueUpdaters.push(fn),
        });

      const fx = renderer.effects;
      const resetFxBtn = document.createElement("button");
      resetFxBtn.className = "mc-btn";
      resetFxBtn.style.width = "100%";
      resetFxBtn.style.justifyContent = "center";
      resetFxBtn.textContent = "Reset Effects";
      resetFxBtn.onclick = () => {
        fx.reset();
        renderCurrent();
        renderDrawer();
      };

      const fxNote = document.createElement("div");
      fxNote.className = "mc-muted";
      fxNote.textContent = "Draft during playback · Full Gaussian on pause & export.";

      effectsSec.body.append(
        fxNote,
        makeEffectSlider(
          "Bloom",
          () => fx.bloom(),
          (v) => fx.bloom(v),
          0,
          2,
        ),
        makeEffectSlider(
          "Grain",
          () => fx.grain(),
          (v) => fx.grain(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Glitch",
          () => fx.glitch(),
          (v) => fx.glitch(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Vignette",
          () => fx.vignette(),
          (v) => fx.vignette(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Blur",
          () => fx.blur(),
          (v) => fx.blur(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Chromatic",
          () => fx.chromatic(),
          (v) => fx.chromatic(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Saturation",
          () => fx.saturation(),
          (v) => fx.saturation(v),
          0,
          2,
        ),
        makeEffectSlider(
          "Brightness",
          () => fx.brightness(),
          (v) => fx.brightness(v),
          0,
          2,
        ),
        makeEffectSlider(
          "Contrast",
          () => fx.contrast(),
          (v) => fx.contrast(v),
          0,
          2,
        ),
        makeEffectSlider(
          "Grayscale",
          () => fx.grayscale(),
          (v) => fx.grayscale(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Sepia",
          () => fx.sepia(),
          (v) => fx.sepia(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Invert",
          () => fx.invert(),
          (v) => fx.invert(v),
          0,
          1,
        ),
        makeEffectSlider(
          "Hue Deg",
          () => fx.hue(),
          (v) => fx.hue(v),
          -180,
          180,
          1,
        ),
        resetFxBtn,
      );

      drawerBody.append(shared.det, preview.det, webglSec.det, effectsSec.det, rendering.det);
      return;
    }

    if (activeTab === "hierarchy") {
      drawerTitle.textContent = "Scene Graph";
      drawerSub.textContent = scenes[activeSceneIdx]?.name ?? "";

      const bar = document.createElement("div");
      bar.style.cssText = "display:flex;gap:6px;margin-bottom:8px;";
      const collapseAllBtn = document.createElement("button");
      collapseAllBtn.className = "mc-stage-toggle";
      collapseAllBtn.textContent = "Collapse All";
      collapseAllBtn.onclick = () => {
        const mark = (n: Shape) => {
          if (n.children.length > 0) collapsedNodes.add(n);
          for (const c of n.children) mark(c);
        };
        for (const s of scene.shapes) mark(s);
        renderDrawer();
      };
      const expandAllBtn = document.createElement("button");
      expandAllBtn.className = "mc-stage-toggle";
      expandAllBtn.textContent = "Expand All";
      expandAllBtn.onclick = () => {
        collapsedNodes.clear();
        renderDrawer();
      };
      bar.append(collapseAllBtn, expandAllBtn);
      drawerBody.appendChild(bar);

      const tree = document.createElement("div");
      tree.className = "mc-tree";
      const removeShapeFromScene = (target: Shape) => {
        if (target.parent) target.parent.remove(target);
        else scene.remove(target);
        collapsedNodes.delete(target);
        console.log(`[studio] Removed ${target.constructor.name} "${target.name || "unnamed"}"`);
        if (selectedShape === target) selectedShape = null;
        renderCurrent();
        renderDrawer();
      };

      const appendNode = (shape: Shape, depth: number) => {
        const hasChildren = shape.children.length > 0;
        const isCollapsed = hasChildren && collapsedNodes.has(shape);

        const item = document.createElement("div");
        item.className = `mc-tree-item${shape === selectedShape ? " mc-selected" : ""}`;
        item.style.paddingLeft = `${6 + depth * 14}px`;

        const name = document.createElement("div");
        name.className = "mc-tree-name";

        if (hasChildren) {
          const arrow = document.createElement("button");
          arrow.type = "button";
          arrow.textContent = isCollapsed ? "▸" : "▾";
          arrow.title = isCollapsed ? "Expand children" : "Collapse children";
          arrow.style.cssText =
            "background:none;border:none;color:var(--mc-text-muted);cursor:pointer;padding:0 3px;font-size:11px;line-height:1;";
          arrow.onclick = (e) => {
            e.stopPropagation();
            if (isCollapsed) collapsedNodes.delete(shape);
            else collapsedNodes.add(shape);
            renderDrawer();
          };
          name.appendChild(arrow);
        } else {
          const spacer = document.createElement("span");
          spacer.style.cssText = "display:inline-block;width:12px;flex-shrink:0;";
          name.appendChild(spacer);
        }

        item.title = `${shape.name || shape.constructor.name} (${shape.constructor.name})`;
        const labelSpan = document.createElement("span");
        labelSpan.style.cssText =
          "display:inline-flex;align-items:center;gap:5px;min-width:0;overflow:hidden;";
        const countTag = hasChildren
          ? `<span style="font-size:9px;opacity:0.55;font-family:'JetBrains Mono',monospace;flex-shrink:0;">(${shape.children.length})</span>`
          : "";
        const displayName = shape.name || shape.constructor.name;
        labelSpan.innerHTML = `${getShapeIcon(shape.constructor.name)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${displayName}</span>${countTag}`;
        name.appendChild(labelSpan);

        const actions = document.createElement("div");
        actions.style.display = "flex";
        actions.style.alignItems = "center";
        actions.style.gap = "2px";

        const eye = document.createElement("button");
        eye.className = `mc-eye-btn${shape.visible ? "" : " mc-hidden"}`;
        eye.title = "Toggle visibility";
        eye.innerHTML = shape.visible ? ICONS.eyeOpen : ICONS.eyeClosed;
        eye.onclick = (e) => {
          e.stopPropagation();
          shape.visible = !shape.visible;
          eye.className = `mc-eye-btn${shape.visible ? "" : " mc-hidden"}`;
          eye.innerHTML = shape.visible ? ICONS.eyeOpen : ICONS.eyeClosed;
          renderCurrent();
        };

        const del = document.createElement("button");
        del.className = "mc-del-btn";
        del.title = `Remove "${shape.name || shape.constructor.name}" from scene`;
        del.textContent = "×";
        del.onclick = (e) => {
          e.stopPropagation();
          removeShapeFromScene(shape);
        };

        actions.append(eye, del);
        item.onclick = () => {
          selectedShape = shape;
          syncBezierHandles();
          renderDrawer();
        };
        item.append(name, actions);
        tree.appendChild(item);

        if (hasChildren && !isCollapsed) {
          for (const child of shape.children) appendNode(child, depth + 1);
        }
      };
      for (const s of scene.shapes) appendNode(s, 0);
      drawerBody.appendChild(tree);
      return;
    }

    if (activeTab === "generator") {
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
        for (const key of ["width", "height", "depth", "radius", "tube", "lineWidth"]) {
          if (typeof rec[key] === "number") props.push(`  ${key}: ${rec[key]}`);
        }
        if (s.viewMode) props.push(`  viewMode: "${s.viewMode}"`);
        if (s instanceof Light) {
          props.push(`  kind: "${s.kind}"`);
          props.push(`  intensity: ${s.intensity}`);
          props.push(`  falloff: ${s.falloff}`);
          if (!s.showGlow) props.push(`  showGlow: false`);
          if (s.kind === "spot") props.push(`  coneAngle: ${s.coneAngle}`);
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
        // Enter Edit Mode & pause animation so objects stay still while editing
        setEditMode(true);
        const name = `${kind.toLowerCase()}_${spawnCounter++}`;
        const x = mouseInsideCanvas ? mouseWorldX : 0;
        const y = mouseInsideCanvas ? mouseWorldY : 0;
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
            lineWidth: 4,
          });
        else if (kind === "BezierCurve")
          created = new BezierCurve({ name, x, y, stroke: "#33a6ff", lineWidth: 5 });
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
        selectedShape = created;
        console.log(`[studio] Added ${kind} "${name}" at (${x}, ${y})`);
        renderCurrent();
        syncBezierHandles();
        renderDrawer();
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

      // Adobe Pen Tool–inspired interactive Path Builder
      const penBuilderBtn = document.createElement("button");
      penBuilderBtn.className = "mc-btn mc-btn-render";
      penBuilderBtn.style.width = "100%";
      penBuilderBtn.style.justifyContent = "center";
      penBuilderBtn.style.marginTop = "6px";
      penBuilderBtn.title =
        "Open the interactive Pen Tool Path Builder to draw complex Bezier paths";
      penBuilderBtn.textContent = "Pen Path Builder (Draw Custom Path)";
      penBuilderBtn.onclick = () => {
        setEditMode(true);
        openPathBuilderModal({
          onAddToScene: (res) => {
            const name = `path_${spawnCounter++}`;
            const created = new SvgPath({
              name,
              d: res.d,
              viewBox: res.viewBox,
              width: res.width,
              height: res.height,
              fill: res.fill,
              stroke: res.stroke,
              lineWidth: res.lineWidth,
            });
            scene.add(created);
            selectedShape = created;
            console.log(`[studio] Added SvgPath "${name}" from Pen Path Builder`);
            renderCurrent();
            syncBezierHandles();
            renderDrawer();
          },
        });
      };
      drawerBody.appendChild(penBuilderBtn);

      // Load external 3D model (.obj / .stl / .glb / .gltf) straight from disk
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
            selectedShape = loaded;
            setEditMode(true);
            console.log(`[studio] Loaded ${file.name}`);
            renderCurrent();
            syncBezierHandles();
            renderDrawer();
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
      const selectedCode = selectedShape
        ? `${generateShapeCode(selectedShape)}\nscene.add(${(selectedShape.name || selectedShape.constructor.name.toLowerCase()).replace(/[^a-zA-Z0-9_]/g, "_")});`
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
      return;
    }

    if (activeTab === "curves") {
      drawerTitle.textContent = "Easing Curves";
      drawerSub.textContent = activePresetName;

      const presets: Record<string, [number, number, number, number]> = {
        linear: [0, 0, 1, 1],
        easeInCubic: [0.32, 0, 0.67, 0],
        easeOutCubic: [0.33, 1, 0.68, 1],
        easeInOutCubic: [0.65, 0, 0.35, 1],
        easeOutBack: [0.34, 1.56, 0.64, 1],
        easeInOutQuart: [0.76, 0, 0.24, 1],
      };

      const presetSel = document.createElement("select");
      presetSel.className = "mc-select";
      for (const name of Object.keys(presets)) {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        if (name === activePresetName) opt.selected = true;
        presetSel.appendChild(opt);
      }

      const svgNS = "http://www.w3.org/2000/svg";
      const svg = document.createElementNS(svgNS, "svg");
      svg.setAttribute("viewBox", "0 0 220 180");
      svg.classList.add("mc-curve-svg");

      const padX = 24;
      const padY = 26;
      const w = 220 - padX * 2;
      const h = 180 - padY * 2;
      const toSvg = (x: number, y: number): [number, number] => [padX + x * w, padY + (1 - y) * h];
      const fromSvg = (sx: number, sy: number): [number, number] => [
        Math.max(0, Math.min(1, (sx - padX) / w)),
        Math.max(-0.6, Math.min(1.6, 1 - (sy - padY) / h)),
      ];

      // Grid box
      const box = document.createElementNS(svgNS, "rect");
      box.setAttribute("x", String(padX));
      box.setAttribute("y", String(padY));
      box.setAttribute("width", String(w));
      box.setAttribute("height", String(h));
      box.setAttribute("fill", "none");
      box.setAttribute("stroke", "#2c2c2c");
      svg.appendChild(box);

      const line1 = document.createElementNS(svgNS, "line");
      line1.setAttribute("stroke", "rgba(255,255,255,0.28)");
      line1.setAttribute("stroke-dasharray", "3 3");
      const line2 = document.createElementNS(svgNS, "line");
      line2.setAttribute("stroke", "rgba(255,255,255,0.28)");
      line2.setAttribute("stroke-dasharray", "3 3");
      const path = document.createElementNS(svgNS, "path");
      path.setAttribute("fill", "none");
      path.setAttribute("stroke", "#33a6ff");
      path.setAttribute("stroke-width", "2.5");
      const h1 = document.createElementNS(svgNS, "circle");
      h1.setAttribute("r", "6");
      h1.setAttribute("fill", "#f87171");
      h1.style.cursor = "grab";
      const h2 = document.createElementNS(svgNS, "circle");
      h2.setAttribute("r", "6");
      h2.setAttribute("fill", "#4ade80");
      h2.style.cursor = "grab";
      svg.append(line1, line2, path, h1, h2);

      const codeBox = document.createElement("pre");
      codeBox.className = "mc-code-box";

      const updateCurveSVG = () => {
        const [s0x, s0y] = toSvg(0, 0);
        const [s1x, s1y] = toSvg(bezierP1[0], bezierP1[1]);
        const [s2x, s2y] = toSvg(bezierP2[0], bezierP2[1]);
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

        const nums = `${bezierP1[0].toFixed(2)}, ${bezierP1[1].toFixed(2)}, ${bezierP2[0].toFixed(2)}, ${bezierP2[1].toFixed(2)}`;
        codeBox.textContent =
          activePresetName in Easing && activePresetName !== "custom"
            ? `Easing.${activePresetName}`
            : `cubicBezier(${nums})`;
      };

      const attachHandleDrag = (el: SVGCircleElement, idx: 0 | 1) => {
        el.onpointerdown = (e) => {
          e.preventDefault();
          el.setPointerCapture(e.pointerId);
          const onMove = (ev: PointerEvent) => {
            const rect = svg.getBoundingClientRect();
            const sx = ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 220;
            const sy = ((ev.clientY - rect.top) / Math.max(1, rect.height)) * 180;
            const [bx, by] = fromSvg(sx, sy);
            if (idx === 0) bezierP1 = [bx, by];
            else bezierP2 = [bx, by];
            activePresetName = "custom";
            drawerSub.textContent = "custom";
            updateCurveSVG();
          };
          const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
        };
      };
      attachHandleDrag(h1, 0);
      attachHandleDrag(h2, 1);

      presetSel.onchange = () => {
        activePresetName = presetSel.value;
        const p = presets[activePresetName];
        if (p) {
          bezierP1 = [p[0], p[1]];
          bezierP2 = [p[2], p[3]];
        }
        drawerSub.textContent = activePresetName;
        updateCurveSVG();
      };

      const copyCurveBtn = document.createElement("button");
      copyCurveBtn.className = "mc-btn mc-btn-render";
      copyCurveBtn.textContent = "Copy Easing Code";
      copyCurveBtn.onclick = () => {
        navigator.clipboard?.writeText(codeBox.textContent ?? "").catch(() => {});
        copyCurveBtn.textContent = "Copied!";
        setTimeout(() => {
          copyCurveBtn.textContent = "Copy Easing Code";
        }, 1100);
      };

      // Live easing preview strip (position / rotation / color)
      const modeSel = document.createElement("select");
      modeSel.className = "mc-select";
      modeSel.title = "Preview how this easing looks on position, rotation, or color";
      for (const m of ["position", "rotation", "color"] as const) {
        const opt = document.createElement("option");
        opt.value = m;
        opt.textContent = `Preview: ${m}`;
        if (m === curvePreviewMode) opt.selected = true;
        modeSel.appendChild(opt);
      }
      modeSel.onchange = () => {
        curvePreviewMode = modeSel.value as "position" | "rotation" | "color";
      };

      const previewStage = document.createElement("div");
      previewStage.className = "mc-curve-preview-stage";
      const previewDot = document.createElement("div");
      previewDot.className = "mc-curve-dot";
      previewStage.appendChild(previewDot);

      const sampleBezierY = (t: number): number => {
        const u = 1 - t;
        return 3 * u * u * t * bezierP1[1] + 3 * u * t * t * bezierP2[1] + t * t * t;
      };

      if (curveAnimRaf !== null) cancelAnimationFrame(curveAnimRaf);
      const startMs = performance.now();
      const animateDot = (now: number) => {
        if (activeTab !== "curves" || !drawerOpen) {
          curveAnimRaf = null;
          return;
        }
        const raw = ((now - startMs) / 1400) % 1;
        const p = sampleBezierY(raw);
        if (curvePreviewMode === "position") {
          const maxShift = Math.max(40, previewStage.clientWidth - 48);
          previewDot.style.transform = `translateX(${p * maxShift}px)`;
          previewDot.style.backgroundColor = "#33a6ff";
        } else if (curvePreviewMode === "rotation") {
          previewDot.style.transform = `translateX(90px) rotate(${p * 360}deg)`;
          previewDot.style.backgroundColor = "#a78bfa";
        } else {
          const r = Math.round(51 + (244 - 51) * Math.max(0, Math.min(1, p)));
          const g = Math.round(166 + (63 - 166) * Math.max(0, Math.min(1, p)));
          const b = Math.round(255 + (94 - 255) * Math.max(0, Math.min(1, p)));
          previewDot.style.transform = `translateX(90px)`;
          previewDot.style.backgroundColor = `rgb(${r}, ${g}, ${b})`;
        }
        curveAnimRaf = requestAnimationFrame(animateDot);
      };
      curveAnimRaf = requestAnimationFrame(animateDot);

      updateCurveSVG();
      drawerBody.append(
        makeGroupTitle("Preset"),
        presetSel,
        makeGroupTitle("Drag Handles"),
        svg,
        makeGroupTitle("Live Motion Preview"),
        modeSel,
        previewStage,
        codeBox,
        copyCurveBtn,
      );
      return;
    }

    if (activeTab === "camera") {
      drawerTitle.textContent = "Camera";
      drawerSub.textContent =
        camera.projection === "perspective"
          ? `${camera.fov.toFixed(0)}° FOV`
          : `${camera.zoom.toFixed(2)}× Ortho`;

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
        valueUpdaters.push(() => {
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
            ? `${camera.fov.toFixed(0)}° FOV`
            : `${camera.zoom.toFixed(2)}× Ortho`;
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
      fovVal.textContent = `${camera.fov.toFixed(0)}°`;
      fovRow.append(fovLbl, fovVal);

      const fovSlider = document.createElement("input");
      fovSlider.type = "range";
      fovSlider.min = "15";
      fovSlider.max = "120";
      fovSlider.step = "1";
      fovSlider.value = String(camera.fov);
      fovSlider.style.cssText =
        "width:100%;accent-color:#38bdf8;margin-bottom:10px;cursor:pointer;";
      fovSlider.oninput = () => {
        snapshotCamIfNeeded();
        camera.fov = Number(fovSlider.value);
        fovVal.textContent = `${camera.fov.toFixed(0)}°`;
        drawerSub.textContent = `${camera.fov.toFixed(0)}° FOV`;
        renderCurrent();
        syncBezierHandles();
      };
      valueUpdaters.push(() => {
        fovSlider.value = String(camera.fov);
        fovVal.textContent = `${camera.fov.toFixed(0)}°`;
      });

      const clipGrid = document.createElement("div");
      clipGrid.style.cssText =
        "display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;";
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
        valueUpdaters.push(() => {
          if (document.activeElement !== inp) inp.value = get().toFixed(dec);
        });
        box.append(l, inp);
        return box;
      };
      clipGrid.append(
        makeMini(
          "Zoom",
          () => camera.zoom,
          (v) => {
            camera.zoom = Math.max(0.05, v);
          },
          0.05,
          2,
        ),
        makeMini(
          "Near",
          () => camera.near,
          (v) => {
            camera.near = Math.max(0.01, v);
          },
          0.5,
          1,
        ),
        makeMini(
          "Far",
          () => camera.far,
          (v) => {
            camera.far = Math.max(10, v);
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
      valueUpdaters.push(syncTgt);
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
      actRow.style.cssText =
        "display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px;";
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
        if (camera.fov !== 45) lines.push(`scene.camera.fov = ${camera.fov.toFixed(1)};`);
        void navigator.clipboard?.writeText(lines.join("\n"));
        copyBtn.textContent = "Copied!";
        setTimeout(() => {
          copyBtn.textContent = "Copy Camera Code";
        }, 1200);
      };

      drawerBody.append(projCard, xformCard, lensCard, tgtCard, actRow, copyBtn);
      return;
    }

    if (activeTab === "shortcuts") {
      drawerTitle.textContent = "Shortcuts";
      drawerSub.textContent = "?";

      const sections: { title: string; items: [string, string][] }[] = [
        {
          title: "Playback",
          items: [
            ["Play / Pause", "Space"],
            ["Previous Frame", "←"],
            ["Next Frame", "→"],
            ["Jump -1s / +1s", "Shift + ← / →"],
            ["Restart", "R / Home"],
            ["Go to End", "End"],
          ],
        },
        {
          title: "Timeline",
          items: [
            ["Scrub Frame", "Drag"],
            ["Zoom Ruler", "Wheel"],
            ["Pan Timeline", "Middle-drag / Shift+Wheel"],
            ["Set Range (Mouse)", "Shift + Drag"],
            ["Set Range Start (In)", "B / I"],
            ["Set Range End (Out)", "N / O"],
            ["Clear Range", "X"],
            ["Focus Playhead", "F"],
            ["Reset Zoom & Range", "Double-click"],
            ["Adjust Event Offset", "Drag Pill"],
            ["Seek to Event", "Middle-click Pill"],
            ["Reset Event Offset", "Double-click Pill"],
          ],
        },
        {
          title: "Viewport",
          items: [
            ["Toggle Edit Mode", "E"],
            ["Exit Edit Mode", "Esc"],
            ["Select / Move Shape", "Left-click / Drag"],
            ["Lock Axis (Move/Rot/Scale)", "Hold X / Y / Z"],
            ["Delete Selected Shape", "Delete / Backspace"],
            ["Drag Bezier Handles", "Edit Mode"],
            ["Zoom Viewport", "Wheel"],
            ["Pan Viewport", "Middle-drag / Alt+Drag"],
            ["Reset View", "Double-click"],
          ],
        },
        {
          title: "Panels",
          items: [
            ["Toggle Shortcuts", "?"],
            ["Collapse Drawer", "Click Active Icon"],
          ],
        },
      ];

      for (const sec of sections) {
        drawerBody.appendChild(makeGroupTitle(sec.title));
        for (const [label, key] of sec.items) {
          const row = document.createElement("div");
          row.className = "mc-shortcut-row";
          const lbl = document.createElement("span");
          lbl.textContent = label;
          const kbd = document.createElement("kbd");
          kbd.className = "mc-kbd";
          kbd.textContent = key;
          row.append(lbl, kbd);
          drawerBody.appendChild(row);
        }
      }
      return;
    }

    if (activeTab === "debug") {
      drawerTitle.textContent = "Debug & Stats";
      drawerSub.textContent = renderer.debug.enabled ? "ON" : "OFF";

      // 1. Live GPU / Render Stats
      const grid = document.createElement("div");
      grid.className = "mc-stat-grid";
      const makeStatCards = (labels: string[], parent: HTMLElement) => {
        const out: HTMLElement[] = [];
        for (const k of labels) {
          const card = document.createElement("div");
          card.className = "mc-stat-card";
          const keyEl = document.createElement("div");
          keyEl.className = "mc-stat-k";
          keyEl.textContent = k;
          const valEl = document.createElement("div");
          valEl.className = "mc-stat-v";
          valEl.textContent = "0";
          card.append(keyEl, valEl);
          parent.appendChild(card);
          out.push(valEl);
        }
        return out;
      };

      const renderCards = makeStatCards(["Draw Calls", "Frame Time", "Shapes", "Errors"], grid);

      // 2. Scene Breakdown (Objects, Nulls, Lights, Cloners, Effectors, Constraints, Groups, Hidden)
      const breakdownTitle = makeGroupTitle("Scene Breakdown");
      const breakdownGrid = document.createElement("div");
      breakdownGrid.className = "mc-stat-grid";
      const bdCards = makeStatCards(
        ["Objects", "Nulls", "Lights", "Cloners", "Effectors", "Constraints", "Groups", "Hidden"],
        breakdownGrid,
      );

      // 3. Live HUD Overlay Toggles
      const hudTitle = makeGroupTitle("Viewport Overlays");
      const hudRow = document.createElement("div");
      hudRow.style.cssText = "display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;";
      const makeOverlayToggle = (label: string, get: () => boolean, toggle: () => void) => {
        const b = document.createElement("button");
        b.className = `mc-stage-toggle${get() ? " mc-active" : ""}`;
        b.textContent = label;
        b.onclick = () => {
          toggle();
          b.classList.toggle("mc-active", get());
          syncHudOverlay();
          syncBezierHandles();
          persistMeta();
        };
        return b;
      };
      hudRow.append(
        makeOverlayToggle(
          "Nulls",
          () => hudNulls,
          () => {
            hudNulls = !hudNulls;
          },
        ),
        makeOverlayToggle(
          "Objects",
          () => hudObjects,
          () => {
            hudObjects = !hudObjects;
          },
        ),
        makeOverlayToggle(
          "Axes",
          () => hudAxes,
          () => {
            hudAxes = !hudAxes;
          },
        ),
        makeOverlayToggle(
          "Grid",
          () => hudGrid,
          () => {
            hudGrid = !hudGrid;
          },
        ),
        makeOverlayToggle(
          "Safe",
          () => hudSafe,
          () => {
            hudSafe = !hudSafe;
          },
        ),
      );

      // 4. Live Null Controllers list (click to inspect)
      const nullTitle = makeGroupTitle("Null Controllers");
      const nullList = document.createElement("div");
      nullList.style.cssText =
        "display:flex;flex-direction:column;gap:4px;font-family:'JetBrains Mono',monospace;font-size:11px;";

      valueUpdaters.push(() => {
        const st = renderer.debug.getStats();
        renderCards[0].textContent = String(st.drawCalls);
        renderCards[1].textContent = `${st.frameTimeMs.toFixed(2)}ms`;
        renderCards[2].textContent = String(st.shapesVisited);
        renderCards[3].textContent = String(st.errors);

        let objects = 0;
        let nulls = 0;
        let lights = 0;
        let cloners = 0;
        let effectors = 0;
        let constraints = 0;
        let groups = 0;
        let hidden = 0;
        const foundNulls: Shape[] = [];

        const scan = (node: Shape) => {
          if (!node.visible) hidden++;
          constraints += node.constraints?.length ?? 0;
          const maybeEff = (node as unknown as { effects?: unknown[] }).effects;
          if (Array.isArray(maybeEff)) {
            cloners++;
            effectors += maybeEff.length;
          }
          if (node instanceof Null || node.name === "Null") {
            nulls++;
            foundNulls.push(node);
          } else if (node instanceof Light) {
            lights++;
          } else if (node instanceof Group) {
            groups++;
          } else {
            objects++;
          }
          for (const child of node.children) scan(child);
        };
        for (const rootShape of scene.shapes) scan(rootShape);

        bdCards[0].textContent = String(objects);
        bdCards[1].textContent = String(nulls);
        bdCards[2].textContent = String(lights);
        bdCards[3].textContent = String(cloners);
        bdCards[4].textContent = String(effectors);
        bdCards[5].textContent = String(constraints);
        bdCards[6].textContent = String(groups);
        bdCards[7].textContent = String(hidden);

        nullList.innerHTML = "";
        if (foundNulls.length === 0) {
          const empty = document.createElement("div");
          empty.className = "mc-muted";
          empty.textContent = "No Null controllers in this scene.";
          nullList.appendChild(empty);
        } else {
          for (const n of foundNulls) {
            const row = document.createElement("button");
            row.type = "button";
            row.style.cssText =
              "display:flex;justify-content:space-between;align-items:center;padding:4px 8px;border-radius:6px;border:1px solid rgba(244,114,182,0.3);background:rgba(244,114,182,0.08);color:#f9a8d4;cursor:pointer;text-align:left;";
            row.innerHTML = `<span>◆ ${n.name || "Null"}</span><span style="color:#cbd5e1;font-size:10px;">${Math.round(n.position.x())}, ${Math.round(n.position.y())}, ${Math.round(n.position.z())}</span>`;
            row.onclick = () => {
              selectedShape = n;
              activeTab = "inspector";
              for (const k of Object.keys(railButtons) as SidebarTab[]) {
                railButtons[k].classList.toggle("mc-active", k === activeTab);
              }
              syncBezierHandles();
              renderDrawer();
            };
            nullList.appendChild(row);
          }
        }
      });

      drawerBody.append(grid, breakdownTitle, breakdownGrid, hudTitle, hudRow, nullTitle, nullList);
      for (const fn of valueUpdaters) fn();
      return;
    }

    // Default: Inspector tab
    drawerTitle.textContent = "Properties";
    if (!selectedShape) {
      drawerSub.textContent = "none";
      const msg = document.createElement("div");
      msg.className = "mc-muted";
      msg.textContent = "Select a shape from the Scene Graph tab to inspect and edit its signals.";
      drawerBody.appendChild(msg);
      return;
    }

    const s = selectedShape;
    drawerSub.textContent = s.name || s.constructor.name;

    drawerBody.append(
      makeGroupTitle("Transform"),
      makeVec3Row(
        "Position",
        () => [s.position.x(), s.position.y(), s.position.z()],
        (axis, v) => {
          if (axis === 0) s.position.x(v);
          else if (axis === 1) s.position.y(v);
          else s.position.z(v);
        },
        1,
      ),
      makeVec3Row(
        "Rotation",
        () => [s.rotation.x(), s.rotation.y(), s.rotation.z()],
        (axis, v) => {
          if (axis === 0) s.rotation.x(v);
          else if (axis === 1) s.rotation.y(v);
          else s.rotation.z(v);
        },
        1,
      ),
      makeVec3Row(
        "Scale",
        () => [s.scale.x(), s.scale.y(), s.scale.z()],
        (axis, v) => {
          if (axis === 0) s.scale.x(v);
          else if (axis === 1) s.scale.y(v);
          else s.scale.z(v);
        },
        0.05,
      ),
      makeVec3Row(
        "Pivot",
        () => [s.pivot.x(), s.pivot.y(), s.pivot.z()],
        (axis, v) => {
          if (axis === 0) s.pivot.x(v);
          else if (axis === 1) s.pivot.y(v);
          else s.pivot.z(v);
        },
        1,
      ),
      makeGroupTitle("Appearance"),
      makeNumberRow(
        "Opacity",
        () => s.opacity(),
        (v) => s.opacity(Math.max(0, Math.min(1, v))),
        0.05,
        0,
        1,
      ),
    );

    // Shape-specific Geometry & Controls
    const rec = s as unknown as Record<string, unknown>;
    const makeVec2Row = (
      label: string,
      get: () => [number, number],
      set: (axis: 0 | 1, val: number) => void,
      step = 1,
    ): HTMLElement => {
      const row = document.createElement("div");
      row.className = "mc-row";
      const lbl = document.createElement("span");
      lbl.className = "mc-label";
      lbl.textContent = label;
      const grid = document.createElement("div");
      grid.style.display = "grid";
      grid.style.gridTemplateColumns = "1fr 1fr";
      grid.style.gap = "4px";
      const inputs: HTMLInputElement[] = [];
      (["X", "Y"] as const).forEach((axisLabel, axis) => {
        const wrap = document.createElement("div");
        wrap.className = "mc-axis-wrap";
        const badge = document.createElement("span");
        badge.className = `mc-axis-badge ${axis === 0 ? "mc-axis-x" : "mc-axis-y"}`;
        badge.textContent = axisLabel;
        const inp = document.createElement("input");
        inp.type = "number";
        inp.className = "mc-input";
        inp.step = String(step);
        inp.value = String(Math.round(get()[axis]));
        inp.oninput = () => {
          const v = parseFloat(inp.value);
          if (Number.isFinite(v)) {
            set(axis as 0 | 1, v);
            renderCurrent();
            syncBezierHandles();
          }
        };
        wrap.append(badge, inp);
        attachHorizontalScrub(badge, {
          get: () => get()[axis],
          set: (v) => {
            set(axis as 0 | 1, v);
            syncBezierHandles();
          },
          step,
          decimals: 0,
          input: inp,
        });
        inputs.push(inp);
        grid.appendChild(wrap);
      });
      valueUpdaters.push(() => {
        const vals = get();
        inputs.forEach((inp, i) => {
          if (document.activeElement !== inp) inp.value = String(Math.round(vals[i]));
        });
      });
      row.append(lbl, grid);
      return row;
    };

    const extra = getShapeNumericProps(s);
    const hasGridProps = typeof rec.cellSize === "number" || typeof rec.majorEvery === "number";
    const hasSize = typeof rec.size === "number";
    if (
      extra.length > 0 ||
      hasGridProps ||
      hasSize ||
      s instanceof BezierCurve ||
      s instanceof Txt ||
      s instanceof Light
    ) {
      drawerBody.appendChild(makeGroupTitle(s.constructor.name));
      for (const p of extra) {
        drawerBody.appendChild(
          makeNumberRow(
            p.label === "Radius" && s instanceof Rect ? "Corner R" : p.label,
            () => Number(rec[p.key]),
            (v) => {
              rec[p.key] = Math.max(0, v);
            },
            p.step,
            0,
          ),
        );
      }
      if (hasSize) {
        drawerBody.appendChild(
          makeNumberRow(
            "Size",
            () => Number(rec.size),
            (v) => (rec.size = Math.max(10, v)),
            10,
            10,
          ),
        );
      }
      if (typeof rec.cellSize === "number") {
        drawerBody.appendChild(
          makeNumberRow(
            "Cell Size",
            () => Number(rec.cellSize),
            (v) => (rec.cellSize = Math.max(5, v)),
            5,
            5,
          ),
        );
      }
      if (typeof rec.majorEvery === "number") {
        drawerBody.appendChild(
          makeNumberRow(
            "Major Every",
            () => Number(rec.majorEvery),
            (v) => (rec.majorEvery = Math.max(1, Math.round(v))),
            1,
            1,
          ),
        );
      }
      if (s instanceof Video) {
        const muteRow = document.createElement("div");
        muteRow.className = "mc-row";
        const mLbl = document.createElement("span");
        mLbl.className = "mc-label";
        mLbl.textContent = "Mute Audio";
        const mCb = document.createElement("input");
        mCb.type = "checkbox";
        mCb.checked = s.muted;
        mCb.style.justifySelf = "start";
        mCb.onchange = () => {
          s.setMuted(mCb.checked);
          renderCurrent();
        };
        muteRow.append(mLbl, mCb);

        const volRow = document.createElement("div");
        volRow.className = "mc-row";
        const vLbl = document.createElement("span");
        vLbl.className = "mc-label";
        vLbl.textContent = "Volume";
        const vSlider = document.createElement("input");
        vSlider.type = "range";
        vSlider.min = "0";
        vSlider.max = "100";
        vSlider.value = String(Math.round(s.volume * 100));
        vSlider.style.cssText = "width:100%;accent-color:#f472b6;cursor:pointer;";
        vSlider.oninput = () => {
          s.setVolume(Number(vSlider.value) / 100);
        };
        volRow.append(vLbl, vSlider);

        drawerBody.append(
          muteRow,
          volRow,
          makeNumberRow(
            "Offset (s)",
            () => s.offsetSeconds,
            (v) => {
              s.offsetSeconds = Number(v.toFixed(2));
              s.syncWithTimeline(currentTime, playing);
            },
            0.05,
            -600,
            600,
          ),
        );
      }
      if (s instanceof Light) {
        const kindRow = document.createElement("div");
        kindRow.className = "mc-row";
        const kLbl = document.createElement("span");
        kLbl.className = "mc-label";
        kLbl.textContent = "Kind";
        const kSel = document.createElement("select");
        kSel.className = "mc-select";
        for (const k of ["point", "spot"] as const) {
          const opt = document.createElement("option");
          opt.value = k;
          opt.textContent = k;
          if (k === s.kind) opt.selected = true;
          kSel.appendChild(opt);
        }
        kSel.onchange = () => {
          s.kind = kSel.value as "point" | "spot";
          renderCurrent();
        };
        kindRow.append(kLbl, kSel);
        const makeLightToggle = (
          lblText: string,
          checked: boolean,
          onChange: (val: boolean) => void,
        ) =>
          makeDomToggleRow({
            label: lblText,
            checked,
            onChange: (val) => {
              onChange(val);
              renderCurrent();
            },
          });
        drawerBody.append(
          kindRow,
          makeLightToggle("Show Glow", s.showGlow, (v) => (s.showGlow = v)),
          makeLightToggle("Show Bulb", s.showBulb, (v) => (s.showBulb = v)),
          makeNumberRow(
            "Intensity",
            () => s.intensity,
            (v) => (s.intensity = Math.max(0, v)),
            0.1,
            0,
            5,
          ),
          makeNumberRow(
            "Falloff",
            () => s.falloff,
            (v) => (s.falloff = Math.max(0.2, v)),
            0.1,
            0.2,
            8,
          ),
          makeNumberRow(
            "Cone Deg",
            () => s.coneAngle,
            (v) => (s.coneAngle = Math.max(4, Math.min(89, v))),
            2,
            4,
            89,
          ),
        );
      }
      if (s instanceof BezierCurve) {
        drawerBody.append(
          makeVec2Row(
            "P0 (Start)",
            () => s.p0,
            (a, v) => (s.p0[a] = v),
          ),
          makeVec2Row(
            "P1 (Ctrl)",
            () => s.p1,
            (a, v) => (s.p1[a] = v),
          ),
          makeVec2Row(
            "P2 (Ctrl)",
            () => s.p2,
            (a, v) => (s.p2[a] = v),
          ),
          makeVec2Row(
            "P3 (End)",
            () => s.p3,
            (a, v) => (s.p3[a] = v),
          ),
          makeNumberRow(
            "Segments",
            () => s.segments,
            (v) => (s.segments = Math.max(4, Math.round(v))),
            4,
            4,
            256,
          ),
        );
      }
      if (s instanceof Txt) {
        const fontRow = document.createElement("div");
        fontRow.className = "mc-row";
        const fLbl = document.createElement("span");
        fLbl.className = "mc-label";
        fLbl.textContent = "Font";
        const fSel = document.createElement("select");
        fSel.className = "mc-select";
        const defaults = [
          s.fontFamily,
          "Inter",
          "Roboto",
          "Segoe UI",
          "Arial",
          "Georgia",
          "Consolas",
          "Courier New",
        ];
        const unique = Array.from(new Set(defaults));
        for (const fam of unique) {
          const opt = document.createElement("option");
          opt.value = fam;
          opt.textContent = fam;
          if (fam === s.fontFamily) opt.selected = true;
          fSel.appendChild(opt);
        }
        fSel.onchange = () => {
          s.fontFamily = fSel.value;
          renderCurrent();
        };
        fontRow.append(fLbl, fSel);

        const loadSysBtn = document.createElement("button");
        loadSysBtn.className = "mc-btn";
        loadSysBtn.style.width = "100%";
        loadSysBtn.style.justifyContent = "center";
        loadSysBtn.title = "Query installed OS fonts via Local Font Access API";
        loadSysBtn.textContent = "Load System Fonts";
        loadSysBtn.onclick = async () => {
          try {
            loadSysBtn.textContent = "Loading...";
            const list = await Txt.listSystemFonts();
            fSel.innerHTML = "";
            for (const fam of list) {
              const opt = document.createElement("option");
              opt.value = fam;
              opt.textContent = fam;
              if (fam === s.fontFamily) opt.selected = true;
              fSel.appendChild(opt);
            }
            loadSysBtn.textContent = `Loaded ${list.length} Fonts`;
          } catch {
            loadSysBtn.textContent = "Permission Denied";
          }
        };

        drawerBody.append(
          fontRow,
          loadSysBtn,
          makeNumberRow(
            "Font Size",
            () => s.fontSize,
            (v) => (s.fontSize = Math.max(8, v)),
            2,
            8,
            300,
          ),
          makeNumberRow(
            "Line H",
            () => s.lineHeight,
            (v) => (s.lineHeight = Math.max(0.6, v)),
            0.05,
            0.6,
            4,
          ),
          makeNumberRow(
            "Padding",
            () => s.padding,
            (v) => (s.padding = Math.max(0, v)),
            2,
            0,
            120,
          ),
        );
      }
    }

    // Color editor (works for both solid colors AND gradients!)
    const hasFill = "fill" in rec && rec.fill !== undefined;
    const hasStroke = "stroke" in rec && rec.stroke !== undefined;
    if (hasFill || hasStroke) {
      drawerBody.appendChild(makeGroupTitle("Colors"));
      const addColorField = (key: "fill" | "stroke", label: string) => {
        const currentVal = rec[key];
        const isGradient =
          typeof currentVal === "object" && currentVal !== null && "stops" in currentVal;

        const row = document.createElement("div");
        row.className = "mc-row";
        const lbl = document.createElement("span");
        lbl.className = "mc-label";
        lbl.textContent = label;
        const wrap = document.createElement("div");
        wrap.className = "mc-color-row";

        const picker = document.createElement("input");
        picker.type = "color";
        picker.className = "mc-color-swatch";
        const hex = document.createElement("input");
        hex.type = "text";
        hex.className = "mc-input";

        if (isGradient) {
          const grad = currentVal as { stops: { offset: number; color: unknown }[] };
          const firstColor = String(grad.stops[0]?.color ?? "#33a6ff");
          picker.value =
            firstColor.startsWith("#") && firstColor.length === 7 ? firstColor : "#33a6ff";
          hex.value = `gradient (${grad.stops.length} stops)`;
          hex.title = "Pick a color to replace this gradient with a solid color";
          picker.oninput = () => {
            rec[key] = picker.value;
            hex.value = picker.value;
            renderCurrent();
          };
          hex.onchange = () => {
            if (hex.value.startsWith("#") || hex.value.startsWith("rgb")) {
              rec[key] = hex.value;
              renderCurrent();
            }
          };
        } else {
          const cur = typeof currentVal === "string" ? currentVal : "#33a6ff";
          picker.value = cur.startsWith("#") && cur.length === 7 ? cur : "#33a6ff";
          hex.value = cur;
          picker.oninput = () => {
            hex.value = picker.value;
            rec[key] = picker.value;
            renderCurrent();
          };
          hex.onchange = () => {
            rec[key] = hex.value;
            renderCurrent();
          };
        }

        wrap.append(picker, hex);
        row.append(lbl, wrap);
        drawerBody.appendChild(row);
      };
      if (hasFill) addColorField("fill", "Fill");
      if (hasStroke) addColorField("stroke", "Stroke");
    }

    // Per-object 3D View Mode override (Inherit global / Solid / Wireframe / Vertex / Normals)
    const objViewRow = document.createElement("div");
    objViewRow.className = "mc-row";
    const objViewLbl = document.createElement("span");
    objViewLbl.className = "mc-label";
    objViewLbl.textContent = "View Mode";
    const objViewSel = document.createElement("select");
    objViewSel.className = "mc-select";
    objViewSel.title = "Per-object 3D view override (set shape.viewMode in code)";
    (
      [
        ["", "Inherit"],
        ["solid", "Solid"],
        ["solid-wire", "Solid + Wire"],
        ["wireframe", "Wireframe"],
        ["vertex", "Vertex"],
        ["normals", "Normals"],
      ] as const
    ).forEach(([val, lbl]) => {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = lbl;
      if ((s.viewMode ?? "") === val) opt.selected = true;
      objViewSel.appendChild(opt);
    });
    objViewSel.onchange = () => {
      s.viewMode = (objViewSel.value || null) as
        "solid" | "solid-wire" | "wireframe" | "vertex" | "normals" | null;
      renderCurrent();
    };
    objViewRow.append(objViewLbl, objViewSel);
    drawerBody.appendChild(objViewRow);

    const centerRow = document.createElement("div");
    centerRow.className = "mc-dual-actions";
    const centerBtn = document.createElement("button");
    centerBtn.className = "mc-btn";
    centerBtn.style.justifyContent = "center";
    centerBtn.title = "Bring this shape back to center (0, 0, 0)";
    centerBtn.textContent = "Center (0,0)";
    centerBtn.onclick = () => {
      s.position.set(0, 0, 0);
      for (const fn of valueUpdaters) fn();
      renderCurrent();
    };
    const resetTfBtn = document.createElement("button");
    resetTfBtn.className = "mc-btn";
    resetTfBtn.style.justifyContent = "center";
    resetTfBtn.title = "Reset position, rotation, and scale";
    resetTfBtn.textContent = "Reset Transform";
    resetTfBtn.onclick = () => {
      s.position.set(0, 0, 0);
      s.rotation.set(0, 0, 0);
      s.scale.set(1, 1, 1);
      for (const fn of valueUpdaters) fn();
      renderCurrent();
    };
    centerRow.append(centerBtn, resetTfBtn);

    const rmBtn = document.createElement("button");
    rmBtn.className = "mc-btn";
    rmBtn.style.width = "100%";
    rmBtn.style.justifyContent = "center";
    rmBtn.style.color = "#f87171";
    rmBtn.style.marginTop = "4px";
    rmBtn.title = `Remove "${s.name || s.constructor.name}" from scene`;
    rmBtn.textContent = "Remove Shape";
    rmBtn.onclick = () => {
      if (s.parent) s.parent.remove(s);
      else scene.remove(s);
      console.log(`[studio] Removed ${s.constructor.name} "${s.name || "unnamed"}"`);
      selectedShape = null;
      renderCurrent();
      renderDrawer();
    };
    // Per-shape Effects (applied ONLY to this shape, not the entire scene)
    drawerBody.appendChild(makeGroupTitle("Shape Effects (fx)"));
    const makeShapeFxSlider = (
      label: string,
      get: () => number,
      set: (v: number) => void,
      min: number,
      max: number,
    ) =>
      makeSliderRow({
        label,
        get,
        set,
        min,
        max,
        step: 0.01,
        readoutWidth: 38,
        onChange: renderCurrent,
        registerUpdater: (fn) => valueUpdaters.push(fn),
      });
    const blendRow = document.createElement("div");
    blendRow.className = "mc-row";
    const blendLbl = document.createElement("span");
    blendLbl.className = "mc-label";
    blendLbl.textContent = "Blend";
    const blendSel = document.createElement("select");
    blendSel.className = "mc-select";
    for (const mode of ["normal", "add", "multiply", "screen", "subtract"] as const) {
      const opt = document.createElement("option");
      opt.value = mode;
      opt.textContent = mode;
      if (mode === s.blendMode) opt.selected = true;
      blendSel.appendChild(opt);
    }
    blendSel.onchange = () => {
      s.blendMode = blendSel.value as Shape["blendMode"];
      renderCurrent();
    };
    blendRow.append(blendLbl, blendSel);

    drawerBody.append(
      blendRow,
      makeShapeFxSlider(
        "Bloom",
        () => s.fx.bloom(),
        (v) => s.fx.bloom(v),
        0,
        2,
      ),
      makeShapeFxSlider(
        "Blur",
        () => s.fx.blur(),
        (v) => s.fx.blur(v),
        0,
        1,
      ),
      makeShapeFxSlider(
        "Glitch",
        () => s.fx.glitch(),
        (v) => s.fx.glitch(v),
        0,
        1,
      ),
      makeShapeFxSlider(
        "Chromatic",
        () => s.fx.chromatic(),
        (v) => s.fx.chromatic(v),
        0,
        1,
      ),
      makeShapeFxSlider(
        "Grain",
        () => s.fx.grain(),
        (v) => s.fx.grain(v),
        0,
        1,
      ),
      makeShapeFxSlider(
        "Contrast",
        () => s.fx.contrast(),
        (v) => s.fx.contrast(v),
        0,
        2,
      ),
      makeShapeFxSlider(
        "Grayscale",
        () => s.fx.grayscale(),
        (v) => s.fx.grayscale(v),
        0,
        1,
      ),
      makeShapeFxSlider(
        "Sepia",
        () => s.fx.sepia(),
        (v) => s.fx.sepia(v),
        0,
        1,
      ),
      makeShapeFxSlider(
        "Invert",
        () => s.fx.invert(),
        (v) => s.fx.invert(v),
        0,
        1,
      ),
      makeShapeFxSlider(
        "Hue Deg",
        () => s.fx.hue(),
        (v) => s.fx.hue(v),
        -180,
        180,
      ),
    );
    const resetShapeFxBtn = document.createElement("button");
    resetShapeFxBtn.className = "mc-btn";
    resetShapeFxBtn.style.width = "100%";
    resetShapeFxBtn.style.justifyContent = "center";
    resetShapeFxBtn.textContent = "Reset Shape Effects";
    resetShapeFxBtn.onclick = () => {
      s.fx.reset();
      renderCurrent();
      renderDrawer();
    };
    drawerBody.appendChild(resetShapeFxBtn);

    drawerBody.append(centerRow, rmBtn);
  }

  function loadScene(idx: number, rebuildUI = false): void {
    const prevSelectedName = selectedShape?.name;
    // Release outgoing WebGPU ParticleSystem GPU buffers before replacing the scene
    const disposeParticles = (nodes: Shape[]) => {
      for (const n of nodes) {
        if (n instanceof ParticleSystem) n.dispose();
        if (n.children.length > 0) disposeParticles(n.children);
      }
    };
    disposeParticles(scene.shapes);

    activeSceneIdx = idx;
    const target = scenes[idx];
    target.tracker.reset();
    setActiveTimeEventTracker(target.tracker);

    scene = new Scene();
    scene.width = ctx.width;
    scene.height = ctx.height;
    camera = new Camera({ projection, fov });
    camera.fitViewportHeight(ctx.height);
    renderer.effects.reset();

    const view = createSceneView(scene, camera, renderer.effects);
    activeThread = new Thread(target.definition.run(view));
    activeThread.step(0);

    // Keep the previously selected shape selected across loops/seeks; otherwise stay unselected
    selectedShape = prevSelectedName
      ? (scene.shapes.find((s) => s.name === prevSelectedName) ?? null)
      : null;
    stageSceneBadge.textContent = target.name;
    // Repaint once media elements finish decoding while Studio is paused on frame 0
    for (const rootShape of scene.shapes) {
      if (rootShape instanceof Video && !rootShape.loaded) {
        void rootShape.whenLoaded().then(() => {
          if (!playing) renderCurrent();
        });
      }
    }
    syncBezierHandles();
    if (rebuildUI && drawerOpen) renderDrawer();
  }

  function seek(timeSeconds: number, exporting = false): void {
    const prevTime = currentTime;
    const prevSceneIdx = activeSceneIdx;
    const clamped = Math.max(0, Math.min(totalDuration, timeSeconds));
    currentTime = clamped;
    const idx = findSceneIndex(clamped);
    const localTime = Math.max(0, clamped - scenes[idx].startTime);
    const tracker = scenes[idx].tracker;
    setActiveTimeEventTracker(tracker);
    const dt = 1 / Math.max(1, exporting ? renderFps : fps);

    // Fast O(N) forward stepping during sequential export (avoids O(N^2) replay from t=0
    // and prevents recreating GPU pipelines/buffers on every exported frame)
    const canStepForward =
      exporting && idx === prevSceneIdx && activeThread !== null && clamped >= prevTime;

    if (canStepForward) {
      const delta = clamped - prevTime;
      const exactSteps = delta / dt;
      const nearest = Math.round(exactSteps);
      if (nearest >= 1 && Math.abs(delta - nearest * dt) < 1e-4) {
        // Exact frame boundary — zero sub-step floating-point jitter
        for (let i = 0; i < nearest; i++) {
          activeThread?.step(dt);
          tracker.advance(dt);
        }
      } else {
        const steps = Math.floor(exactSteps);
        for (let i = 0; i < steps; i++) {
          activeThread?.step(dt);
          tracker.advance(dt);
        }
        const remainder = delta - steps * dt;
        if (remainder > 1e-6) {
          activeThread?.step(remainder);
          tracker.advance(remainder);
        }
      }
    } else {
      loadScene(idx, false);
      const steps = Math.floor(localTime / dt);
      for (let i = 0; i < steps; i++) {
        activeThread?.step(dt);
        tracker.advance(dt);
      }
      const remainder = localTime - steps * dt;
      if (remainder > 1e-6) {
        activeThread?.step(remainder);
        tracker.advance(remainder);
      }
    }

    if (!exporting) {
      for (const fn of valueUpdaters) fn();
      updateTimelineUI();
      drawAudioWaveform();
      if (playing) audioTrack?.play(clamped);
      else audioTrack?.stop();
    }
    renderCurrent();
  }

  function advanceBy(dt: number, renderFrame = true): void {
    let nextTime = currentTime + dt;
    const minBound = rangeStart !== null && rangeEnd !== null ? rangeStart : 0;
    const maxBound = rangeStart !== null && rangeEnd !== null ? rangeEnd : totalDuration;

    if (nextTime >= maxBound) {
      if (loop) {
        nextTime = minBound;
        seek(nextTime);
        return;
      }
      nextTime = maxBound;
      playing = false;
      audioTrack?.stop();
      syncSceneVideos(nextTime, false);
    }

    const nextIdx = findSceneIndex(nextTime);
    if (nextIdx !== activeSceneIdx) {
      seek(nextTime);
      return;
    }

    currentTime = nextTime;
    const tracker = scenes[activeSceneIdx].tracker;
    setActiveTimeEventTracker(tracker);
    activeThread?.step(dt);
    tracker.advance(dt);
    for (const fn of valueUpdaters) fn();
    if (renderFrame) {
      updateTimelineUI();
      syncSceneVideos(currentTime, playing);
      renderCurrent();
    }
  }

  function tick(nowMs: number): void {
    rafId = requestAnimationFrame(tick);
    if (!playing) {
      lastFrameMs = nowMs;
      accumulator = 0;
      return;
    }
    if (lastFrameMs === 0) lastFrameMs = nowMs;
    const rawDt = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;
    if (rawDt > 0.0005) {
      const instFps = 1 / rawDt;
      measuredFps = measuredFps === 0 ? instFps : measuredFps * 0.85 + instFps * 0.15;
    }

    const stepDt = 1 / Math.max(1, fps);
    accumulator += rawDt * speed;
    if (accumulator >= stepDt) {
      const steps = Math.min(4, Math.floor(accumulator / stepDt));
      accumulator -= steps * stepDt;
      for (let i = 0; i < steps; i++) {
        advanceBy(stepDt, i === steps - 1);
      }
    }
  }

  // --- Controls Wiring ---
  const exportPNG = () => {
    renderCurrent();
    let url: string;
    if (studioGpuCanvas && studioGpuHadContent) {
      const comp = document.createElement("canvas");
      comp.width = canvasEl.width;
      comp.height = canvasEl.height;
      const c2d = comp.getContext("2d");
      if (c2d) {
        c2d.drawImage(canvasEl, 0, 0, comp.width, comp.height);
        c2d.drawImage(studioGpuCanvas, 0, 0, comp.width, comp.height);
        url = comp.toDataURL("image/png");
      } else {
        url = canvasEl.toDataURL("image/png");
      }
      comp.width = 0;
      comp.height = 0;
    } else {
      url = canvasEl.toDataURL("image/png");
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = `${scenes[activeSceneIdx]?.name ?? "beast-canvas"}-${Math.round(currentTime * fps)}f.png`;
    a.click();
  };
  railExportBtn.onclick = exportPNG;

  playBtn.onclick = () => {
    playing = !playing;
    accumulator = 0;
    if (playing && currentTime >= totalDuration) seek(0);
    if (playing) {
      audioTrack?.play(currentTime);
      syncSceneVideos(currentTime, true);
    } else {
      audioTrack?.stop();
      syncSceneVideos(currentTime, false);
    }
    updateTimelineUI();
    if (!playing) {
      // Defer full-quality paused re-render so button icon & audio respond instantaneously
      requestAnimationFrame(() => {
        if (!playing && !destroyed) renderCurrent();
      });
    }
  };
  startBtn.onclick = () => seek(0);
  endBtn.onclick = () => {
    playing = false;
    audioTrack?.stop();
    seek(totalDuration);
  };
  prevBtn.onclick = () => {
    playing = false;
    audioTrack?.stop();
    seek(currentTime - 1 / fps);
  };
  nextBtn.onclick = () => {
    playing = false;
    audioTrack?.stop();
    seek(currentTime + 1 / fps);
  };
  loopBtn.onclick = () => {
    loop = !loop;
    loopBtn.classList.toggle("mc-active", loop);
  };
  speedSelect.onchange = () => {
    speed = Number(speedSelect.value) || 1;
  };
  fpsSelect.onchange = () => {
    fps = Number(fpsSelect.value) || 60;
    if (activeTab === "video" && drawerOpen) drawerSub.textContent = `${fps} fps`;
    renderRulerTicks();
    drawAudioWaveform();
    updateTimelineUI();
  };

  // Motion Canvas-style timeline mouse interactions:
  // - Left-drag: smooth frame-snapped scrub
  // - Shift + Left-drag: loop range selection
  // - Middle-drag: horizontal pan
  // - Wheel: zoom around pointer (Shift+Wheel pans horizontally)
  // - Double-click: reset zoom & clear loop range
  let dragMode: "none" | "scrub" | "range" | "pan" = "none";
  let rangeAnchor = 0;
  let panStartX = 0;
  let panStartScroll = 0;

  const pointerToTime = (clientX: number): number => {
    const rect = trackLanes.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const raw = pct * totalDuration;
    return Math.round(raw * fps) / fps;
  };

  timelineScroll.onpointerdown = (e) => {
    if (e.button === 1) {
      e.preventDefault();
      dragMode = "pan";
      panStartX = e.clientX;
      panStartScroll = timelineScroll.scrollLeft;
      timelineScroll.classList.add("mc-panning");
      timelineScroll.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;

    timelineScroll.setPointerCapture(e.pointerId);
    if (e.shiftKey) {
      dragMode = "range";
      rangeAnchor = pointerToTime(e.clientX);
      rangeStart = rangeAnchor;
      rangeEnd = rangeAnchor;
      updateRangeBand();
    } else {
      dragMode = "scrub";
      seek(pointerToTime(e.clientX));
    }
  };

  timelineScroll.onpointermove = (e) => {
    if (dragMode === "pan") {
      timelineScroll.scrollLeft = panStartScroll - (e.clientX - panStartX);
    } else if (dragMode === "range") {
      const t = pointerToTime(e.clientX);
      rangeStart = Math.min(rangeAnchor, t);
      rangeEnd = Math.max(rangeAnchor, t);
      updateRangeBand();
    } else if (dragMode === "scrub") {
      seek(pointerToTime(e.clientX));
    }
  };

  timelineScroll.onpointerup = () => {
    if (dragMode === "pan") timelineScroll.classList.remove("mc-panning");
    if (dragMode === "range") {
      if (rangeStart !== null && rangeEnd !== null && rangeEnd - rangeStart < 1 / fps) {
        rangeStart = null;
        rangeEnd = null;
        updateRangeBand();
      }
      persistMeta();
    }
    dragMode = "none";
  };

  timelineScroll.addEventListener(
    "wheel",
    (e) => {
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        timelineScroll.scrollLeft += e.deltaX || e.deltaY;
        return;
      }
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      applyTimelineScale(timelineScale * factor, e.clientX);
    },
    { passive: false },
  );

  timelineScroll.ondblclick = () => {
    rangeStart = null;
    rangeEnd = null;
    updateRangeBand();
    applyTimelineScale(1);
    timelineScroll.scrollLeft = 0;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
    const lower = e.key.toLowerCase();
    if (editMode && (lower === "x" || lower === "y" || lower === "z")) {
      if (heldAxis !== lower) {
        heldAxis = lower;
        editModeBadge.textContent = `EDIT · ${lower.toUpperCase()}`;
        editModeBadge.style.borderColor =
          lower === "x" ? "#f87171" : lower === "y" ? "#4ade80" : "#60a5fa";
        editModeBadge.style.color = editModeBadge.style.borderColor;
        updateMouseBadge();
        syncBezierHandles();
      }
      return;
    }
    if (e.code === "Escape") {
      if (editMode) {
        e.preventDefault();
        setEditMode(false);
      }
    } else if (e.key.toLowerCase() === "e") {
      e.preventDefault();
      setEditMode(!editMode);
    } else if (e.code === "Space") {
      e.preventDefault();
      if (editMode) setEditMode(false);
      playBtn.click();
    } else if (e.code === "ArrowLeft") {
      e.preventDefault();
      playing = false;
      seek(currentTime - (e.shiftKey ? 1 : 1 / fps));
    } else if (e.code === "ArrowRight") {
      e.preventDefault();
      playing = false;
      seek(currentTime + (e.shiftKey ? 1 : 1 / fps));
    } else if (e.key.toLowerCase() === "r" || e.code === "Home") {
      e.preventDefault();
      seek(0);
    } else if (e.code === "End") {
      e.preventDefault();
      playing = false;
      seek(totalDuration);
    } else if (e.key.toLowerCase() === "b" || e.key.toLowerCase() === "i") {
      // Set animation range start (In) at current playhead
      e.preventDefault();
      rangeStart = currentTime;
      if (rangeEnd === null || rangeEnd <= rangeStart) rangeEnd = totalDuration;
      updateRangeBand();
      persistMeta();
    } else if (e.key.toLowerCase() === "n" || e.key.toLowerCase() === "o") {
      // Set animation range end (Out) at current playhead
      e.preventDefault();
      rangeEnd = currentTime;
      if (rangeStart === null || rangeStart >= rangeEnd) rangeStart = 0;
      updateRangeBand();
      persistMeta();
    } else if (e.key.toLowerCase() === "x") {
      // Clear animation range back to full timeline
      e.preventDefault();
      rangeStart = null;
      rangeEnd = null;
      updateRangeBand();
      persistMeta();
    } else if (e.key.toLowerCase() === "f") {
      e.preventDefault();
      const targetX = (currentTime / totalDuration) * trackLanes.offsetWidth;
      timelineScroll.scrollLeft = Math.max(0, targetX - timelineScroll.clientWidth / 2);
    } else if (e.key === "Delete" || e.key === "Backspace") {
      if (selectedShape) {
        e.preventDefault();
        const victim = selectedShape;
        if (victim.parent) victim.parent.remove(victim);
        else scene.remove(victim);
        console.log(`[studio] Deleted ${victim.constructor.name} "${victim.name || "unnamed"}"`);
        selectedShape = null;
        renderCurrent();
        syncBezierHandles();
        renderDrawer();
      }
    } else if (e.key === "?") {
      e.preventDefault();
      railButtons.shortcuts.click();
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    const lower = e.key.toLowerCase();
    if (heldAxis && lower === heldAxis) {
      heldAxis = null;
      editModeBadge.textContent = "EDIT · Esc to exit";
      editModeBadge.style.borderColor = "";
      editModeBadge.style.color = "";
      updateMouseBadge();
      syncBezierHandles();
    }
  };
  const onBlur = () => {
    if (heldAxis) {
      heldAxis = null;
      editModeBadge.textContent = "EDIT · Esc to exit";
      editModeBadge.style.borderColor = "";
      editModeBadge.style.color = "";
      updateMouseBadge();
      syncBezierHandles();
    }
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!isRenderingVideo) return;
    e.preventDefault();
    e.returnValue = "";
  };
  window.addEventListener("beforeunload", onBeforeUnload);

  renderRulerTicks();
  refreshSceneClipsAndEvents();
  seek(0);
  if (drawerOpen) renderDrawer();
  rafId = requestAnimationFrame(tick);

  // Sync `.meta` from disk (when Vite dev plugin is active)
  loadMetaFromDisk(title).then((diskMeta) => {
    if (!diskMeta || isRenderingVideo) return;
    if (diskMeta.shared?.background) {
      bgColorHex = diskMeta.shared.background;
      canvasArea.style.backgroundColor = bgColorHex;
    }
    if (diskMeta.shared?.size) {
      ctx.resize(diskMeta.shared.size[0], diskMeta.shared.size[1], previewScale);
      resBadge.textContent = `${ctx.width} × ${ctx.height}`;
    }
    if (diskMeta.shared?.range) {
      rangeStart = diskMeta.shared.range[0];
      rangeEnd = diskMeta.shared.range[1];
      updateRangeBand();
    }
    if (diskMeta.preview) {
      fps = diskMeta.preview.fps ?? fps;
      previewScale = diskMeta.preview.scale ?? previewScale;
      fpsSelect.value = String(fps);
    }
    if (diskMeta.rendering) {
      renderFps = diskMeta.rendering.fps ?? renderFps;
      renderScale = diskMeta.rendering.scale ?? renderScale;
      exportCodec = diskMeta.rendering.codec ?? exportCodec;
      exportBitrateMbps = diskMeta.rendering.bitrateMbps ?? exportBitrateMbps;
    }
    if (diskMeta.hud) {
      hudVisible = diskMeta.hud.visible ?? hudVisible;
      hudGrid = diskMeta.hud.grid ?? hudGrid;
      hudSafe = diskMeta.hud.safeArea ?? hudSafe;
      hudNulls = diskMeta.hud.nulls ?? hudNulls;
      hudObjects = diskMeta.hud.objects ?? hudObjects;
      hudAxes = diskMeta.hud.axes ?? hudAxes;
      syncHudOverlay();
    }
    if (diskMeta.webgl) {
      msaaSamples = diskMeta.webgl.msaaSamples ?? msaaSamples;
      depthTest = diskMeta.webgl.depthTest ?? depthTest;
      alphaBlend = diskMeta.webgl.alphaBlend ?? alphaBlend;
      cullFace = diskMeta.webgl.cullFace ?? cullFace;
      renderer.msaaSamples = msaaSamples;
      renderer.depthTest = depthTest;
      renderer.alphaBlend = alphaBlend;
      renderer.cullFace = cullFace;
    }
    if (diskMeta.timeline) {
      if (diskMeta.timeline.zoom !== undefined) {
        timelineScale = Math.max(0.25, Math.min(12, diskMeta.timeline.zoom));
        trackLanes.style.width = `${timelineScale * 100}%`;
        zoomBadge.textContent = `${timelineScale.toFixed(1)}x`;
      }
      if (typeof diskMeta.timeline.height === "number") {
        timelineHeight = Math.max(110, Math.min(480, diskMeta.timeline.height));
        root.style.setProperty("--mc-timeline-h", `${timelineHeight}px`);
      }
    }
    if (diskMeta.audio) {
      for (const entry of audioEntries) {
        const saved = diskMeta.audio[entry.label];
        if (!saved) continue;
        if (typeof saved.volume === "number") {
          entry.track.setVolume(saved.volume);
          entry.volSlider.value = String(Math.round(saved.volume * 100));
          entry.volSlider.title = `Volume: ${entry.volSlider.value}%`;
        }
        if (typeof saved.muted === "boolean") {
          entry.track.setMuted(saved.muted);
          entry.muteBtn.style.color = saved.muted ? "#f87171" : "#94a3b8";
          entry.muteBtn.style.borderColor = saved.muted ? "#f87171" : "#383838";
        }
        if (typeof saved.offsetSeconds === "number") {
          entry.track.offsetSeconds = saved.offsetSeconds;
        }
        drawEntryWaveform(entry);
      }
    }
    if (diskMeta.scenes) {
      for (const sc of scenes) {
        const evs = diskMeta.scenes[sc.name]?.timeEvents;
        if (evs) {
          for (const [k, v] of Object.entries(evs)) sc.tracker.setOffset(k, v);
        }
      }
    }
    recomputeTimeline();
    renderRulerTicks();
    drawAudioWaveform();
    refreshSceneClipsAndEvents();
    if (drawerOpen) renderDrawer();
    seek(Math.min(currentTime, totalDuration));
  });

  let destroyed = false;
  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    playing = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    for (const entry of audioEntries) {
      entry.track.dispose();
      entry.canvas.width = 0;
      entry.canvas.height = 0;
    }
    audioEntries.length = 0;
    audioTrack?.stop();
    clearVideoCache();
    scene.shapes.length = 0;
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    window.removeEventListener("blur", onBlur);
    window.removeEventListener("beforeunload", onBeforeUnload);
    studioGpuCtx?.dispose();
    studioGpuCtx = null;
    if (studioGpuCanvas) {
      studioGpuCanvas.width = 0;
      studioGpuCanvas.height = 0;
      studioGpuCanvas.remove();
      studioGpuCanvas = null;
    }
    interactionCanvas.dispose();
    renderer.dispose();
    ctx.dispose();
    root.remove();
  };

  closeStudioBtn.onclick = async () => {
    closeStudioBtn.disabled = true;
    let serverStopped: boolean;
    try {
      const res = await fetch("/__beast_shutdown", { method: "POST", keepalive: true });
      serverStopped = res.ok;
    } catch {
      serverStopped = false;
    }
    cleanup();
    const screen = document.createElement("div");
    screen.className = "mc-closed-screen";
    const card = document.createElement("div");
    card.className = "mc-closed-card";
    card.innerHTML = `
      <div style="font-size:15px;font-weight:700;margin-bottom:8px;">Beast Canvas Closed</div>
      <div style="font-size:12px;color:rgba(255,255,255,0.6);line-height:1.6;">
        GPU context lost &amp; VRAM released.<br/>
        Audio stopped &amp; memory cleared.<br/>
        ${serverStopped ? "Dev server stopped." : "Dev server not reachable (already stopped or static build)."}
      </div>
      <div style="font-size:11px;color:rgba(255,255,255,0.38);margin-top:14px;">You can safely close this tab.</div>
    `;
    screen.appendChild(card);
    host.appendChild(screen);
  };

  return {
    play() {
      if (destroyed) return;
      playing = true;
      audioTrack?.play(currentTime);
      updateTimelineUI();
    },
    pause() {
      playing = false;
      audioTrack?.stop();
      updateTimelineUI();
    },
    restart() {
      if (destroyed) return;
      seek(0);
    },
    seek,
    replaceScene(nameOrIndex: number | string, definition: SceneDefinition) {
      if (destroyed) return;
      const idx =
        typeof nameOrIndex === "number"
          ? nameOrIndex
          : scenes.findIndex((s) => s.name === nameOrIndex);
      if (idx < 0 || idx >= scenes.length) return;
      scenes[idx].definition = definition;
      recomputeTimeline();
      renderRulerTicks();
      drawAudioWaveform();
      refreshSceneClipsAndEvents();
      if (rangeEnd !== null && rangeEnd > totalDuration) rangeEnd = totalDuration;
      if (rangeStart !== null && rangeStart > totalDuration) rangeStart = null;
      const clampedTime = Math.min(currentTime, totalDuration);
      if (idx === activeSceneIdx) {
        loadScene(idx, true);
        seek(clampedTime);
      } else {
        updateTimelineUI();
        if (drawerOpen) renderDrawer();
      }
    },
    destroy: cleanup,
  };
}
