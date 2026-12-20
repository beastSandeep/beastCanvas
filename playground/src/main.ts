import { Animation, Camera, GLContext, Rect, Renderer, Scene } from "beast-canvas";

const ctx = new GLContext("#beast-canvas", { dpr: 1, antialias: false });
ctx.resize(800, 600);

const scene = new Scene();
const rect = new Rect({ scale: 1.5 });
scene.add(rect);

const renderer = new Renderer(ctx);

// Camera starts looking straight down -Z; supports "perspective" | "orthographic"
const camera = new Camera({ projection: "perspective", fov: 45 });
camera.fitViewportHeight(ctx.height);
camera.lookAt(0, 0, 0);

const anim = new Animation({
  onUpdate: (_dt, elapsed) => {
    // rect.transform.position.x(Math.sin(elapsed) * 200);
    rect.transform.rotation.y(Math.sin(elapsed) * 200);
    camera.transform.position.x(Math.sin(elapsed) * 360);
    camera.transform.position.z(Math.cos(elapsed) * 360 - 900);
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  },
});

anim.play();
