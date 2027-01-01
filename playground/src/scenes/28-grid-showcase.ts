import {
  all,
  Circle,
  CircleField,
  createSignal,
  Easing,
  Grid,
  makeScene,
  Rect,
} from "beast-canvas";

export default makeScene("grid-showcase", function* (view) {
  // Subtle perspective camera so Z-lift, tilt, and field falloff feel sculpted and deep
  view.camera.fov(48);
  view.camera.position.set(0, -230, 1200);
  view.camera.lookAt(0, 0, 0);

  // Palette (0..1 sRGB tuples for zero-allocation per-frame color ramping)
  const baseRGB: [number, number, number] = [0.08, 0.13, 0.24]; // deep midnight slate
  const cyanRGB: [number, number, number] = [0.22, 0.74, 0.97]; // electric cyan
  const magRGB: [number, number, number] = [0.85, 0.27, 0.94];  // ultraviolet magenta
  const goldRGB: [number, number, number] = [0.98, 0.75, 0.14]; // warm amber highlight

  // Invisible polar-driven field probe — showcases node.polar.* driving a real CircleField
  const probe = new Circle({
    radius: 16,
    fill: "#38bdf8",
    opacity: 0,
    polar: { r: 0, tX: 0, tY: 0 },
  });
  const orbitField = new CircleField({
    target: probe,
    radius: 340,
    falloff: "smooth",
  });

  // Signals controlling each choreography beat
  const fillProgress = createSignal(0);      // 0 -> 1 grid fill intro
  const ringRadius = createSignal(0);        // expanding radial shockwave
  const ringMix = createSignal(0);
  const fieldMix = createSignal(0);          // CircleField influence
  const sweepPos = createSignal(-1250);      // diagonal light curtain
  const sweepMix = createSignal(0);
  const spiralPhase = createSignal(0);       // 3-arm vortex phase
  const spiralMix = createSignal(0);
  const outroProgress = createSignal(0);     // 0 -> 1 radial drain outro

  const grid = new Grid({
    rows: 11,
    columns: 19,
    gap: 88,
    filter: (cell) => Math.hypot(cell.position.x * 0.8, cell.position.y * 1.12) < 690,
    createItem: () =>
      new Rect({
        width: 58,
        height: 58,
        radius: 14,
        fill: "#15213d",
        stroke: "#38bdf8",
        strokeWidth: 1.5,
      }),
  });

  const maxDist = 860;

  grid.addEffect({
    // Sample orbitField manually inside apply() so ALL tiles always run
    // intro fill, shockwave, diagonal sweep, spiral vortex, and outro drain.
    apply: (item, _w, ctx) => {
      const x = item.position.x;
      const y = item.position.y;
      const dist = Math.hypot(x, y);
      const normDist = Math.min(1, dist / maxDist);
      const angle = Math.atan2(y, x);
      const fieldW = fieldMix() > 0.001 ? orbitField.sample(item.position, ctx) : 0;

      // 0) Intro fill: tiles pop up in staggered concentric rings from center
      const fillLocal = Math.max(0, Math.min(1, (fillProgress() * 1.45 - normDist * 0.72) / 0.35));
      const fillEase = 1 - Math.pow(1 - fillLocal, 3);
      const fillPopFlash = Math.sin(fillLocal * Math.PI);

      // 1) Expanding radial shockwave
      const ringWave = Math.exp(-Math.pow((dist - ringRadius()) / 150, 2)) * ringMix();

      // 2) Live CircleField wave driven by polar-orbiting probe
      const fieldWave = fieldW * fieldMix();

      // 3) Diagonal sweeping scan curtain
      const diag = x * 0.78 + y * 0.62;
      const sweepWave = Math.exp(-Math.pow((diag - sweepPos()) / 200, 2)) * sweepMix();

      // 4) 3-arm spiral vortex
      const spiralRaw = Math.sin(dist * 0.011 - angle * 3 + spiralPhase()) * 0.5 + 0.5;
      const spiralWave = Math.pow(spiralRaw, 2.2) * spiralMix();

      // 5) Outro drain: tiles ignite gold then retract cleanly back to nothing
      const drainLocal = Math.max(0, Math.min(1, (outroProgress() * 1.5 - (1 - normDist) * 0.75) / 0.35));
      const drainRemain = 1 - drainLocal * drainLocal;
      const drainFlash = Math.sin(drainLocal * Math.PI) * (outroProgress() > 0.001 ? 1 : 0);

      // Combined energy & visibility envelope
      const envelope = fillEase * drainRemain;
      const energy = Math.min(
        1.25,
        fillPopFlash * 0.65 + ringWave + fieldWave * 1.05 + sweepWave + spiralWave + drainFlash * 0.9,
      );
      const e = Math.min(1, energy);
      const hot = Math.max(0, Math.min(1, (e - 0.55) / 0.45));

      // 3D motion (Z-lift, breathing scale, layered twist rotation)
      item.position.z =
        (1 - fillEase) * -170 +
        drainLocal * -140 +
        energy * 160;
      const s = (0.62 + e * 0.68) * envelope;
      item.scale.x = s;
      item.scale.y = s;
      item.rotation.z =
        (1 - fillEase) * -35 +
        ringWave * 55 +
        fieldWave * 65 +
        sweepWave * 75 +
        spiralWave * 95 +
        drainLocal * 45;
      item.opacity = (0.28 + e * 0.72) * envelope;

      // Color ramp: deep slate -> cyan -> magenta -> warm gold crest
      let r: number;
      let g: number;
      let b: number;
      if (e < 0.5) {
        const t = e * 2;
        r = baseRGB[0] + (cyanRGB[0] - baseRGB[0]) * t;
        g = baseRGB[1] + (cyanRGB[1] - baseRGB[1]) * t;
        b = baseRGB[2] + (cyanRGB[2] - baseRGB[2]) * t;
      } else {
        const t = (e - 0.5) * 2;
        r = cyanRGB[0] + (magRGB[0] - cyanRGB[0]) * t;
        g = cyanRGB[1] + (magRGB[1] - cyanRGB[1]) * t;
        b = cyanRGB[2] + (magRGB[2] - cyanRGB[2]) * t;
      }
      if (hot > 0 || drainFlash > 0.05) {
        const goldAmt = Math.min(1, hot * 0.68 + drainFlash * 0.55);
        r += (goldRGB[0] - r) * goldAmt;
        g += (goldRGB[1] - g) * goldAmt;
        b += (goldRGB[2] - b) * goldAmt;
      }

      item.color[0] = r;
      item.color[1] = g;
      item.color[2] = b;
      item.color[3] = item.opacity;
    },
  });

  view.add(grid, probe);

  // Beat 1: Grid Filling Intro — tiles pop up in concentric rings from center
  yield* all(
    fillProgress(1, 2.8, Easing.easeInOutCubic),
    view.camera.fov(52, 2.8, Easing.easeInOutCubic),
    view.camera.position.y(-200, 2.8, Easing.easeInOutSine),
    grid.rotation.z(4, 2.8, Easing.easeInOutSine),
  );

  // Beat 2: Expanding Radial Shockwave
  yield* all(
    ringMix(1, 0.25, Easing.easeOutCubic),
    ringRadius(940, 2.6, Easing.easeInOutCubic),
    view.camera.position.x(140, 2.6, Easing.easeInOutSine),
    grid.rotation.z(-4, 2.6, Easing.easeInOutSine),
  );

  // Beat 3: Polar-Orbiting CircleField Sweep (2 orbits with radius breathing)
  yield* all(
    ringMix(0, 0.5, Easing.easeOutCubic),
    fieldMix(1, 0.5, Easing.easeOutCubic),
    probe.polar.r(440, 0.9, Easing.easeOutCubic).to(220, 1.3, Easing.easeInOutSine).to(460, 1.4, Easing.easeInOutSine),
    probe.polar.tX(420, 3.6, Easing.easeInOutSine),
    view.camera.position.x(-150, 3.6, Easing.easeInOutSine),
    view.camera.position.y(-280, 3.6, Easing.easeInOutSine),
    grid.rotation.z(6, 3.6, Easing.easeInOutSine),
  );

  // Beat 4: Diagonal Light Curtain Sweep
  yield* all(
    fieldMix(0, 0.5, Easing.easeOutCubic),
    sweepMix(1, 0.35, Easing.easeOutCubic),
    sweepPos(1250, 2.8, Easing.easeInOutCubic),
    view.camera.position.x(160, 2.8, Easing.easeInOutSine),
    view.camera.position.y(-240, 2.8, Easing.easeInOutSine),
    grid.rotation.z(-6, 2.8, Easing.easeInOutSine),
  );

  // Beat 5: Hypnotic 3-Arm Spiral Vortex + gentle camera push-in
  yield* all(
    sweepMix(0, 0.5, Easing.easeOutCubic),
    spiralMix(1, 0.6, Easing.easeInOutCubic),
    spiralPhase(Math.PI * 5, 3.4, Easing.linear),
    view.camera.fov(44, 1.7, Easing.easeInOutSine).to(50, 1.7, Easing.easeInOutSine),
    view.camera.position.x(0, 3.4, Easing.easeInOutSine),
    view.camera.position.y(-220, 3.4, Easing.easeInOutSine),
    grid.rotation.z(8, 1.7, Easing.easeInOutSine).to(0, 1.7, Easing.easeInOutSine),
  );

  // Beat 6: Golden Outro Drain — tiles flash gold and collapse cleanly back to start
  yield* all(
    spiralMix(0, 0.9, Easing.easeInOutCubic),
    outroProgress(1, 2.8, Easing.easeInOutCubic),
    view.camera.fov(48, 2.8, Easing.easeInOutCubic),
    view.camera.position.y(-230, 2.8, Easing.easeInOutSine),
  );
});
