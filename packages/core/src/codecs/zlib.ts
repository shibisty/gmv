// zlib / raw deflate decompression via the standard DecompressionStream (browsers, Node 18+).
async function run(u8: Uint8Array, format: 'deflate' | 'deflate-raw'): Promise<Uint8Array> {
  const stream = new Blob([u8 as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}
/** zlib stream (with a 78 xx header). */
export const inflateZlib = (u8: Uint8Array): Promise<Uint8Array> => run(u8, 'deflate');
/** Raw deflate (ZIP, method 8). */
export const inflateRaw = (u8: Uint8Array): Promise<Uint8Array> => run(u8, 'deflate-raw');
