import { Animation, TaskHandle } from "../animation/Animation";
import { ThreadGenerator } from "../animation/flow";
import { Camera } from "../renderer/Camera";
import { Renderer } from "../renderer/Renderer";
import { Scene } from "../scene/Scene";
import { Circle, CircleOptions } from "../shapes/2D/Circle";
import { Line, LineOptions } from "../shapes/2D/Line";
import { Rect, RectOptions } from "../shapes/2D/Rect";
import { Triangle, TriangleOptions } from "../shapes/2D/Triangle";
import { Cube, CubeOptions } from "../shapes/3D/Cube";
import { GridFloor, GridFloorOptions } from "../shapes/3D/GridFloor";
import { Group, GroupOptions } from "../shapes/Group";
import { Shape } from "../shapes/Shape";
import { ProjectionMode } from "../types";
import { Color, SolidColorInput } from "./Color";
import { Debug } from "./Debug";
import { GLContext, GLContextOptions } from "./GLContext";

export interface CreateCanvasOptions extends GLContextOptions {
  /** Logical canvas width in CSS pixels (defaults to `800`). */
  width?: number;
  /** Logical canvas height in CSS pixels (defaults to `600`). */
  height?: number;
  /** Background color (defaults to `#0f172a`). */
  background?: SolidColorInput;
  /** Camera projection mode (defaults to `"perspective"`). */
  projection?: ProjectionMode;
  /** Perspective FOV in degrees (defaults to `45`). */
  fov?: number;
  /** Target FPS cap (`null` runs at monitor refresh rate). */
  fps?: number | null;
  /** Enable runtime `Debug` diagnostics on the `Renderer`. */
  debug?: boolean | Debug;
  /** Show an on-screen error banner when `debug` catches a crash. */
  showDebugOverlay?: boolean;
}

export interface CanvasApp {
  readonly ctx: GLContext;
  readonly scene: Scene;
  readonly camera: Camera;
  readonly renderer: Renderer;
  readonly animation: Animation;
  readonly debug: Debug;

  /** Adds existing shapes directly to the scene. */
  add(...shapes: Shape[]): CanvasApp;
  /** Removes a shape from the scene root. */
  remove(shape: Shape): CanvasApp;
  /** Renders a single frame immediately. */
  render(): void;
  /** Resizes the canvas and updates camera pixel scale at `z = 0`. */
  resize(width: number, height: number, dpr?: number): void;

  /** Starts or resumes the animation loop. */
  play(): void;
  /** Pauses the animation loop. */
  pause(): void;
  /** Stops and resets the animation loop. */
  stop(): void;
  /** Starts a generator coroutine (`yield*`) and auto-plays the loop. */
  animate(task: ThreadGenerator | (() => ThreadGenerator)): TaskHandle;

  // --- Shorthand shape builders (create + auto-add to scene) ---
  rect(options?: RectOptions): Rect;
  circle(options?: CircleOptions): Circle;
  triangle(options?: TriangleOptions): Triangle;
  line(options?: LineOptions): Line;
  group(options?: GroupOptions): Group;
  cube(options?: CubeOptions): Cube;
  gridFloor(options?: GridFloorOptions): GridFloor;
}

/**
 * One-call setup utility that creates `GLContext`, `Scene`, `Camera`, `Renderer`,
 * and `Animation`, and exposes shorthand shape builders + `animate(generator)`.
 *
 * Example:
 * ```ts
 * const app = createCanvas("#beast-canvas", { width: 800, height: 600, debug: true });
 * const card = app.rect({ width: 180, height: 110, radius: 18, fill: "#3b82f6" });
 * app.animate(function* () {
 *   yield* animateAxis(card.rotation.y, 180, 1.2);
 * });
 * ```
 */
export function createCanvas(
  target: HTMLCanvasElement | string,
  options: CreateCanvasOptions = {},
): CanvasApp {
  const {
    width = 800,
    height = 600,
    background = "#0f172a",
    projection = "perspective",
    fov = 45,
    fps = null,
    debug = false,
    showDebugOverlay = false,
    ...glOptions
  } = options;

  const ctx = new GLContext(target, glOptions);
  ctx.resize(width, height);

  const scene = new Scene();
  scene.background = Color.toRGBA(background);

  const camera = new Camera({ projection, fov });
  camera.fitViewportHeight(ctx.height);

  const renderer = new Renderer(ctx, { debug, showDebugOverlay });

  const animation = new Animation({
    fps,
    onUpdate: () => {
      renderer.render(scene, camera);
    },
  });

  const addShape = <T extends Shape>(shape: T): T => {
    scene.add(shape);
    return shape;
  };

  const app: CanvasApp = {
    ctx,
    scene,
    camera,
    renderer,
    animation,
    debug: renderer.debug,

    add(...shapes: Shape[]) {
      scene.add(...shapes);
      return app;
    },
    remove(shape: Shape) {
      scene.remove(shape);
      return app;
    },
    render() {
      renderer.render(scene, camera);
    },
    resize(w: number, h: number, dpr?: number) {
      ctx.resize(w, h, dpr);
      camera.fitViewportHeight(ctx.height);
      renderer.render(scene, camera);
    },

    play() {
      animation.play();
    },
    pause() {
      animation.pause();
    },
    stop() {
      animation.stop();
    },
    animate(task) {
      const handle = animation.run(task);
      animation.play();
      return handle;
    },

    rect: (opts) => addShape(new Rect(opts)),
    circle: (opts) => addShape(new Circle(opts)),
    triangle: (opts) => addShape(new Triangle(opts)),
    line: (opts) => addShape(new Line(opts)),
    group: (opts) => addShape(new Group(opts)),
    cube: (opts) => addShape(new Cube(opts)),
    gridFloor: (opts) => addShape(new GridFloor(opts)),
  };

  return app;
}
