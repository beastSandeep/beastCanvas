import {
  all,
  Code,
  Color,
  countTo,
  createSignal,
  Easing,
  Layout,
  Line,
  makeScene,
  popIn,
  pulse,
  Rect,
  sequence,
  Txt,
  typewriter,
  waitFor,
  waitUntil,
} from "beast-canvas";

export default makeScene("algorithm-studio", function* (scene) {
  scene.background("#0c0f18");

  const swaps = createSignal(0);

  // Header typography
  const title = new Txt({
    name: "title",
    text: "",
    y: 420,
    fontSize: 54,
    fontWeight: 700,
    fill: "#e2e8f0",
  });

  const subtitle = new Txt({
    name: "subtitle",
    text: () => `Swaps: ${Math.round(swaps())}`,
    y: 355,
    fontSize: 28,
    fontWeight: 600,
    fill: "#38bdf8",
  });

  const divider = new Line({
    name: "divider",
    from: [-780, 310],
    to: [780, 310],
    start: 0.5,
    end: 0.5,
    stroke: "#1e293b",
    lineWidth: 3,
  });

  // Left: Syntax-highlighted Code block + animated line highlighter
  const codeBlock = new Code({
    name: "bubble-code",
    x: -390,
    y: -10,
    fontSize: 26,
    lineHeight: 1.55,
    padding: 30,
    code: [
      "function bubbleSort(arr) {",
      "  for (let i = 0; i < arr.length; i++) {",
      "    for (let j = 0; j < arr.length - 1; j++) {",
      "      if (arr[j] > arr[j + 1]) {",
      "        [arr[j], arr[j + 1]] = [arr[j + 1], arr[j]];",
      "      }",
      "    }",
      "  }",
      "  return arr;",
      "}",
    ].join("\n"),
  });

  const codeCard = new Rect({
    name: "code-card",
    x: -390,
    y: -10,
    width: 820,
    height: 490,
    radius: 22,
    fill: Color.linear({
      angle: 145,
      stops: [
        { offset: 0, color: "#131929" },
        { offset: 1, color: "#0f172a" },
      ],
    }),
    stroke: "#24324d",
    lineWidth: 2,
    renderOrder: -2,
  });

  const highlightBox = new Rect({
    name: "line-highlight",
    x: -390,
    y: 160,
    width: 740,
    height: 44,
    radius: 10,
    fill: "rgba(56, 189, 248, 0.16)",
    stroke: "#38bdf8",
    lineWidth: 2,
    opacity: 0,
    renderOrder: -1,
  });

  // Right: Live array bar visualizer driven by Layout
  const values = [42, 18, 56, 26, 48, 12, 36];
  const barRow = new Layout({
    name: "bars",
    direction: "row",
    gap: 18,
    x: 420,
    y: -20,
  });

  const bars: Rect[] = [];
  const labels: Txt[] = [];

  for (let i = 0; i < values.length; i++) {
    const val = values[i];
    const color = Color.lerp("#f43f5e", "#38bdf8", (val - 12) / 44);
    const bar = new Rect({
      name: `bar_${i}`,
      width: 68,
      height: val * 6.5,
      radius: 12,
      fill: color,
      stroke: "rgba(255,255,255,0.22)",
      lineWidth: 2,
    });
    const lbl = new Txt({
      name: `val_${i}`,
      text: String(val),
      fontSize: 22,
      fontWeight: 700,
      fill: "#f8fafc",
    });
    bar.add(lbl);
    barRow.add(bar);
    bars.push(bar);
    labels.push(lbl);
  }

  const statusText = new Txt({
    name: "status",
    text: "Initializing...",
    x: 420,
    y: -260,
    fontSize: 26,
    fontWeight: 600,
    fill: "#94a3b8",
  });

  scene.add(codeCard, highlightBox, codeBlock, title, subtitle, divider, barRow, statusText);

  function* moveHighlight(lineIndex: number, dur = 0.22) {
    const bbox = codeBlock.getLineBBox(lineIndex);
    const tx = codeBlock.position.x() + bbox.x + bbox.width * 0.5;
    const ty = codeBlock.position.y() + bbox.y + bbox.height * 0.5;
    yield all(
      highlightBox.position.x(tx, dur, Easing.easeOutCubic),
      highlightBox.position.y(ty, dur, Easing.easeOutCubic),
    );
    highlightBox.width = Math.max(120, bbox.width + 26);
    highlightBox.height = bbox.height + 6;
    yield* highlightBox.opacityTo(1, dur * 0.6);
  }

  // Intro choreography
  yield typewriter(title, "Bubble Sort Visualizer", 0.9);
  yield divider.startTo(0, 0.7);
  yield divider.endTo(1, 0.7);
  yield* sequence(0.05, ...bars.map((b) => popIn(b, 0.35)));
  yield* moveHighlight(0, 0.28);

  // Run the actual full bubble sort so the array finishes 100% sorted!
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    let swappedInPass = false;
    for (let j = 0; j < values.length - 1 - i; j++) {
      const a = j;
      const b = j + 1;
      if (values[a] > values[b]) {
        swappedInPass = true;
        count++;
        swaps(count);
        const barA = bars[a];
        const barB = bars[b];
        statusText.text = `Swapping ${values[a]} ↔ ${values[b]}`;
        yield all(
          barA.fillTo("#fbbf24", 0.08),
          barB.fillTo("#fbbf24", 0.08),
          moveHighlight(4, 0.08),
        );
        yield* waitFor(0.06);

        // Swap values, heights & labels smoothly
        const tmp = values[a];
        values[a] = values[b];
        values[b] = tmp;

        barA.height = values[a] * 6.5;
        barB.height = values[b] * 6.5;
        labels[a].text = String(values[a]);
        labels[b].text = String(values[b]);

        const colA = Color.lerp("#f43f5e", "#38bdf8", (values[a] - 12) / 44);
        const colB = Color.lerp("#f43f5e", "#38bdf8", (values[b] - 12) / 44);
        yield* all(barA.fillTo(colA, 0.1), barB.fillTo(colB, 0.1));
      }
    }
    if (!swappedInPass) break;
  }

  yield* waitUntil("sort-complete");
  statusText.text = "Sorted!";
  yield countTo(statusText, count, 100, 0.6, (v) => `Sorted: ${v.toFixed(0)}%`);
  yield* moveHighlight(8, 0.28);
  yield* sequence(0.05, ...bars.map((b) => pulse(b, 1.09, 0.35)));
  yield* all(scene.effects.bloom(0.65, 0.4).to(0.28, 0.5), waitFor(0.9));
});
