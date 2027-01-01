import { RadialGradient, all, Circle, Easing, Line, makeScene, Txt } from "beast-canvas";

export default makeScene("polar-showcase", function* (view) {
  // Reference rings for the polar grid
  for (const radius of [120, 220, 320]) {
    view.add(
      new Circle({
        radius,
        fill: "transparent",
        stroke: "#1e293b",
        strokeWidth: 2,
      }),
    );
  }

  // Primary orbiting node using built-in node.polar.*
  const orb = new Circle({
    radius: 22,
    fill: new RadialGradient({
      stops: [
        { color: "#38bdf8", offset: 0 },
        { color: "#b3e1f7", offset: 1 },
      ],
    }),
    polar: { r: 220, tX: 0, tY: 0 },
    z: 10,
  });

  // Radius arm from origin to orb
  const arm = new Line({
    from: [0, 0],
    to: () => {
      const [x, y] = orb.polar.toCartesian();
      return [x, y];
    },
    stroke: "#38bdf8",
    strokeWidth: 3,
    opacity: 0.75,
  });

  // Live readout text
  const readout = new Txt({
    text: () => {
      const p = orb.polar.toObject();
      const [x, y, z] = orb.position();
      return `r=${p.r.toFixed(0)}  tX=${p.tX.toFixed(0)}°  tY=${p.tY.toFixed(0)}°   |   (${x.toFixed(0)}, ${y.toFixed(0)}, ${z.toFixed(0)})`;
    },
    y: -400,
    fontSize: 28,
    fill: "#e2e8f0",
  });

  view.add(arm, orb, readout);

  yield* view.camera.fov(90, 1).to(45, 1);
  // Beat 1: Pure 2D anticlockwise orbit
  yield* orb.polar.tX(360, 2.2, Easing.easeInOutCubic);

  // Beat 2: Simultaneous spiral + 3D YZ-plane tilt
  yield* all(
    orb.polar.tX(720, 2.6, Easing.linear),
    orb.polar.r(120, 1.3, Easing.easeInOutSine).to(320, 1.3, Easing.easeInOutSine),
    orb.polar.tY(50, 1.3, Easing.easeInOutSine).to(-50, 1.3, Easing.easeInOutSine),
  );

  // Beat 3: Return smoothly via Cartesian position
  yield* orb.polar.tY(0, 0.8, Easing.easeInOutCubic);
  yield* orb.position([220, 0, 0], 0.9, Easing.easeInOutCubic);
});
