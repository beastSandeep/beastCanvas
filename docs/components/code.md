# Code

Syntax-highlighted monospace code block with built-in editing animations and per-line bounding box helpers.

```ts
import { Code, Rect } from "beast-canvas";

const code = new Code({
  name: "snippet",
  fontSize: 28,
  code: "const r = 10;\nconst area = Math.PI * r * r;",
});
scene.add(code);

// Highlight line 1 dynamically
const bbox = code.getLineBBox(1);
const highlight = new Rect({
  x: code.position.x() + bbox.x + bbox.width * 0.5,
  y: code.position.y() + bbox.y + bbox.height * 0.5,
  width: bbox.width + 20,
  height: bbox.height + 6,
  radius: 8,
  fill: "rgba(56, 189, 248, 0.2)",
});
scene.add(highlight);

// Typing & editing animations
yield* code.append("\nconsole.log(area);", 0.8);
yield* code.replace("10", "40", 0.6);
```
