import * as THREE from 'three';
import {
  checkTslCapabilities,
  clampNumber,
  f32Literal,
  TslNodeGraphDescriptor,
  TslRuntimeBindResult,
  TslRuntimeLike,
  TslWebGpuLike,
  vec3Wgsl,
} from './tslCelToon';

export interface Vat3Config {
  bboxMin: readonly [number, number, number];
  bboxMax: readonly [number, number, number];
  frameCount: number;
  fps: number;
  /** Houdini / Blender VAT 3.0 reserves UV0 for albedo and UV1 (`uv1`) for vertex lookup. */
  uvChannel: 1;
  packNormalsInAlpha: boolean;
  loop?: boolean;
  currentFrame?: number;
  coordinateSpace?: 'houdini_yup' | 'blender_zup';
}

export const DEFAULT_VAT3_CONFIG: Vat3Config = {
  bboxMin: [-1.5, -0.5, -1.5],
  bboxMax: [1.5, 2.8, 1.5],
  frameCount: 120,
  fps: 30,
  uvChannel: 1,
  packNormalsInAlpha: true,
  loop: true,
  currentFrame: 0,
  coordinateSpace: 'houdini_yup',
};

type ResolvedVat3Config = Required<Vat3Config>;

/** Normalizes and validates a `Vat3Config`. */
export function resolveVat3Config(cfg: Partial<Vat3Config> = {}): ResolvedVat3Config {
  const rawMin = cfg.bboxMin ?? DEFAULT_VAT3_CONFIG.bboxMin;
  const rawMax = cfg.bboxMax ?? DEFAULT_VAT3_CONFIG.bboxMax;
  const bboxMin: readonly [number, number, number] = [
    Number.isFinite(rawMin[0]) ? rawMin[0] : -1,
    Number.isFinite(rawMin[1]) ? rawMin[1] : -1,
    Number.isFinite(rawMin[2]) ? rawMin[2] : -1,
  ];
  const bboxMax: readonly [number, number, number] = [
    Math.max(bboxMin[0] + 1e-4, Number.isFinite(rawMax[0]) ? rawMax[0] : 1),
    Math.max(bboxMin[1] + 1e-4, Number.isFinite(rawMax[1]) ? rawMax[1] : 1),
    Math.max(bboxMin[2] + 1e-4, Number.isFinite(rawMax[2]) ? rawMax[2] : 1),
  ];

  return {
    bboxMin,
    bboxMax,
    frameCount: Math.max(1, Math.round(clampNumber(cfg.frameCount ?? DEFAULT_VAT3_CONFIG.frameCount, 1, 16384))),
    fps: clampNumber(cfg.fps ?? DEFAULT_VAT3_CONFIG.fps, 1, 240),
    uvChannel: 1,
    packNormalsInAlpha: cfg.packNormalsInAlpha ?? DEFAULT_VAT3_CONFIG.packNormalsInAlpha,
    loop: cfg.loop ?? DEFAULT_VAT3_CONFIG.loop!,
    currentFrame: Math.max(0, Number.isFinite(cfg.currentFrame) ? cfg.currentFrame! : 0),
    coordinateSpace: cfg.coordinateSpace ?? DEFAULT_VAT3_CONFIG.coordinateSpace!,
  };
}

/**
 * Pure deterministic frame-to-VAT coordinate mapper for Remotion frame scrubbing.
 * Aligns V lookup to the half-texel row center `(frameIndex + 0.5) / frameCount`.
 */
export function computeVatFrameCoordinates(
  frame: number,
  cfg: Partial<Vat3Config> = {},
): {frameIndex: number; normalizedTime: number; vTexelCenter: number} {
  const c = resolveVat3Config(cfg);
  const rawIndex = Math.floor(Math.max(0, frame));
  const frameIndex = c.loop
    ? ((rawIndex % c.frameCount) + c.frameCount) % c.frameCount
    : Math.min(c.frameCount - 1, rawIndex);
  const normalizedTime = frameIndex / Math.max(1, c.frameCount);
  const vTexelCenter = (frameIndex + 0.5) / Math.max(1, c.frameCount);
  return {frameIndex, normalizedTime, vTexelCenter};
}

/**
 * Enforces mandatory Houdini/Blender VAT 3.0 sampling settings (`NearestFilter`,
 * no mipmaps, `NoColorSpace`, `channel = 1`) on a loaded EXR/HalfFloat texture.
 */
