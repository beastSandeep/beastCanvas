import { createStudio } from "beast-canvas";
// import referenceRecreation from "./scenes/19-reference-recreation";
// import colorShowcase from "./scenes/20-color-showcase";
// import pathShow from "./scenes/22-path-showcase";
import motionBlurShowcase from "./scenes/23-motion-blur-showcase";
// import circumcircle from "./scenes/21-circumcircle";

// Scene-only HMR is injected automatically by beastCanvasMetaPlugin() in vite.config.ts
createStudio({
  canvas: "#beast-canvas",
  scenes: [motionBlurShowcase],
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
