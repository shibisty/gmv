// Minimal XML for HPL files (.map, .ent, .mat): elements by tag name with attributes, no DOM.
export interface XEl { tag: string; attrs: Record<string, string>; body: string }

const ATTR = /([\w:.-]+)\s*=\s*"([^"]*)"/g;
export function attrsOf(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = ATTR.exec(tag))) out[m[1]!] = m[2]!;
  return out;
}

/** All <name ...> elements (case-insensitive) in the text, with their body when not self-closing; nesting of the same tag is not expected. */
export function xmlAll(xml: string, name: string): XEl[] {
  const out: XEl[] = [], re = new RegExp(`<${name}(?=[\\s/>])`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const end = xml.indexOf('>', m.index);
    if (end < 0) break;
    const tag = xml.slice(m.index, end + 1), attrs = attrsOf(tag.slice(name.length + 1));
    if (tag.endsWith('/>')) { out.push({ tag: name, attrs, body: '' }); re.lastIndex = end; continue; }
    const close = new RegExp(`</${name}\\s*>`, 'gi');
    close.lastIndex = end;
    const c = close.exec(xml), stop = c ? c.index : xml.length;
    out.push({ tag: name, attrs, body: xml.slice(end + 1, stop) });
    re.lastIndex = c ? c.index + c[0].length : xml.length;
  }
  return out;
}
export const xmlFirst = (xml: string, name: string): XEl | undefined => xmlAll(xml, name)[0];

/** Attribute (case-insensitive name). */
export function at(e: XEl | undefined, name: string): string | undefined {
  if (!e) return undefined;
  if (name in e.attrs) return e.attrs[name];
  const l = name.toLowerCase();
  for (const k in e.attrs) if (k.toLowerCase() === l) return e.attrs[k];
  return undefined;
}
export const vec = (s: string | undefined, def: number[]): number[] => {
  if (!s) return def;
  const v = s.trim().split(/\s+/).map(Number);
  return def.map((d, i) => (Number.isFinite(v[i]) ? v[i]! : d));
};
export const nums = (s: string | undefined): number[] => (s ? s.trim().split(/\s+/).filter(Boolean).map(Number) : []);
