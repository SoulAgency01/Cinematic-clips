import * as THREE from 'three';
import {
  checkTslCapabilities,
  clampNumber,
  f32Literal,
  hexToLinearRgb,
  TslNodeGraphDescriptor,
  TslRuntimeBindResult,
  TslRuntimeLike,
  TslWebGpuLike,
  vec3Wgsl,
} from './tslCelToon';

export const PARTICLE_POS_VEL_STRIDE_FLOATS = 8 as const;
export const PARTICLE_POS_VEL_STRIDE_BYTES = PARTICLE_POS_VEL_STRIDE_FLOATS * 4;
export const DEFAULT_COMPUTE_WORKGROUP_SIZE = 64 as const;
export const MAX_TSL_COMPUTE_PARTICLES = 1_000_000 as const;

export interface TslParticleComputeConfig {
  /** Total GPU particles supported (`100_000` .. `1_000_000` target tiers). */
  maxParticles: number;
  /** Signed vertical acceleration along +Y in m/s² (negative = downward, e.g. `-9.81`). */
  gravity: number;
  /** Exponential air resistance coefficient (1/s). */
  drag: number;
  /** Spatial frequency scale for deterministic 3D hashed noise turbulence. */
  turbulenceScale: number;
  /** Primary emissive spark tint color (hex). */
  elementColorHex: string;
  turbulenceStrength?: number;
  floorY?: number;
  restitution?: number;
  stretchFactor?: number;
  lifeSec?: number;
  seed?: number;
}

export const DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG: TslParticleComputeConfig = {
  maxParticles: 100_000,
  gravity: -9.81,
  drag: 1.65,
  turbulenceScale: 2.2,
  elementColorHex: '#3bd6ff',
  turbulenceStrength: 4.2,
  floorY: 0.0,
  restitution: 0.46,
  stretchFactor: 0.055,
  lifeSec: 1.6,
  seed: 1337,
};

type ResolvedParticleConfig = Required<TslParticleComputeConfig>;

export interface ParticleStorageLayout {
  posVelStrideFloats: typeof PARTICLE_POS_VEL_STRIDE_FLOATS;
  posVelStrideBytes: number;
  maxParticles: number;
  totalFloats: number;
  totalBytes: number;
  fields: {
    positionX: 0;
    positionY: 1;
    positionZ: 2;
    ageSec: 3;
    velocityX: 4;
    velocityY: 5;
    velocityZ: 6;
    seed: 7;
  };
}

export interface TslParticleComputeSpec extends TslNodeGraphDescriptor {
  workgroupSize: number;
  dispatchWorkgroups: number;
  storageLayout: ParticleStorageLayout;
}

/** Normalizes and validates `TslParticleComputeConfig`. */
export function resolveTslParticleComputeConfig(
  cfg: Partial<TslParticleComputeConfig> = {},
): ResolvedParticleConfig {
  return {
    maxParticles: Math.round(
      clampNumber(
        cfg.maxParticles ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.maxParticles,
        1,
        MAX_TSL_COMPUTE_PARTICLES,
      ),
    ),
    gravity: clampNumber(cfg.gravity ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.gravity, -100, 100),
    drag: clampNumber(cfg.drag ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.drag, 0, 30),
    turbulenceScale: clampNumber(
      cfg.turbulenceScale ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.turbulenceScale,
      0.01,
      64,
    ),
    elementColorHex: cfg.elementColorHex ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.elementColorHex,
    turbulenceStrength: clampNumber(
      cfg.turbulenceStrength ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.turbulenceStrength!,
      0,
      50,
    ),
    floorY: clampNumber(cfg.floorY ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.floorY!, -50, 50),
    restitution: clampNumber(
      cfg.restitution ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.restitution!,
      0,
      0.99,
    ),
    stretchFactor: clampNumber(
      cfg.stretchFactor ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.stretchFactor!,
      0,
      1.0,
    ),
    lifeSec: clampNumber(cfg.lifeSec ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.lifeSec!, 0.05, 30),
    seed: (cfg.seed ?? DEFAULT_TSL_PARTICLE_COMPUTE_CONFIG.seed!) >>> 0,
  };
}

