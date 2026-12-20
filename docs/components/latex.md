# LaTeX (`Latex`)

Powered by **MathJax** (`mathjax-full`), rendering TeX **synchronously** into pure SVG vector paths rasterized directly onto a high-DPI Canvas2D texture via `Path2D` — zero webfonts, zero `foreignObject`, zero async flicker, and frame-exact export.

Supports full TeX/LaTeX (`AllPackages`): stacked fractions, square roots, matrices, aligned equations, exact centered summation/integral limits, `\color`, `\mathbb`, `\mathcal`, `\vec`, `\hat`, `\text`, and more.

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `tex` | `SignalProp<string>` | `"E = mc^2"` | LaTeX string or reactive getter |
| `fontSize` | `number` | `48` | Base size in pixels (`1em = 1000` MathJax SVG units) |
| `fill` | `SignalProp<SolidColorInput>` | `"#cdd6f4"` | Default math color (`\color{...}` overrides inline) |
| `padding` | `number` | `16` | Margin around rendered equation |
| `display` | `boolean` | `true` | TeX display mode (`true`) or inline mode (`false`) |

```ts
import { Latex } from "beast-canvas";

const eq = new Latex({
  name: "quadratic",
  tex: "x = \\frac{-b \\pm \\sqrt{b^{2} - 4ac}}{2a}",
  fontSize: 48,
  fill: "#89dceb",
});
scene.add(eq);

yield* eq.edit("1 + 2 + \\cdots + n = \\frac{n(n+1)}{2}", 0.8);
yield* eq.replace("n", "100", 0.6);
```

> **Vite note:** `beastCanvasMetaPlugin()` automatically defines `PACKAGE_VERSION` so `mathjax-full` never calls `eval('require')` in browser builds. `Latex.ts` also sets a `globalThis.PACKAGE_VERSION` fallback for non-Vite setups.
