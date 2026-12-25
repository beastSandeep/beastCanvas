import { ThreadGenerator } from "../animation/Thread";
import { Color, SolidColorInput } from "../core/Color";
import { Camera } from "../renderer/Camera";
import { PostProcess } from "../renderer/PostProcess";
import { Shape } from "../shapes/Shape";
import { Scene } from "./Scene";
import {
  blurTransition,
  fadeTransition,
  flashTransition,
  glitchTransition,
  irisTransition,
  pixelateTransition,
  slideTransition,
  transition,
  TransitionKind,
  TransitionOptions,
  wipeTransition,
  zoomTransition,
} from "./transitions";

/**
 * Context passed into every `makeScene(function* (scene) { ... })` generator.
 * Matches Motion Canvas style: construct shapes with `new Rect(...)`, `new Circle(...)`,
 * etc., then attach them with `scene.add(...)`.
 */
export interface SceneView {
  readonly scene: Scene;
  readonly camera: Camera;
  /** WebGL2 post-processing effects (`scene.effects.bloom(0.8, 0.5)`, `glitch`, `grain`, etc.). */
  readonly effects: PostProcess;

  /** Logical scene resolution width in pixels (`1920` default). */
  readonly width: number;
  /** Logical scene resolution height in pixels (`1080` default). */
  readonly height: number;
  /** Viewport anchor points derived from resolution (readable as `.x`/`.y`, callable as `()`, settable with `[x, y]` or `() => [x, y]`). */
  readonly Center: AnchorSignal;
  readonly Top: AnchorSignal;
  readonly Bottom: AnchorSignal;
  readonly Left: AnchorSignal;
  readonly Right: AnchorSignal;
  readonly TopLeft: AnchorSignal;
  readonly TopRight: AnchorSignal;
  readonly BottomLeft: AnchorSignal;
  readonly BottomRight: AnchorSignal;

  /** Sets the scene background color (solid hex, rgb, or `Color`). */
  background(color: SolidColorInput): SceneView;
  /** Adds shapes to the scene root. */
  add(...shapes: Shape[]): SceneView;
  /** Removes a shape from the scene root. */
  remove(shape: Shape): SceneView;

  /** Runs any built-in scene transition by name (`"fade"`, `"slide"`, `"wipe"`, etc.). */
  transition(kind: TransitionKind, opts?: TransitionOptions): ThreadGenerator;
  /** Shorthand for `scene.fadeTransition({ mode: "in", duration })`. */
  fadeIn(duration?: number): ThreadGenerator;
  /** Shorthand for `scene.fadeTransition({ mode: "out", duration })`. */
  fadeOut(duration?: number): ThreadGenerator;
  /** Smoothly fades the scene in from or out to a solid color curtain. */
  fadeTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Slides a solid color curtain across the scene. */
  slideTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Linear edge wipe transition. */
  wipeTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Circular iris reveal/close transition. */
  irisTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Quick bright flash transition. */
  flashTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Camera zoom transition. */
  zoomTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Glitch post-process transition. */
  glitchTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Blur post-process transition. */
  blurTransition(opts?: TransitionOptions): ThreadGenerator;
  /** Pixelate post-process transition. */
  pixelateTransition(opts?: TransitionOptions): ThreadGenerator;
}

export type SceneGeneratorFn = (scene: SceneView) => ThreadGenerator;

export interface SceneDefinition {
  /** Optional display name (auto-derived from file name in Studio if omitted). */
  readonly name?: string;
  /** Optional explicit duration in seconds (otherwise measured from the generator). */
  readonly duration?: number;
  /** Generator coroutine driving this scene's timeline. */
  readonly run: SceneGeneratorFn;
}

/**
 * Creates a Motion Canvas-style scene definition.
 *
 * ```ts
 * export default makeScene(function* (scene) {
 *   const box = new Rect({ width: 160, height: 100, radius: 16, fill: "#38bdf8" });
 *   scene.add(box);
 *   yield* box.position.x(180, 1.0); // sequential
 *   yield  box.rotation.z(90, 0.8);  // parallel
 * });
 * ```
 */
