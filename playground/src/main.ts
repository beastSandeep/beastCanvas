import { createStudio } from "beast-canvas";
// import lighting3dStudio from "./scenes/06-3d-lighting-studio";
import proceduralMograph from "./scenes/12-procedural-mograph";
import cubeWaves3D from "./scenes/13-3d-cube-waves";
import mographUniverse from "./scenes/14-mograph-universe";
import morphMetaballs from "./scenes/15-morph-metaballs-constraints";
import webgpuParticles from "./scenes/16-webgpu-particles";
// import blackHole from "./scenes/08-black-hole";
// import mediaShowcase from "./scenes/09-media-showcase";
// import songUrl from "./asset/blinding lights.mp3?url";

createStudio({
  canvas: "#beast-canvas",
  scenes: [webgpuParticles, morphMetaballs, mographUniverse, cubeWaves3D, proceduralMograph],
  // audio: [songUrl],
  audioVolume: 0.75,
  width: 1920,
  height: 1080,
  previewScale: 0.5,
  dpr: 2,
  fps: 60,
  debug: true,
  showDebugOverlay: true,
  background: "#0b1120",
  title: "BC Studio",
});
