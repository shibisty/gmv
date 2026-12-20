// Low-level UE5 API — subpath `@gmvjs/unreal5/native`: IoStore containers, BLAKE3, class schema (from the exe or the
// compact format), zen packages, unversioned properties, Texture2D / StaticMesh readers and model conversion.
export { parseUtoc, isUtoc, ChunkType, IoStoreReader, IoStoreError, hex, type Utoc, type IoChunk, type IoBlock, type RangeReader } from './iostore';
export { blake3 } from './blake3';
export { schemaProps, enumName, typeString, type Schema, type SchemaStruct, type SchemaProp, type SchemaEnum, type PropType } from './schema';
export { schemaFromExe, SchemaExeError } from './schema-exe';
export { encodeSchema, decodeSchema, loadSchema } from './schema-pack';
export { parseZenPackage, readNameBatch, resolveImport, ScriptObjects, indexType, NULL_INDEX, ZenError, type ZenPackage, type ZenExport, type BulkEntry, type ImportTarget, type ObjectIndex, type ScriptObject } from './zen';
export { PropsReader, Reader, PropsError, NATIVE, type Props, type Value, type ObjRef, type SoftRef } from './props';
export { readTexture2D, decodeTexture, readBulk, loadBulk, morton2, textureFormatSupported, TextureError, type UeTexture, type TextureMip, type VirtualTexture, type BulkRef, type BulkFile, type BulkReader } from './texture';
export { readStaticMesh, MeshError, type UeStaticMesh, type MeshLod, type MeshSection } from './staticmesh';
export { staticMeshModel, textureParams, pickBaseColor, pickNormal, type SectionMaterial, type TextureParam } from './model';
export { openIoStore, ioArchiveInfo, packageNameOf, type IoEntry, type IoArchiveInfo } from './archive';
export { loadUasset, UeGame, UeLoadError } from './load';
export { stalker2Schema } from './index';
