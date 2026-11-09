// HPL2 material (.mat, XML): the texture is in the <Diffuse File="..."> element (format not confirmed, best-effort parsing).
export function matDiffuse(xml: string): string {
  const m = /<\s*Diffuse\b[^>]*?\bFile\s*=\s*"([^"]*)"/i.exec(xml);
  return m ? m[1]! : '';
}
