# Positioning & Anchors

Every `Shape` and `Camera` extends `Transform` directly — **there is no `.transform` property**.

```ts
card.position.set(120, -40, 0);
card.rotation.set(0, 30, 15);
card.scale.set(1.2, 1.2, 1);
card.pivot.set(-60, 0, 0); // rotate/scale around left edge
```

## Cardinal Anchor Helpers

All shapes expose live anchor methods that account for position and scale:

- `shape.center()` → `{ x, y }`
- `shape.top()` → `{ x, y }`
- `shape.bottom()` → `{ x, y }`
- `shape.left()` → `{ x, y }`
- `shape.right()` → `{ x, y }`

```ts
const label = new Txt({
  text: "Below circle",
  y: () => circle.bottom().y - 24,
});
```
