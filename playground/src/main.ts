import { Triangle } from "beast-canvas";
import { GridFloor } from "beast-canvas";
import { Cube } from "beast-canvas";
import { Circle } from "beast-canvas";
import { GLContext, Scene, Camera, Rect, Renderer } from "beast-canvas";
const ctx = new GLContext("#beast-canvas", { dpr: 2 });

ctx.resize(1920, 1080);

const scene = new Scene();

const rect = new Rect({ y: -200 });
const circle = new Circle({
  x: -200,
  y: 100,
  radius: 55,
  fill: "#3b82f6",
  stroke: "#bfdbfe",
  lineWidth: 3,
});
const tri = new Triangle({
  x: 180,
  y: 40,
  width: 120,
  height: 110,
  fill: "#f59e0b",
  stroke: "#fde68a",
  lineWidth: 3,
});
const cube = new Cube({
  x: 0,
  y: 110,
  size: 110,
  rotationX: 22,
  rotationY: 35,
  fill: "#10b981",
  stroke: "#ffffff",
  lineWidth: 1.5,
});

const floor = new GridFloor({
  y: -80,
  size: 3200,
  cellSize: 50,
  majorEvery: 5,
  lineWidth: 1,
  majorLineWidth: 1.75,
});

scene.add(floor);
scene.add(rect);
scene.add(circle);
scene.add(tri);
scene.add(cube);

const renderer = new Renderer(ctx);

// Camera starts looking straight down -Z; supports "perspective" | "orthographic"
const camera = new Camera({ projection: "perspective", fov: 45, y: 500 });
camera.fitViewportHeight(ctx.height);
camera.lookAt(0, 0, 0);

function tick(time: number) {
  rect.transform.position.x(Math.sin(time / 1000) * 200);

  circle.transform.rotation.y(time / 5);
  circle.transform.position.z(Math.sin(time / 1000) * 200);

  tri.transform.rotation.y(time / 10);

  cube.transform.rotation.z(time / 10);

  floor.transform.rotation.y(time / 50);

  renderer.render(scene, camera);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