/** Safe synchronous check for `navigator.gpu` availability (SSR/Node/Remotion safe). */
export function isWebGpuSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & {gpu?: unknown};
  return Boolean(nav && 'gpu' in nav && nav.gpu);
}

/** Computes the 32-byte aligned (`posVelStrideFloats = 8`) GPU storage buffer layout. */
export function createParticleStorageLayout(maxParticles: number): ParticleStorageLayout {
  const safeCount = Math.round(clampNumber(maxParticles, 1, MAX_TSL_COMPUTE_PARTICLES));
  return {
    posVelStrideFloats: PARTICLE_POS_VEL_STRIDE_FLOATS,
    posVelStrideBytes: PARTICLE_POS_VEL_STRIDE_BYTES,
    maxParticles: safeCount,
    totalFloats: safeCount * PARTICLE_POS_VEL_STRIDE_FLOATS,
    totalBytes: safeCount * PARTICLE_POS_VEL_STRIDE_BYTES,
    fields: {
      positionX: 0,
      positionY: 1,
      positionZ: 2,
      ageSec: 3,
      velocityX: 4,
      velocityY: 5,
      velocityZ: 6,
      seed: 7,
    },
  };
}

function pcgStep(state: number): number {
  let s = Math.imul(state >>> 0, 747796405) + 2891336453;
  s >>>= 0;
  const shift = ((s >>> 28) + 4) >>> 0;
  const word = Math.imul((s >>> shift) ^ s, 277803737) >>> 0;
  return ((word >>> 22) ^ word) >>> 0;
}

/**
 * Generates a deterministic initial `Float32Array` buffer using `posVelStrideFloats = 8`
 * (`vec4 pos_age` + `vec4 vel_seed`) — zero `Math.random()` calls, safe for Remotion.
 */
export function createDeterministicParticleBuffer(
  cfg: Partial<TslParticleComputeConfig> = {},
): Float32Array {
  const c = resolveTslParticleComputeConfig(cfg);
  const layout = createParticleStorageLayout(c.maxParticles);
  const buf = new Float32Array(layout.totalFloats);
  const inv32 = 1 / 4294967296;

  for (let i = 0; i < c.maxParticles; i++) {
    const h0 = pcgStep(i ^ c.seed);
    const h1 = pcgStep(h0);
    const h2 = pcgStep(h1);
    const h3 = pcgStep(h2);

    const phi = h0 * inv32 * Math.PI * 2;
    const speed = 3.2 + h1 * inv32 * 7.8;
    const elev = 0.25 + h2 * inv32 * 0.95;
    const base = i * PARTICLE_POS_VEL_STRIDE_FLOATS;

    buf[base + 0] = Math.cos(phi) * 0.12;
    buf[base + 1] = c.floorY + 0.95 + (h2 * inv32 - 0.5) * 0.15;
    buf[base + 2] = Math.sin(phi) * 0.12;
    buf[base + 3] = h3 * inv32 * c.lifeSec;
    buf[base + 4] = Math.cos(phi) * speed;
    buf[base + 5] = elev * speed;
    buf[base + 6] = Math.sin(phi) * speed;
    buf[base + 7] = h0 * inv32;
  }

  return buf;
}

/**
 * Builds a Three.js r170+ TSL Compute + `SpriteNodeMaterial` specification for
 * GPU-simulated sparks (`@workgroup_size(64)`, `posVelStrideFloats = 8`).
 */