export function configureVatTextureSampling(tex: THREE.Texture | null | undefined): void {
  if (!tex) return;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.channel = 1;
  tex.needsUpdate = true;
}

/**
 * Builds a Three.js r170+ TSL Node Graph Descriptor for Houdini/Blender VAT 3.0
 * Half-Float EXR vertex animation playback with deterministic `uv1` Nearest sampling
 * and tangent-frame reconstruction.
 */
export function createTslVatDescriptor(
  cfg: Partial<Vat3Config> = {},
): TslNodeGraphDescriptor {
  const c = resolveVat3Config(cfg);

  return {
    presetId: 'tsl_vat_cloth',
    version: 'r170+',
    targetMaterial: 'MeshStandardNodeMaterial',
    entryPoints: {
      positionNode: 'vat_displaced_position',
      normalNode: 'vat_reconstructed_normal',
    },
    uniforms: [
      {name: 'uBboxMin', tslType: 'vec3', wgslType: 'vec3<f32>', defaultValue: c.bboxMin},
      {name: 'uBboxMax', tslType: 'vec3', wgslType: 'vec3<f32>', defaultValue: c.bboxMax},
      {name: 'uFrameCount', tslType: 'float', wgslType: 'f32', defaultValue: c.frameCount},
      {name: 'uFps', tslType: 'float', wgslType: 'f32', defaultValue: c.fps},
      {name: 'uCurrentFrame', tslType: 'float', wgslType: 'f32', defaultValue: c.currentFrame},
    ],
    attributes: [
      {name: 'position', tslApi: 'positionLocal', wgslType: 'vec3<f32>', location: 0},
      {name: 'uv1', tslApi: 'uv(1)', wgslType: 'vec2<f32>', location: 1, channel: 1},
      {name: 'normal', tslApi: 'normalLocal', wgslType: 'vec3<f32>', location: 2},
      {name: 'tangent', tslApi: 'attribute("tangent")', wgslType: 'vec4<f32>', location: 3},
    ],
    textures: [
      {
        name: 'vatPosTex',
        filter: 'NearestFilter',
        generateMipmaps: false,
        colorSpace: 'NoColorSpace',
        channel: 1,
        formatNote: c.packNormalsInAlpha
          ? 'HalfFloat EXR RGBA: RGB = normalized bbox displacement, A = packed octahedral normal'
          : 'HalfFloat EXR RGB: normalized bbox displacement',
      },
      ...(c.packNormalsInAlpha
        ? []
        : [
            {
              name: 'vatNormalTex',
              filter: 'NearestFilter' as const,
              generateMipmaps: false,
              colorSpace: 'NoColorSpace' as const,
              channel: 1,
              formatNote: 'HalfFloat EXR RGB: object-space vertex normal',
            },
          ]),
    ],
    storageBuffers: [],
    nodes: [
      {
        id: 'vat_frame_index',
        op: 'floor',
        tslApi: c.loop
          ? 'mod(floor(uCurrentFrame), uFrameCount)'
          : 'clamp(floor(uCurrentFrame), 0.0, uFrameCount.sub(1.0))',
        wgslType: 'f32',
        inputs: ['uCurrentFrame', 'uFrameCount'],
      },
      {
        id: 'vat_v_offset',
        op: 'div',
        tslApi: 'vat_frame_index.add(0.5).div(uFrameCount)',
        wgslType: 'f32',
        inputs: ['vat_frame_index', 'uFrameCount'],
        comment: 'Half-texel row alignment prevents NearestFilter boundary shimmer',
      },
      {
        id: 'vat_lookup_uv',
        op: 'vec2',
        tslApi: 'vec2(uv(1).x, fract(uv(1).y.add(vat_v_offset)))',
        wgslType: 'vec2<f32>',
        inputs: ['uv1', 'vat_v_offset'],
      },
      {
        id: 'vat_tex_sample',
        op: 'texture',
        tslApi: 'texture(vatPosTex, vat_lookup_uv)',
        wgslType: 'vec4<f32>',
        inputs: ['vatPosTex', 'vat_lookup_uv'],
      },
      {
        id: 'vat_world_displacement',
        op: 'mix',
        tslApi: 'mix(uBboxMin, uBboxMax, vat_tex_sample.xyz)',
        wgslType: 'vec3<f32>',
        inputs: ['uBboxMin', 'uBboxMax', 'vat_tex_sample'],
      },
      {
        id: 'vat_displaced_position',
        op: 'add',
        tslApi: 'positionLocal.add(vat_world_displacement)',
        wgslType: 'vec3<f32>',
        inputs: ['positionLocal', 'vat_world_displacement'],
      },
      {
        id: 'vat_reconstructed_normal',
        op: 'Fn',
        tslApi: c.packNormalsInAlpha
          ? 'Fn(() => unpackAlphaNormal(vat_tex_sample.a))'
          : 'Fn(() => normalize(texture(vatNormalTex, vat_lookup_uv).xyz.mul(2.0).sub(1.0)))',
        wgslType: 'vec3<f32>',
        inputs: [c.packNormalsInAlpha ? 'vat_tex_sample' : 'vatNormalTex', 'vat_lookup_uv'],
      },
      {
        id: 'vat_tangent_frame',
        op: 'Fn',
        tslApi: 'Fn(() => orthonormalTBN(vat_reconstructed_normal, tangent))',
        wgslType: 'mat3x3<f32>',
        inputs: ['vat_reconstructed_normal', 'tangent'],
        comment: 'Gram-Schmidt orthonormal TBN reconstructed per vertex from frame normal',
      },
    ],
    notes: [
      `Coordinate space: ${c.coordinateSpace} | UV channel: uv${c.uvChannel} | Frame count: ${c.frameCount} @ ${c.fps} fps.`,
      'Texture filtering MUST stay NearestFilter with mipmaps disabled so neighboring cloth vertices never blend.',
    ],
  };
}

