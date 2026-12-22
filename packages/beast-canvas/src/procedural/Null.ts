import { Group, GroupOptions } from "../shapes/Group";

export type NullOptions = GroupOptions;

/**
 * Invisible, zero-draw-call transformable controller node (inspired by Cinema 4D / After Effects `Null`).
 *
 * Use it to rig hierarchies, drive `Field` targets (`new CircleField({ target: control })`),
 * and animate procedural controllers without emitting any GPU draw calls.
 */
export class Null extends Group {
  constructor(options: NullOptions = {}) {
    super({
      ...options,
      name: options.name ?? "Null",
    });
  }
}