export function createTslComputeSparksSpec(
  cfg: Partial<TslParticleComputeConfig> = {},
): TslParticleComputeSpec {
  const c = resolveTslParticleComputeConfig(cfg);
  const layout = createParticleStorageLayout(c.maxParticles);
  const elementRgb = hexToLinearRgb(c.elementColorHex);
  const dispatchWorkgroups = Math.ceil(c.maxParticles / DEFAULT_COMPUTE_WORKGROUP_SIZE);

  return {
    presetId: 'tsl_compute_sparks',
    version: 'r170+',
    targetMaterial: 'ComputeNode',
    workgroupSize: DEFAULT_COMPUTE_WORKGROUP_SIZE,
    dispatchWorkgroups,
    storageLayout: layout,
    entryPoints: {
      computeNode: 'compute_sparks_step',
      positionNode: 'spark_sprite_pos',
      colorNode: 'spark_sprite_color',
    },
    uniforms: [
      {name: 'uDeltaTime', tslType: 'float', wgslType: 'f32', defaultValue: 1 / 60},
      {name: 'uGravity', tslType: 'float', wgslType: 'f32', defaultValue: c.gravity},
      {name: 'uDrag', tslType: 'float', wgslType: 'f32', defaultValue: c.drag},
      {name: 'uTurbulenceScale', tslType: 'float', wgslType: 'f32', defaultValue: c.turbulenceScale},
      {
        name: 'uTurbulenceStrength',
        tslType: 'float',
        wgslType: 'f32',
        defaultValue: c.turbulenceStrength,
      },
      {name: 'uFloorY', tslType: 'float', wgslType: 'f32', defaultValue: c.floorY},
      {name: 'uRestitution', tslType: 'float', wgslType: 'f32', defaultValue: c.restitution},
      {name: 'uStretchFactor', tslType: 'float', wgslType: 'f32', defaultValue: c.stretchFactor},
      {name: 'uElementColor', tslType: 'color', wgslType: 'vec3<f32>', defaultValue: elementRgb},
    ],
    attributes: [
      {
        name: 'particlePosAge',
        tslApi: 'posAgeBuffer.toAttribute()',
        wgslType: 'vec4<f32>',
        location: 0,
        instanced: true,
      },
      {
        name: 'particleVelSeed',
        tslApi: 'velSeedBuffer.toAttribute()',
        wgslType: 'vec4<f32>',
        location: 1,
        instanced: true,
      },
    ],
    textures: [],
    storageBuffers: [
      {
        name: 'particlesPosVel',
        elementType: 'vec4',
        strideFloats: PARTICLE_POS_VEL_STRIDE_FLOATS,
        strideBytes: PARTICLE_POS_VEL_STRIDE_BYTES,
        count: c.maxParticles,
        access: 'read_write',
      },
    ],
    nodes: [
      {
        id: 'hashed_noise_force',
        op: 'Fn',
        tslApi: 'Fn(([pos, seed]) => hashedNoise3D(pos.mul(uTurbulenceScale), seed).mul(uTurbulenceStrength))',
        wgslType: 'vec3<f32>',
        inputs: ['posAgeBuffer', 'uTurbulenceScale', 'uTurbulenceStrength'],
      },
      {
        id: 'integrate_velocity',
        op: 'mul',
        tslApi: 'vel.add(vec3(0, uGravity, 0).add(hashed_noise_force).mul(dt)).mul(exp(uDrag.negate().mul(dt)))',
        wgslType: 'vec3<f32>',
        inputs: ['velSeedBuffer', 'uGravity', 'hashed_noise_force', 'uDrag', 'uDeltaTime'],
      },
      {
        id: 'floor_bounce',
        op: 'select',
        tslApi: 'select(newPos.y.lessThan(uFloorY), vec3(newPos.x, uFloorY, newPos.z), newPos)',
        wgslType: 'vec3<f32>',
        inputs: ['posAgeBuffer', 'velSeedBuffer', 'uFloorY', 'uRestitution'],
      },
      {
        id: 'compute_sparks_step',
        op: 'Fn',
        tslApi: `Fn(() => updateParticle(instanceIndex)).compute(${c.maxParticles})`,
        wgslType: 'void',
        inputs: ['integrate_velocity', 'floor_bounce'],
        meta: {workgroupSize: DEFAULT_COMPUTE_WORKGROUP_SIZE, dispatchWorkgroups},
      },
      {
        id: 'spark_sprite_pos',
        op: 'add',
        tslApi: 'posAgeBuffer.toAttribute().xyz.add(velSeedBuffer.toAttribute().xyz.mul(uStretchFactor))',
        wgslType: 'vec3<f32>',
        inputs: ['particlePosAge', 'particleVelSeed', 'uStretchFactor'],
      },
      {
        id: 'spark_sprite_color',
        op: 'mix',
        tslApi: 'mix(vec3(1.0, 0.98, 0.92), uElementColor, clamp(ageNorm, 0.0, 1.0))',
        wgslType: 'vec3<f32>',
        inputs: ['uElementColor', 'particlePosAge'],
      },
    ],
    notes: [
      `Storage stride fixed at posVelStrideFloats=${PARTICLE_POS_VEL_STRIDE_FLOATS} (32 bytes = 2x vec4<f32>).`,
      `Dispatch ${dispatchWorkgroups} workgroups at @workgroup_size(64) for ${c.maxParticles} particles.`,
    ],
  };
}

