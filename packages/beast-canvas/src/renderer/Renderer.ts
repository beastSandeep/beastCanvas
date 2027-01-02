import { Debug } from "../core/Debug";
import { Color, SolidColorInput } from "../core/Color";
import { Framebuffer } from "../core/Framebuffer";
import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { Texture2D } from "../core/Texture2D";
import { Scene } from "../scene/Scene";
import { Group } from "../shapes/Group";
import { flushDeferredEffects } from "../animation/signal";
import { Light } from "../shapes/Light";
import { Shape } from "../shapes/Shape";
import { ProceduralTexture } from "../textures/ProceduralTexture";
import { Camera } from "./Camera";
import { runCustomShader } from "./CustomShader";
import { createStudioEnvironmentTexture, disposeEnvironment, setActiveEnvironment } from "./Environment";
import { MAX_SCENE_LIGHTS, setActiveSceneLights, ViewMode } from "./Lighting";
import { disposePostProcess, PostProcess } from "./PostProcess";
import { ShadowMap } from "./ShadowMap";

export interface RendererOptions {
  /** Pass `true` to enable built-in debugging, or supply a configured `Debug` instance. */
  debug?: boolean | Debug;
  /** Show an on-screen error banner when `debug` is enabled and a draw fails. */
  showDebugOverlay?: boolean;
  /**
   * Offscreen MSAA Framebuffer sample count (`0` = direct screen render, `2`/`4`/`8` = MSAA FBO).
   * Automatically clamped to the GPU's `gl.MAX_SAMPLES`.
   */
  msaaSamples?: number;
  /** Enable `gl.DEPTH_TEST` (defaults to `true`). */
  depthTest?: boolean;
  /** Enable `gl.BLEND` alpha blending (defaults to `true`). */
  alphaBlend?: boolean;
  /** Enable `gl.CULL_FACE` backface culling (defaults to `false`). */
  cullFace?: boolean;
}

interface RenderItem {
  shape: Shape;
  worldMatrix: Matrix4;
  worldOpacity: number;
  viewZ: number;
  opaque: boolean;
}

/**
 * Traverses the scene graph (including nested `Group` hierarchies), sorts opaque
 * and transparent shapes, and renders them through `GLContext`.
 *
 * Optionally renders into a hardware-multisampled offscreen `Framebuffer` (FBO)
 * and resolves to the screen via `blitFramebuffer` for crisp anti-aliasing.
 */
export class Renderer {
  /** Built-in runtime debugger (enable via `new Renderer(ctx, { debug: true })`). */
  readonly debug: Debug;

  /** WebGL2 fullscreen post-processing effects (bloom, grain, glitch, vignette, blur, chromatic). */
  readonly effects = new PostProcess();
  /** Master gate for rendering post-FX & smart motion blur (toggled by Studio Viewport FX / Render FX). */
  effectsEnabled = true;
  /** Allows smart velocity motion blur to show on paused/scrubbed frames (default `true`). */
  pausedMotionBlur = true;
  /** Enables single-pass FXAA edge smoothing on the resolved output. */
  fxaa = false;
  /** Supersampling scale (`1` = native, `2` = SSAA 2× offscreen render downsampled linearly). */
  supersample = 1;

  /** Hardware maximum MSAA samples reported by WebGL2 (`gl.MAX_SAMPLES`). */
  readonly maxSamples: number;

  /** Enable/disable `gl.DEPTH_TEST` for 3D occlusion. */
  depthTest: boolean;
  /** Enable/disable `gl.BLEND` alpha compositing. */
  alphaBlend: boolean;
  /** Enable/disable `gl.CULL_FACE` backface culling (defaults to `false`). */
  cullFace: boolean;
  /** Enable/disable real-time PCF shadows for `Light` nodes with `castShadow: true`. */
  showShadows = true;
  /** Procedural studio IBL reflection intensity (`0` disables reflections). Defaults to `0.55`. */
  envIntensity = 0.55;
  /** 3D visualization mode (`"solid"`, `"solid-wire"`, `"wireframe"`, `"vertex"`, `"normals"`). */
  viewMode: ViewMode = "solid";

