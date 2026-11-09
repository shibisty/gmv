// Source material (.vmt, KeyValues): $basetexture, "patch" materials (include), transparency flags.
export function vmtBase(text: string): string {
  return vmtKey(text, '$basetexture');
}

/** KeyValues key value (quotes are optional, // comments are skipped). */
export function vmtKey(text: string, key: string): string {
  const k = key.replace(/\$/g, '\\$');
  const t = text.replace(/\/\/[^\r\n]*/g, '');
  const m = new RegExp(`(?:^|[\\s{])"?${k}"?[ \\t]+(?:"([^"\\r\\n]*)"|([^\\s"{}]+))`, 'i').exec(t);
  return m ? (m[1] ?? m[2] ?? '').trim() : '';
}

export interface VmtInfo { shader: string; base: string; include: string; alphaTest: boolean; translucent: boolean }

export function vmtInfo(text: string): VmtInfo {
  const shader = (/^\s*"?([\w.]+)"?/.exec(text.replace(/^\uFEFF/, '').replace(/^\s*\/\/.*$/gm, ''))?.[1] ?? '').toLowerCase();
  const on = (k: string) => { const v = vmtKey(text, k); return !!v && v !== '0'; };
  return { shader, base: vmtBase(text), include: shader === 'patch' ? vmtKey(text, 'include') : '', alphaTest: on('$alphatest'), translucent: on('$translucent') || on('$additive') };
}

/** Material/texture path: "Models\\X\\Y" -> "models/x/y" (without materials/ and extension). */
export const matStem = (p: string): string => p.replace(/\\/g, '/').toLowerCase().replace(/^\/+/, '').replace(/^materials\//, '').replace(/\.(vmt|vtf|tth)$/, '');
