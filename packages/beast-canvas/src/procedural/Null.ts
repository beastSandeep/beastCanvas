import { Group, GroupOptions } from "../shapes/Group";

export type NullOptions = GroupOptions;

/**
 * Invisible, zero-draw-call transformable controller node (inspired by Cinema 4D / After Effects `Null`).
 *
 * Use it to rig hierarchies, drive `Field` targets (`new CircleField({ target: control })`),
 * and animate procedural controllers without emitting any GPU draw calls.
 */
export class Null extends Group {
  /**
   * Creates a new `Null`.
   *
   * **Inherited from `NodeOptions`**
   * - `name?`: Human-readable label shown in Scene Graph, `BBox` overlay, and `Debug` logs.
   * - `x?`: World/local X coordinate (px) or reactive getter `() => ...`. Default: `0`
   * - `y?`: World/local Y coordinate (px, +Y is up) or reactive getter `() => ...`. Default: `0`
   * - `z?`: World/local Z coordinate (+Z is toward camera) or reactive getter `() => ...`. Default: `0`
   * - `rotationX?`: Rotation around the X axis in degrees. Default: `0`
   * - `rotationY?`: Rotation around the Y axis in degrees. Default: `0`
   * - `rotationZ?`: Rotation around the Z axis in degrees (CW positive) or reactive getter `() => ...`. Default: `0`
   * - `rotation?`: Shorthand alias for `rotationZ` in degrees or reactive getter `() => ...`. Default: `0`
   * - `scale?`: Uniform scale multiplier, `[sx, sy?, sz?]`, `{ x, y?, z? }`, or 3D `Vector3`. Default: `1`
   * - `pivot?`: Local pivot (`[px, py?, pz?]`, uniform `number`, `{ x, y?, z? }`, or `Vector3`) around which rotation and scaling occur. Default: `(0, 0, 0)`
   * - `opacity?`: Opacity in `[0, 1]` or reactive getter `() => ...`. Multiplies down to all child nodes. Default: `1`
   * - `visible?`: Toggle visibility without removing from the scene graph (supports reactive `() => boolean`). Default: `true`
   * - `renderOrder?`: Draw order bias in the transparent pass (lower draws earlier, e.g. `-1`). Default: `0`
   * - `grow?`: CSS `flex-grow` weight when placed inside a `Layout` or `Group({ layout: true })`. Default: `0`
   * - `margin?`: CSS margin shorthand (`all`, `[v, h]`, or `[top, right, bottom, left]`) inside a flex layout. Default: `0`
   *
   * **Inherited from `ShapeOptions`**
   * - `mask?`: Optional mask texture or shape whose alpha/luminance clips this shape via WebGL2 FBO masking.
   * - `invertMask?`: When `true`, cuts a hole using the mask instead of clipping inside it. Default: `false`
   *
   * **Inherited from `flexLayout`**
   * - `direction?`: CSS flex-direction (`"row" | "row-reverse" | "column" | "column-reverse"`). Defaults to `"row"`.
   * - `gap?`: Space between children: uniform number or `[columnGap, rowGap]`. Defaults to `20`.
   * - `padding?`: CSS padding: `all`, `[vertical, horizontal]`, or `[top, right, bottom, left]`. Defaults to `0`.
   * - `width?`: Explicit container width (auto-fits children when omitted).
   * - `height?`: Explicit container height (auto-fits children when omitted).
   * - `justifyContent?`: CSS `justify-content` along the main axis. Defaults to `"center"`.
   * - `alignItems?`: CSS `align-items` along the cross axis. Defaults to `"center"`.
   * - `alignContent?`: CSS `align-content` when wrapping across multiple lines. Defaults to `"center"`.
   * - `wrap?`: CSS `flex-wrap`. Defaults to `"nowrap"`.
   * - `offsetX?`: Horizontal origin anchor in `-1..1` (`-1` = left, `0` = center, `1` = right). Defaults to `0`.
   * - `offsetY?`: Vertical origin anchor in `-1..1` (`-1` = top, `0` = center, `1` = bottom). Defaults to `0`.
   *
   * **Inherited from `GroupOptions`**
   * - `children?`: Child nodes attached to this group immediately on construction.
   * - `layout?`: Enables CSS Flexbox auto-layout on this `Group` (just like Motion Canvas `layout`). Default: `false`
   */
  constructor(options: NullOptions = {}) {
    super({
      ...options,
      name: options.name ?? "Null",
    });
  }
}