/**
 * Emits a valid WGSL `@compute @workgroup_size(64)` spark simulation kernel plus
 * companion velocity-stretched spark vertex/fragment shaders.
 */
export function emitParticleComputeWgsl(cfg: Partial<TslParticleComputeConfig> = {}): string {
  const c = resolveTslParticleComputeConfig(cfg);
  const elementRgb = hexToLinearRgb(c.elementColorHex);

  return `// ============================================================================
// AuraCinema3D — TSL GPU Particle Compute + Spark Stretch (WGSL)
// Preset: tsl_compute_sparks | Max Particles: ${c.maxParticles} | Stride: ${PARTICLE_POS_VEL_STRIDE_FLOATS} floats
// ============================================================================

struct Particle {
  pos_age: vec4<f32>,  // xyz = world position, w = age (sec)
  vel_seed: vec4<f32>, // xyz = velocity (m/s), w = normalized seed [0,1)
};

struct SparkSimUniforms {
  dt: f32,
  gravity: f32,
  drag: f32,
  turbulence_scale: f32,
  turbulence_strength: f32,
  floor_y: f32,
  restitution: f32,
  stretch_factor: f32,
  element_color: vec3<f32>,
  life_sec: f32,
  max_particles: u32,
  seed: u32,
  time_sec: f32,
  _pad0: f32,
};

@group(0) @binding(0) var<storage, read_write> particles: array<Particle>;
@group(0) @binding(1) var<uniform> params: SparkSimUniforms;

fn sim_defaults_hint() -> SparkSimUniforms {
  return SparkSimUniforms(
    0.016667,
    ${f32Literal(c.gravity)},
    ${f32Literal(c.drag)},
    ${f32Literal(c.turbulenceScale)},
    ${f32Literal(c.turbulenceStrength)},
    ${f32Literal(c.floorY)},
    ${f32Literal(c.restitution)},
    ${f32Literal(c.stretchFactor)},
    ${vec3Wgsl(elementRgb)},
    ${f32Literal(c.lifeSec)},
    ${c.maxParticles}u,
    ${c.seed}u,
    0.0,
    0.0
  );
}

fn pcg_u32(v_in: u32) -> u32 {
  var state = v_in * 747796405u + 2891336453u;
  let word = ((state >> ((state >> 28u) + 4u)) ^ state) * 277803737u;
  return (word >> 22u) ^ word;
}

fn hash31_u(cell: vec3<i32>, seed_u: u32) -> f32 {
  let h = pcg_u32(bitcast<u32>(cell.x) * 73856093u ^ bitcast<u32>(cell.y) * 19349663u ^ bitcast<u32>(cell.z) * 83492791u ^ seed_u);
  return f32(h) / 4294967296.0;
}

fn hashed_noise_3d(p: vec3<f32>, seed_u: u32) -> f32 {
  let i = vec3<i32>(floor(p));
  let f = fract(p);
  let u = f * f * (vec3<f32>(3.0) - 2.0 * f);

  let n000 = hash31_u(i + vec3<i32>(0, 0, 0), seed_u);
  let n100 = hash31_u(i + vec3<i32>(1, 0, 0), seed_u);
  let n010 = hash31_u(i + vec3<i32>(0, 1, 0), seed_u);
  let n110 = hash31_u(i + vec3<i32>(1, 1, 0), seed_u);
  let n001 = hash31_u(i + vec3<i32>(0, 0, 1), seed_u);
  let n101 = hash31_u(i + vec3<i32>(1, 0, 1), seed_u);
  let n011 = hash31_u(i + vec3<i32>(0, 1, 1), seed_u);
  let n111 = hash31_u(i + vec3<i32>(1, 1, 1), seed_u);

  let nx00 = mix(n000, n100, u.x);
  let nx10 = mix(n010, n110, u.x);
  let nx01 = mix(n001, n101, u.x);
  let nx11 = mix(n011, n111, u.x);
  return mix(mix(nx00, nx10, u.y), mix(nx01, nx11, u.y), u.z) * 2.0 - 1.0;
}

fn turbulence_force(world_pos: vec3<f32>, seed_u: u32) -> vec3<f32> {
  let sp = world_pos * params.turbulence_scale + vec3<f32>(0.0, params.time_sec * 0.65, 0.0);
  let fx = hashed_noise_3d(sp + vec3<f32>(13.1, 0.0, 0.0), seed_u);
  let fy = hashed_noise_3d(sp + vec3<f32>(0.0, 29.7, 0.0), seed_u + 17u);
  let fz = hashed_noise_3d(sp + vec3<f32>(0.0, 0.0, 47.3), seed_u + 31u);
  return vec3<f32>(fx, fy, fz) * params.turbulence_strength;
}

@compute @workgroup_size(${DEFAULT_COMPUTE_WORKGROUP_SIZE})
fn cs_sparks_step(@builtin(global_invocation_id) gid: vec3<u32>) {
  let idx = gid.x;
  if (idx >= params.max_particles) {
    return;
  }

  var p = particles[idx];
  var pos = p.pos_age.xyz;
  var age = p.pos_age.w + params.dt;
  var vel = p.vel_seed.xyz;
  let p_seed = p.vel_seed.w;
  let seed_u = params.seed ^ idx;

  // Deterministic respawn when particle exceeds its life cycle
  if (age >= params.life_sec) {
    let gen = u32(max(floor(params.time_sec / max(params.life_sec, 0.05)), 0.0));
    let r0 = f32(pcg_u32(seed_u ^ (gen * 1664525u))) / 4294967296.0;
    let r1 = f32(pcg_u32(seed_u + 1013904223u ^ gen)) / 4294967296.0;
    let r2 = f32(pcg_u32(seed_u + 22695477u ^ gen)) / 4294967296.0;
    let phi = r0 * 6.2831853;
    let spd = 3.2 + r1 * 7.8;
    pos = vec3<f32>(cos(phi) * 0.12, params.floor_y + 0.95, sin(phi) * 0.12);
    vel = vec3<f32>(cos(phi) * spd, (0.28 + r2 * 0.95) * spd, sin(phi) * spd);
    age = age - params.life_sec * floor(age / max(params.life_sec, 0.05));
  }

  // Gravity + deterministic hashed noise force-field + exponential drag
  let accel = vec3<f32>(0.0, params.gravity, 0.0) + turbulence_force(pos, seed_u);
  let damping = exp(-max(params.drag, 0.0) * params.dt);
  vel = (vel + accel * params.dt) * damping;
  pos = pos + vel * params.dt;

  // Floor bounce with tangential friction
  if (pos.y < params.floor_y) {
    pos.y = params.floor_y;
    if (vel.y < 0.0) {
      vel.y = -vel.y * params.restitution;
      vel.x = vel.x * 0.86;
      vel.z = vel.z * 0.86;
    }
  }

  particles[idx].pos_age = vec4<f32>(pos, age);
  particles[idx].vel_seed = vec4<f32>(vel, p_seed);
}

// Companion velocity-stretched spark quad shader
struct SparkRenderIn {
  @location(0) quad_uv: vec2<f32>,
  @builtin(instance_index) instance_id: u32,
};

struct SparkRenderOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) age_norm: f32,
};

@group(1) @binding(0) var<uniform> u_vp: mat4x4<f32>;
@group(1) @binding(1) var<uniform> u_cam_pos: vec3<f32>;

@vertex
fn vs_spark_stretch(in: SparkRenderIn) -> SparkRenderOut {
  var out: SparkRenderOut;
  let p = particles[in.instance_id];
  let center = p.pos_age.xyz;
  let vel = p.vel_seed.xyz;
  let speed = length(vel);
  let fwd = select(vec3<f32>(0.0, 1.0, 0.0), vel / speed, speed > 1e-4);
  let to_cam = normalize(u_cam_pos - center + vec3<f32>(0.0, 0.0, 0.0001));
  let side = normalize(cross(fwd, to_cam) + vec3<f32>(0.0001, 0.0, 0.0));

  let centered = in.quad_uv - vec2<f32>(0.5, 0.5);
  let half_len = 0.04 + speed * params.stretch_factor;
  let half_width = 0.014;
  let world_pos = center + fwd * (centered.y * half_len) + side * (centered.x * half_width);

  out.clip_pos = u_vp * vec4<f32>(world_pos, 1.0);
  out.uv = in.quad_uv;
  out.age_norm = clamp(p.pos_age.w / max(params.life_sec, 0.05), 0.0, 1.0);
  return out;
}

@fragment
fn fs_spark_stretch(in: SparkRenderOut) -> @location(0) vec4<f32> {
  let d = length((in.uv - vec2<f32>(0.5, 0.5)) * vec2<f32>(2.4, 1.4));
  let core = exp(-d * d * 4.5);
  let life_fade = clamp(1.0 - in.age_norm, 0.0, 1.0);
  let col = mix(params.element_color, vec3<f32>(1.0, 0.98, 0.92), clamp(core * 0.8, 0.0, 1.0));
  return vec4<f32>(col * 1.4, core * life_fade);
}
`;
}

