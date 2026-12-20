# Lights (`Light`)

Additive WebGL2 light objects (`"point"` or `"spot"`) that illuminate shapes behind them using `gl.blendFunc(gl.SRC_ALPHA, gl.ONE)`.

```ts
import { Light } from "beast-canvas";

const key = new Light({
  name: "key-light",
  kind: "spot",
  x: 0,
  y: 320,
  radius: 540,
  intensity: 1.2,
  falloff: 2.0,
  coneAngle: 34,
  color: "#ffe8a3",
  showBulb: false,
});
scene.add(key);

yield* key.intensityTo(2.0, 0.5);
yield* key.radiusTo(680, 0.6);
```

In Studio, spawn lights from **Object Generator → Light** and tweak `Kind`, `Intensity`, `Falloff`, and `Cone Deg` in **Properties**.
