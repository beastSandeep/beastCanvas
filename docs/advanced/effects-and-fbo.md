# Effects & FBO Pipeline

Beast Canvas includes a WebGL2 offscreen `Framebuffer` (FBO) pipeline supporting hardware **MSAA anti-aliasing** and multi-pass **post-processing effects**.

## Scene Effects (`scene.effects.*`)

Every effect is a callable signal defaulting to `Easing.easeInOutCubic`:

```ts
yield* scene.effects.bloom(0.8, 0.5).to(0.2, 0.5);
yield* scene.effects.blur(0.5, 0.4).to(0, 0.4);
yield* scene.effects.glitch(0.7, 0.3).to(0, 0.3);
yield  scene.effects.grain(0.2, 1.0);
scene.effects.vignette(0.45);
scene.effects.chromatic(0.25);
scene.effects.saturation(1.2);
scene.effects.brightness(1.05);
```

## Per-Shape Effects (`shape.fx.*`)

Apply effects to **any single shape** without affecting the rest of the scene:

```ts
yield* cube.fx.bloom(1.0, 0.5);
yield* card.fx.blur(0.6, 0.4).to(0, 0.4);
yield* title.fx.glitch(0.5, 0.3);
```

## Smart Draft vs Full Quality

- **Blur:** true 2-pass separable Gaussian blur (H → V) using hardware `gl.LINEAR` textures (2-iteration split at wide radii so tap spacing never exceeds ~1.25px).
- **Bloom:** bright-pass extract → quarter-resolution (`0.25×`) 2-iteration separable Gaussian blur (sub-pixel tap spacing — zero checkerboard artifacts).
- **Playback speed:** during live preview playback (`playing === true`), heavy multi-tap `bloom` and `blur` are skipped; the full separable pipeline runs immediately on **pause**, **scrub**, and **export**.

## MSAA Anti-Aliasing

Configure in **Video Settings → WebGL2 / FBO** (`Off`, `2x`, `4x`, `8x`, clamped to `gl.MAX_SAMPLES`) or pass `msaaSamples: 4` to `createStudio(...)`.

Internally, MSAA resolves to a single-sample `gl.LINEAR` texture FBO before presenting to screen so it never triggers `GL_INVALID_OPERATION` even when the browser canvas has `antialias: true`.
