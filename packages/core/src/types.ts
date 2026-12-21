// Public types of the gmv core. The core does not depend on the DOM: it runs in a page, in a Worker and in Node (tests).

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // [w, x, y, z]

export interface Bounds {
  min: number[];
  max: number[];
}

/** Decoded texture: either RGBA pixels or an ImageBitmap (PNG/JPG via the browser). */
export interface DecodedImage {
  width: number;
  height: number;
  rgba?: Uint8Array;
  bitmap?: ImageBitmap;
  name?: string;
}

/** A byte source that can be opened as an archive (File in the browser, a named Blob in Node). */
export type BlobFile = Blob & { readonly name: string; readonly webkitRelativePath?: string };

/** File-like object: a regular File, an archive entry or an already decoded texture. */
export interface VFile {
  readonly name: string;
  /** Path inside an archive / folder (lower case, "/"). */
  readonly path?: string;
  readonly archive?: Archive;
  readonly webkitRelativePath?: string;
  arrayBuffer(): Promise<ArrayBuffer>;
  /** If set, this is an already decoded image (for example from a TXD). */
  readonly decoded?: DecodedImage;
}

export interface ArchiveEntry {
  path: string;
  size?: number;
}

export interface Archive {
  readonly name: string;
  /** Archive plugin id: 'zip', 'bsa', 'folder'… */
  readonly kind: string;
  readonly version: number;
  readonly entries: ArchiveEntry[];
  /** Full path -> entry. */
  readonly index: Map<string, ArchiveEntry>;
  /** Path without extension -> texture entry. */
  readonly byKey: Map<string, ArchiveEntry>;
  /** File name -> entry (for the "Game folder"). */
  readonly byBase?: Map<string, ArchiveEntry>;
  lookup(path: string): ArchiveEntry | null;
  read(entry: ArchiveEntry): Promise<Uint8Array>;
  fileOf(entry: ArchiveEntry): VFile;
  /** Source file of the entry ("Game folder" only): to open an archive lying in the folder. */
  blobOf?(entry: ArchiveEntry): BlobFile | null;
  /** Texture at the exact path from the model, even if it is not in the list (archives with hashed names: Far Cry 2). */
  findTexture?(path: string): ArchiveEntry | null;
}

/** Map channel: path/file name and channel number (0 R, 1 G, 2 B, 3 A). */
export interface ChannelRef { map: string; channel: 0 | 1 | 2 | 3; image?: DecodedImage }
/**
 * PBR surface. The metal/rough scheme (glTF, BeamNG, SnowRunner) or spec/gloss (Arma _smdi, MudRunner __s_d):
 * gloss = 1 − roughness, specular is the non-metal specular strength.
 */
export interface SurfaceInfo {
  roughness?: ChannelRef;
  gloss?: ChannelRef;
  metallic?: ChannelRef;
  ao?: ChannelRef;
  specular?: ChannelRef;
  roughnessFactor?: number;
  metallicFactor?: number;
  /** Specular strength without a map (0..1; 0.5 ≈ F0 0.04). */
  specularFactor?: number;
  /** Where it came from (for the label): "BeamNG", "Arma _smdi"… */
  source?: string;
}

export interface Mesh {
  name: string;
  /** Texture/material name as written in the model. */
  texture: string;
  shader?: string;
  /** Material name (assimp/HPL). */
  material?: string;
  vertexCount: number;
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  /** 4 bone indices per vertex (float, for WebGL attributes). */
  bone: Float32Array;
  weight: Float32Array;
  indices: Uint16Array | Uint32Array;
  skinned: boolean;
  /** Color without a texture (RenderWare). */
  color?: number[];
  /** Embedded texture (Quake MDL, GoldSrc). */
  image?: DecodedImage;
  /** Per-frame vertex animation: pos/nor change in place. */
  dynamic?: boolean;
  frames?: { pos: Float32Array[]; nor: Float32Array[] };
  /** Candidate material paths (Source .vmt). */
  materialPaths?: string[];
  /** Submaterial number (CryEngine). */
  matId?: number;
  /** Normal map as written in the model or material (path/name); empty means it is looked up from the diffuse name. */
  normalMap?: string;
  /** Embedded normal map. */
  normalImage?: DecodedImage;
  /** PBR surface: roughness, metalness, AO, specular (maps and multipliers). */
  surface?: SurfaceInfo;
  /** Alpha-tested transparency from the texture alpha (grates, foliage, decals), independent of the global toggle. */
  alphaTest?: boolean;
  /** Helper geometry (light planes, render-target screens): hidden by default. */
  defaultHidden?: boolean;
  /** Second UV set: coordinates in the lightmap (Model.lightmap). */
  uv2?: Float32Array;
  /** Per-vertex opacity (0..1): a terrain layer over the base, drawn after opaque meshes with blending. */
  vertexAlpha?: Float32Array;
  /** Baked per-vertex lighting: RGB(A) bytes, 128 = unchanged (×2 multiplication, as in Black Box). */
  vertexShade?: Uint8Array;
  /**
   * Terrain layer map (a Model.terrainLayers layer number per texel, over the mesh UV 0..1): up close, instead of a single color
   * map (image), repeating layer textures tinted by it are drawn.
   */
  terrainIndex?: { width: number; height: number; data: Uint8Array };
  /** Screen-space reflection and refraction (water, Source refracting glass): drawn after the scene from its snapshot. */
  screenFx?: ScreenFx;
  /**
   * Detail textures (X-Ray): up close the color map, stretched over a whole level, gets its small-scale pattern from repeating
   * textures, multiplied in (color × detail × multiply).
   */
  detail?: MeshDetail;
}

