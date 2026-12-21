declare module "svg-parser" {
  export interface TextNode {
    type: "text";
    value: string;
  }

  export interface ElementNode {
    type: "element";
    tagName?: string;
    properties?: Record<string, string | number>;
    children: Array<ElementNode | TextNode | string>;
  }

  export type Node = ElementNode | TextNode;

  export interface RootNode {
    type: "root";
    children: Array<ElementNode | TextNode | string>;
  }

  export function parse(source: string): RootNode;
}
