import { all, Easing, Group, makeScene, Rect, ThreadGenerator } from "beast-canvas";

const BG = "#0b1120";
const YELLOW = "#FFC66D";
const RED = "#FF6470";
const GREEN = "#99C47A";
const BLUE = "#68ABDF";

/** Runs a generator loop `count` times sequentially. */
function* loop(count: number, factory: (i: number) => ThreadGenerator): ThreadGenerator {
  for (let i = 0; i < count; i++) {
    yield* factory(i);
  }
}

/** Creates a hidden mask holder whose children are never drawn directly, only sampled as WebGL2 masks. */
function createMaskRect(parent: Group, name: string, width: number, height: number, y: number): Rect {
  const holder = new Group({ name: `${name}-holder`, visible: false });
  const mask = new Rect({
    name,
    width,
    height,
    y,
    radius: width / 2,
    fill: "#ffffff",
  });
  holder.add(mask);
  parent.add(holder);
  return mask;
}

export default makeScene("motion-canvas-star", function* (view) {
  view.background(BG);

  // Outer rotated Motion Canvas logo container (flipped rotation & Y for Y-up world space)
  const root = new Group({
    name: "mc-star-root",
    rotationZ: 45,
    x: 44,
    y: -44,
    scale: 0.8,
  });

  // --- Trail 1: YELLOW (center lane) ---
  const lane1 = new Group({ name: "lane-yellow", x: 0, y: 270 });
  const mask1 = createMaskRect(lane1, "mask-yellow", 40, 270, -135);
  const trail1 = new Group({ name: "trail-yellow" });
  for (let i = 0; i < 3; i++) {
    trail1.add(
      new Rect({
        name: `yellow-pill-${i}`,
        width: 40,
        height: 120,
        radius: 20,
        y: -60 - i * 150,
        fill: YELLOW,
        mask: mask1,
      }),
    );
  }
  lane1.add(trail1);

  // --- Trail 2: RED (left lane) ---
  const lane2 = new Group({ name: "lane-red", x: -70, y: 200 });
  const mask2 = createMaskRect(lane2, "mask-red", 40, 180, -90);
  const trail2 = new Group({ name: "trail-red" });
  for (let i = 0; i < 3; i++) {
    trail2.add(
      new Rect({
        name: `red-pill-${i}`,
        width: 40,
        height: 120,
        radius: 20,
        y: -60 - i * 150,
        fill: RED,
        mask: mask2,
      }),
    );
  }
  lane2.add(trail2);

  // --- Trail 3: GREEN / BLUE (right lane with color-morphing dot) ---
  const lane3 = new Group({ name: "lane-green-blue", x: 70, y: 300 });
  const mask3 = createMaskRect(lane3, "mask-green-blue", 40, 220, -170);
  const trail3 = new Group({ name: "trail-green-blue" });
  let dotRef!: Rect;
  for (let i = 0; i < 4; i++) {
    const pill = new Rect({
      name: `gb-pill-${i}`,
      width: 40,
      height: 100,
      radius: 20,
      y: 50 - i * 130,
      fill: i === 0 ? GREEN : BLUE,
      mask: mask3,
    });
    if (i === 1) dotRef = pill;
    trail3.add(pill);
  }
  lane3.add(trail3);

  // --- 5-Arm Rotating Star (wider BG cutout sleeves replace destination-out) ---
  const star = new Group({ name: "mc-star" });
  for (let i = 0; i < 5; i++) {
    const armAngle = -(360 / 5) * i;
    const cutoutArm = new Group({ name: `star-cutout-${i}`, rotationZ: armAngle });
    cutoutArm.add(
      new Rect({
        name: `star-cutout-pill-${i}`,
        width: 100,
        height: 150,
        radius: 50,
        y: 75,
        fill: BG,
      }),
    );
    star.add(cutoutArm);
  }
  for (let i = 0; i < 5; i++) {
    const armAngle = -(360 / 5) * i;
    const whiteArm = new Group({ name: `star-arm-${i}`, rotationZ: armAngle });
    whiteArm.add(
      new Rect({
        name: `star-white-pill-${i}`,
        width: 40,
        height: 120,
        radius: 20,
        y: 60,
        fill: "#ffffff",
      }),
    );
    star.add(whiteArm);
  }

  root.add(lane1, lane2, lane3, star);
  view.add(root);
  view.camera.scale([-1, 1, 1]);

  yield* all(
    star.rotation.z(-360, 4, Easing.linear),
    loop(4, function* () {
      yield* trail1.position.y(150, 1, Easing.linear);
      trail1.position.y(0);
    }),
    loop(2, function* () {
      yield* trail2.position.y(150, 2, Easing.linear);
      trail2.position.y(0);
    }),
    loop(2, function* () {
      yield* all(trail3.position.y(130, 2, Easing.linear), dotRef.fill(GREEN, 2, Easing.linear));
      dotRef.fill(BLUE);
      trail3.position.y(0);
    }),
  );
});
