import { GLContext } from "../core/GLContext";
import { Scene } from "../scene/Scene";
import { Shape } from "../shapes/Shape";
import { Camera } from "./Camera";

export class Renderer {
  constructor(
    private ctx: GLContext,
    // options: RendererOptions = {},
  ) {}

  render(scene: Scene, camera = new Camera()): void {
    const gl = this.ctx.gl;
    gl.viewport(0, 0, this.ctx.pixelWidth, this.ctx.pixelHeight);

    // Ensure depthMask is true before clearing so the depth buffer actually resets
    gl.depthMask(true);
    this.ctx.clear(scene.background);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    const view = camera.getViewMatrix();
    const viewProj = camera.getViewProjection(this.ctx.width, this.ctx.height);
    const ve = view.elements;

    const entries = scene.shapes
      .filter((s) => s.visible && s.opacity > 0)
      .map((shape: Shape) => {
        const modelMatrix = shape.transform.getMatrix();
        const me = modelMatrix.elements;
        // View-space Z of shape origin (more negative = farther from camera)
        const viewZ = ve[2] * me[12] + ve[6] * me[13] + ve[10] * me[14] + ve[14];
        return { shape, modelMatrix, viewZ, opaque: shape.isOpaque() };
      });

    // Pass 1: Opaque 3D meshes (e.g. Cube) write depth so front faces occlude back faces
    gl.depthMask(true);
    for (const entry of entries) {
      if (entry.opaque) {
        entry.shape.draw(this.ctx, entry.modelMatrix, viewProj);
      }
    }

    // Pass 2: Transparent & SDF anti-aliased shapes sorted by renderOrder then back-to-front
    gl.depthMask(false);
    const transparent = entries
      .filter((e) => !e.opaque)
      .sort((a, b) => a.shape.renderOrder - b.shape.renderOrder || a.viewZ - b.viewZ);
    for (const entry of transparent) {
      entry.shape.draw(this.ctx, entry.modelMatrix, viewProj);
    }

    gl.depthMask(true);
  }
}
