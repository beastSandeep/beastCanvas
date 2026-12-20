import { createStudio } from "beast-canvas";
// import logoIntro from "./scenes/00-beast-logo-intro";
// import algorithmStudio from "./scenes/01-algorithm-studio";
// import shaderFxLab from "./scenes/02-shader-fx-lab";
// import mathSymphony from "./scenes/03-math-symphony";
// import customShader from "./scenes/04-custom-shader";
import showcaseWow from "./scenes/05-showcase-wow";
import lighting3dStudio from "./scenes/06-3d-lighting-studio";

createStudio({
  canvas: "#beast-canvas",
  scenes: [lighting3dStudio, showcaseWow],
  width: 1920,
  height: 1080,
  previewScale: 0.5,
  dpr: 2,
  fps: 60,
  debug: true,
  showDebugOverlay: true,
  background: "#0b1120",
  title: "Beast Canvas Studio",
});
