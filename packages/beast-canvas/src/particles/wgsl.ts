/**
 * WebGPU WGSL Compute Shader + Additive Instanced Billboard Render Shader
 * for Beast Canvas `ParticleSystem`.
 *
 * Zero CPU readback: `PARTICLE_COMPUTE_WGSL` updates the storage buffer directly
 * on the GPU, and `PARTICLE_RENDER_WGSL` reads the exact same buffer in the vertex stage.
 */

export const MAX_GPU_FORCE_FIELDS = 16;

export const PARTICLE_COMPUTE_WGSL = /* wgsl */ `
struct Particle {
  pos: vec4<f32>,   // xyz = position, w = lifeRatio (0..1)
  vel: vec4<f32>,   // xyz = velocity, w = speed
  color: vec4<f32>, // rgba
  info: vec4<f32>,  // x = age, y = life, z = size, w = seed
};

struct ForceField {
  posRadius: vec4<f32>,   // xyz = position, w = radius (0 = global)
  dirStrength: vec4<f32>, // xyz = direction/axis or boxHalfSize, w = strength
  params: vec4<f32>,      // x = kind, y = falloff, z = enabled, w = boxZ
};

struct SimParams {
  dtTime: vec4<f32>,      // x = dt, y = time, z = count, w = forceCount
  emitter: vec4<f32>,     // xyz = origin, w = emitterRadius
  misc: vec4<f32>,        // x = initialSpeed, y = maxSpeed, z = minLife, w = maxLife
  colorStart: vec4<f32>,
  colorMid: vec4<f32>,
  colorEnd: vec4<f32>,
  forces: array<ForceField, 16>,
};

@group(0) @binding(0) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(1) var<uniform> sim: SimParams;

fn hash11(p: f32) -> f32 {
  var x = fract(p * 0.1031);
  x *= x + 33.33;
  x *= x + x;
  return fract(x);
}

fn hash3(seed: f32) -> vec3<f32> {
  return vec3<f32>(
    hash11(seed + 1.17),
    hash11(seed + 7.31),
    hash11(seed + 13.73)
  ) * 2.0 - vec3<f32>(1.0);
}

fn pseudoCurl(p: vec3<f32>, t: f32) -> vec3<f32> {
  let s = p * 0.0045;
  return vec3<f32>(
    sin(s.y * 2.1 + t * 1.15) - cos(s.z * 1.9 - t * 0.9),
    sin(s.z * 2.3 + t * 0.95) - cos(s.x * 1.8 + t * 1.05),
    sin(s.x * 2.0 - t * 1.08) - cos(s.y * 2.2 + t * 0.85)
  );
}

@compute @workgroup_size(64)
fn cs_main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  let total = u32(sim.dtTime.z);
  if (idx >= total) {
    return;
  }

  let dt = clamp(sim.dtTime.x, 0.0, 0.05);
  let t = sim.dtTime.y;
  var p = particles[idx];

  var pos = p.pos.xyz;
  var vel = p.vel.xyz;
  var age = p.info.x + dt;
  let life = max(p.info.y, 0.2);

  // Deterministic respawn when lifetime expires
  if (age >= life) {
    let rSeed = p.info.w + floor(t * 7.0) * 19.31 + f32(idx) * 0.17;
    let dir = normalize(hash3(rSeed) + vec3<f32>(0.0001));
    let rad = sim.emitter.w * pow(hash11(rSeed + 3.7), 0.5);
    pos = sim.emitter.xyz + dir * rad;
    vel = dir * sim.misc.x * (0.4 + hash11(rSeed + 9.2) * 0.8);
    age = 0.0;
  }

  var acc = vec3<f32>(0.0);
  var dragSum = 0.0;
  let forceCount = u32(sim.dtTime.w);

  for (var i: u32 = 0u; i < forceCount; i = i + 1u) {
    let f = sim.forces[i];
    if (f.params.z < 0.5) {
      continue;
    }

    let kind = i32(f.params.x + 0.5);
    let fPos = f.posRadius.xyz;
    let radius = f.posRadius.w;
    let strength = f.dirStrength.w;
    let falloff = max(f.params.y, 0.25);

    let delta = fPos - pos;
    let dist = length(delta);
    var weight = 1.0;
    if (radius > 0.0 && kind != 7) {
      if (dist >= radius) {
        continue;
      }
      weight = pow(clamp(1.0 - dist / radius, 0.0, 1.0), falloff);
    }

    let toCenter = delta / max(dist, 0.001);

    if (kind == 0) {
      // Attractor
      acc += toCenter * strength * weight;
    } else if (kind == 1) {
      // Repulsor
      acc -= toCenter * strength * weight;
    } else if (kind == 2) {
      // Vortex (swirl around axis)
      let axis = normalize(f.dirStrength.xyz + vec3<f32>(0.0, 0.0001, 0.0));
      let tangent = normalize(cross(axis, -toCenter) + vec3<f32>(0.0001, 0.0, 0.0));
      acc += tangent * strength * weight;
    } else if (kind == 3) {
      // Turbulence (smooth divergence-like 3D sine curl)
      acc += pseudoCurl(pos - fPos, t) * strength * weight;
    } else if (kind == 4 || kind == 8) {
      // Drag / Friction
      dragSum += strength * weight;
    } else if (kind == 5) {
      // Gravity
      let gDir = normalize(f.dirStrength.xyz + vec3<f32>(0.0, -0.0001, 0.0));
      acc += gDir * strength * weight;
    } else if (kind == 6) {
      // Wind
      let wDir = normalize(f.dirStrength.xyz + vec3<f32>(0.0001, 0.0, 0.0));
      acc += wDir * strength * weight;
    } else if (kind == 7) {
      // BoxBounds soft bounce containment
      let hx = max(f.dirStrength.x, 10.0);
      let hy = max(f.dirStrength.y, 10.0);
      let hz = max(f.params.w, 10.0);
      let rel = pos - fPos;
      if (abs(rel.x) > hx) { pos.x = fPos.x + sign(rel.x) * hx; vel.x *= -0.65; }
      if (abs(rel.y) > hy) { pos.y = fPos.y + sign(rel.y) * hy; vel.y *= -0.65; }
      if (abs(rel.z) > hz) { pos.z = fPos.z + sign(rel.z) * hz; vel.z *= -0.65; }
    }
  }

  vel += acc * dt;
  if (dragSum > 0.0) {
    vel *= max(0.0, 1.0 - dragSum * dt);
  }

  let speed = length(vel);
  let maxSpd = max(sim.misc.y, 1.0);
  if (speed > maxSpd) {
    vel = (vel / speed) * maxSpd;
  }
  pos += vel * dt;

  // Color ramp driven by normalized particle speed
  let speedNorm = clamp(speed / maxSpd, 0.0, 1.0);
  var col = mix(sim.colorStart, sim.colorMid, clamp(speedNorm * 2.0, 0.0, 1.0));
  if (speedNorm > 0.5) {
    col = mix(sim.colorMid, sim.colorEnd, clamp((speedNorm - 0.5) * 2.0, 0.0, 1.0));
  }

  let lifeRatio = clamp(age / life, 0.0, 1.0);
  let fade = sin(lifeRatio * 3.14159265);
  col.a = clamp(fade * 1.15, 0.0, 1.0);

  p.pos = vec4<f32>(pos, lifeRatio);
  p.vel = vec4<f32>(vel, speed);
  p.color = col;
  p.info.x = age;
  particles[idx] = p;
}
`;

