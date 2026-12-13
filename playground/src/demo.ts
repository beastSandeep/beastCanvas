import { Engine, GLBuffer, Matrix4, Program, Renderer, Shader } from "beast-canvas";

const engine = new Engine();
const gl = engine.gl;

// Triangle $$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$
// --------------- part 1 ---------------
//crating shaders
const vertShader = new Shader("vs");
vertShader.addInput("vec2", "aPosition");
vertShader.addUniform("mat4", "uMVP");
vertShader.setMain(`gl_Position = uMVP * vec4(aPosition, 0.0, 1.0);`);

const fragShader = new Shader("fs");
fragShader.addUniform("vec3", "uColor");
fragShader.addOutput("vec4", "fragColor");
fragShader.setMain(`fragColor = vec4(uColor, 1.0);`);

//creating program
const program = new Program(gl);
program.attachShader(vertShader.compile(gl), fragShader.compile(gl));

program.link();
program.use();

// ---------------part 2 ---------------
// buffers
const triangleVerticiesBuff = new GLBuffer(gl, gl.ARRAY_BUFFER);

const tigVetex = new Float32Array([-0.5, -0.5, 0, 0.5, 0.5, -0.5]);
triangleVerticiesBuff.setData(tigVetex);

program.attribute("aPosition").pointer({
  buffer: triangleVerticiesBuff,
  size: 2,
});

program.uniform("uColor").setVector3(new Float32Array([1, 0, 0.25]));

const scaleMatrix = new Matrix4().scale(1, 1, 1);
const rotatationMatrix = new Matrix4().rotate(45, 0, 0, 1);
const translationMatrix = new Matrix4().translate(0, 1, 0);

const modelMatrix = new Matrix4()
  .set(translationMatrix)
  .multiply(rotatationMatrix)
  .multiply(scaleMatrix);
const viewMatrix = new Matrix4().lookAt(0, 0, 10, 0, 0, 0, 0, 1, 0);
const projectionMatrix = new Matrix4().perspective(30, 800 / 600, 0.1, 100);

const MVP = new Matrix4().set(projectionMatrix).multiply(viewMatrix).multiply(modelMatrix);

program.uniform("uMVP").setMatrix4(MVP.elements);

//drawing
const renderer = new Renderer(gl);
renderer.clear();
renderer.drawArrays(gl.TRIANGLES, 0, tigVetex.length / 2);

// Square $$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$$

// const squareVerticiesBox = new GLBuffer(gl, gl.ARRAY_BUFFER);
