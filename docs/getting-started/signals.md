# Signals

Signals are reactive, tweenable values that power animations in Beast Canvas.

## Writable & Computed Signals

```ts
import { createSignal } from "beast-canvas";

const radius = createSignal(3);
const area = createSignal(() => Math.PI * radius() * radius());

radius();                      // read -> 3
area();                        // computed -> 28.274...
radius(5);                     // set immediately
yield* radius(4, 2).to(3, 2);  // chainable tween (defaults to Easing.easeInOutCubic)
```

## Save & Restore

Every `Signal` maintains a value stack:

```ts
radius.save();
yield* radius(6, 0.6);
yield* radius.restore(0.5); // smoothly tweens back to the saved value
```

## Transform Signals (`SignalVector3`)

Every `Shape` and `Camera` has callable `.x`, `.y`, `.z` signals on `position`, `rotation`, `scale`, and `pivot`:

```ts
yield  rect.rotation.y(180, 1.2);                // parallel
yield* rect.position.x(200, 0.8).to(0, 0.8);     // sequential + chained
yield* rect.scale.x(1.5, 0.4).wait(0.2).to(1, 0.4);
```

## Reactive Shape Props (`SignalProp<T>`)

Pass a function `() => ...` directly into shape constructors so values update automatically every frame:

```ts
const circle = new Circle({
  radius: () => radius() * 52,
  fill: () => Color.lerp("#e13238", "#33a6ff", (area() - 28) / 22),
  opacity: () => (radius() > 1 ? 1 : 0),
});
```

`SignalProp<T>` is supported on `x`, `y`, `z`, `opacity`, `visible`, `fill`, `stroke`, `Rect.width`/`height`/`radius`, `Circle.radius`, `Line.from`/`to`/`start`/`end`, `Txt.text`, `Latex.tex`, and `Img`/`Svg`/`Video` props. `Renderer` calls `shape.syncReactiveProps()` **before** visibility culling so hidden shapes stay reactive and can reappear cleanly.
