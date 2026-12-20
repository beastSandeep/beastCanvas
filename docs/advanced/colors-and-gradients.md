# Colors & Gradients

## Supported Color Formats

`parseColor()` accepts:
- Hex: `#rgb`, `#rrggbb`, `#rrggbbaa`
- CSS RGB/RGBA: `rgb(255, 80, 90)`, `rgba(51, 166, 255, 0.6)`
- Numeric tuples: `[r, g, b]` or `[r, g, b, a]` (normalized `0..1` or bytes `0..255`)
- `Color` class instances

## Built-in Color Transitions (`Color.lerp`)

```ts
import { Color } from "beast-canvas";

const areaColor = () => Color.lerp("#e13238", "#33a6ff", (area() - 28) / 22);
```

`Color.lerp(from, to, t)` automatically clamps `t` to `[0, 1]` and interpolates RGBA cleanly.

## Linear & Radial Gradients

```ts
const linear = Color.linear({
  angle: 45,
  stops: [
    { offset: 0, color: "#06b6d4" },
    { offset: 1, color: "#3b82f6" },
  ],
});

const radial = Color.radial({
  center: [-0.15, 0.15],
  radius: 0.65,
  stops: [
    { offset: 0, color: "#fde047" },
    { offset: 1, color: "#f43f5e" },
  ],
});
```
