import { ThreadGenerator } from "../animation/Thread";
import { Color, SolidColorInput } from "../core/Color";
import { Camera } from "../renderer/Camera";
import { PostProcess } from "../renderer/PostProcess";
import { Shape } from "../shapes/Shape";
import { Scene } from "./Scene";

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

  /** Sets the scene background color (solid hex, rgb, or `Color`). */
  background(color: SolidColorInput): SceneView;
  /** Adds shapes to the scene root. */
  add(...shapes: Shape[]): SceneView;
  /** Removes a shape from the scene root. */
  remove(shape: Shape): SceneView;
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

/** Creates a `SceneView` wrapper around a `Scene`, `Camera`, and optional `PostProcess`. */
export function createSceneView(
  scene: Scene,
  camera: Camera,
  effects = new PostProcess(),
): SceneView {
  const view: SceneView = {
    scene,
    camera,
    effects,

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
  };

  return view;
}
