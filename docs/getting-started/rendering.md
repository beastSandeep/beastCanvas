# Rendering & Export

Beast Canvas Studio separates **Preview** settings from **Rendering** settings inside **Video Settings**.

## Preview vs Rendering

- **Preview:** fast interactive playback (`previewScale`: `0.25x`–`2x`, `fps`: `24`/`30`/`60`/`120`). Skips heavy multi-pass Gaussian blur/bloom during live playback, rendering them at full quality when paused or scrubbing.
- **Rendering:** independent `Render Size` (`width × height`), `Frame rate`, `Codec` (`VP9`/`VP8`/`AV1`), and `Mbps` (default `16 Mbps`, variable bitrate, `latencyMode: "quality"`).

## Timeline Range

Playback looping and export both respect the active timeline range:

- **`Shift + Drag`** across the timeline to draw a range
- **`B` / `I`** to set Range Start (In) at the playhead
- **`N` / `O`** to set Range End (Out) at the playhead
- **`X`** to clear the range back to full length

## Export Modes (Native File System API)

Both buttons prompt for an output directory via `window.showDirectoryPicker()`:

- **Video (WebM):** hardware-accelerated WebCodecs `VideoEncoder` + built-in WebM muxer.
- **Frames (PNG):** numbered 1-indexed image sequence saved as **`frame0001.png`**, **`frame0002.png`**, ...