export const PARTICLE_RENDER_WGSL = /* wgsl */ `
struct Particle {
  pos: vec4<f32>,
  vel: vec4<f32>,
  color: vec4<f32>,
  info: vec4<f32>,
};

struct RenderUniforms {
  viewProj: mat4x4<f32>,
  camRight: vec4<f32>,
  camUp: vec4<f32>,
  extra: vec4<f32>, // x = opacity
};

@group(0) @binding(0) var<storage, read> particles: array<Particle>;
@group(0) @binding(1) var<uniform> u: RenderUniforms;

struct VSOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) color: vec4<f32>,
};

@vertex
fn vs_main(
  @builtin(vertex_index) vid: u32,
  @builtin(instance_index) iid: u32,
) -> VSOut {
  var quad = array<vec2<f32>, 6>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0, -1.0),
    vec2<f32>( 1.0,  1.0),
    vec2<f32>(-1.0, -1.0),
    vec2<f32>( 1.0,  1.0),
    vec2<f32>(-1.0,  1.0),
  );
  let corner = quad[vid];
  let p = particles[iid];
  let size = max(p.info.z, 1.0);
  let worldPos = p.pos.xyz + (u.camRight.xyz * corner.x + u.camUp.xyz * corner.y) * size;

  var out: VSOut;
  out.pos = u.viewProj * vec4<f32>(worldPos, 1.0);
  out.uv = corner;
  out.color = p.color;
  return out;
}

@fragment
fn fs_main(in: VSOut) -> @location(0) vec4<f32> {
  let d = length(in.uv);
  if (d > 1.0) {
    discard;
  }
  let glow = pow(1.0 - d, 2.2);
  let core = smoothstep(0.45, 0.0, d) * 0.65;
  let a = (glow + core) * in.color.a * u.extra.x;
  let rgb = mix(in.color.rgb, vec3<f32>(1.0), core * 0.5);
  return vec4<f32>(rgb * a, a);
}
`;
