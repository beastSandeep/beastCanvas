import { Group, GroupOptions, Rect, SolidColorInput, Txt } from "beast-canvas";

export interface GlowingBadgeOptions extends GroupOptions {
  text: string;
  color?: SolidColorInput;
  textColor?: SolidColorInput;
  width?: number;
  height?: number;
}

/**
 * Example composite custom component extending `Group`.
 * Combines a rounded `Rect` background, subtle bloom, and centered `Txt`.
 */
export class GlowingBadge extends Group {
  readonly bg: Rect;
  readonly label: Txt;

  constructor(options: GlowingBadgeOptions) {
    super(options);
    const width = options.width ?? Math.max(140, options.text.length * 16 + 44);
    const height = options.height ?? 54;
    const color = options.color ?? "#33a6ff";

    this.bg = new Rect({
      name: `${this.name}-bg`,
      width,
      height,
      radius: height * 0.5,
      fill: "#141824",
      stroke: color,
      strokeWidth: 2.5,
    });
    this.bg.fx.bloom(0.35);

    this.label = new Txt({
      name: `${this.name}-label`,
      text: options.text,
      fontSize: 22,
      fontWeight: 700,
      fill: options.textColor ?? "#f8fafc",
    });

    this.add(this.bg, this.label);
  }

  setText(next: string): this {
    this.label.text(next);
    return this;
  }
}
