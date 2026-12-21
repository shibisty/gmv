// Extension interface: an engine is a set of plugins for formats, archives, texture codecs and game presets.
import type { Archive, BlobFile, DecodedImage, Mesh, Model, Motion, VFile } from './types';
import type { TextureLibrary, TextureSource } from './textures';

/** Readiness level (for the badge in the UI). */
export type SupportStatus = 'stable' | 'beta' | 'bridge';

export interface LoadContext {
  /** All files selected together with the main one (.mtl, .bin, .vvd…). */
  readonly files: readonly VFile[];
  /** Open archives and folders. */
  readonly archives: readonly Archive[];
  /** Find a neighbouring file: among the selected ones, then in the same archive folder. */
  sibling(name: string): Promise<ArrayBuffer | null>;
  /** Read an archive file by full path (first match). */
  readPath(path: string): Promise<Uint8Array | null>;
  /** Model.options values chosen by the user (reloading with other wheels, vinyl…). */
  readonly options?: Readonly<Record<string, string>>;
}

export interface AfterLoadContext {
  readonly main: VFile;
  readonly model: Model;
  readonly textures: TextureLibrary;
  addMotions(list: Motion[], source: string): void;
  addTextureDictionary(file: VFile): Promise<void>;
}

export interface FormatPlugin {
  /** Unique id: '<engine>-<format>', for example 'xray-ogf'. */
  id: string;
  title: string;
  engine: string;
  /** Extensions without the dot, lower case. */
  extensions: string[];
  /** Extensionless files the format opens (by path in an archive/folder), for example "media/meshcache/…". */
  pathPattern?: RegExp;
  /** Extensions of external animations a model of this format accepts. */
  motionExtensions?: string[];
  status?: SupportStatus;
  /**
   * Confidence 0..1 from the first 256 bytes of the file. 0 means definitely not this format.
   * Not set: the format is detected by extension only.
   */
  sniff?(head: Uint8Array, name: string): number;
  load(main: VFile, ctx: LoadContext): Promise<Model>;
  /** Find a mesh texture using the engine's rules (.vmt/.mtr/.mtl materials…). */
  resolveTexture?(mesh: Mesh, model: Model, lib: TextureLibrary): Promise<TextureSource | null>;
  /**
   * Mesh maps by the engine's rules when they are not separate normal/PBR files (Metro: "_bump" holds height and specular,
   * normals are computed from height). Returns ready images.
   */
  resolveMaps?(mesh: Mesh, model: Model, lib: TextureLibrary): Promise<EngineMaps | null>;
  /** Load companion files after loading (a same-named .txd, animations from the folder…). */
  afterLoad?(ctx: AfterLoadContext): Promise<void>;
}

/** Maps assembled by the engine: normals (tangent space, Y as in DirectX) and the PBR surface (R AO, G roughness, B metal, A specular). */
export interface EngineMaps {
  normal?: { image: DecodedImage; packing?: 'rgb' | 'rg' | 'ag'; label?: string };
  surface?: { image: DecodedImage; label?: string };
}

export interface ArchivePlugin {
  id: string;
  title: string;
  engine: string;
  extensions: string[];
  /** Extensions of companion files (.dir for IMG, VPK parts) that are not opened on their own. */
  companionExtensions?: string[];
  /** Open such archives automatically when a "Game folder" is chosen (F.E.A.R. Online: dozens of *.arch01 next to Game/). */
  openFromFolder?: boolean | ((head: Uint8Array, name: string) => boolean);
  /** Companion files recognized by name (Silent Hill: the executable SLUS_007.07 that holds the table of SILENT.). */
  companionNames?: RegExp;
  /**
   * The archive holds a whole game (a disc image, an installer, a .zip/.7z of the game): after opening, the archives inside —
   * game archives (openFromFolder) and nested containers (an .iso inside a .7z) — open as in the "Game folder".
   * A function decides by file name (ZIP: a .zip is a container, a .pk3 is a game archive).
   */
  container?: boolean | ((name: string) => boolean);
  /** Inside other containers, only files with such names are tried as nested containers (installers: setup*.exe, not every .exe of a game). */
  nested?: RegExp;
  sniff?(head: Uint8Array, name: string): number;
  /** null: the file is part of another archive (for example *_001.vpk) and is skipped. */
  open(file: BlobFile, siblings: readonly BlobFile[]): Promise<Archive | null>;
}

/**
 * Texture lookup by material name through the engine's material files (.mtr, .mat…), regardless of the model format.
 * Used when the format's own lookup found nothing: for example .lwo/.ase from Doom 3 via assimp + .mtr from pk4.
 */
export interface MaterialResolver {
  id: string;
  resolve(mesh: Mesh, lib: TextureLibrary): Promise<TextureSource | null>;
}

export interface ImageCodec {
  id: string;
  extensions: string[];
  decode(buf: ArrayBuffer, name: string): DecodedImage | Promise<DecodedImage>;
}

export interface TextureDictionaryResult {
  textures: Array<DecodedImage & { name: string }>;
  errors: string[];
}
/** Texture dictionary file (RenderWare .txd). */
export interface TextureDictionaryPlugin {
  id: string;
  extensions: string[];
  parse(buf: ArrayBuffer): TextureDictionaryResult | Promise<TextureDictionaryResult>;
}

/** UI settings for a game preset. */
export interface PresetUi {
  /** Show the "Open archive…" button. */
  archives?: boolean;
  archiveExts?: string[];
  archiveLabel?: string;
  /** External animation button. */
  motionLabel?: string;
  /** The external animation has the same extension as the model (.cast). */
  motionAny?: boolean;
  /** "Z up" toggle. */
  zUp?: boolean;
  /** "Invert rotation" toggle. */
  invertQuat?: boolean;
}

