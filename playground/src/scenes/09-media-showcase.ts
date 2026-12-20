import {
  all,
  createSignal,
  Easing,
  Img,
  Line,
  makeScene,
  Rect,
  Txt,
  Video,
  waitFor,
  write,
} from "beast-canvas";

import photoUrl from "../asset/IMG_20260721_142029.jpg?url";
import videoUrl from "../asset/First Kiss- Yo Yo Honey Singh Ft. Ipsitaa _ Bhushan Kumar _ Lil Golu, Singhsta, _Full-HD.mp4?url";

export default makeScene("media-showcase", function* (scene) {
  scene.background("#070b14");
  scene.effects.vignette(0.3);

  const duration = 12;
  const t = createSignal(0);

  // --- Subtle Header & Beast Canvas Logo ---
  const logo = new Img({
    name: "brand-logo",
    src: "/logo.jpg",
    x: -820,
    y: 445,
    width: 64,
    height: 64,
    radius: 14,
    fit: "cover",
    opacity: 0,
  });

  const title = new Txt({
    name: "title",
    text: "Media Showcase",
    x: -560,
    y: 455,
    fontSize: 48,
    fontWeight: 800,
    fill: "#f8fafc",
    stroke: "#38bdf8",
  });

  const subtitle = new Txt({
    name: "subtitle",
    text: "Img  •  Video  •  Svg  •  AudioTrack (WebGL2)",
    x: -545,
    y: 410,
    fontSize: 18,
    fontWeight: 500,
    fill: "#94a3b8",
    opacity: 0,
  });

  // --- Left Card: Photo (Img) ---
  const photo = new Img({
    name: "user-photo",
    src: photoUrl,
    x: -440,
    y: 20,
    width: 560,
    height: 620,
    radius: 26,
    fit: "cover",
    stroke: "#38bdf8",
    lineWidth: 3,
    opacity: 0,
    scale: 0.92,
  });

  const photoLabel = new Txt({
    name: "photo-label",
    text: "IMAGE  •  IMG_20260721_142029.jpg",
    x: -440,
    y: -325,
    fontSize: 16,
    fontWeight: 700,
    fill: "#7dd3fc",
    opacity: 0,
  });

  // --- Right Card: Video (HTML5 Video -> WebGL2 texture) ---
  const video = new Video({
    name: "user-video",
    src: videoUrl,
    x: 340,
    y: 55,
    width: 820,
    height: 462,
    radius: 26,
    fit: "cover",
    stroke: "#f472b6",
    lineWidth: 3,
    loop: true,
    muted: false,
    volume: 0.3,
    playing: false,
    opacity: 1,
    scale: 1,
    startAt: 10,
  });

  const videoLabel = new Txt({
    name: "video-label",
    text: "VIDEO  •  First Kiss (Full-HD MP4)",
    x: 340,
    y: -212,
    fontSize: 16,
    fontWeight: 700,
    fill: "#f9a8d4",
    opacity: 0,
  });

  // --- Now Playing Audio Bar (bottom right) ---
  const playerCard = new Rect({
    name: "audio-card",
    x: 340,
    y: -335,
    width: 820,
    height: 92,
    radius: 20,
    fill: "rgba(15, 23, 42, 0.85)",
    stroke: "rgba(56, 189, 248, 0.35)",
    lineWidth: 2,
    opacity: 0,
  });

  const songTitle = new Txt({
    name: "song-title",
    text: "♫  Blinding Lights.mp3",
    x: 110,
    y: -318,
    fontSize: 22,
    fontWeight: 700,
    fill: "#f8fafc",
    opacity: 0,
  });

  const songTime = new Txt({
    name: "song-time",
    text: () => `${t().toFixed(1)}s / ${duration.toFixed(1)}s`,
    x: 660,
    y: -318,
    fontSize: 16,
    fontWeight: 600,
    fill: "#94a3b8",
    opacity: 0,
  });

  const barBg = new Line({
    name: "audio-bar-bg",
    from: [-30, -356],
    to: [710, -356],
    stroke: "rgba(148, 163, 184, 0.28)",
    lineWidth: 6,
    opacity: 0,
  });

  const barFill = new Line({
    name: "audio-bar-fill",
    from: [-30, -356],
    to: () => [-30 + 740 * Math.min(1, t() / duration), -356],
    stroke: "#38bdf8",
    lineWidth: 6,
    opacity: 0,
    renderOrder: 2,
  });

  scene.add(
    logo,
    title,
    subtitle,
    photo,
    photoLabel,
    video,
    videoLabel,
    playerCard,
    songTitle,
    songTime,
    barBg,
    barFill,
  );

  // --- Timeline Animation ---
  yield t(duration, duration, Easing.linear);
  yield write(title, undefined, 1.1, Easing.easeInOutCubic);
  yield* all(
    logo.opacityTo(1, 0.6),
    subtitle.opacityTo(1, 0.6),
    photo.opacityTo(1, 0.7),
    photo.scaleTo(1, 0.7, Easing.easeOutBack),
    photoLabel.opacityTo(1, 0.7),
  );

  yield* all(
    video.opacityTo(1, 0.75),
    video.scaleTo(1, 0.75, Easing.easeOutBack),
    videoLabel.opacityTo(1, 0.75),
    playerCard.opacityTo(1, 0.6),
    songTitle.opacityTo(1, 0.6),
    songTime.opacityTo(1, 0.6),
    barBg.opacityTo(1, 0.6),
    barFill.opacityTo(1, 0.6),
  );

  // Gentle breathing focus during playback
  yield* waitFor(4.0);
  yield* all(
    photo.moveTo(-440, 32, 0, 2.2, Easing.easeInOutCubic),
    video.moveTo(340, 67, 0, 2.2, Easing.easeInOutCubic),
  );
  yield* all(
    photo.moveTo(-440, 20, 0, 2.2, Easing.easeInOutCubic),
    video.moveTo(340, 55, 0, 2.2, Easing.easeInOutCubic),
  );
  yield* waitFor(2.8);
});
