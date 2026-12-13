// main.ts
import { Rect, Vector4, Scene, WebGLRenderer } from "beast-canvas";

const scene = new Scene();

const rect = new Rect({
  width: 150,
  height: 500,
  color: [89, 235, 52, 255],
});

scene.add(rect);

const rect2 = new Rect({
  width: -400,
  height: -500,
  x: -300,
  y: -100,
  color: new Vector4(150, 100, 0, 255),
});

scene.add(rect2);

const canvas = document.getElementById("beast-canvas") as HTMLCanvasElement;
const renderer = new WebGLRenderer(canvas);
renderer.draw(scene);

let ang = 0;
function tick() {
  ang += 0.02;
  scene.remove(rect);
  scene.remove(rect2);

  rect.x = Math.cos(ang) * 400;
  rect.y = Math.sin(ang) * 400;

  rect2.x = Math.cos(ang) * 440;
  rect2.y = Math.sin(ang) * 480;
  rect2.width = Math.sin(ang) * 500;
  rect2.height = Math.sin(ang) * 500;

  scene.add(rect2);
  scene.add(rect);

  renderer.draw(scene);
  requestAnimationFrame(tick);
}

tick();