export interface GamePreset {
  id: string;
  /** Group in the list: "Games", "Formats (assimp)"… */
  group: string;
  title: string;
  engine: string;
  /** Ids of the formats the preset opens. */
  formats: string[];
  /** Restrict model extensions (default: all format extensions). */
  extensions?: string[];
  hint?: string;
  status?: SupportStatus;
  ui?: PresetUi;
  /** Game marker files for detection by folder. */
  markers?: string[];
}

/** Export settings field (drawn in the export dialog). */
export interface ExportField {
  id: string;
  label: string;
  type: 'text' | 'number' | 'checkbox' | 'select';
  /** Default value; a function receives the model and file name. */
  default?: string | number | boolean | ((model: Model, baseName: string) => string | number | boolean);
  placeholder?: string;
  hint?: string;
  options?: Array<{ value: string; label: string }>;
  min?: number;
  step?: number;
  /** Show the field only for such models (for example "objects as references" for scenes with instances). */
  when?(model: Model): boolean;
}
export type ExportValues = Record<string, string | number | boolean>;

/** Mesh texture for a writer: the source DDS (copied as is) or a decoded image. */
export interface ExportTexture { name: string; dds?: Uint8Array; image?: DecodedImage | null }

export interface ExportContext {
  /** Preset and engine the model was opened from. */
  preset: GamePreset;
  sourceEngine: string;
  /** Source file name without extension. */
  baseName: string;
  /** Meshes hidden by the user. */
  hidden: ReadonlySet<number>;
  texture(meshIndex: number): Promise<ExportTexture | null>;
}
export interface ExportResult {
  files: Map<string, Uint8Array>;
  report: string[];
  /** Name of the archive to download (without .zip). */
  name: string;
}

/** Where a loaded model can be exported: the target engine/format and its settings. */
export interface ExporterPlugin {
  id: string;
  /** Short name ("X-Ray SDK 0.7 (CoP)"). */
  title: string;
  /** What you get and how to use it. */
  description: string;
  /** Target engine (id) or format ("obj"). */
  target: string;
  /**
   * Source engines the export is intended for; not set: any model fits.
   * A match with the open model's engine moves the option to the top of the list.
   */
  from?: string[];
  /** Only from the listed engines (otherwise the option is not shown). */
  onlyFrom?: boolean;
  fields: ExportField[];
  accepts?(model: Model): boolean;
  run(model: Model, values: ExportValues, ctx: ExportContext): Promise<ExportResult>;
}

export interface EnginePlugin {
  id: string;
  title: string;
  formats?: FormatPlugin[];
  /** Export to this engine's format. */
  exporters?: ExporterPlugin[];
  archives?: ArchivePlugin[];
  codecs?: ImageCodec[];
  dictionaries?: TextureDictionaryPlugin[];
  materials?: MaterialResolver[];
  games?: GamePreset[];
  /** Green channel direction of the engine's normal maps: 'gl' (Y up: id Tech, OpenGL games) or 'dx' (default). */
  normalY?: 'gl' | 'dx';
  /** Texts in other languages (Russian ones are in the plugins' own fields). The registry attaches them with the engine. */
  i18n?: { en?: EngineTexts };
  /** Engine slice by games (pickGames): the full engine it was taken from. */
  base?: EnginePlugin;
  /**
   * Data decompressors by name (`oodle`), for archives of other engines: registered globally when the engine is added
   * (see `decompressor`), so archive readers of one engine can use codecs registered by another.
   */
  decompressors?: Record<string, Decompressor>;
}

/** Decompress `src` to exactly `size` bytes. */
export type Decompressor = (src: Uint8Array, size: number) => Uint8Array;

const DECOMPRESSORS = new Map<string, Decompressor>();
/** A decompressor registered by some engine (`oodle`: the unreal5 engine), or undefined. */
export const decompressor = (name: string): Decompressor | undefined => DECOMPRESSORS.get(name.toLowerCase());
/** Register decompressors (the registry does it for its engines). */
export function registerDecompressors(list: Record<string, Decompressor> | undefined): void {
  for (const [k, f] of Object.entries(list ?? {})) DECOMPRESSORS.set(k.toLowerCase(), f);
}

/** Engine texts in one language: name, preset groups, presets and export options by id. */
export interface EngineTexts {
  title?: string;
  groups?: Record<string, string>;
  presets?: Record<string, { title?: string; hint?: string; archiveLabel?: string; motionLabel?: string }>;
  exporters?: Record<string, { title?: string; description?: string; fields?: Record<string, { label?: string; hint?: string; placeholder?: string }> }>;
}

/** Helper for declaring an engine with type checking. */
export const defineEngine = (e: EnginePlugin): EnginePlugin => e;

/**
 * An engine limited to the chosen games: their presets and the formats they reference (archives, codecs, dictionaries,
 * materials and export: all of them). This is how engine package subpaths work (`@gmvjs/xray-v1/cop`). Two slices of one engine
 * in the same registry are merged.
 */
export function pickGames(engine: EnginePlugin, ...ids: string[]): EnginePlugin {
  const base = engine.base ?? engine;
  const games = (base.games ?? []).filter((g) => ids.includes(g.id));
  const missing = ids.filter((id) => !games.some((g) => g.id === id));
  if (missing.length) throw new Error(`gmv: в движке ${base.id} нет пресетов ${missing.join(', ')}`);
  const used = new Set(games.flatMap((g) => g.formats));
  return { ...base, base, games, formats: (base.formats ?? []).filter((f) => used.has(f.id)) };
}