/** Detail textures over a mesh: one, or up to four mixed by the weights of a mask (X-Ray terrain: `<texture>_mask`, RGBA). */
export interface MeshDetail {
  /** The detail textures, all of one size (a texture array on the GPU); meshes sharing a level's details share the array. */
  images: DecodedImage[];
  /** Mask over the mesh UV: R, G, B, A are the weights of images 0–3 (normalized to their sum). Without it, images[0] only. */
  mask?: DecodedImage;
  /** Repeats of the detail textures per mesh UV unit. */
  scale: number;
  /** Multiplier of color × detail: 2 in X-Ray (a detail texture is grey 0.5 on average). */
  multiply: number;
  /** Names, for details. */
  names?: string[];
}

/** Screen surface parameters: water (planar reflection, refraction, depth fog) or glass (refraction). */
export interface ScreenFx {
  kind: 'water' | 'glass';
  /** Surface plane in model coordinates: n·p = d (for water reflection). */
  plane?: [number, number, number, number];
  /** Refraction color (what is under water / behind glass) and reflection color (for glass, the $envmaptint environment highlight), 0..1. */
  refractTint: number[];
  reflectTint?: number[];
  /** Distortion strength from the normal map: a fraction of the screen. */
  refract: number;
  reflect?: number;
  /** Underwater fog: color 0..1, start and end in model units. */
  fog?: { color: number[]; start: number; end: number };
  /** Normal map scrolling over time (UV/sec). */
  scroll?: [number, number];
  /** Without support: color and opacity of a translucent layer. */
  fallback: { color: number[]; opacity: number };
}

/** Terrain surface layers: textures of one size and display parameters. */
export interface TerrainLayers {
  /** Layer textures (one size, power of two). */
  images: DecodedImage[];
  /** Texture repeat period in model units (along the mesh X and Z coordinates). */
  period: number[];
  /** 0..1: how much the layer is tinted by the mesh color map. */
  tint: number[];
  /** Average color of the layer texture (0..1), for tinting. */
  mean: Array<[number, number, number]>;
  /** Distance at which layers fade into the color map. */
  fade: number;
  /** Layer normals (same size as images): RG = XY of the tangent normal (DirectX), A = AO. */
  normals?: DecodedImage[];
  /** Medium scale: variation textures (own size), period, strength, average color. */
  middle?: DecodedImage[];
  midPeriod?: number[];
  midBlend?: number[];
  midMean?: Array<[number, number, number]>;
  /** Names (for details). */
  names?: string[];
}

/** Baked level lighting (one map per model): brightness in R, UV is Mesh.uv2. */
export interface Lightmap {
  width: number;
  height: number;
  /** Brightness, 1 byte per pixel (or RGB, 3 bytes, with rgb). */
  data: Uint8Array;
  /** Color map (Source): RGB8. */
  rgb?: boolean;
  /** Brightness multiplier for display. */
  scale?: number;
  /**
   * Lightmaps for the three directions of the Source bump basis (bump lightmaps), same format and layout as data:
   * light is blended by the normal from the normal map. Faces without bump get a copy of data.
   */
  bump?: [Uint8Array, Uint8Array, Uint8Array];
}

/** assimp-style animation keys: [time, value]. */
export type Keys<T> = Array<[number, T]>;
export interface NodeChannel {
  pos: Keys<number[]> | null;
  rot: Keys<number[]> | null;
  scl: Keys<number[]> | null;
  /** Additive track as an offset (translation + rotation [w,x,y,z]): applied this way when the animation is a layer over another. */
  add?: { pos: Keys<number[]> | null; rot: Keys<number[]> | null };
}

