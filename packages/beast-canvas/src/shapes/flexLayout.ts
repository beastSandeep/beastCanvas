import type { Node } from "./Node";

export type LayoutDirection = "row" | "row-reverse" | "column" | "column-reverse";
export type JustifyContent =
  | "start"
  | "flex-start"
  | "end"
  | "flex-end"
  | "center"
  | "space-between"
  | "space-around"
  | "space-evenly";
export type AlignItems = "start" | "flex-start" | "end" | "flex-end" | "center" | "stretch";
export type AlignContent =
  | "start"
  | "flex-start"
  | "end"
  | "flex-end"
  | "center"
  | "space-between"
  | "space-around"
  | "space-evenly";
export type FlexWrap = "nowrap" | "wrap" | "wrap-reverse";
export type SpacingInput = number | readonly [number, number] | readonly [number, number, number, number];
export type GapInput = number | readonly [number, number];

export interface FlexLayoutProps {
  /** CSS flex-direction (`"row" | "row-reverse" | "column" | "column-reverse"`). Defaults to `"row"`. */
  direction?: LayoutDirection;
  /** Space between children: uniform number or `[columnGap, rowGap]`. Defaults to `20`. */
  gap?: GapInput;
  /** CSS padding: `all`, `[vertical, horizontal]`, or `[top, right, bottom, left]`. Defaults to `0`. */
  padding?: SpacingInput;
  /** Explicit container width (auto-fits children when omitted). */
  width?: number;
  /** Explicit container height (auto-fits children when omitted). */
  height?: number;
  /** CSS `justify-content` along the main axis. Defaults to `"center"`. */
  justifyContent?: JustifyContent;
  /** CSS `align-items` along the cross axis. Defaults to `"center"`. */
  alignItems?: AlignItems;
  /** CSS `align-content` when wrapping across multiple lines. Defaults to `"center"`. */
  alignContent?: AlignContent;
  /** CSS `flex-wrap`. Defaults to `"nowrap"`. */
  wrap?: FlexWrap;
  /** Horizontal origin anchor in `-1..1` (`-1` = left, `0` = center, `1` = right). Defaults to `0`. */
  offsetX?: number;
  /** Vertical origin anchor in `-1..1` (`-1` = top, `0` = center, `1` = bottom). Defaults to `0`. */
  offsetY?: number;
}

interface ChildMetrics {
  child: Node;
  w: number;
  h: number;
  grow: number;
  mTop: number;
  mRight: number;
  mBottom: number;
  mLeft: number;
}

/** Normalizes CSS padding shorthand into `[top, right, bottom, left]`. */
function normalizePadding(input: SpacingInput = 0): [number, number, number, number] {
  if (typeof input === "number") return [input, input, input, input];
  if (input.length === 2) return [input[0], input[1], input[0], input[1]];
  return [input[0], input[1], input[2], input[3]];
}

/** Normalizes gap into `[colGap, rowGap]`. */
export function normalizeGap(input: GapInput = 0): [number, number] {
  if (typeof input === "number") return [input, input];
  return [input[0], input[1]];
}

/** Reads a numeric dimension from either a callable signal (`shape.width()`) or plain property. */
function readDim(rec: Record<string, unknown>, key: string): number | null {
  const v = rec[key];
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "function") {
    try {
      const out = (v as () => unknown)();
      if (typeof out === "number" && Number.isFinite(out)) return out;
    } catch {
      return null;
    }
  }
  return null;
}

/** Normalizes CSS `flex-start`/`flex-end` aliases to `"start"`/`"end"`. */
function normAlign(v: string): string {
  if (v === "flex-start") return "start";
  if (v === "flex-end") return "end";
  return v;
}

/** Distributes items along an axis given free space and alignment mode. */
function distributeAxis(
  sizes: number[],
  gap: number,
  containerSize: number,
  mode: string,
): number[] {
  const n = sizes.length;
  const contentSum = sizes.reduce((a, b) => a + b, 0);
  const baseTotal = contentSum + gap * Math.max(0, n - 1);
  const free = containerSize - baseTotal;

  let start = 0;
  let extraGap = 0;
  if (mode === "end") {
    start = free;
  } else if (mode === "center") {
    start = free * 0.5;
  } else if (mode === "space-between" && n > 1) {
    extraGap = free / (n - 1);
  } else if (mode === "space-around" && n > 0) {
    const step = (containerSize - contentSum) / n;
    start = (step - gap) * 0.5;
    extraGap = step - gap;
  } else if (mode === "space-evenly" && n > 0) {
    const step = (containerSize - contentSum) / (n + 1);
    start = step;
    extraGap = step - gap;
  }

  const positions: number[] = [];
  let cursor = start;
  const effGap = gap + extraGap;
  for (let i = 0; i < n; i++) {
    positions.push(cursor + sizes[i] * 0.5);
    cursor += sizes[i] + effGap;
  }
  return positions;
}

