// Catalogue of a folder of Java ME games: one record per .jar (name, vendor, APIs, 3D content, hash for
// duplicates) and an HTML report that groups copies of the same game.
import { openZip } from '@gmvjs/core/archives/zip';
import { identify, readRef } from './jar';
import { isM3G, readM3G } from './m3g';
import { mascotBytes, readMbac } from './mascot';

export interface CatalogEntry {
  /** Path relative to the catalogued folder ('/' separated). */
  path: string;
  size: number;
  sha1: string;
  name: string; vendor: string; version: string;
  profile: string; configuration: string;
  apis: string[];
  /** 'M3G', 'Mascot', 'M3G+Mascot' or '' (also from the APIs when the files are packed away). */
  d3: string;
  m3g: number; mbac: number; mtra: number;
  /** Meshes of own engines and standard formats (Gameloft, DogZ, .3ds / .md2). */
  gl?: number;
  /** Model files that were read without errors (deep mode only). */
  readable?: number;
  scrambled: number;
  files: number;
  error?: string;
}

async function sha1(u8: Uint8Array): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', u8.slice().buffer));
  return Array.from(h, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Describe one jar. `deep` also parses every model file (slow, but tells which games really open). */
export async function catalogJar(bytes: Uint8Array, path: string, deep = false): Promise<CatalogEntry> {
  const base: CatalogEntry = { path, size: bytes.length, sha1: await sha1(bytes), name: '', vendor: '', version: '', profile: '', configuration: '', apis: [], d3: '', m3g: 0, mbac: 0, mtra: 0, scrambled: 0, files: 0 };
  try {
    const arc = await openZip(new File([bytes.slice().buffer], path.split('/').pop()!));
    const g = await identify(arc);
    const m3gApi = g.apis.includes('M3G (JSR-184)') || g.m3g.length > 0, mascotApi = g.apis.includes('Mascot Capsule') || g.mbac.length > 0;
    const e: CatalogEntry = {
      ...base, name: g.name, vendor: g.vendor, version: g.version, profile: g.profile, configuration: g.configuration, apis: g.apis,
      d3: [m3gApi && 'M3G', mascotApi && 'Mascot'].filter(Boolean).join('+'),
      m3g: g.m3g.length, mbac: g.mbac.length, mtra: g.mtra.length, ...(g.glmesh.length + g.dogmesh.length + g.std.length ? { gl: g.glmesh.length + g.dogmesh.length + g.std.length } : {}), scrambled: g.scrambled, files: arc.entries.length,
    };
    if (deep) {
      let ok = 0;
      for (const p of g.m3g) { try { const u = await readRef(arc, p); if (u && isM3G(u)) { await readM3G(u); ok++; } } catch { /* unreadable */ } }
      for (const p of g.mbac) { try { const u = await readRef(arc, p); if (u) { readMbac(u); ok++; } } catch { /* unreadable */ } }
      e.readable = ok + g.glmesh.length + g.dogmesh.length + g.std.length;
    }
    return e;
  } catch (err) {
    return { ...base, error: (err as Error).message };
  }
}

export interface CatalogGame {
  key: string; name: string; vendor: string; versions: string[]; d3: string; m3g: number; mbac: number; mtra: number; gl: number; readable?: number;
  apis: string[]; copies: CatalogEntry[]; unique: number;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9а-яё]+/g, '');

/** Game name without the uploaders' tags of the warez era: "Wap.SaSiSa.Ru - X (wap.sasisa.ru) **MASYAKA** [NP]" → "X". */
export function cleanName(s: string): string {
  return s.replace(/\*\*[^*]*\*\*/g, ' ').replace(/\[[^\]]*\]/g, ' ').replace(/\([^)]*(wap|www|\.ru|\.com|by |supplied)[^)]*\)/gi, ' ')
    .replace(/(^|\s)(wap\.)?(sasisa\.ru|mastiwap\.com)\s*-?/gi, ' ').replace(/\s*by_\S+$/i, '').replace(/\s+-\s*$/, '').replace(/\s+/g, ' ').trim() || s.trim();
}

