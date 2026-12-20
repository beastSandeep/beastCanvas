# LaTeX (`Latex`)

Zero-dependency offline math rendering with a built-in recursive AST & box layout engine:

- Stacked fractions: `\frac{a}{b}`
- Square roots with radical bar: `\sqrt{b^{2} - 4ac}`
- Superscripts & subscripts: `x^{2}`, `a_{i}`
- Full Greek alphabet (`\alpha`–`\Omega`), calculus (`\sum`, `\prod`, `\int`, `\partial`, `\nabla`, `\infty`), logic, set theory, arrows, relations, and math functions.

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
