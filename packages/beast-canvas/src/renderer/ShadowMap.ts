import { GLContext } from "../core/GLContext";
import { Matrix4 } from "../core/math/Matrix";
import { Program } from "../core/Program";
import { UniformValue } from "../types";

const DEPTH_VERT = /* glsl */ `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPosition;
uniform mat4 uLightMVP;
void main() {
  gl_Position = uLightMVP * vec4(aPosition, 1.0);
}
`;

const DEPTH_FRAG = /* glsl */ `#version 300 es
precision highp float;
void main() {
  // Depth is written automatically into the DEPTH_COMPONENT24 attachment
}
`;

export interface ShadowMapOptions {
  /** Shadow map resolution (square). Defaults to `2048`. */
  resolution?: number;
}

/**
 * WebGL2 depth-only shadow map FBO (`DEPTH_COMPONENT24`) supporting soft
 * 3×3 PCF shadows for directional and spot `Light` nodes.
 */
export class ShadowMap {
  readonly resolution: number;
  private fbo: WebGLFramebuffer | null = null;
  private depthTex: WebGLTexture | null = null;
  private program: Program | null = null;
  private lightProj = new Matrix4();
  private lightView = new Matrix4();
  readonly lightSpaceMatrix = new Matrix4();
  hasShadow = false;
  bias = 0.0025;

  /**
   * Creates a new `ShadowMap`.
   *
   * **Options**
   * - `resolution?`: Shadow map resolution (square). Defaults to `2048`.
   */
  constructor(
    private ctx: GLContext,
    options: ShadowMapOptions = {},
  ) {
    this.resolution = Math.max(256, Math.min(4096, Math.round(options.resolution ?? 2048)));
    this.init();
  }

  get texture(): WebGLTexture | null {
    return this.depthTex;
  }

  private init(): void {
    const gl = this.ctx.gl;
    const fbo = gl.createFramebuffer();
    const tex = gl.createTexture();
    if (!fbo || !tex) return;

    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.DEPTH_COMPONENT24,
      this.resolution,
      this.resolution,
      0,
      gl.DEPTH_COMPONENT,
      gl.UNSIGNED_INT,
      null,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);

    const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (status !== gl.FRAMEBUFFER_COMPLETE) {
      gl.deleteTexture(tex);
      gl.deleteFramebuffer(fbo);
      return;
    }

    this.fbo = fbo;
    this.depthTex = tex;
    this.program = this.ctx.program(DEPTH_VERT, DEPTH_FRAG);
  }

  /** Computes the light-space matrix for either a directional or spot light. */
  configureLight(
    kind: "directional" | "spot",
    pos: [number, number, number],
    dir: [number, number, number],
    coneAngleDeg = 40,
    radius = 1200,
    bias = 0.0025,
  ): void {
    this.bias = bias;
    const target: [number, number, number] = [pos[0] + dir[0] * 300, pos[1] + dir[1] * 300, pos[2] + dir[2] * 300];
    const upY = Math.abs(dir[1]) > 0.96 ? 0 : 1;
    const upZ = Math.abs(dir[1]) > 0.96 ? 1 : 0;

    if (kind === "directional") {
      const ext = Math.max(400, radius * 0.65);
      this.lightProj.setOrtho(-ext, ext, -ext, ext, 10, radius * 3);
      this.lightView.setLookAt(pos[0], pos[1], pos[2], 0, 0, 0, 0, upY, upZ);
    } else {
      this.lightProj.setPerspective(Math.max(15, Math.min(130, coneAngleDeg * 2)), 1, 20, Math.max(200, radius * 2));
      this.lightView.setLookAt(pos[0], pos[1], pos[2], target[0], target[1], target[2], 0, upY, upZ);
    }

    this.lightSpaceMatrix.set(this.lightProj).multiply(this.lightView);
  }

  /** Begins the depth-only shadow pass (clears depth buffer & binds shadow FBO). */
  begin(): Program | null {
    if (!this.fbo || !this.program) return null;
    const gl = this.ctx.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, this.resolution, this.resolution);
    gl.colorMask(false, false, false, false);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    this.program.use();
    return this.program;
  }

  /** Ends the shadow pass and restores color writes. */
  end(): void {
    const gl = this.ctx.gl;
    gl.colorMask(true, true, true, true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.hasShadow = true;
  }

  /** Binds the shadow map depth texture onto `TEXTURE9` and returns shader uniforms. */
  getUniforms(): Record<string, UniformValue> {
    if (!this.hasShadow || !this.depthTex) {
      return { uHasShadow: 0 };
    }
    const gl = this.ctx.gl;
    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, this.depthTex);
    gl.activeTexture(gl.TEXTURE0);
    return {
      uHasShadow: 1,
      uShadowMap: 9,
      uLightSpaceMatrix: this.lightSpaceMatrix,
      uShadowBias: this.bias,
    };
  }

  dispose(): void {
    const gl = this.ctx.gl;
    if (this.depthTex) gl.deleteTexture(this.depthTex);
    if (this.fbo) gl.deleteFramebuffer(this.fbo);
    this.program?.dispose();
    this.depthTex = null;
    this.fbo = null;
    this.program = null;
  }
}
