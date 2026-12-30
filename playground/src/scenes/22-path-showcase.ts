import { all, Color, createRef, createSignal, Easing, Group, makeScene, Path, Rect, Txt, waitFor } from "beast-canvas";
export default makeScene("path-showcase", function* (view) {
  view.background("#0b1120");
  const trackGroup = new Group({ name: "beat-1-track" });
  const trackPath = createRef<Path>();
  const progress = createSignal(0);

  const trackTitle = new Txt({
    name: "track-title",
    text: "PATH.getPointAtPercentage()",
    y: 260,
    fontSize: 40,
    fontWeight: 900,
    fill: "#f8fafc",
  });
  const track = new Path({
    ref: trackPath,
    name: "looping-track",
    scale: 1.85,
    strokeWidth: 6,
    stroke: "lightgray",
    fill: "transparent",
    data:
      "M -180 -21 C -180 -54.1371 -153.1371 -81 -120 -81 C -86.8629 -81 -60 -54.1371 -60 -21 " +
      "C -60 12.1371 -33.1371 33 0 33 C 33.1371 33 48 3 48 -21 C 48 -45 30 -69 0 -69 " +
      "C -30 -69 -48 -45 -48 -21 C -48 3 -33.1371 33 0 33 C 39 34.5 60 12 60 -21 " +
      "C 60 -54.1371 86.8629 -81 120 -81 C 153.1371 -81 180 -54.1371 180 -21 " +
      "C 180 12.1371 153.1371 39 120 39 L -120 39 C -153.1371 39 -180 12.1371 -180 -21 Z",
  });
  const trackSub = new Txt({
    name: "track-sub",
    text: () => `progress = ${(progress() * 100).toFixed(0)}%   ·   tangent = ${trackPath().getPointAtPercentage(progress()).tangent.degrees.toFixed(1)}°`,
    y: -230,
    fontSize: 24,
    fontWeight: 700,
    fill: "#20b2aa",
  });

  const rider = new Rect({
    name: "track-rider",
    width: 34,
    height: 34,
    radius: 6,
    fill: "lightseagreen",
    stroke: "#f8fafc",
    strokeWidth: 2.5,
    position: () => trackPath().getPointAtPercentage(progress()).position.multiply(1.85),
    rotation: () => trackPath().getPointAtPercentage(progress()).tangent.degrees,
  });

  trackGroup.add(trackTitle, track, rider, trackSub);
  view.add(trackGroup);

  yield* progress(1, 2.6, Easing.easeInOutCubic).to(0, 2.6, Easing.easeInOutCubic);
  yield* trackGroup.opacity(0, 0.35, Easing.easeInOutSine);
  view.remove(trackGroup);

  const penGroup = new Group({ name: "beat-2-pen-tool", opacity: 0 });

  const penTitle = new Txt({
    name: "pen-title",
    text: "CODE-FIRST PEN TOOL PATHS",
    y: 340,
    fontSize: 44,
    fontWeight: 900,
    fill: "#f8fafc",
  });

  const roundedCard = new Path({
    name: "rounded-card",
    x: -460,
    y: 0,
    points: [[-150, -90], { at: [150, -90], radius: 52 }, { at: [150, 90], radius: 14 }, [-150, 90]],
    radius: 22,
    closed: true,
    fill: Color.linear({
      angle: 45,
      stops: [
        { offset: 0, color: "#38bdf8" },
        { offset: 1, color: "#818cf8" },
      ],
    }),
    stroke: "#f8fafc",
    strokeWidth: 3,
  });

  const bezierWave = new Path({
    name: "bezier-wave",
    y: 0,
    points: [
      { at: [-180, 0], out: [60, -140] },
      { at: [0, 0], smooth: true, tension: 0.45 },
      { at: [180, 0], in: [-60, 140] },
    ],
    stroke: "#34d399",
    strokeWidth: 7,
    fill: "transparent",
    end: 0,
  });

  // 3) All-smooth closed organic blob with radial gradient fill
  const blob = new Path({
    name: "smooth-blob",
    x: 470,
    y: 0,
    points: [
      [0, -110],
      [105, -45],
      [90, 75],
      [0, 115],
      [-95, 65],
      [-105, -45],
    ],
    closed: true,
    smooth: true,
    tension: 0.42,
    fill: Color.radial({
      center: [-0.18, 0.18],
      radius: 0.65,
      stops: [
        { offset: 0, color: "#fef08a" },
        { offset: 1, color: "#f43f5e" },
      ],
    }),
    stroke: "#f8fafc",
    strokeWidth: 3,
  });

  penGroup.add(
    penTitle,
    roundedCard,
    new Txt({ text: "per-vertex radius", x: -460, y: -165, fontSize: 22, fontWeight: 700, fill: "#94a3b8" }),
    bezierWave,
    new Txt({ text: "relative in/out + smooth", y: -165, fontSize: 22, fontWeight: 700, fill: "#94a3b8" }),
    blob,
    new Txt({ text: "closed smooth blob", x: 470, y: -165, fontSize: 22, fontWeight: 700, fill: "#94a3b8" }),
  );
  view.add(penGroup);

  yield* penGroup.opacity(1, 0.4, Easing.easeOutCubic);
  yield* all(roundedCard.write(1.2), bezierWave.end(1, 1.3, Easing.easeInOutCubic), blob.write(1.4));
  yield* bezierWave.trace(0.28, 1.8, Easing.linear);
  yield* waitFor(0.8);
});