/** Layer over the main node animation: additive channels are added, others replace the pose (within the mask). */
export interface NodeLayer {
  motion: NodeMotion;
  /** Fixed frame of the layer (aim pose: the middle frame of the direction grid); none means it plays over time. */
  frame?: number;
  /** Node numbers the layer may change; none means all. */
  mask?: ReadonlySet<number>;
  /** Only complement: the layer does not touch nodes that have a channel in the main animation (NPC weapon grip is its own). */
  fill?: boolean;
  /**
   * The layer is a pose grid (frame = row·cols + column), for example aim directions: x is the column, y the row
   * (fractional: 4 neighbouring frames are blended). Overrides frame.
   */
  grid?: { cols: number; rows: number; x: number; y: number };
}

export interface MotionBase {
  name: string;
  /** Duration, seconds. */
  duration: number;
  /** Frame count (for the list label). */
  frames?: number;
  /** Where the animation comes from: 'model' or a file name. */
  source?: string;
  /** Animation from a long list (Metro: thousands of files): data is read on selection. */
  load?(): Promise<Motion>;
}
/** Node animation (assimp, NIF, MD5, PSA, Cast, GoldSrc). */
export interface NodeMotion extends MotionBase {
  kind: 'node';
  tps: number;
  chan: Map<number, NodeChannel>;
  /** Layers on top (aiming, breathing). */
  layers?: NodeLayer[];
  /** Animations that can be used as a layer (for selection in the UI; may be loaded on selection). */
  layerPool?: NodeMotion[];
  /** Names from layerPool picked as the default layer. */
  layerAuto?: string[];
  /**
   * Parametric animation blending (Source sequences: movement direction): a cols×rows grid of animations
   * (index = row·cols + column), x/y are fractional positions; the phase is shared, so animations of different length stay in step.
   */
  blend?: NodeBlend;
  /** How to apply this animation as a layer (frame, mask): set by the engine. */
  asLayer?: (m: NodeMotion) => Omit<NodeLayer, 'motion'>;
}
export interface NodeBlend {
  motions: NodeMotion[];
  cols: number;
  rows: number;
  x: number;
  y: number;
  /** Axis parameters (for the slider label): name and values at the grid edges. */
  params?: Array<{ name: string; start: number; end: number }>;
}
/** Per-frame vertex animation (MD2/MD3/MDL). */
export interface VertexMotion extends MotionBase {
  kind: 'vertex';
  start: number;
  count: number;
  fps: number;
}
/** X-Ray track (OGF/OMF/SDK): quantized per-frame quaternions and positions. */
export interface XrayTrack {
  rot: Int16Array;
  trans: Float32Array;
  constT?: boolean;
}
/** X-Ray animation (@gmvjs/xray-v1): quantized tracks, body parts (S_SMPARAMS). */
export interface XrayMotion extends MotionBase {
  kind: 'xray';
  frames: number;
  /** Tracks by model bone number; a gap means the bone is not animated (it stays in the bind pose). */
  tracks: XrayTrack[];
  /** Body part (legs, torso, head) or "effect", if the animation does not drive the whole skeleton. */
  part?: string;
  /** Animations of other body parts playing at the same time (legs + torso): bones without their own track take it from them. */
  layers?: XrayMotion[];
}
/**
 * Animation kinds by the kind field; narrowing by `m.kind` works. Kinds live in the core because JSR does not allow
 * packages to augment it with `declare module` (an application still can).
 */
export interface MotionKinds { node: NodeMotion; vertex: VertexMotion; xray: XrayMotion }
export type Motion = MotionKinds[keyof MotionKinds];

/** A skeleton that can compute a pose. Matrices are column-major Float32, 16 per bone. */
export interface SkeletonRuntime {
  readonly n: number;
  readonly parent: number[];
  readonly skin: Float32Array;
  readonly worldV: Float32Array[];
  readonly skinV: Float32Array[];
  pose(motion: Motion | null, time: number, loop: boolean, invert?: boolean): void;
}

/** Scene of repeated models (level objects): for exporting as references instead of merged geometry. */
export interface InstancedScene {
  /** Numbers of model meshes built from instances (replaced by references on export). */
  meshes: number[];
  /** Prototypes: parts with the model mesh number used for texture and material. */
  protos: Array<{ name: string; parts: Array<{ mesh: number; pos: Float32Array; nor: Float32Array; uv: Float32Array; indices: Uint32Array }> }>;
  /** Pose: 4×4 matrix by rows (row vector × M, translation in the last row), in model coordinates. */
  placements: InstancePlacement[];
}

