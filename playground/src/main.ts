import { createStudio } from "beast-canvas";
// import referenceRecreation from "./scenes/19-reference-recreation";
// import colorShowcase from "./scenes/20-color-showcase";
// import pathShow from "./scenes/22-path-showcase";
// import motionBlurShowcase from "./scenes/23-motion-blur-showcase";
// import motionCanvasStar from "./scenes/24-motion-canvas-star";
// import layoutShowcase from "./scenes/25-layout-showcase";
// import circumcircle from "./scenes/21-circumcircle";
// import beastCanvasLogo from "./scenes/26-beast-canvas-logo";
// import polorShowCase from "./scenes/27-polar-showcase";
// import gridShowcase from "./scenes/28-grid-showcase";
// import happyNewYear2027 from "./scenes/29-happy-new-year-2027";
import mathPlottingShowcase from "./scenes/30-math-plotting-showcase";

// Scene-only HMR is injected automatically by beastCanvasMetaPlugin() in
createStudio({
  canvas: "#beast-canvas",
  scenes: [mathPlottingShowcase],
  audioVolume: 0.75,
  width: 1920,
  height: 1080,
  previewScale: 1,
  dpr: 2,
  fps: 60,
  debug: true,
  showDebugOverlay: true,
  background: "#0b1120",
  title: "BC Studio",
});
