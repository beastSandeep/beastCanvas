# Text (`Txt`)

WebGL2 text rendered onto a cached 2× offscreen canvas texture. Supports custom webfonts, system font discovery, multi-line `\n`, outlines, reactive `text: () => ...`, and `anchorX`/`anchorY`.

```ts
import { countTo, Txt, typewriter } from "beast-canvas";

const title = new Txt({
  name: "title",
  text: "",
  fontSize: 48,
  fontWeight: 700,
  fill: "#f8fafc",
  stroke: "#0f0f0f",
  lineWidth: 2,
});

scene.add(title);
yield* typewriter(title, "Hello World", 1.0);
```

## Custom & System Fonts

```ts
// Load a webfont (.woff2 / .ttf / .otf)
await Txt.loadFont("Space Grotesk", "/fonts/SpaceGrotesk.woff2");

// Or pass `fontUrl` directly to `new Txt(...)`
const custom = new Txt({
  text: "Custom Font",
  fontFamily: "Space Grotesk",
  fontUrl: "/fonts/SpaceGrotesk.woff2",
});

// Query OS-installed fonts (Chrome/Edge)
const fonts = await Txt.listSystemFonts();
```

In Studio, selecting any `Txt` shape in **Properties** shows a **Font** dropdown and **Load System Fonts** button.

## Splitting Into Letters (`Txt.split()`)

```ts
const glyphs = title.split();
glyphs.forEach((g) => g.scale.set(0, 0, 1));
scene.add(...glyphs);
yield* sequence(0.04, ...glyphs.map((g) => popIn(g, 0.35)));
```
