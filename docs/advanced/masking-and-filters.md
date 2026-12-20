# Masking, Composite Modes & Filters

## 1. Masking (`mask` & `invertMask`)

Any shape can act as an alpha mask for another shape — rendered natively via WebGL2 FBOs:

```ts
import { Circle, Rect } from "beast-canvas";

const lens = new Circle({ radius: 110, x: -120 });

const card = new Rect({
  width: 360,
  height: 220,
  radius: 20,
  fill: "#33a6ff",
  mask: lens,         // only pixels inside `lens` are visible
  // invertMask: true // cut a circular hole out of `card` instead!
});

scene.add(card);
yield* lens.position.x(120, 1.4); // animated spotlight reveal
```

## 2. Composite Operations (`blendMode`)

Available on every shape (and live in **Properties → Blend**):

- `"normal"` — standard alpha blending
- `"add"` — bright additive glow (lights, sparks, energy)
- `"multiply"` — darkening / tinting shadows
- `"screen"` — soft lightening
- `"subtract"` — reverse-subtract cutout darkening

```ts
const glowOrb = new Circle({
  radius: 120,
  fill: "#38bdf8",
  blendMode: "add",
});
```

## 3. Color Filters (`scene.effects.*` & `shape.fx.*`)

All CSS-style filters are callable `Signal`s defaulting to `Easing.easeInOutCubic`:

```ts
yield* scene.effects.grayscale(1, 0.6).to(0, 0.6);
yield* card.fx.hue(180, 1.2);
yield* card.fx.contrast(1.4, 0.5);
yield* card.fx.sepia(0.8, 0.5);
yield* card.fx.invert(1, 0.4).to(0, 0.4);
```
