import { all, Circle, Easing, Group, Layout, makeScene, Rect, Txt, waitFor } from "beast-canvas";

export default makeScene("layout-showcase", function* (view) {
  view.background("#0b1120");

  const title = new Txt({
    name: "layout-title",
    text: "CSS FLEXBOX LAYOUT",
    y: 410,
    fontSize: 52,
    fontWeight: 900,
    fill: "#f8fafc",
  });
  const subtitle = new Txt({
    name: "layout-subtitle",
    text: 'new Group({ layout: true, direction: "row", gap: 24 })',
    y: 350,
    fontSize: 22,
    fontWeight: 600,
    fill: "#38bdf8",
  });
  const badge = new Txt({
    name: "layout-badge",
    text: "BEAT 1: JUSTIFY & ALIGN",
    y: -380,
    fontSize: 20,
    fontWeight: 700,
    fill: "#94a3b8",
  });

  const frame = new Rect({
    name: "layout-frame",
    width: 960,
    height: 440,
    radius: 22,
    fill: "rgba(15, 23, 42, 0.85)",
    stroke: "#334155",
    strokeWidth: 2.5,
  });

  view.add(frame, title, subtitle, badge);

  // --- Beat 1 & 2: Group({ layout: true }) justifyContent, alignItems, direction ---
  const bars = ["#38bdf8", "#34d399", "#f59e0b", "#f472b6"].map(
    (c, i) =>
      new Rect({
        name: `flex-bar-${i}`,
        width: 110,
        height: [90, 160, 120, 200][i],
        radius: 16,
        fill: c,
        stroke: "#f8fafc",
        strokeWidth: 2.5,
      }),
  );

  const flex = new Group({
    name: "flex-group",
    layout: true,
    direction: "row",
    width: 960,
    height: 440,
    padding: 36,
    gap: 24,
    justifyContent: "center",
    alignItems: "center",
    children: bars,
  });
  view.add(flex);

  yield* waitFor(0.5);
  for (const jc of ["space-between", "space-around", "space-evenly", "start", "end", "center"] as const) {
    subtitle.text(`justifyContent: "${jc}"  ·  alignItems: "${flex.alignItems()}"`);
    yield* flex.justifyContent(jc, 0.55);
    yield* waitFor(0.25);
  }
  for (const ai of ["start", "end", "center"] as const) {
    subtitle.text(`justifyContent: "${flex.justifyContent()}"  ·  alignItems: "${ai}"`);
    yield* flex.alignItems(ai, 0.5);
    yield* waitFor(0.2);
  }

  badge.text("BEAT 2: DIRECTION (ROW-REVERSE & COLUMN)");
  subtitle.text('direction: "row-reverse"');
  yield* flex.direction("row-reverse", 0.65);
  yield* waitFor(0.35);

  subtitle.text('direction: "column"  ·  gap: 18');
  yield* flex.animateLayout(() => {
    flex.direction("column");
    flex.gap = 18;
    for (const b of bars) {
      b.width(260);
      b.height(68);
    }
  }, 0.7);
  yield* waitFor(0.55);
  yield* all(...bars.map((b) => b.opacity(0, 0.25)));
  view.remove(flex);

  // --- Beat 3: Bento Grid (Animatable grow signal, margin & nested flex reflow) ---
  badge.text("BEAT 3: ANIMATABLE GROW & NESTED FLEX");
  subtitle.text("yield* all(colB.grow(1, 0.8), colA.grow(2, 0.8))");

  const colA = new Rect({ name: "col-a", grow: 1, fill: "#242424", radius: 8 });
  const colB = new Rect({ name: "col-b", grow: 3, fill: "#242424", radius: 8 });
  const rowA = new Rect({
    name: "row-a",
    grow: 8,
    fill: "#ff6470",
    radius: 8,
    stroke: "#ffffff",
    strokeWidth: 4,
    margin: 2,
  });
  rowA.add(new Circle({ name: "row-a-dot", radius: 12, fill: "#ffffff" }));
  const rowB = new Rect({ name: "row-b", grow: 2, fill: "#242424", radius: 8 });

  const middleCol = new Group({
    name: "middle-col",
    layout: true,
    direction: "column",
    gap: 12,
    grow: 3,
    alignItems: "stretch",
    children: [rowA, rowB],
  });

  const bento = new Layout({
    name: "bento-root",
    direction: "row",
    gap: 12,
    padding: 20,
    width: 960,
    height: 440,
    alignItems: "stretch",
    opacity: 0,
    children: [colA, middleCol, colB],
  });
  view.add(bento);

  yield* bento.opacity(1, 0.3, Easing.easeOutCubic);
  yield* all(colB.grow(1, 0.8), colA.grow(2, 0.8));
  yield* rowA.grow(1, 0.8);
  yield* all(colB.grow(3, 0.8), colA.grow(1, 0.8));
  yield* rowA.grow(8, 0.8);
  yield* bento.opacity(0, 0.3, Easing.easeInCubic);
  view.remove(bento);

  // --- Beat 4: Flex Wrap, Tuple Gap & Live Insert / Remove ---
  badge.text("BEAT 4: WRAP, INSERT, REMOVE & GAPTO");
  subtitle.text('wrap: "wrap"  ·  gap: [28, 36]  ·  padding: [36, 48]');

  const tiles = ["#38bdf8", "#818cf8", "#34d399", "#f59e0b", "#f472b6", "#fb7185"].map(
    (c, i) =>
      new Rect({
        name: `wrap-tile-${i}`,
        width: 240,
        height: 110,
        radius: 18,
        fill: c,
        stroke: "#f8fafc",
        strokeWidth: 2,
        opacity: 0,
      }),
  );

  const grid = new Layout({
    name: "wrap-layout",
    direction: "row",
    width: 960,
    height: 440,
    padding: [36, 48],
    gap: [28, 36],
    wrap: "wrap",
    justifyContent: "center",
    alignContent: "center",
    children: tiles,
  });
  view.add(grid);

  yield* all(...tiles.map((t) => t.opacity(1, 0.3, Easing.easeOutCubic)));
  yield* waitFor(0.7);

  subtitle.text("Reflow: width 960 → 640 (3×2 wraps to 2×3)");
  yield* all(
    frame.width(640, 0.55, Easing.easeInOutCubic),
    grid.animateLayout(() => {
      grid.width = 640;
    }, 0.55),
  );
  yield* waitFor(0.75);

  yield* all(
    frame.width(960, 0.5, Easing.easeInOutCubic),
    grid.animateLayout(() => {
      grid.width = 960;
    }, 0.5),
  );

  const extra = new Rect({
    name: "inserted-tile",
    width: 240,
    height: 110,
    radius: 18,
    fill: "#22d3ee",
    stroke: "#f8fafc",
    strokeWidth: 3,
  });
  subtitle.text("yield* layout.insert(newTile, 1)");
  yield* grid.insert(extra, 1, 0.5, Easing.easeOutBack);
  yield* waitFor(0.45);

  subtitle.text("yield* layout.removeAnimated(tile)");
  yield* grid.removeAnimated(tiles[4], 0.45, Easing.easeInCubic);
  yield* waitFor(0.45);

  subtitle.text("yield* layout.gapTo(48, 0.6)");
  yield* grid.gapTo(48, 0.55, Easing.easeInOutCubic);
  yield* grid.gapTo(24, 0.55, Easing.easeInOutCubic);
  yield* waitFor(0.4);
});
