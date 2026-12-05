import { version } from "beast-canvas";

console.log("Beast Canvas version:", version);

import { Person } from "beast-canvas";
import type { PersonOptions, PersonStatus } from "beast-canvas";

const options: PersonOptions = {
  name: "Sandeep",
  age: 26,
};

const status: PersonStatus = "active";

const person = new Person(options.name);

console.log(person.greet());
console.log(status);

const canvas = document.querySelector<HTMLCanvasElement>("#canvas");

if (!canvas) {
  throw new Error("Canvas not found");
}

const gl = canvas.getContext("webgl");

if (!gl) {
  throw new Error("WebGL is not supported");
}

gl.clearColor(0.1, 1.0, 0.1, 1);
gl.clear(gl.COLOR_BUFFER_BIT);
