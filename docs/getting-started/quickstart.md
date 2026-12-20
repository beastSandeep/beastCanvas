# Quickstart

Beast Canvas scenes are plain TypeScript generator functions created with `makeScene(name, function* (scene) { ... })`.

## 1. Create a Scene

```ts
// playground/src/scenes/hello.ts
import { Circle, makeScene, popIn, Txt, waitFor } from "beast-canvas";

export default makeScene("hello", function* (scene) {
  scene.background("#141418");

  const orb = new Circle({
    name: "orb",
    radius: 90,
    fill: "#33a6ff",
  });

  const label = new Txt({
    name: "label",
    text: "Hello, Beast Canvas!",
    y: () => orb.bottom().y - 40,
    fontSize: 40,
    fill: "#f8fafc",
  });

  scene.add(orb, label);

  yield* popIn(orb, 0.55);
  yield* orb.position.x(180, 0.9).to(-180, 0.9).to(0, 0.7);
  yield* waitFor(0.5);
});
```

## 2. Mount the Studio

Import your scenes normally in `playground/src/main.ts` — the array order is your playback order:

```ts
import { createStudio } from "beast-canvas";
import hello from "./scenes/hello";

createStudio({
  canvas: "#beast-canvas",
  scenes: [hello],
  width: 1920,
  height: 1080,
  previewScale: 0.5, // smooth 960x540 live preview
  dpr: 2,
  fps: 60,
  debug: true,
  showDebugOverlay: true,
  background: "#0b1120", // outer Studio stage backdrop (not the canvas clear color)
  title: "Beast Canvas Studio",
});
```

## 3. Run Locally

```bash
npm run dev
```

Press **`Space`** to play/pause, **`E`** to toggle Edit Mode gizmos, **`?`** to open the Shortcuts panel.
