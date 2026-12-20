# Flow & Threads

Animations run inside cooperative generator threads (`Thread`).

## Sequential vs Parallel

- **`yield*`** waits for the animation to finish before advancing.
- **`yield`** (no star) forks a parallel child `Thread` and immediately continues.

```ts
yield cube.rotation.y(180, 1.5);     // runs in parallel
yield circle.position.y(120, 1.0);   // runs in parallel
yield* rect.position.x(200, 1.0);    // blocks until rect finishes
```

## Flow Utilities

| Helper | Behavior |
| --- | --- |
| `waitFor(seconds)` | Pauses the current thread for `seconds` |
| `waitUntil("event")` | Registers a draggable marker on the Studio timeline |
| `all(...tasks)` | Runs tasks in parallel, waits for **all** to finish |
| `any(...tasks)` | Runs tasks in parallel, finishes when the **first** completes |
| `chain(...tasks)` | Runs tasks sequentially one after another |
| `sequence(delay, ...tasks)` | Starts tasks staggered by `delay` seconds |
| `loop(count, () => task)` | Repeats a generator factory (`Infinity` for endless) |

## Explicit Thread Handles (`spawn`, `join`, `cancel`)

```ts
import { cancel, join, spawn } from "beast-canvas";

const task = spawn(function* () {
  yield* cube.rotation.y(360, 2.0);
});

yield* rect.position.x(200, 0.8);
yield* join(task);   // wait for spawned thread
// or: cancel(task); // stop it immediately
```

## Plug-and-Play Presets

- **Any `Shape`:** `fadeIn`, `fadeOut`, `popIn`, `popOut`, `pulse`, `slideIn`, `slideOut`, `bounce`, `shake`, `spin`
- **`Txt`:** `typewriter(txt, text, dur)`, `countTo(txt, from, to, dur, format?, ease?)`
- **Manim-style:** `write(txt, text?, dur?)`, `unwrite(txt, dur?)`, `drawBorderThenFill(shape, dur?, strokeColor?)`, `indicate(shape, color?, scale?, dur?)`, `waveGlyphs(glyphs, height?, dur?)`