export function makeScene(run: SceneGeneratorFn): SceneDefinition;
export function makeScene(name: string, run: SceneGeneratorFn): SceneDefinition;
export function makeScene(
  nameOrRun: string | SceneGeneratorFn,
  maybeRun?: SceneGeneratorFn,
): SceneDefinition {
  if (typeof nameOrRun === "string") {
    if (!maybeRun) {
      throw new Error(`makeScene("${nameOrRun}", fn) requires a generator function.`);
    }
    return { name: nameOrRun, run: maybeRun };
  }
  return { run: nameOrRun };
}

/** Callable anchor point supporting static `.x`/`.y`, dynamic `()`, set `([x, y])`, and reactive `(() => [x, y])`. */
export interface AnchorSignal {
  (): [number, number];
  (value: [number, number]): AnchorSignal;
  (getter: () => [number, number]): AnchorSignal;
  readonly x: number;
  readonly y: number;
  readonly 0: number;
  readonly 1: number;
}

export function createAnchorSignal(
  getDefault: () => [number, number],
  onSet?: (pt: [number, number]) => void,
): AnchorSignal {
  let override: [number, number] | (() => [number, number]) | null = null;
  const evalPt = (): [number, number] => {
    if (override === null) return getDefault();
    return typeof override === "function" ? override() : override;
  };
  const fn = ((val?: [number, number] | (() => [number, number])) => {
    if (val === undefined) return evalPt();
    if (typeof val === "function") {
      override = val;
    } else {
      override = [val[0], val[1]];
      if (onSet) onSet(override);
    }
    return fn;
  }) as AnchorSignal;
  Object.defineProperties(fn, {
    x: { get: () => evalPt()[0], enumerable: true },
    y: { get: () => evalPt()[1], enumerable: true },
    0: { get: () => evalPt()[0], enumerable: true },
    1: { get: () => evalPt()[1], enumerable: true },
  });
  return fn;
}

/** Creates a `SceneView` wrapper around a `Scene`, `Camera`, and optional `PostProcess`. */
export function createSceneView(
  scene: Scene,
  camera: Camera,
  effects = new PostProcess(),
): SceneView {
  const hw = () => scene.width * 0.5;
  const hh = () => scene.height * 0.5;

  const view: SceneView = {
    scene,
    camera,
    effects,
    get width() {
      return scene.width;
    },
    get height() {
      return scene.height;
    },
    Center: createAnchorSignal(() => [0, 0]),
    Top: createAnchorSignal(() => [0, hh()]),
    Bottom: createAnchorSignal(() => [0, -hh()]),
    Left: createAnchorSignal(() => [-hw(), 0]),
    Right: createAnchorSignal(() => [hw(), 0]),
    TopLeft: createAnchorSignal(() => [-hw(), hh()]),
    TopRight: createAnchorSignal(() => [hw(), hh()]),
    BottomLeft: createAnchorSignal(() => [-hw(), -hh()]),
    BottomRight: createAnchorSignal(() => [hw(), -hh()]),

    background(color: SolidColorInput) {
      scene.background = Color.toRGBA(color);
      return view;
    },
    add(...shapes: Shape[]) {
      scene.add(...shapes);
      return view;
    },
    remove(shape: Shape) {
      scene.remove(shape);
      return view;
    },

    transition: (kind: TransitionKind, opts?: TransitionOptions) => transition(kind, view, opts),
    fadeIn: (duration = 0.65) => fadeTransition(view, { mode: "in", duration }),
    fadeOut: (duration = 0.65) => fadeTransition(view, { mode: "out", duration }),
    fadeTransition: (opts?: TransitionOptions) => fadeTransition(view, opts),
    slideTransition: (opts?: TransitionOptions) => slideTransition(view, opts),
    wipeTransition: (opts?: TransitionOptions) => wipeTransition(view, opts),
    irisTransition: (opts?: TransitionOptions) => irisTransition(view, opts),
    flashTransition: (opts?: TransitionOptions) => flashTransition(view, opts),
    zoomTransition: (opts?: TransitionOptions) => zoomTransition(view, opts),
    glitchTransition: (opts?: TransitionOptions) => glitchTransition(view, opts),
    blurTransition: (opts?: TransitionOptions) => blurTransition(view, opts),
    pixelateTransition: (opts?: TransitionOptions) => pixelateTransition(view, opts),
  };

  return view;
}