  private lightKinds = new Float32Array(MAX_SCENE_LIGHTS);
  private lightPositions = new Float32Array(MAX_SCENE_LIGHTS * 3);
  private lightDirections = new Float32Array(MAX_SCENE_LIGHTS * 3);
  private lightColors = new Float32Array(MAX_SCENE_LIGHTS * 3);
  private lightIntensities = new Float32Array(MAX_SCENE_LIGHTS);
  private lightRadii = new Float32Array(MAX_SCENE_LIGHTS);
  private lightConeCos = new Float32Array(MAX_SCENE_LIGHTS);
  private lightConeSoft = new Float32Array(MAX_SCENE_LIGHTS);
  private shadowMap: ShadowMap | null = null;

  private _msaaSamples: number;
  private fbo: Framebuffer | null = null;
  private resolveFbo: Framebuffer | null = null;
  private shapeFbo: Framebuffer | null = null;
  private maskFbo: Framebuffer | null = null;
  private bgCopyFbo: Framebuffer | null = null;
  private domMaskTextures = new WeakMap<object, Texture2D>();
  private prevScreenPos = new WeakMap<Shape, { u: number; v: number; t: number; vx: number; vy: number }>();

  /**
   * Creates a new `Renderer`.
   *
   * **Options**
   * - `debug?`: Pass `true` to enable built-in debugging, or supply a configured `Debug` instance.
   * - `showDebugOverlay?`: Show an on-screen error banner when `debug` is enabled and a draw fails.
   * - `msaaSamples?`: Offscreen MSAA Framebuffer sample count (`0` = direct screen render, `2`/`4`/`8` = MSAA FBO). Automatically clamped to the GPU's `gl.MAX_SAMPLES`.
   * - `depthTest?`: Enable `gl.DEPTH_TEST` (defaults to `true`).
   * - `alphaBlend?`: Enable `gl.BLEND` alpha blending (defaults to `true`).
   * - `cullFace?`: Enable `gl.CULL_FACE` backface culling (defaults to `false`).
   */
  constructor(
    private ctx: GLContext,
    options: RendererOptions = {},
  ) {
    this.debug =
      options.debug instanceof Debug
        ? options.debug
        : new Debug({
            enabled: options.debug ?? false,
            showOverlay: options.showDebugOverlay ?? false,
          });

    const rawMax = ctx.gl.getParameter(ctx.gl.MAX_SAMPLES);
    this.maxSamples = typeof rawMax === "number" ? rawMax : 0;
    this._msaaSamples = Math.max(0, Math.min(this.maxSamples, Math.round(options.msaaSamples ?? 0)));
    this.depthTest = options.depthTest ?? true;
    this.alphaBlend = options.alphaBlend ?? true;
    this.cullFace = options.cullFace ?? false;
  }

  /** Active MSAA sample count (`0` means direct screen render without FBO). */
  get msaaSamples(): number {
    return this._msaaSamples;
  }

  set msaaSamples(samples: number) {
    const clamped = Math.max(0, Math.min(this.maxSamples, Math.round(samples)));
    if (clamped === this._msaaSamples) return;
    this._msaaSamples = clamped;
    if (clamped === 0 && this.fbo) {
      this.fbo.dispose();
      this.fbo = null;
    }
  }

  /** Releases any internal offscreen FBO, shadow map, post-process, and environment resources. */
  dispose(): void {
    this.fbo?.dispose();
    this.fbo = null;
    this.resolveFbo?.dispose();
    this.resolveFbo = null;
    this.shapeFbo?.dispose();
    this.shapeFbo = null;
    this.maskFbo?.dispose();
    this.maskFbo = null;
    this.bgCopyFbo?.dispose();
    this.bgCopyFbo = null;
    this.shadowMap?.dispose();
    this.shadowMap = null;
    disposePostProcess(this.ctx);
    disposeEnvironment(this.ctx);
  }

  /**
   * Records screen-space positions for all visible shapes at `timeSeconds` without drawing.
   * Used by Studio's paused `seek()` for a 1-frame velocity lookback so scrubbed frames show motion blur.
   */
  primeVelocities(scene: Scene, camera: Camera, timeSeconds: number): void {
    const viewProj = camera.getViewProjection(this.ctx.width, this.ctx.height);
    const vpe = viewProj.elements;
    const visit = (shape: Shape, parentMatrix: Matrix4 | null): void => {
      shape.syncReactiveProps();
      if (!shape.visible) return;
      const local = shape.getMatrix();
      const worldMatrix = parentMatrix ? new Matrix4(parentMatrix).multiply(local) : new Matrix4(local);
      const we = worldMatrix.elements;
      const wx = we[12];
      const wy = we[13];
      const wz = we[14];
      const cw = vpe[3] * wx + vpe[7] * wy + vpe[11] * wz + vpe[15];
      if (Math.abs(cw) >= 1e-5) {
        const u = ((vpe[0] * wx + vpe[4] * wy + vpe[8] * wz + vpe[12]) / cw) * 0.5 + 0.5;
        const v = ((vpe[1] * wx + vpe[5] * wy + vpe[9] * wz + vpe[13]) / cw) * 0.5 + 0.5;
        this.prevScreenPos.set(shape, { u, v, t: timeSeconds, vx: 0, vy: 0 });
      }
      for (const child of shape.children) visit(child, worldMatrix);
    };
    for (const root of scene.shapes) visit(root, null);
  }

