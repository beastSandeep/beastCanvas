# Custom Components & Shapes

## Composite Components

Extend `Group`, `Circle`, or `Rect`, add child shapes with `this.add(...)`, and attach signals with `createSignal(...)`:

```ts
import { Circle, CircleOptions, createSignal } from "beast-canvas";

export class CommitDot extends Circle {
  readonly pulseSignal = createSignal(0);

  constructor(options: CircleOptions = {}) {
    super({ radius: 18, ...options });
    const ring = new Circle({
      radius: () => this.radius * (1 + this.pulseSignal() * 1.4),
      fill: "rgba(0,0,0,0)",
      stroke: () => this.fill as string,
      lineWidth: 3,
    });
    this.add(ring);
  }
}
```

## Custom WebGL2 Shader Shapes

Extend `Shape` and implement `draw(ctx, model, viewProj, worldOpacity)` with inline GLSL 300 es shaders (keep one shape class + its shaders in a single file).
