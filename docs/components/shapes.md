# 2D & 3D Shapes

All shapes are self-contained WebGL2 classes with inline GLSL 300 es shaders (no shared shader files).

## Common `ShapeOptions`

`name`, `x`, `y`, `z` (`SignalProp<number>`), `rotationX`, `rotationY`, `rotationZ`, `rotation`, `scale`, `pivot`, `fill` (`SignalProp<FillInput>`), `stroke` (`SignalProp<SolidColorInput>`), `lineWidth`, `opacity`, `visible`, `renderOrder`.

Every shape also provides tween shorthands:
- `yield* shape.scaleTo(2, 0.6)`
- `yield* shape.fillTo("#38bdf8", 0.6)`
- `yield* shape.opacityTo(0, 0.5)`

## Built-in Shapes

| Shape | Options | Notes |
| --- | --- | --- |
| `Rect` | `width`, `height`, `radius` | Rounded/sharp SDF rect with gradients & crisp AA stroke |
| `Circle` | `radius` (`SignalProp`) | SDF circle with gradients & crisp AA stroke |
| `Triangle` | `width`, `height` | SDF isosceles triangle |
| `Line` | `from`, `to`, `points[]`, `start`, `end`, `lineDash`, `startArrow`, `endArrow`, `arrowSize`, `startOffset`, `endOffset` | Supports `endTo()` & `startTo()` draw animations |
| `Cube` | `size` (or `width`, `height`, `depth`) | Shaded 3D cube with crisp edge strokes |
| `GridFloor` | `size`, `cellSize`, `majorEvery` | Anti-moiré 3D perspective floor grid |
