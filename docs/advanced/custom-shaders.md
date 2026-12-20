# Custom Per-Shape Shaders

Attach any custom GLSL ES 3.0 fragment shader directly to **any shape** via `shaders`:

## Simple Shader String

```ts
import { Circle } from "beast-canvas";
import invertShader from "./invert.glsl?raw";

const circle = new Circle({
  radius: 100,
  fill: "#20b2aa",
  shaders: invertShader,
});
scene.add(circle);
```

## Shader With Custom Uniforms

```ts
import { Circle, Color, Vector2 } from "beast-canvas";
import myShader from "./myShader.glsl?raw";

const circle = new Circle({
  radius: 100,
  fill: "#20b2aa",
  shaders: {
    fragment: myShader,
    uniforms: {
      myFloat: 0.5,
      myVec2: new Vector2(2, 5),
      myColor: Color.hex("#33a6ff"),
    },
  },
});
scene.add(circle);
```

## Automatically Injected Default Uniforms & Varyings

`#include` directives are automatically stripped, and these are injected if not already declared:

```glsl
in vec2 screenUV;
in vec2 sourceUV;
in vec2 destinationUV;

out vec4 outColor;

uniform float time;
uniform float deltaTime;
uniform float framerate;
uniform int frame;
uniform vec2 resolution;
uniform sampler2D sourceTexture;
uniform sampler2D destinationTexture;
uniform mat4 sourceMatrix;
uniform mat4 destinationMatrix;
```

Example `invert.glsl`:

```glsl
#version 300 es
precision highp float;

void main() {
  vec4 c = texture(sourceTexture, sourceUV);
  outColor = vec4(1.0 - c.rgb, c.a);
}
```
