import { Cylinder, CylinderOptions } from "./Cylinder";

export interface ConeOptions extends Omit<CylinderOptions, "radiusTop" | "radiusBottom"> {
  /** Base radius of the cone (defaults to `70`). */
  radius?: number;
}

/**
 * 3D Cone primitive built on `Cylinder` (`radiusTop = 0`) with full Blinn-Phong lighting
 * and Solid / Wireframe / Vertex / Normals view modes.
 */
export class Cone extends Cylinder {
  constructor(options: ConeOptions = {}) {
    super({
      ...options,
      radiusTop: 0,
      radiusBottom: options.radius ?? 70,
      height: options.height ?? 150,
    });
  }
}
