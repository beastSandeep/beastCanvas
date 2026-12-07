// main.ts
import { Rect, Scene, Vector4, WebGLRenderer } from "beast-canvas";

const scene = new Scene();

const rect = new Rect({
  width: 150,
  height: 500,
  color: new Vector4(189, 235, 52, 255),
});

scene.add(rect);

scene.add(
  new Rect({
    width: -400,
    height: -500,
    x: -300,
    y: -100,
    color: new Vector4(109, 205, 152, 255),
  }),
);

const canvas = document.getElementById("beast-canvas") as HTMLCanvasElement;
const renderer = new WebGLRenderer(canvas);

let ang = 0;
function tick() {
  ang += 0.04;
  scene.remove(rect);
  rect.x = Math.sin(ang) * 800;
  scene.add(rect);
  renderer.render(scene);
  requestAnimationFrame(tick);
}

tick();