  /**
   * Renders a `Scene` from the perspective of `camera`.
   * - `highQuality = true` (default): full smooth Gaussian bloom/blur (used when paused / exporting).
   * - `highQuality = false`: skips heavy multi-tap bloom/blur for silky 60fps playback.
   */
  render(
    scene: Scene,
    camera = new Camera(),
    timeSeconds = performance.now() / 1000,
    highQuality = true,
  ): void {
    if (this.ctx.isContextLost) {
      this.debug.warn("Skipping frame: WebGL2 context is lost");
      return;
    }
    this.ctx.time = timeSeconds;

    const gl = this.ctx.gl;
    this.debug.beginFrame();

    const outW = this.ctx.pixelWidth;
    const outH = this.ctx.pixelHeight;
    // Uniform supersample scale capped cleanly to 4096px so aspect ratio is never distorted
    const maxDim = Math.max(1, outW, outH);
    const ss = this.supersample > 1 ? Math.min(2, 4096 / maxDim) : 1;
    const pw = Math.round(outW * ss);
    const ph = Math.round(outH * ss);
    const useEffects = (this.effectsEnabled && this.effects.hasActiveEffects()) || this.fxaa;
    const needsResolveFbo = useEffects || this._msaaSamples > 0 || ss > 1;

    // Bind offscreen MSAA FBO when `msaaSamples > 0`, or single-sample texture FBO for post-process
    let useMsaaFbo = false;
    let useResolveFbo = false;

    if (needsResolveFbo) {
      if (!this.resolveFbo) {
        this.resolveFbo = new Framebuffer(this.ctx, { width: pw, height: ph, samples: 0, depth: true });
      }
      useResolveFbo = this.resolveFbo.resize(pw, ph, 0);
    }

    if (this._msaaSamples > 0) {
      if (!this.fbo) {
        this.fbo = new Framebuffer(this.ctx, {
          width: pw,
          height: ph,
          samples: this._msaaSamples,
          depth: true,
        });
      }
      useMsaaFbo = this.fbo.resize(pw, ph, this._msaaSamples);
      if (useMsaaFbo) {
        this.fbo.bind();
      }
    } else if (useResolveFbo && this.resolveFbo) {
      this.resolveFbo.bind();
    }

    gl.viewport(0, 0, pw, ph);

    // Clear any leftover FBO texture binding on TEXTURE0 so drawing into an FBO
    // never triggers a GL_INVALID_OPERATION framebuffer-texture feedback loop.
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, null);

    // Ensure depthMask is true before clearing so the depth buffer actually resets
    gl.depthMask(true);
    this.ctx.clear(scene.background);