/**
 * Emits a valid WGSL VAT 3.0 vertex displacement + tangent-frame reconstruction module.
 */
export function emitTslVatWgsl(cfg: Partial<Vat3Config> = {}): string {
  const c = resolveVat3Config(cfg);
  const zUpFlag = c.coordinateSpace === 'blender_zup' ? 1 : 0;
  const loopFlag = c.loop ? 1 : 0;
  const packFlag = c.packNormalsInAlpha ? 1 : 0;

  return `// ============================================================================
// AuraCinema3D — TSL VAT 3.0 Half-Float EXR Decoder (WGSL)
// Preset: tsl_vat_cloth | Frames: ${c.frameCount} @ ${f32Literal(c.fps)} fps | uv${c.uvChannel}
// ============================================================================

struct Vat3Uniforms {
  bbox_min: vec3<f32>,
  frame_count: f32,
  bbox_max: vec3<f32>,
  current_frame: f32,
  fps: f32,
  pack_normals_in_alpha: f32,
  z_up_to_y_up: f32,
  loop_playback: f32,
};

struct VatVertexIn {
  @location(0) position: vec3<f32>,
  @location(1) uv1: vec2<f32>,
  @location(2) normal: vec3<f32>,
  @location(3) tangent: vec4<f32>,
};

struct VatVertexOut {
  @builtin(position) clip_pos: vec4<f32>,
  @location(0) world_normal: vec3<f32>,
  @location(1) world_tangent: vec3<f32>,
  @location(2) world_bitangent: vec3<f32>,
  @location(3) displacement: vec3<f32>,
};

@group(0) @binding(0) var<uniform> u_vat: Vat3Uniforms;
@group(0) @binding(1) var<uniform> u_mvp: mat4x4<f32>;
@group(0) @binding(2) var<uniform> u_model: mat4x4<f32>;
@group(0) @binding(3) var vat_pos_tex: texture_2d<f32>;
@group(0) @binding(4) var vat_nearest_sampler: sampler;
@group(0) @binding(5) var vat_norm_tex: texture_2d<f32>;

fn vat_default_uniforms_hint() -> Vat3Uniforms {
  return Vat3Uniforms(
    ${vec3Wgsl(c.bboxMin)},
    ${f32Literal(c.frameCount)},
    ${vec3Wgsl(c.bboxMax)},
    ${f32Literal(c.currentFrame)},
    ${f32Literal(c.fps)},
    ${f32Literal(packFlag)},
    ${f32Literal(zUpFlag)},
    ${f32Literal(loopFlag)}
  );
}

// Octahedral 2D [0,1] -> unit 3D normal decode (Cigolle et al. 2014)
fn octahedral_decode(e_unit: vec2<f32>) -> vec3<f32> {
  let f = e_unit * 2.0 - vec2<f32>(1.0, 1.0);
  var n = vec3<f32>(f.x, f.y, 1.0 - abs(f.x) - abs(f.y));
  let t = max(-n.z, 0.0);
  let sx = select(t, -t, n.x >= 0.0);
  let sy = select(t, -t, n.y >= 0.0);
  n = vec3<f32>(n.x + sx, n.y + sy, n.z);
  return normalize(n + vec3<f32>(0.0, 0.0001, 0.0));
}

// Decodes Houdini VAT 3.0 packed 2-channel normal stored in Half-Float EXR alpha
fn unpack_alpha_normal(packed_alpha: f32) -> vec3<f32> {
  let clamped = clamp(packed_alpha, 0.0, 0.9999);
  let q = clamped * 256.0;
  let oct_x = floor(q) / 255.0;
  let oct_y = fract(q);
  return octahedral_decode(vec2<f32>(oct_x, oct_y));
}

fn convert_axis_space(v: vec3<f32>) -> vec3<f32> {
  // Optional Blender Z-up -> Three.js Y-up transform
  let y_up = vec3<f32>(v.x, v.z, -v.y);
  return select(v, y_up, u_vat.z_up_to_y_up > 0.5);
}

fn reconstruct_tangent_frame(n_obj: vec3<f32>, raw_tangent: vec4<f32>) -> mat3x3<f32> {
  let n = normalize(n_obj + vec3<f32>(0.0, 0.0001, 0.0));
  let t_raw = raw_tangent.xyz;
  let t_ortho = normalize((t_raw - n * dot(n, t_raw)) + vec3<f32>(0.0001, 0.0, 0.0));
  let b = normalize(cross(n, t_ortho)) * select(1.0, raw_tangent.w, abs(raw_tangent.w) > 0.1);
  return mat3x3<f32>(t_ortho, b, n);
}

@vertex
fn vs_vat_cloth(in: VatVertexIn) -> VatVertexOut {
  var out: VatVertexOut;

  let safe_frames = max(u_vat.frame_count, 1.0);
  let raw_idx = floor(max(u_vat.current_frame, 0.0));
  let wrapped_idx = raw_idx - safe_frames * floor(raw_idx / safe_frames);
  let clamped_idx = min(raw_idx, safe_frames - 1.0);
  let frame_idx = select(clamped_idx, wrapped_idx, u_vat.loop_playback > 0.5);

  // Normalized frame coordinate aligned to half-texel center for NearestFilter
  let v_frame = (frame_idx + 0.5) / safe_frames;
  let vat_uv = vec2<f32>(in.uv1.x, fract(in.uv1.y + v_frame));

  // Level-0 Nearest lookup prevents filtering between adjacent mesh vertices or frames
  let vat_pos_sample = textureSampleLevel(vat_pos_tex, vat_nearest_sampler, vat_uv, 0.0);
  let decoded_disp = mix(u_vat.bbox_min, u_vat.bbox_max, vat_pos_sample.xyz);
  let local_disp = convert_axis_space(decoded_disp);
  let displaced_local = in.position + local_disp;

  var decoded_norm: vec3<f32>;
  if (u_vat.pack_normals_in_alpha > 0.5) {
    decoded_norm = convert_axis_space(unpack_alpha_normal(vat_pos_sample.a));
  } else {
    let vat_n_sample = textureSampleLevel(vat_norm_tex, vat_nearest_sampler, vat_uv, 0.0);
    decoded_norm = normalize(convert_axis_space(vat_n_sample.xyz * 2.0 - vec3<f32>(1.0)));
  }

  let tbn = reconstruct_tangent_frame(decoded_norm, in.tangent);
  let model_mat3 = mat3x3<f32>(u_model[0].xyz, u_model[1].xyz, u_model[2].xyz);

  out.clip_pos = u_mvp * vec4<f32>(displaced_local, 1.0);
  out.world_tangent = normalize(model_mat3 * tbn[0]);
  out.world_bitangent = normalize(model_mat3 * tbn[1]);
  out.world_normal = normalize(model_mat3 * tbn[2]);
  out.displacement = (u_model * vec4<f32>(local_disp, 0.0)).xyz;
  return out;
}
`;
}

