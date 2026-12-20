# Bezier Curve (`BezierCurve`)

Renders a smooth anti-aliased 2D cubic Bezier ribbon between `p0`, `p1`, `p2`, and `p3`:

```ts
import { BezierCurve } from "beast-canvas";

const curve = new BezierCurve({
  name: "energy-arc",
  p0: [-220, -60],
  p1: [-80, 180],
  p2: [80, -180],
  p3: [220, 60],
  stroke: "#33a6ff",
  lineWidth: 6,
  segments: 80,
});
scene.add(curve);
```

## Editing in Studio

1. Enter **Edit Mode** (`E` key or **Edit** button) — pauses playback.
2. Select the `BezierCurve` on the canvas or in the Scene Graph.
3. Drag **`p0` / `p3`** (cyan endpoints) and **`p1` / `p2`** (red/green control handles).
4. Open **Object Generator** → **Copy Shape** to paste the exact coordinates back into your scene file.