/**
 * Computes and applies CSS Flexbox positioning to `children`, returning the
 * computed container `{ width, height }` including padding.
 */
export function applyFlexLayout(
  children: Node[],
  props: FlexLayoutProps,
): { width: number; height: number } {
  const n = children.length;
  const [padTop, padRight, padBottom, padLeft] = normalizePadding(props.padding ?? 0);
  if (n === 0) {
    return {
      width: props.width ?? padLeft + padRight,
      height: props.height ?? padTop + padBottom,
    };
  }

  const direction = props.direction ?? "row";
  const isRow = direction === "row" || direction === "row-reverse";
  const isReverse = direction === "row-reverse" || direction === "column-reverse";
  const hasTupleGap = Array.isArray(props.gap);
  const [g0, g1Raw] = normalizeGap(props.gap ?? 20);
  const g1 = hasTupleGap ? g1Raw : g0;
  const mainGap = isRow ? g0 : g1;
  const crossGap = isRow ? g1 : g0;

  const measured: ChildMetrics[] = children.map((ch) => {
    const rec = ch as unknown as Record<string, unknown>;
    const gVal = typeof ch.grow === "function" ? ch.grow() : 0;
    const grow = Number.isFinite(gVal) && gVal > 0 ? gVal : 0;
    const [mTop, mRight, mBottom, mLeft] = normalizePadding(ch.margin ?? 0);
    const rawR = readDim(rec, "radius");
    // Growing items start from 0 base size (CSS flex-basis: 0) so grow ratios match Motion Canvas exactly
    const baseW = grow > 0 && isRow ? 0 : (readDim(rec, "width") ?? (rawR !== null ? rawR * 2 : 80));
    const baseH = grow > 0 && !isRow ? 0 : (readDim(rec, "height") ?? (rawR !== null ? rawR * 2 : 80));
    return {
      child: ch,
      w: baseW * Math.abs(ch.scale.x()) + mLeft + mRight,
      h: baseH * Math.abs(ch.scale.y()) + mTop + mBottom,
      grow,
      mTop,
      mRight,
      mBottom,
      mLeft,
    };
  });
  const ordered = isReverse ? [...measured].reverse() : measured;

  const maxMainLimit = isRow
    ? props.width !== undefined
      ? Math.max(0, props.width - padLeft - padRight)
      : Infinity
    : props.height !== undefined
      ? Math.max(0, props.height - padTop - padBottom)
      : Infinity;

  const wrap = props.wrap ?? "nowrap";
  const lines: ChildMetrics[][] = [];
  if (wrap === "nowrap" || !Number.isFinite(maxMainLimit)) {
    lines.push(ordered);
  } else {
    let current: ChildMetrics[] = [];
    let lineMain = 0;
    for (const item of ordered) {
      const size = isRow ? item.w : item.h;
      const nextMain = current.length === 0 ? size : lineMain + mainGap + size;
      if (current.length > 0 && nextMain > maxMainLimit) {
        lines.push(current);
        current = [item];
        lineMain = size;
      } else {
        current.push(item);
        lineMain = nextMain;
      }
    }
    if (current.length > 0) lines.push(current);
  }

  const orderedLines = wrap === "wrap-reverse" ? [...lines].reverse() : lines;

  const lineMains = orderedLines.map(
    (line) =>
      line.reduce((sum, it) => sum + (isRow ? it.w : it.h), 0) +
      mainGap * Math.max(0, line.length - 1),
  );
  const rawLineCrosses = orderedLines.map((line) =>
    Math.max(0, ...line.map((it) => (isRow ? it.h : it.w))),
  );

  const contentMain = Math.max(0, ...lineMains);
  const contentCross =
    rawLineCrosses.reduce((a, b) => a + b, 0) + crossGap * Math.max(0, orderedLines.length - 1);

  const boxW = props.width ?? (isRow ? contentMain : contentCross) + padLeft + padRight;
  const boxH = props.height ?? (isRow ? contentCross : contentMain) + padTop + padBottom;

  const innerMain = isRow ? boxW - padLeft - padRight : boxH - padTop - padBottom;
  const innerCross = isRow ? boxH - padTop - padBottom : boxW - padLeft - padRight;

  // Per CSS Flexbox: a single nowrap line spans the full inner cross axis so alignItems: start/end/stretch hits container edges
  const lineCrosses =
    orderedLines.length === 1 && wrap === "nowrap" ? [innerCross] : rawLineCrosses;

  const lineCrossCenters = distributeAxis(
    lineCrosses,
    crossGap,
    innerCross,
    normAlign(props.alignContent ?? "center"),
  );

  const justifyMode = normAlign(props.justifyContent ?? "center");
  const alignMode = normAlign(props.alignItems ?? "center");
  const offsetX = props.offsetX ?? 0;
  const offsetY = props.offsetY ?? 0;

  // Y-up Beast Canvas coordinates:
  // offsetX = -1 pins left edge to x=0, 0 = centered, +1 pins right edge to x=0
  // offsetY = -1 pins top edge to y=0, 0 = centered, +1 pins bottom edge to y=0
  const originX = (-offsetX - 1) * 0.5 * boxW;
  const originY = (1 + offsetY) * 0.5 * boxH;

  // 3b. Distribute free space along the main axis proportionally by `grow` weights (CSS flex-grow)
  const writeDim = (child: Node, axis: "width" | "height", value: number): void => {
    const safe = Math.max(0, value);
    const rec = child as unknown as Record<string, unknown>;
    const prop = rec[axis];
    if (typeof prop === "function") {
      (prop as (v: number) => unknown)(safe);
    } else {
      rec[axis] = safe;
    }
  };

  for (let li = 0; li < orderedLines.length; li++) {
    const line = orderedLines[li];
    const totalGrow = line.reduce((sum, it) => sum + it.grow, 0);
    if (totalGrow <= 0) continue;
    const baseSum =
      line.reduce((sum, it) => sum + (isRow ? it.w : it.h), 0) +
      mainGap * Math.max(0, line.length - 1);
    const free = Math.max(0, innerMain - baseSum);
    for (const it of line) {
      if (it.grow <= 0) continue;
      const alloc = (free * it.grow) / totalGrow;
      if (isRow) {
        it.w += alloc;
        const innerW = (it.w - it.mLeft - it.mRight) / Math.max(1e-4, Math.abs(it.child.scale.x()));
        writeDim(it.child, "width", innerW);
      } else {
        it.h += alloc;
        const innerH = (it.h - it.mTop - it.mBottom) / Math.max(1e-4, Math.abs(it.child.scale.y()));
        writeDim(it.child, "height", innerH);
      }
    }
  }

  for (let li = 0; li < orderedLines.length; li++) {
    const line = orderedLines[li];
    const lineCrossSize = lineCrosses[li];
    const lineCrossStart = lineCrossCenters[li] - lineCrossSize * 0.5;
    const itemMains = line.map((it) => (isRow ? it.w : it.h));
    const mainCenters = distributeAxis(itemMains, mainGap, innerMain, justifyMode);

    for (let i = 0; i < line.length; i++) {
      const it = line[i];
      const crossSize = isRow ? it.h : it.w;
      let crossCenter = lineCrossStart + lineCrossSize * 0.5;
      if (alignMode === "start") {
        crossCenter = lineCrossStart + crossSize * 0.5;
      } else if (alignMode === "end") {
        crossCenter = lineCrossStart + lineCrossSize - crossSize * 0.5;
      } else if (alignMode === "stretch" && lineCrossSize > 0) {
        crossCenter = lineCrossStart + lineCrossSize * 0.5;
        if (isRow) {
          const innerH = (lineCrossSize - it.mTop - it.mBottom) / Math.max(1e-4, Math.abs(it.child.scale.y()));
          writeDim(it.child, "height", innerH);
        } else {
          const innerW = (lineCrossSize - it.mLeft - it.mRight) / Math.max(1e-4, Math.abs(it.child.scale.x()));
          writeDim(it.child, "width", innerW);
        }
      }

      if (isRow) {
        it.child.position.x(originX + padLeft + mainCenters[i] + (it.mLeft - it.mRight) * 0.5);
        it.child.position.y(originY - padTop - crossCenter - (it.mTop - it.mBottom) * 0.5);
      } else {
        it.child.position.x(originX + padLeft + crossCenter + (it.mLeft - it.mRight) * 0.5);
        it.child.position.y(originY - padTop - mainCenters[i] - (it.mTop - it.mBottom) * 0.5);
      }

      // Recursively reflow nested layout containers so growing columns resize inner rows immediately
      const nested = it.child as unknown as { layout?: boolean; applyLayout?: () => void };
      if (nested.layout && typeof nested.applyLayout === "function") {
        nested.applyLayout();
      }
    }
  }

  return { width: boxW, height: boxH };
}