// ============================================================================
// Optional Runtime Binder for Dynamic `three/tsl` + `three/webgpu`
// ============================================================================

export interface TslParticleBindOptions {
  webgpuModule?: TslWebGpuLike | null;
}

export interface TslParticleRuntimeUniforms {
  dt: unknown;
  gravity: unknown;
  drag: unknown;
  turbulenceScale: unknown;
  turbulenceStrength: unknown;
  floorY: unknown;
  restitution: unknown;
  stretchFactor: unknown;
  elementColor: unknown;
}

const PARTICLE_REQUIRED_TSL = [
  'Fn',
  'uniform',
  'color',
  'vec3',
  'vec4',
  'float',
  'exp',
  'hash',
  'clamp',
  'mix',
  'select',
  'instancedArray',
  'instanceIndex',
];

/**
 * Attempts to bind a live Three.js r170+ GPU ComputeNode + `SpriteNodeMaterial`
 * using `posVelStrideFloats = 8` (`2 x vec4` storage arrays) and `@workgroup_size(64)`.
 */
export function tryBindThreeTslComputeSparks(
  tslModule: TslRuntimeLike | null | undefined,
  cfg: Partial<TslParticleComputeConfig> = {},
  options: TslParticleBindOptions = {},
): TslRuntimeBindResult<TslParticleRuntimeUniforms> {
  const resolved = resolveTslParticleComputeConfig(cfg);
  const descriptor = createTslComputeSparksSpec(resolved);
  const wgsl = emitParticleComputeWgsl(resolved);

  const cap = checkTslCapabilities(tslModule, PARTICLE_REQUIRED_TSL);
  if (!cap.ok || !tslModule) {
    return {
      bound: false,
      presetId: 'tsl_compute_sparks',
      reason: `TSL runtime unavailable or missing symbols [${cap.missing.join(', ')}]; returning compute spec + WGSL fallback.`,
      material: null,
      computeNode: null,
      outputNode: null,
      uniforms: null,
      descriptor,
      wgsl,
    };
  }

  const {
    Fn,
    uniform,
    color,
    vec3,
    vec4,
    float: tslFloat,
    exp,
    hash,
    clamp,
    mix,
    select,
    length,
    instancedArray,
    instanceIndex,
  } = tslModule;

  const uDt = uniform(1 / 60);
  const uGravity = uniform(resolved.gravity);
  const uDrag = uniform(resolved.drag);
  const uTurbulenceScale = uniform(resolved.turbulenceScale);
  const uTurbulenceStrength = uniform(resolved.turbulenceStrength);
  const uFloorY = uniform(resolved.floorY);
  const uRestitution = uniform(resolved.restitution);
  const uStretchFactor = uniform(resolved.stretchFactor);
  const uElementColor = uniform(new THREE.Color(resolved.elementColorHex));

  // Two vec4 storage arrays per particle match posVelStrideFloats = 8 (32 bytes)
  const posAgeBuffer = instancedArray(resolved.maxParticles, 'vec4');
  const velSeedBuffer = instancedArray(resolved.maxParticles, 'vec4');

  const simFn = Fn(() => {
    const posAge = posAgeBuffer.element(instanceIndex);
    const velSeed = velSeedBuffer.element(instanceIndex);

    const pos = posAge.xyz;
    const age = posAge.w.add(uDt);
    const vel = velSeed.xyz;

    const turbSeed = instanceIndex.add(pos.x.mul(uTurbulenceScale)).add(pos.z.mul(uTurbulenceScale));
    const turb = vec3(
      hash(turbSeed.add(11)).sub(0.5),
      hash(turbSeed.add(37)).sub(0.5),
      hash(turbSeed.add(73)).sub(0.5),
    )
      .mul(2.0)
      .mul(uTurbulenceStrength);

    const accel = vec3(0.0, uGravity, 0.0).add(turb);
    const damping = exp(uDrag.negate().mul(uDt));
    const nextVelRaw = vel.add(accel.mul(uDt)).mul(damping);
    const nextPosRaw = pos.add(nextVelRaw.mul(uDt));

    const hitFloor = nextPosRaw.y.lessThan(uFloorY);
    const bouncedPos = select(hitFloor, vec3(nextPosRaw.x, uFloorY, nextPosRaw.z), nextPosRaw);
    const bouncedVel = select(
      hitFloor,
      vec3(nextVelRaw.x.mul(0.86), nextVelRaw.y.negate().mul(uRestitution), nextVelRaw.z.mul(0.86)),
      nextVelRaw,
    );

    posAge.assign(vec4(bouncedPos, age));
    velSeed.assign(vec4(bouncedVel, velSeed.w));
  });

  const computeCall = simFn();
  const computeNode =
    typeof computeCall?.compute === 'function'
      ? computeCall.compute(resolved.maxParticles)
      : computeCall;

  const SpriteMatCtor = options.webgpuModule?.SpriteNodeMaterial;
  let material: unknown = null;
  if (typeof SpriteMatCtor === 'function') {
    const mat = new SpriteMatCtor({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const posAttr = posAgeBuffer.toAttribute();
    const velAttr = velSeedBuffer.toAttribute();
    mat.positionNode = posAttr.xyz;
    mat.scaleNode = vec3(
      tslFloat(0.03),
      tslFloat(0.04).add(length(velAttr.xyz).mul(uStretchFactor)),
      tslFloat(1.0),
    );
    mat.colorNode = mix(color(new THREE.Color('#fffaf0')), uElementColor, clamp(posAttr.w.div(resolved.lifeSec), 0.0, 1.0));
    material = mat;
  }

  return {
    bound: true,
    presetId: 'tsl_compute_sparks',
    reason: material
      ? `Bound GPU ComputeNode (${resolved.maxParticles} particles, wg=64) + SpriteNodeMaterial.`
      : `Bound GPU ComputeNode (${resolved.maxParticles} particles, wg=64; pass webgpuModule for SpriteNodeMaterial).`,
    material,
    computeNode,
    outputNode: computeNode,
    uniforms: {
      dt: uDt,
      gravity: uGravity,
      drag: uDrag,
      turbulenceScale: uTurbulenceScale,
      turbulenceStrength: uTurbulenceStrength,
      floorY: uFloorY,
      restitution: uRestitution,
      stretchFactor: uStretchFactor,
      elementColor: uElementColor,
    },
    descriptor,
    wgsl,
  };
}
