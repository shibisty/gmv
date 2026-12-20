// Unreal Engine 5: a bridge only for now; models and animations exported to ActorX PSK/PSKX/PSA. PSK parsing comes from @gmvjs/unreal2.
import { defineEngine, type EnginePlugin } from '@gmvjs/core/plugin';
import { pskFormat, pskUi } from '@gmvjs/unreal2';
import { EN } from './i18n';

export const unreal5Engine: EnginePlugin = defineEngine({
  id: 'unreal5',
  title: 'Unreal Engine 5, через экспорт PSK',
  i18n: { en: EN },
  formats: [pskFormat('unreal5')],
  games: [
    { id: 'ue5', group: 'Игры', title: 'Unreal Engine 5 (Fortnite, S.T.A.L.K.E.R. 2…) — экспорт PSK/PSA (FModel)', engine: 'unreal5', formats: ['unreal5-psk'], ui: pskUi, status: 'bridge',
      hint: 'FModel: экспорт в PSK/PSKX/PSA и текстур в PNG. glTF из FModel открывайте через «Форматы (assimp) → glTF». Нативные .pak/.utoc/.uasset пока не читаются.' },
  ],
});

export { parseUtoc, isUtoc, ChunkType, IoStoreReader, IoStoreError, hex, type Utoc, type IoChunk, type IoBlock, type RangeReader } from './iostore';
export { blake3 } from './blake3';
export { schemaProps, enumName, typeString, type Schema, type SchemaStruct, type SchemaProp, type SchemaEnum, type PropType } from './schema';
export { schemaFromExe, SchemaExeError } from './schema-exe';
export { encodeSchema, decodeSchema, loadSchema } from './schema-pack';

/** Class schema of S.T.A.L.K.E.R. 2, taken from its executable (tools/ue-schema.ts); a separate chunk, loaded on demand. */
export const stalker2Schema = (): Promise<import('./schema').Schema> => import('./schemas/stalker2').then((m) => m.load());
export { parseZenPackage, readNameBatch, resolveImport, ScriptObjects, indexType, NULL_INDEX, ZenError, type ZenPackage, type ZenExport, type BulkEntry, type ImportTarget, type ObjectIndex, type ScriptObject } from './zen';
export { PropsReader, Reader, PropsError, NATIVE, type Props, type Value, type ObjRef, type SoftRef } from './props';
export { readTexture2D, decodeTexture, readBulk, loadBulk, morton2, textureFormatSupported, TextureError, type UeTexture, type TextureMip, type VirtualTexture, type BulkRef, type BulkFile, type BulkReader } from './texture';
export { readStaticMesh, MeshError, type UeStaticMesh, type MeshLod, type MeshSection } from './staticmesh';
export { staticMeshModel, textureParams, pickBaseColor, pickNormal, type SectionMaterial, type TextureParam } from './model';
