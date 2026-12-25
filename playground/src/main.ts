import { createStudio } from "beast-canvas";
import referenceRecreation from "./scenes/19-reference-recreation";

// Scene-only HMR is injected automatically by beastCanvasMetaPlugin() in vite.config.ts
createStudio({
  canvas: "#beast-canvas",
  scenes: [referenceRecreation],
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