/** Group records into games by the cleaned name (falls back to the hash when the manifest has no name). */
export function groupGames(entries: readonly CatalogEntry[]): CatalogGame[] {
  const map = new Map<string, CatalogGame>();
  for (const e of entries) {
    const name = cleanName(e.name), key = name ? norm(name) || name : `#${e.sha1}`;
    let g = map.get(key);
    if (!g) map.set(key, g = { key, name: name || e.path.split('/').pop()!, vendor: e.vendor, versions: [], d3: '', m3g: 0, mbac: 0, mtra: 0, gl: 0, apis: [], copies: [], unique: 0 });
    g.copies.push(e);
    if (e.version && !g.versions.includes(e.version)) g.versions.push(e.version);
    for (const a of e.apis) if (!g.apis.includes(a)) g.apis.push(a);
    if (e.d3.length > g.d3.length) g.d3 = e.d3;
    g.m3g = Math.max(g.m3g, e.m3g); g.gl = Math.max(g.gl, e.gl ?? 0); g.mbac = Math.max(g.mbac, e.mbac); g.mtra = Math.max(g.mtra, e.mtra);
    if (e.readable !== undefined) g.readable = Math.max(g.readable ?? 0, e.readable);
  }
  for (const g of map.values()) g.unique = new Set(g.copies.map((c) => c.sha1)).size;
  return [...map.values()].sort((a, b) => (b.d3 ? 1 : 0) - (a.d3 ? 1 : 0) || (b.m3g + b.mbac + b.gl) - (a.m3g + a.mbac + a.gl) || a.name.localeCompare(b.name));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

/** Self-contained HTML report (sortable by clicking a header, filter box). */
export function catalogHtml(entries: readonly CatalogEntry[], title = 'Java ME games'): string {
  const games = groupGames(entries);
  const ok = entries.filter((e) => !e.error);
  const d3 = games.filter((g) => g.d3);
  const stat = (k: string) => games.filter((g) => g.d3.includes(k)).length;
  const files = (g: CatalogGame) => g.m3g || g.mbac || g.gl ? `${[g.m3g && `m3g ${g.m3g}`, g.mbac && `mbac ${g.mbac}${g.mtra ? ` / mtra ${g.mtra}` : ''}`, g.gl && `gameloft ${g.gl}`].filter(Boolean).join(', ')}${g.readable !== undefined ? ` (ok ${g.readable})` : ''}` : g.d3 ? 'packed' : '';
  const rows = games.map((g) => `<tr data-3d="${g.d3 ? 1 : 0}"><td>${esc(g.name)}</td><td>${esc(g.vendor)}</td><td>${esc(g.versions.join(', '))}</td><td>${esc(g.d3)}</td><td>${esc(files(g))}</td><td>${esc(g.apis.filter((a) => !/M3G|Mascot/.test(a)).join(', '))}</td><td data-v="${g.copies.length}">${g.copies.length}${g.unique < g.copies.length ? ` (${g.unique} unique)` : ''}</td><td><details><summary>${esc(g.copies[0]!.path.split('/').slice(-1)[0]!)}</summary>${g.copies.map((c) => `<div>${esc(c.path)} · ${(c.size / 1024).toFixed(0)} KB · ${c.sha1.slice(0, 8)}</div>`).join('')}</details></td></tr>`).join('\n');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body{font:14px system-ui,sans-serif;margin:24px;background:#1e1f22;color:#ddd}h1{font-size:20px}table{border-collapse:collapse;width:100%}
th,td{padding:4px 8px;border-bottom:1px solid #333;text-align:left;vertical-align:top}th{cursor:pointer;position:sticky;top:0;background:#2b2d31}
tr:hover{background:#26282c}summary{cursor:pointer;color:#9ab}details div{font-size:12px;color:#888;white-space:nowrap}input{padding:6px;width:320px;background:#111;color:#ddd;border:1px solid #444}
.s{color:#aaa;margin:8px 0 16px}</style></head><body><h1>${esc(title)}</h1>
<div class="s">jar files: ${entries.length} (unreadable ${entries.length - ok.length}) · games: ${games.length} · with 3D: ${d3.length} (M3G ${stat('M3G')}, Mascot Capsule ${stat('Mascot')}) · model files: m3g ${games.reduce((s, g) => s + g.m3g, 0)}, mbac ${games.reduce((s, g) => s + g.mbac, 0)}</div>
<input id="q" placeholder="filter…"> <label><input type="checkbox" id="only3d" style="width:auto"> 3D only</label>
<table><thead><tr><th>Game</th><th>Vendor</th><th>Versions</th><th>3D</th><th>Models</th><th>Other APIs</th><th>Copies</th><th>Files</th></tr></thead><tbody>
${rows}
</tbody></table><script>
const q=document.getElementById('q'),o=document.getElementById('only3d'),rows=[...document.querySelectorAll('tbody tr')];
function f(){const s=q.value.toLowerCase();for(const r of rows)r.style.display=(!o.checked||r.dataset['3d']==='1')&&r.textContent.toLowerCase().includes(s)?'':'none';}
q.oninput=f;o.onchange=f;
document.querySelectorAll('th').forEach((th,i)=>{let d=1;th.onclick=()=>{d=-d;const b=th.closest('table').tBodies[0];[...b.rows].sort((x,y)=>{const a=x.cells[i].dataset.v??x.cells[i].textContent,c=y.cells[i].dataset.v??y.cells[i].textContent;return (isNaN(a)||isNaN(c)?a.localeCompare(c):a-c)*d;}).forEach(r=>b.append(r));};});
</script></body></html>
`;
}
