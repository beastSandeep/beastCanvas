# Images, SVG & Video (`Img`, `Svg`, `Video`)

Beast Canvas provides first-class WebGL2 media shapes with SDF rounded corners (`radius`), border strokes (`stroke`, `lineWidth`), aspect-preserving auto-sizing, `fit: "contain" | "cover" | "fill"`, reactive props, and full 3D transforms.

## `Img`

Renders image URLs, data URIs, `HTMLImageElement`, `HTMLCanvasElement`, or `ImageBitmap`:

```ts
import { Img } from "beast-canvas";

const photo = new Img({
  name: "cover",
  src: "/cover.png",
  width: 480,
  height: 300,
  radius: 18,
  fit: "cover",
  stroke: "#38bdf8",
  lineWidth: 2,
});
scene.add(photo);
await photo.whenLoaded();
```

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `src` | `SignalProp<ImageSource>` | `null` | URL, data URI, image, canvas, or `ImageBitmap` |
| `width` / `height` | `SignalProp<number>` | auto | Preserves natural aspect ratio if only one is set |
| `radius` | `SignalProp<number>` | `0` | SDF rounded corner clipping radius |
| `fit` | `"contain" \| "cover" \| "fill"` | `"contain"` | Scaling mode inside `[width, height]` |
| `smoothing` | `boolean` | `true` | Linear or crisp nearest-neighbor pixel art |
| `crossOrigin` | `string \| null` | `"anonymous"` | CORS setting for external URLs |

## `Svg`

Rasterizes inline `<svg>...</svg>` markup, SVG URLs, or data URIs at high DPI (up to `4096px`) with optional `tint` (`currentColor` replacement + shader tinting):

```ts
import { Svg } from "beast-canvas";

const icon = new Svg({
  name: "logo-icon",
  svg: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2L2 22h20L12 2z"/></svg>',
  width: 110,
  tint: "#f472b6",
});
scene.add(icon);
```

## `Video`

Streams HTML5 `<video>` frames directly into a WebGL2 texture with optional reactive `time` scrubbing:

```ts
import { createSignal, Video } from "beast-canvas";

const t = createSignal(0);
const clip = new Video({
  name: "demo-clip",
  src: "/demo.mp4",
  width: 640,
  radius: 16,
  startAt: 10,       // start playback at 0:10 inside the video file
  offsetSeconds: 0,  // appear at timeline 0.0s
  volume: 0.7,
  muted: false,
  loop: true,
});
scene.add(clip);
```

Methods: `play()`, `pause()`, `seek(seconds)`, `seekFrame(timelineSeconds)` (async, used automatically by Studio during export for frame-exact decoding), `setVolume(v)`, `setMuted(muted)`, `whenLoaded()`.
Options: `src`, `width`, `height`, `radius`, `fit`, `playing`, `loop`, `muted`, `volume`, `playbackRate`, `startAt`, `offsetSeconds`, `time`, `crossOrigin`.

Decoded `<video>` elements are cached by URL across seeks and scene reloads so large MP4 files stay responsive.
