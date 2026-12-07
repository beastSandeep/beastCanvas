export class Shader {
  private attributes: string[] = [];
  private uniforms: string[] = [];
  private mats: string[] = [];

  public mainFuncSource = "";

  constructor(public type: "vert" | "frag") {}

  addAttribute(type: string, name: string) {
    this.attributes.push(`attribute ${type} ${name};`);
  }

  addUniform(type: string, name: string) {
    this.uniforms.push(`uniform ${type} ${name};`);
  }

  addMat(type: string, name: string) {
    this.mats.push(`uniform ${type} ${name};`);
  }

  setMainFunc(source: string) {
    this.mainFuncSource = source;
  }

  get source(): string {
    return `
      ${this.type === "frag" ? "precision mediump float;" : ""}

      ${this.attributes.join("\n")}
      ${this.uniforms.join("\n")}
      ${this.mats.join("\n")}

      void main() {
        ${this.mainFuncSource}
      }
    `;
  }
}
