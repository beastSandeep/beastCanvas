# Hierarchy & Layout

## `Group`

A transform & opacity container with no geometry of its own:

```ts
const rig = new Group({ name: "orbital-rig", x: 0, y: 20 });
rig.add(coreCube, satelliteA, satelliteB);
scene.add(rig);

yield* rig.rotation.y(180, 1.5);
```

## `Layout`

An auto-layout flex container (`"row"` or `"column"`) that centers its children with animatable spacing:

```ts
const row = new Layout({ direction: "row", gap: 18 });
row.add(card1, card2, card3);
scene.add(row);

yield* row.insert(extraCard, 1, 0.5);
yield* row.gapTo(42, 0.5);
yield* row.removeAnimated(extraCard, 0.45);
```
