import { createStudio } from "beast-canvas";
// import lighting3dStudio from "./scenes/06-3d-lighting-studio";
import projectilePhysics from "./scenes/07-projectile-physics";
import uTube from "./scenes/10-cylinder-to-utube";
import featuresShowcase from "./scenes/11-features-showcase";
// import blackHole from "./scenes/08-black-hole";
// import mediaShowcase from "./scenes/09-media-showcase";
// import songUrl from "./asset/blinding lights.mp3?url";

createStudio({
  canvas: "#beast-canvas",
  scenes: [featuresShowcase, uTube, projectilePhysics],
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
