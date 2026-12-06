import { Rect, Scene, WebGLRenderer } from "beast-canvas";

const scene = new Scene();

const rect = new Rect({
  width: 200 / 800,
  height: 500 / 600,
  color: [235 / 255, 79 / 255, 52 / 255, 1],
});

scene.add(rect);

const canvas = document.getElementById("beast-canvas") as HTMLCanvasElement;
const renderer = new WebGLRenderer(canvas);
renderer.render(scene);