    const applyPipelineState = () => {
      if (this.depthTest) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
      } else {
        gl.disable(gl.DEPTH_TEST);
      }
      if (this.alphaBlend) {
        gl.enable(gl.BLEND);
        gl.blendFuncSeparate(
          gl.SRC_ALPHA,
          gl.ONE_MINUS_SRC_ALPHA,
          gl.ONE,
          gl.ONE_MINUS_SRC_ALPHA,
        );
      } else {
        gl.disable(gl.BLEND);
      }
      if (this.cullFace) {
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
      } else {
        gl.disable(gl.CULL_FACE);
      }
    };
    applyPipelineState();

    flushDeferredEffects();

    const view = camera.getViewMatrix();
    const viewProj = camera.getViewProjection(this.ctx.width, this.ctx.height);
    const ve = view.elements;

    // Step 1: Recursively collect visible shapes and compute world transforms/opacities
    const items: RenderItem[] = [];
    const collect = (shape: Shape, parentMatrix: Matrix4 | null, parentOpacity: number): void => {
      // Sync reactive axis getters before visibility culling so hidden nodes stay live
      shape.syncReactiveProps();
      // Auto-evaluate procedural Repeaters so moving a Null updates them with zero loop code
      const proc = shape as unknown as {
        autoEvaluate?: boolean;
        evaluate?: (ctx: { time: number; frame: number; fps: number; deltaTime: number; width: number; height: number }) => void;
      };
      if (proc.autoEvaluate && typeof proc.evaluate === "function") {
        proc.evaluate({
          time: timeSeconds,
          frame: Math.round(timeSeconds * 60),
          fps: 60,
          deltaTime: 1 / 60,
          width: this.ctx.width,
          height: this.ctx.height,
        });
      }
      const worldOpacity = parentOpacity * shape.opacity();
      const isVisible = shape.visible && worldOpacity > 0;
      this.debug.recordShape(isVisible);
      if (!isVisible) return;

      const local = shape.getMatrix();
      // Copy matrix per node so sibling transforms never overwrite each other
      const worldMatrix = parentMatrix ? new Matrix4(parentMatrix).multiply(local) : new Matrix4(local);

      if (!(shape instanceof Group)) {
        const me = worldMatrix.elements;
        // View-space Z of shape origin (more negative = farther from camera)
        const viewZ = ve[2] * me[12] + ve[6] * me[13] + ve[10] * me[14] + ve[14];
        items.push({
          shape,
          worldMatrix,
          worldOpacity,
          viewZ,
          opaque: shape.isOpaque(worldOpacity),
        });
      }

      for (const child of shape.children) {
        collect(child, worldMatrix, worldOpacity);
      }
    };

    for (const rootShape of scene.shapes) {
      collect(rootShape, null, 1);
    }

    // Gather up to MAX_SCENE_LIGHTS active Light nodes for real 3D Blinn-Phong shading + shadows
    let lightCount = 0;
    let shadowLight: { shape: Light; pos: [number, number, number]; dir: [number, number, number] } | null = null;
    for (const item of items) {
      if (lightCount >= MAX_SCENE_LIGHTS) break;
      if (item.shape instanceof Light) {
        const me = item.worldMatrix.elements;
        const c = Color.toRGBA(item.shape.fill() as SolidColorInput);
        const lx = me[12], ly = me[13], lz = me[14];
        const kindNum = item.shape.kind === "directional" ? 2 : item.shape.kind === "spot" ? 1 : 0;
        const dRaw = item.shape.direction;
        const dLen = Math.hypot(dRaw[0], dRaw[1], dRaw[2]) || 1;
        const dx = dRaw[0] / dLen, dy = dRaw[1] / dLen, dz = dRaw[2] / dLen;
        this.lightKinds[lightCount] = kindNum;
        this.lightPositions[lightCount * 3] = lx;
        this.lightPositions[lightCount * 3 + 1] = ly;
        this.lightPositions[lightCount * 3 + 2] = lz;
        this.lightDirections[lightCount * 3] = dx;
        this.lightDirections[lightCount * 3 + 1] = dy;
        this.lightDirections[lightCount * 3 + 2] = dz;
        this.lightColors[lightCount * 3] = c[0];
        this.lightColors[lightCount * 3 + 1] = c[1];
        this.lightColors[lightCount * 3 + 2] = c[2];
        this.lightIntensities[lightCount] = item.shape.intensity() * item.worldOpacity;
        this.lightRadii[lightCount] = item.shape.radius();
        this.lightConeCos[lightCount] = Math.cos((Math.max(4, Math.min(89, item.shape.coneAngle())) * Math.PI) / 180);
        this.lightConeSoft[lightCount] = item.shape.coneSoftness();
        if (
          !shadowLight &&
          this.showShadows &&
          item.shape.castShadow &&
          (item.shape.kind === "directional" || item.shape.kind === "spot")
        ) {
          shadowLight = { shape: item.shape, pos: [lx, ly, lz], dir: [dx, dy, dz] };
        }
        lightCount++;
      }
    }

    // Bind procedural studio IBL environment map
    if (this.envIntensity > 0.001) {
      setActiveEnvironment(this.ctx, createStudioEnvironmentTexture(this.ctx), this.envIntensity);
    } else {
      setActiveEnvironment(this.ctx, null, 0);
    }

    // Optional shadow depth pass for primary shadow-casting directional/spot light
    if (shadowLight) {
      if (!this.shadowMap) this.shadowMap = new ShadowMap(this.ctx, { resolution: 2048 });
      this.shadowMap.configureLight(
        shadowLight.shape.kind === "directional" ? "directional" : "spot",
        shadowLight.pos,
        shadowLight.dir,
        shadowLight.shape.coneAngle(),
        shadowLight.shape.radius(),
        shadowLight.shape.shadowBias(),
      );
      const depthProg = this.shadowMap.begin();
      if (depthProg) {
        const savedMode = this.viewMode;
        for (const item of items) {
          if (!item.opaque || item.shape instanceof Light) continue;
          const drawDepth = (item.shape as unknown as {
            drawDepth?: (c: GLContext, m: Matrix4, ls: Matrix4) => void;
          }).drawDepth;
          if (typeof drawDepth === "function") {
            drawDepth.call(item.shape, this.ctx, item.worldMatrix, this.shadowMap.lightSpaceMatrix);
          }
        }
        this.viewMode = savedMode;
        this.shadowMap.end();
        // Rebind main FBO + viewport after shadow pass
        if (useMsaaFbo && this.fbo) this.fbo.bind();
        else if (useResolveFbo && this.resolveFbo) this.resolveFbo.bind();
        else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, pw, ph);
        applyPipelineState();
      }
    } else if (this.shadowMap) {
      this.shadowMap.hasShadow = false;
    }

    setActiveSceneLights(this.ctx, {
      count: lightCount,
      kinds: this.lightKinds,
      positions: this.lightPositions,
      directions: this.lightDirections,
      colors: this.lightColors,
      intensities: this.lightIntensities,
      radii: this.lightRadii,
      coneCos: this.lightConeCos,
      coneSoft: this.lightConeSoft,
      cameraPos: [camera.position.x(), camera.position.y(), camera.position.z()],
      ambientColor: [0.22, 0.24, 0.3],
      viewMode: this.viewMode,
      shadowUniforms: this.shadowMap?.getUniforms() ?? { uHasShadow: 0 },
    });

    const activeMainFbo = useMsaaFbo
      ? this.fbo
      : useResolveFbo
        ? this.resolveFbo
        : null;

    let currentBlendMode: Shape["blendMode"] = "normal";
    const applyBlendMode = (mode: Shape["blendMode"]) => {
      if (!this.alphaBlend || mode === currentBlendMode) return;
      currentBlendMode = mode;
      gl.enable(gl.BLEND);
      if (mode === "add") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else if (mode === "multiply") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      } else if (mode === "screen") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      } else if (mode === "subtract") {
        gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      } else if (mode === "darken") {
        gl.blendEquation(gl.MIN);
        gl.blendFunc(gl.ONE, gl.ONE);
      } else if (mode === "lighten") {
        gl.blendEquation(gl.MAX);
        gl.blendFunc(gl.ONE, gl.ONE);
      } else if (mode === "difference") {
        // Photographic negative / CSS mix-blend-mode: difference (white text inverts dst -> 1 - dst)
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      } else if (mode === "xor") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      } else if (mode === "source-in") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.DST_ALPHA, gl.ZERO);
      } else if (mode === "source-out") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ZERO);
      } else if (mode === "destination-in") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ZERO, gl.SRC_ALPHA);
      } else if (mode === "destination-out") {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      } else {
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFuncSeparate(
          gl.SRC_ALPHA,
          gl.ONE_MINUS_SRC_ALPHA,
          gl.ONE,
          gl.ONE_MINUS_SRC_ALPHA,
        );
      }
    };

    const smartMbAmt =
      this.effectsEnabled && this.effects.motionBlurSmart() > 0.5 && this.effects.motionBlurForAll() > 0.5
        ? this.effects.motionBlur()
        : 0;
    const smartMbSamples = this.effects.motionBlurSamples();
    const smartMbShutter = this.effects.motionBlurShutter();
    const smartMbThreshold = this.effects.motionBlurThreshold();
    const smartMbMax = this.effects.motionBlurMax();
    const vpe = viewProj.elements;
    const computeShapeVelocity = (
      item: RenderItem,
      amt = smartMbAmt,
      shutter = smartMbShutter,
      threshold = smartMbThreshold,
      maxCap = smartMbMax,
    ): { strength: number; angleDeg: number } | null => {
      if (amt <= 0.001) return null;
      const we = item.worldMatrix.elements;
      const wx = we[12];
      const wy = we[13];
      const wz = we[14];
      const cw = vpe[3] * wx + vpe[7] * wy + vpe[11] * wz + vpe[15];
      if (Math.abs(cw) < 1e-5) return null;
      const u = ((vpe[0] * wx + vpe[4] * wy + vpe[8] * wz + vpe[12]) / cw) * 0.5 + 0.5;
      const v = ((vpe[1] * wx + vpe[5] * wy + vpe[9] * wz + vpe[13]) / cw) * 0.5 + 0.5;
      const prev = this.prevScreenPos.get(item.shape);
      let vx = 0;
      let vy = 0;
      if (prev) {
        const dt = timeSeconds - prev.t;
        if (dt > 1e-5 && dt <= 0.25) {
          const norm = 1 / (dt * 60);
          vx = (u - prev.u) * norm;
          vy = (v - prev.v) * norm;
        } else if (Math.abs(dt) <= 1e-5 && this.pausedMotionBlur) {
          vx = prev.vx;
          vy = prev.vy;
        }
      }
      this.prevScreenPos.set(item.shape, { u, v, t: timeSeconds, vx, vy });
      const speed = Math.hypot(vx, vy);
      if (speed < threshold) return null;
      const strength = Math.min(maxCap, speed * amt * shutter);
      if (strength < 0.01) return null;
      const angleDeg = (Math.atan2(vy, vx) * 180) / Math.PI;
      return { strength, angleDeg };
    };

    const drawItem = (item: RenderItem): void => {
      this.debug.runSafe(item.shape.name, () => {
        const hasMask = item.shape.mask !== null;
        const hasFx = this.effectsEnabled && item.shape.fx.hasActiveEffects();
        const hasShader = item.shape.shaders !== null;

        if (hasShader && !hasMask) {
          if (!this.shapeFbo) {
            this.shapeFbo = new Framebuffer(this.ctx, { width: pw, height: ph, samples: 0, depth: true });
          }
          if (this.shapeFbo.resize(pw, ph, 0)) {
            this.shapeFbo.bind();
            gl.viewport(0, 0, pw, ph);
            gl.depthMask(true);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            applyPipelineState();
            item.shape.draw(this.ctx, item.worldMatrix, viewProj, item.worldOpacity);
            this.debug.recordDrawCall();

            // Snapshot the already-drawn scene behind this shape into bgCopyFbo for true refraction/blur
            let bgTex: WebGLTexture | null = null;
            if (!this.bgCopyFbo) {
              this.bgCopyFbo = new Framebuffer(this.ctx, { width: pw, height: ph, samples: 0, depth: false, linear: true });
            }
            if (this.bgCopyFbo.resize(pw, ph, 0)) {
              gl.bindFramebuffer(gl.READ_FRAMEBUFFER, activeMainFbo ? activeMainFbo.handle : null);
              gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.bgCopyFbo.handle);
              gl.blitFramebuffer(0, 0, pw, ph, 0, 0, pw, ph, gl.COLOR_BUFFER_BIT, gl.LINEAR);
              bgTex = this.bgCopyFbo.texture;
            }

            if (activeMainFbo) activeMainFbo.bind();
            else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            applyBlendMode(item.shape.blendMode);
            runCustomShader(
              this.ctx,
              item.shape.shaders!,
              this.shapeFbo.texture!,
              pw,
              ph,
              timeSeconds,
              1 / 60,
              60,
              bgTex,
            );
            applyBlendMode("normal");
            applyPipelineState();
            gl.depthMask(!item.opaque ? false : true);
            this.debug.checkGLError(gl, `${item.shape.name} shader`);
            return;
          }
        }

        if (hasMask) {
          if (!this.shapeFbo) {
            this.shapeFbo = new Framebuffer(this.ctx, { width: pw, height: ph, samples: 0, depth: true });
          }
          if (this.shapeFbo.resize(pw, ph, 0)) {
            const maskInput = item.shape.mask!;
            const isShapeMask = maskInput instanceof Shape;

            // 1. Render content shape into shapeFbo
            this.shapeFbo.bind();
            gl.viewport(0, 0, pw, ph);
            gl.depthMask(true);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            applyPipelineState();
            item.shape.draw(this.ctx, item.worldMatrix, viewProj, item.worldOpacity);
            this.debug.recordDrawCall();

            // 2. Resolve mask texture (direct bind for textures, maskFbo render for Shape masks)
            let maskTex: WebGLTexture | null = null;
            if (maskInput instanceof ProceduralTexture) {
              maskTex = maskInput.render(this.ctx, timeSeconds);
            } else if (maskInput instanceof Texture2D) {
              maskTex = maskInput.handle;
            } else if (isShapeMask) {
              if (!this.maskFbo) {
                this.maskFbo = new Framebuffer(this.ctx, { width: pw, height: ph, samples: 0, depth: true });
              }
              if (this.maskFbo.resize(pw, ph, 0)) {
                this.maskFbo.bind();
                gl.viewport(0, 0, pw, ph);
                gl.clearColor(0, 0, 0, 0);
                gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
                applyPipelineState();
                const drawMaskTree = (node: Shape, parentWorld: Matrix4 | null, parentOp: number) => {
                  node.syncReactiveProps();
                  const op = parentOp * node.opacity();
                  if (!node.visible || op <= 0) return;
                  const world = parentWorld
                    ? new Matrix4(parentWorld).multiply(node.getMatrix())
                    : new Matrix4(node.getMatrix());
                  if (!(node instanceof Group)) {
                    node.draw(this.ctx, world, viewProj, op);
                    this.debug.recordDrawCall();
                  }
                  for (const child of node.children) {
                    if (child instanceof Shape) drawMaskTree(child, world, op);
                  }
                };
                const parentWorld = maskInput.parent ? maskInput.parent.getWorldMatrix() : null;
                drawMaskTree(maskInput, parentWorld, 1);
                maskTex = this.maskFbo.texture;
              }
            } else {
              let cached = this.domMaskTextures.get(maskInput);
              if (!cached) {
                cached = new Texture2D(this.ctx, { source: maskInput, flipY: true, wrapS: "clamp", wrapT: "clamp" });
                this.domMaskTextures.set(maskInput, cached);
              }
              maskTex = cached.handle;
            }

            // 3. Composite masked content onto activeMainFbo with blendMode
            if (activeMainFbo) activeMainFbo.bind();
            else gl.bindFramebuffer(gl.FRAMEBUFFER, null);

            if (maskTex) {
              const maskChannel = item.shape.maskChannel ?? (isShapeMask ? "alpha" : "luma");
              applyBlendMode(item.shape.blendMode);
              PostProcess.compositeMasked(
                this.ctx,
                this.shapeFbo.texture!,
                maskTex,
                pw,
                ph,
                item.shape.invertMask,
                maskChannel,
                item.shape.blendMode !== "normal",
              );
              applyBlendMode("normal");
            }
            applyPipelineState();
            gl.depthMask(!item.opaque ? false : true);
            this.debug.checkGLError(gl, `${item.shape.name} mask`);
            return;
          }
        }

        if (hasFx) {
          // Render this single shape into a transparent offscreen FBO and composite with its effects
          if (!this.shapeFbo) {
            this.shapeFbo = new Framebuffer(this.ctx, { width: pw, height: ph, samples: 0, depth: true });
          }
          if (this.shapeFbo.resize(pw, ph, 0)) {
            this.shapeFbo.bind();
            gl.viewport(0, 0, pw, ph);
            gl.depthMask(true);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            applyPipelineState();
            item.shape.draw(this.ctx, item.worldMatrix, viewProj, item.worldOpacity);
            this.debug.recordDrawCall();

            // Restore the main target and blend the effected shape back on top
            if (activeMainFbo) activeMainFbo.bind();
            else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            applyBlendMode(item.shape.blendMode);
            const sfx = item.shape.fx;
            if (sfx.motionBlur() > 0.001 && sfx.motionBlurSmart() > 0.5) {
              const shapeVel = computeShapeVelocity(
                item,
                sfx.motionBlur(),
                sfx.motionBlurShutter(),
                sfx.motionBlurThreshold(),
                sfx.motionBlurMax(),
              );
              if (shapeVel) {
                PostProcess.applyVelocityBlur(
                  this.ctx,
                  this.shapeFbo.texture!,
                  pw,
                  ph,
                  shapeVel.strength,
                  shapeVel.angleDeg,
                  sfx.motionBlurSamples(),
                );
              } else {
                sfx.apply(this.ctx, this.shapeFbo.texture!, pw, ph, timeSeconds, highQuality, true, false);
              }
            } else {
              sfx.apply(this.ctx, this.shapeFbo.texture!, pw, ph, timeSeconds, highQuality, true, false);
            }
            applyBlendMode("normal");
            applyPipelineState();
            gl.depthMask(!item.opaque ? false : true);
            this.debug.checkGLError(gl, `${item.shape.name} fx`);
            return;
          }
        }

        const mbVel = !hasFx && !hasMask ? computeShapeVelocity(item) : null;
        if (mbVel) {
          if (!this.shapeFbo) {
            this.shapeFbo = new Framebuffer(this.ctx, { width: pw, height: ph, samples: 0, depth: true });
          }
          if (this.shapeFbo.resize(pw, ph, 0)) {
            this.shapeFbo.bind();
            gl.viewport(0, 0, pw, ph);
            gl.depthMask(true);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            applyPipelineState();
            item.shape.draw(this.ctx, item.worldMatrix, viewProj, item.worldOpacity);
            this.debug.recordDrawCall();

            if (activeMainFbo) activeMainFbo.bind();
            else gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            applyBlendMode(item.shape.blendMode);
            PostProcess.applyVelocityBlur(
              this.ctx,
              this.shapeFbo.texture!,
              pw,
              ph,
              mbVel.strength,
              mbVel.angleDeg,
              smartMbSamples,
            );
            applyBlendMode("normal");
            applyPipelineState();
            gl.depthMask(!item.opaque ? false : true);
            this.debug.checkGLError(gl, `${item.shape.name} smartMotionBlur`);
            return;
          }
        }

        const bm = item.shape.blendMode;
        if (bm !== "normal") applyBlendMode(bm);
        item.shape.draw(this.ctx, item.worldMatrix, viewProj, item.worldOpacity);
        if (bm !== "normal") applyBlendMode("normal");
        this.debug.recordDrawCall();
        this.debug.checkGLError(gl, item.shape.name);
      });
    };

    // Drain any prior GL error so a later shape isn't blamed for setup/HMR state errors
    this.debug.checkGLError(gl, "Renderer setup");

    // Pass 0: Explicit backdrop shapes (renderOrder < 0) draw behind opaque 3D meshes & depth buffer
    const backdrop = items
      .filter((e) => !e.opaque && e.shape.renderOrder < 0)
      .sort((a, b) => a.shape.renderOrder - b.shape.renderOrder || a.viewZ - b.viewZ);
    if (backdrop.length > 0) {
      gl.depthMask(false);
      for (const item of backdrop) drawItem(item);
    }

    // Pass 1: Opaque 3D meshes write depth so front faces occlude back faces
    gl.depthMask(true);
    for (const item of items) {
      if (item.opaque) drawItem(item);
    }

    // Pass 2: Transparent & SDF anti-aliased shapes sorted by renderOrder then back-to-front
    gl.depthMask(false);
    const transparent = items
      .filter((e) => !e.opaque && e.shape.renderOrder >= 0)
      .sort((a, b) => a.shape.renderOrder - b.shape.renderOrder || a.viewZ - b.viewZ);
    for (const item of transparent) {
      drawItem(item);
    }

    gl.depthMask(true);

    // Resolve MSAA FBO safely to single-sample texture FBO (avoids INVALID_OPERATION
    // when the default WebGL2 canvas has `antialias: true`) and present to screen.
    if (useMsaaFbo && this.fbo) {
      if (useResolveFbo && this.resolveFbo && this.resolveFbo.texture) {
        // MSAA source blit MUST use gl.NEAREST per WebGL2 spec
        this.fbo.blitTo(this.resolveFbo, gl.NEAREST);
        this.effects.apply(this.ctx, this.resolveFbo.texture, outW, outH, timeSeconds, highQuality, false, true, this.fxaa);
        this.debug.checkGLError(gl, "Renderer MSAA resolve");
      } else {
        this.fbo.blitToScreen(outW, outH, gl.NEAREST);
        this.debug.checkGLError(gl, "Renderer FBO blit");
      }
    } else if (useResolveFbo && this.resolveFbo && this.resolveFbo.texture) {
      // Draw via fullscreen quad (linear filtered) instead of glBlitFramebuffer so it works
      // even when the default WebGL2 canvas has `antialias: true` (SSAA 2× / FXAA / effects).
      this.effects.apply(this.ctx, this.resolveFbo.texture, outW, outH, timeSeconds, highQuality, false, true, this.fxaa);
      this.debug.checkGLError(gl, "Renderer Effects");
    }

    this.debug.endFrame();
  }
}