// ============================================================================
// Optional Runtime Binder for Dynamic `three/tsl` + `three/webgpu`
// ============================================================================

export interface TslVatBindOptions {
  webgpuModule?: TslWebGpuLike | null;
  vatPosTexture?: THREE.Texture | null;
  vatNormalTexture?: THREE.Texture | null;
}

export interface TslVatRuntimeUniforms {
  bboxMin: unknown;
  bboxMax: unknown;
  frameCount: unknown;
  fps: unknown;
  currentFrame: unknown;
}

const VAT_REQUIRED_TSL = [
  'Fn',
  'uniform',
  'vec2',
  'vec3',
  'float',
  'floor',
  'fract',
  'mix',
  'clamp',
  'normalize',
  'texture',
  'uv',
  'positionLocal',
];

/**
 * Attempts to bind a live Three.js r170+ TSL VAT 3.0 `positionNode` + `normalNode`
 * onto a `MeshStandardNodeMaterial`. Configures `NearestFilter` on any supplied textures.
 */
export function tryBindThreeTslVatMaterial(
  tslModule: TslRuntimeLike | null | undefined,
  cfg: Partial<Vat3Config> = {},
  options: TslVatBindOptions = {},
): TslRuntimeBindResult<TslVatRuntimeUniforms> {
  const resolved = resolveVat3Config(cfg);
  const descriptor = createTslVatDescriptor(resolved);
  const wgsl = emitTslVatWgsl(resolved);

  configureVatTextureSampling(options.vatPosTexture);
  configureVatTextureSampling(options.vatNormalTexture);

  const cap = checkTslCapabilities(tslModule, VAT_REQUIRED_TSL);
  if (!cap.ok || !tslModule || !options.vatPosTexture) {
    const missingReason = !cap.ok
      ? `TSL runtime missing symbols [${cap.missing.join(', ')}]`
      : 'vatPosTexture not provided';
    return {
      bound: false,
      presetId: 'tsl_vat_cloth',
      reason: `${missingReason}; returning descriptor + WGSL fallback.`,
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
    vec2,
    vec3,
    float: tslFloat,
    floor,
    fract,
    mix,
    clamp,
    abs,
    max,
    mod,
    normalize,
    texture,
    uv,
    positionLocal,
  } = tslModule;

  const uBboxMin = uniform(new THREE.Vector3(...resolved.bboxMin));
  const uBboxMax = uniform(new THREE.Vector3(...resolved.bboxMax));
  const uFrameCount = uniform(resolved.frameCount);
  const uFps = uniform(resolved.fps);
  const uCurrentFrame = uniform(resolved.currentFrame);

  const computeVatUv = Fn(() => {
    const rawIdx = floor(max(uCurrentFrame, tslFloat(0.0)));
    const frameIdx = resolved.loop && typeof mod === 'function'
      ? mod(rawIdx, uFrameCount)
      : clamp(rawIdx, tslFloat(0.0), uFrameCount.sub(1.0));
    const vOffset = frameIdx.add(0.5).div(max(uFrameCount, 1.0));
    const uv1 = uv(1);
    return vec2(uv1.x, fract(uv1.y.add(vOffset)));
  });

  const vatPosNode = Fn(() => {
    const vatSample = texture(options.vatPosTexture, computeVatUv());
    const disp = mix(uBboxMin, uBboxMax, vatSample.xyz);
    return positionLocal.add(disp);
  })();

  const vatNormalNode = Fn(() => {
    const vatUv = computeVatUv();
    if (!resolved.packNormalsInAlpha && options.vatNormalTexture) {
      return normalize(texture(options.vatNormalTexture, vatUv).xyz.mul(2.0).sub(1.0));
    }
    const packedA = clamp(texture(options.vatPosTexture, vatUv).a, 0.0, 0.9999);
    const q = packedA.mul(256.0);
    const octUv = vec2(floor(q).div(255.0), fract(q)).mul(2.0).sub(1.0);
    const nz = tslFloat(1.0).sub(abs(octUv.x)).sub(abs(octUv.y));
    return normalize(vec3(octUv.x, octUv.y, nz));
  })();

  const NodeMatCtor = options.webgpuModule?.MeshStandardNodeMaterial ?? options.webgpuModule?.MeshBasicNodeMaterial;
  let material: unknown = null;
  if (typeof NodeMatCtor === 'function') {
    const mat = new NodeMatCtor();
    mat.positionNode = vatPosNode;
    mat.normalNode = vatNormalNode;
    material = mat;
  }

  return {
    bound: true,
    presetId: 'tsl_vat_cloth',
    reason: material
      ? 'Bound VAT 3.0 positionNode + normalNode onto WebGPU NodeMaterial.'
      : 'Bound VAT 3.0 positionNode + normalNode (pass webgpuModule to instantiate NodeMaterial).',
    material,
    computeNode: null,
    outputNode: vatPosNode,
    uniforms: {
      bboxMin: uBboxMin,
      bboxMax: uBboxMax,
      frameCount: uFrameCount,
      fps: uFps,
      currentFrame: uCurrentFrame,
    },
    descriptor,
    wgsl,
  };
}