/** Where an instance part lives in the merged mesh: mesh number, vertices and indices. */
export interface PlacementRange { mesh: number; part: number; vStart: number; vCount: number; iStart: number; iCount: number }

export interface InstancePlacement {
  proto: number;
  name: string;
  pose: number[];
  /** Group in the scene layers (object class: STATICPROP, O_ENTITY…). */
  group?: string;
  /** Hidden by the user: not drawn and not exported. */
  hidden?: boolean;
  /** Parts in merged meshes (for hiding, highlighting, picking and rotation). */
  ranges?: PlacementRange[];
}

/** A choice for rebuilding the model: id, label, options and current value. */
export interface ModelOption { id: string; label: string; values: Array<{ id: string; label: string }>; value: string }

export interface Model {
  meshes: Mesh[];
  /** Model instances inside the scene (Metro level.bin). */
  instances?: InstancedScene;
  /** Level lightmap (Metro level.lmap_pc). */
  lightmap?: Lightmap;
  /** Terrain surface layers (Mesh.terrainIndex). */
  terrainLayers?: TerrainLayers;
  skeleton: SkeletonRuntime | null;
  motions: Motion[];
  bounds: Bounds;
  /** Left-handed system (X-Ray): mirror Z for display. */
  flipZ?: boolean;
  defaultZUp?: boolean;
  cameraYaw?: number;
  /**
   * 2D content (images, sprites of 2D games) laid out as flat quads on the XY plane: shown face-on without
   * lighting, without the grid, textures magnified without smoothing (pixels stay sharp).
   */
  view2d?: boolean;
  /** Lines for the "Details" panel. */
  info: string[];
  /** Vertex animation: update mesh pos/nor for time t. */
  animate?(motion: Motion | null, t: number, loop: boolean): void;
  /** Quaternion sign fitting for the animation. */
  detectInvert?(motion: Motion): boolean;
  /** Loading external animations (.omf/.psa/.md5anim/.cast). */
  loadMotions?(file: VFile): Promise<Motion[]>;
  /** Arbitrary data for texture resolvers (.mtl name and the like). */
  meta?: Record<string, unknown>;
  /**
   * View settings the format can rebuild (wheels, vinyl, NFS World paint color): a list of choices with their current
   * value. Changing a value reloads with LoadContext.options (the camera is kept).
   */
  options?: ModelOption[];
  /** Green channel direction of the game's normal maps: 'dx' (Y down, Direct3D, the default) or 'gl' (Y up). */
  normalY?: 'gl' | 'dx';
  /**
   * A world too big to load at once (open-world maps): the viewer reports its camera, the stream adds and removes
   * chunks of meshes around it (terrain at a level of detail by distance, the content of cells near the camera).
   */
  stream?: ModelStream;
}

/** The viewer's camera in model coordinates, as a streamed model gets it. */
export interface StreamView {
  eye: number[];
  /** Unit view direction. */
  dir: number[];
  /** Vertical field of view, radians; width / height. */
  fovY: number;
  aspect: number;
  /** Fly mode (orbit views of the whole world should not load detail). */
  fly: boolean;
}

/** Where a stream puts its chunks: the viewer's renderer. A chunk replaces one with the same id. */
export interface StreamSink {
  add(id: string, meshes: Mesh[]): void;
  remove(id: string): void;
  /** Progress line for the user (loading cells…). */
  status?(text: string): void;
}

export interface ModelStream {
  /** Model units per metre (UE: 100): near plane, fly speed. */
  unitsPerMeter?: number;
  /** A good first eye position and view target for flying (model coordinates). */
  home?: { eye: number[]; target: number[] };
  /** Begin streaming into the sink (after the base model is shown). */
  start(sink: StreamSink): void;
  /** The camera moved (the viewer calls it a few times a second). */
  update(view: StreamView): void;
  /** Stop loading and drop everything (another model is opened). */
  dispose(): void;
}

/** "The file contains only an animation" error: the session will try to add it as an animation. */
export class MotionOnlyError extends Error {
  readonly motionOnly = true;
  /**
   * A model to show these animations on when the current one cannot take them (Golem: the character whose blueprint
   * uses this animation set). Gets the load options, so model options keep working while this file stays the main one.
   */
  constructor(message: string, readonly fallback?: (options: Readonly<Record<string, string>>) => Promise<Model | null>) { super(message); }
}
