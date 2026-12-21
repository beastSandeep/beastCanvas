import { GLContext } from "../core/GLContext";
import { Texture2D } from "../core/Texture2D";
import { UniformValue } from "../types";

export interface EnvironmentState {
  texture: Texture2D | null;
  intensity: number;
}

const activeEnvs = new WeakMap<GLContext, EnvironmentState>();
const studioCache = new WeakMap<GLContext, Texture2D>();

/**
 * Generates a crisp procedural dark-studio softbox equirectangular reflection
 * map (`256×128`) with zero external assets so metallic materials immediately
 * reflect studio highlights.
 */
export function createStudioEnvironmentTexture(ctx: GLContext): Texture2D {
  const existing = studioCache.get(ctx);
  if (existing) return existing;

  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c2d = canvas.getContext("2d");
  if (c2d) {
    // Rich dark studio vertical sky-to-floor gradient
    const bg = c2d.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#1e293b");
    bg.addColorStop(0.45, "#0f172a");
    bg.addColorStop(0.55, "#111827");
    bg.addColorStop(1, "#020617");
    c2d.fillStyle = bg;
    c2d.fillRect(0, 0, w, h);

    // Overhead warm key softbox
    const g1 = c2d.createRadialGradient(w * 0.35, h * 0.22, 4, w * 0.35, h * 0.22, 54);
    g1.addColorStop(0, "rgba(255, 250, 235, 1.0)");
    g1.addColorStop(0.35, "rgba(253, 230, 138, 0.55)");
    g1.addColorStop(1, "rgba(253, 230, 138, 0.0)");
    c2d.fillStyle = g1;
    c2d.fillRect(0, 0, w, h);

    // Cool cyan rim softbox
    const g2 = c2d.createRadialGradient(w * 0.78, h * 0.36, 2, w * 0.78, h * 0.36, 46);
    g2.addColorStop(0, "rgba(224, 242, 254, 0.95)");
    g2.addColorStop(0.4, "rgba(56, 189, 248, 0.5)");
    g2.addColorStop(1, "rgba(56, 189, 248, 0.0)");
    c2d.fillStyle = g2;
    c2d.fillRect(0, 0, w, h);

    // Subtle magenta accent strip
    const g3 = c2d.createRadialGradient(w * 0.14, h * 0.52, 2, w * 0.14, h * 0.52, 34);
    g3.addColorStop(0, "rgba(244, 114, 182, 0.75)");
    g3.addColorStop(1, "rgba(244, 114, 182, 0.0)");
    c2d.fillStyle = g3;
    c2d.fillRect(0, 0, w, h);
  }

  const tex = new Texture2D(ctx, {
    source: canvas,
    minFilter: "linear",
    magFilter: "linear",
    wrapS: "repeat",
    wrapT: "clamp",
    flipY: true,
    mipmaps: true,
  });
  studioCache.set(ctx, tex);
  return tex;
}

/** Sets the active environment reflection texture for a `GLContext`. */
export function setActiveEnvironment(
  ctx: GLContext,
  texture: Texture2D | null,
  intensity = 0.65,
): void {
  activeEnvs.set(ctx, { texture, intensity });
}

/** Binds the active environment map onto `TEXTURE10` and returns shader uniforms. */
export function getEnvironmentUniforms(ctx: GLContext): Record<string, UniformValue> {
  const state = activeEnvs.get(ctx);
  if (!state || !state.texture || state.intensity <= 0.001) {
    return { uHasEnvMap: 0, uEnvIntensity: 0 };
  }
  const gl = ctx.gl;
  gl.activeTexture(gl.TEXTURE10);
  gl.bindTexture(gl.TEXTURE_2D, state.texture.handle);
  gl.activeTexture(gl.TEXTURE0);
  return {
    uHasEnvMap: 1,
    uEnvMap: 10,
    uEnvIntensity: state.intensity,
  };
}

/** Disposes cached studio environment map textures for a `GLContext`. */
export function disposeEnvironment(ctx: GLContext): void {
  const studio = studioCache.get(ctx);
  if (studio) {
    studio.dispose();
    studioCache.delete(ctx);
  }
  activeEnvs.delete(ctx);
}
