// gmv: core of the game model viewer — types, plugin registry, format detection, archives, codecs, session.
// Engines are separate packages: `import { xrayV1Engine } from '@gmvjs/xray-v1'`, one game: `@gmvjs/xray-v1/cop`, all: `@gmvjs/all`.
export * from './types';
export * from './plugin';
export { setLocale, getLocale, tr, presetText, engineTitle, exporterText, type Locale } from './i18n';
export { Registry, type Detection } from './registry';
export { ViewerSession, loadSameDirMotions, errMsg, type SessionEvents, type TextureResult, type NormalResult, type SurfaceResult, type ArchiveItem } from './session';
export { analyzeNormalMap, computeTangents, normalCandidates, type NormalPacking } from './normals';
export { composeSurface, surfaceCandidates, surfaceMaps } from './surface';
export { TextureLibrary, type TextureSource, type ImageDecoder } from './textures';
export { buildDiagnostics, hexDump, type DiagnosticsInput } from './diagnostics';
export { NodeSkeleton, type SkeletonNode } from './skeleton';
export { sceneTree, sceneLeaves, applyPlacement, rotatePlacement, translatePlacement, visibleIndices, instanceAt, pickRay, type SceneNode, type RayHit } from './scene';
export { coreEngine } from './builtin';
export { createArchive, readRange, TEXTURE_RE, type ArchiveSpec } from './archives/common';
export { openFolder } from './archives/folder';
export { openZip } from './archives/zip';
export { openXiso, findXisoBase } from './archives/xiso';
export { openCdImage, cdFile, CdFile, detectCdLayout, isRawCdImage, type CdLayout, type CdArchive } from './archives/cdimage';
export { inflateZlib, inflateRaw } from './codecs/zlib';
export { decodeDDS, decodeDXT, type DxtKind } from './images/dds';
export { decodeBC45 } from './images/bc45';
export { decodeBC7 } from './images/bc7';
export { encodeDdsRgba } from './writers/dds';
export { writeZip, crc32 } from './writers/zip';
export { decodeTGA } from './images/tga';
export { decodePCX } from './images/pcx';
export * as math from './math';
export * as geometry from './geometry';
export * as binary from './binary';

import { Registry } from './registry';
import { coreEngine } from './builtin';
import type { EnginePlugin } from './plugin';

/** Registry with the built-in core and the given engines. */
export function createRegistry(engines: readonly EnginePlugin[] = []): Registry {
  return new Registry([coreEngine, ...engines.filter((e) => e.id !== 'core')]);
}
