# 2D & 3D Shapes

All shapes are self-contained WebGL2 classes with inline GLSL 300 es shaders (no shared shader files).

## Common `NodeOptions` & `ShapeOptions`

`name`, `x`, `y`, `z` (`SignalProp<number>`), `rotationX`, `rotationY`, `rotationZ`, `rotation`, `scale`, `pivot`, `fill` (`SignalProp<FillInput>`), `stroke` (`SignalProp<SolidColorInput>`), `lineWidth`, `opacity` (`SignalProp<number>`), `visible` (`SignalProp<boolean>`), `renderOrder`, `blendMode`, `mask`, `invertMask`, `shaders`, `viewMode`, `material`.

Every shape also provides tween shorthands:
- `yield* shape.moveTo(x, y, z?, 0.6)`
- `yield* shape.rotateTo(angle | [rx, ry, rz], 0.6)`
- `yield* shape.scaleTo(2, 0.6)` (uniformly animates `x`, `y`, and `z`)
- `yield* shape.fillTo("#38bdf8", 0.6)`
- `yield* shape.strokeTo("#f472b6", 0.6)`
- `yield* shape.opacityTo(0, 0.5)`

## Built-in Shapes

| Shape | Options | Notes |
| --- | --- | --- |
| `Rect` | `width`, `height`, `radius` (`SignalProp<number>`) | Rounded/sharp SDF rect with gradients & crisp AA stroke |
| `Circle` | `radius` (`SignalProp<number>`) | SDF circle with gradients & crisp AA stroke |
| `Triangle` | `width`, `height` | SDF isosceles triangle |
| `Line` | `from`, `to`, `points[]`, `start`, `end` (`SignalProp<number>`), `lineDash`, `startArrow`, `endArrow`, `arrowSize`, `startOffset`, `endOffset` | Supports `endTo()` & `startTo()` draw animations |
| `Img` / `Svg` / `Video` | `src` / `svg`, `width`, `height`, `radius`, `fit`, `tint`, `time` | See [Images, SVG & Video](./media.md) |
| `Cube`, `Sphere`, `Torus`, `Cylinder`, `Cone` | geometry + `material` + `viewMode` | Real multi-light Blinn-Phong 3D meshes with outward CCW winding |
| `Mesh3D`, `GLTFModel`, `InstancedMesh` | `.OBJ`/`.STL`/`.GLB`/`.GLTF` + instancing | Standard 3D model loaders & GPU instancing |
| `GridFloor` | `size`, `cellSize`, `majorEvery` | Anti-moiré 3D perspective floor grid |
