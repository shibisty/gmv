#!/usr/bin/env python3
# Layouts of Inno Setup 6.4+ setup data for MODERN in packages/core/src/archives/inno-setup.ts, computed from the packed
# records of Inno Setup's own sources (github.com/jrsoftware/issrc, Projects/Src/Shared.Struct.pas): string counts and the
# offsets in the fixed part of each record (Delphi packed records and sets; enums are one byte).
# Usage: git clone --depth 1 --branch is-6_7_4 https://github.com/jrsoftware/issrc.git issrc-6.7.4
#        python3 tools/inno-layouts.py issrc-6.4.1 issrc-6.4.2 … > rows.txt   (one checkout per distinct SetupID)
import re, sys, json
BASIC = {'integer':4,'longint':4,'cardinal':4,'dword':4,'uint32':4,'int32':4,'longword':4,'int64':8,'uint64':8,'word':2,'smallint':2,'byte':1,
 'boolean':1,'ansichar':1,'char':2,'hkey':4,'tfiletime':8,'tguid':16,'longbool':4,'shortint':1,'integer64':8}
def enumcount(body):
    n = 0; cur = -1
    for x in [x.strip() for x in body.split(',') if x.strip()]:
        m = re.search(r'=\s*(\d+)', x)
        cur = int(m.group(1)) if m else cur + 1
        n = max(n, cur + 1)
    return n
def strip_comments(s):
    s = re.sub(r'\{[^}]*\}', '', s, flags=re.S)
    s = re.sub(r'\(\*.*?\*\)', '', s, flags=re.S)
    s = re.sub(r'//[^\n]*', '', s)
    return s
def parse(path):
    src = strip_comments(open(path, encoding='latin-1').read())
    types = {}
    # enums
    for m in re.finditer(r'\b(T\w+)\s*=\s*\(([^()]*)\)\s*;', src):
        types[m.group(1).lower()] = ('enum', enumcount(m.group(2)))
    for m in re.finditer(r'\b(T\w+)\s*=\s*(packed\s+)?set of\s+(\w+)\s*;', src):
        types[m.group(1).lower()] = ('setof', m.group(3).lower(), bool(m.group(2)))
    for m in re.finditer(r'\b(T\w+)\s*=\s*array\s*\[\s*(\d+)\s*\.\.\s*(\d+)\s*\]\s*of\s+(\w+)\s*;', src):
        types[m.group(1).lower()] = ('array', int(m.group(3)) - int(m.group(2)) + 1, m.group(4).lower())
    for m in re.finditer(r'\b(T\w+)\s*=\s*(packed\s+)?record(.*?)\bend\s*;', src, flags=re.S):
        types[m.group(1).lower()] = ('record', bool(m.group(2)), m.group(3))
    consts = {}
    for m in re.finditer(r'\b(\w+)\s*=\s*(\d+)\s*;', src):
        consts[m.group(1)] = int(m.group(2))
    return types, consts
def setsize(n):
    b = (n - 1) // 8 + 1
    return 4 if b == 3 else b
def tsize(types, t):
    t = t.strip().lower()
    if t in BASIC: return BASIC[t], min(BASIC[t], 8)
    if t in ('string', 'ansistring', 'pointer'): return 4, 4
    if t == 'tsha256digest': return 32, 1
    if t.startswith('('): return 1, 1
    m = re.match(r'packed set of\s*\((.*)\)$', t, flags=re.S)
    if m: return (enumcount(m.group(1)) - 1) // 8 + 1, 1
    m = re.match(r'set of\s*\((.*)\)$', t, flags=re.S)
    if m: return setsize(enumcount(m.group(1))), 1
    m = re.match(r'set of\s+(\w+)$', t)
    if m:
        e = types[m.group(1)]
        return setsize(e[1]), 1
    m = re.match(r'array\s*\[\s*(\d+)\s*\.\.\s*(\d+)\s*\]\s*of\s+(\w+)$', t, flags=re.S)
    if m:
        s, a = tsize(types, m.group(3)); return s * (int(m.group(2)) - int(m.group(1)) + 1), a
    d = types.get(t)
    if not d: raise Exception('unknown type ' + t)
    if d[0] == 'enum': return 1, 1
    if d[0] == 'setof': n = types[d[1]][1]; return ((n - 1) // 8 + 1 if d[2] else setsize(n)), 1
    if d[0] == 'array': s, a = tsize(types, d[2]); return s * d[1], a
    if d[0] == 'record':
        f = fields(types, t); return f[-1], f[-2]
def fields(types, name):
    packed, body = types[name.lower()][1], types[name.lower()][2]
    out = []; off = 0; maxa = 1
    for decl in [d.strip() for d in body.split(';') if d.strip()]:
        if ':' not in decl: continue
        names, typ = decl.split(':', 1)
        for n in names.split(','):
            n = n.strip()
            s, a = tsize(types, typ)
            if not packed:
                off = (off + a - 1) // a * a; maxa = max(maxa, a)
            out.append((n, typ.strip(), off, s)); off += s
    if not packed: off = (off + maxa - 1) // maxa * maxa
    return out + [maxa, off]
def layout(path, rec, nstr, nansi):
    types, consts = parse(path)
    f = fields(types, rec); size = f[-1]; flds = f[:-2]
    tail0 = 4 * (consts[nstr] + consts[nansi]) if nstr else 0
    return {'strings': consts.get(nstr, 0), 'ansi': consts.get(nansi, 0), 'tail': size - tail0,
            'fields': {n: [o - tail0, s] for n, t, o, s in flds if o >= tail0}}, types

# ---- rows for MODERN in packages/core/src/archives/inno-setup.ts ----
def record(path, rec, pre):
    try:
        l, _ = layout(path, rec, pre + 'Strings' if pre else None, pre + 'AnsiStrings' if pre else None)
        return l
    except KeyError:
        return None

def row(src_dir):
    path = src_dir + '/Projects/Src/Shared.Struct.pas'
    text = open(path, encoding='latin-1').read()
    sid = re.search(r"SetupID: TSetupID = '([^']*)'", text).group(1)
    types, consts = parse(path)
    h = record(path, 'TSetupHeader', 'SetupHeader'); hf = h['fields']
    ents = [record(path, 'TSetup%sEntry' % k, 'Setup%sEntry' % k) for k in ['Language', 'CustomMessage', 'Permission', 'Type', 'Component', 'Task', 'Dir', 'ISSigKey']]
    fe = record(path, 'TSetupFileEntry', 'SetupFileEntry'); fef = fe['fields']
    loc = record(path, 'TSetupFileLocationEntry', 'SetupFileLocationEntry'); lf = loc['fields']
    flags = [x.strip().lower() for x in re.search(r'Flags\s*:\s*set of\s*\((.*?)\)', types['tsetupfilelocationentry'][2], flags=re.S).group(1).split(',')]
    bit = lambda *n: next((flags.index(x) for x in n if x in flags), -1)
    enc = record(path, 'TSetupEncryptionHeader', None)
    block64 = 'StoredSize: Int64' in open(src_dir + '/Projects/Src/Compression.Base.pas', encoding='latin-1').read()
    slice_id = re.search(r"DiskSliceID: TDiskSliceID = '([^']*)'", text).group(1)
    names = [n.strip() for n in re.search(r'TSetupHeader = packed record(.*?): String;', text, re.S).group(1).replace('\n', ' ').split(',')]
    cnt = [hf['Num%sEntries' % k][0] if 'Num%sEntries' % k in hf else -1 for k in ['Language', 'CustomMessage', 'Permission', 'Type', 'Component', 'Task', 'Dir', 'ISSigKey', 'File', 'FileLocation']]
    return '  [%s, %s, %s, %d, %d, %s, %s, %s, %d, %s, %s, %d],' % (
        json.dumps(sid), json.dumps([h['strings'], h['ansi'], h['tail']]), json.dumps(cnt), hf['CompressMethod'][0], hf['SlicesPerDisk'][0],
        json.dumps([[e['strings'], e['ansi'], e['tail']] if e else [0, 0, 0] for e in ents]).replace(' ', ''),
        json.dumps([fe['strings'], fe['ansi'], fe['tail'], fef['LocationEntry'][0], fef['FileType'][0]]),
        json.dumps([loc['tail'], lf['FirstSlice'][0], lf['StartOffset'][0], lf['StartOffset'][1], lf['ChunkSuboffset'][0], lf['OriginalSize'][0],
                    lf['ChunkCompressedSize'][0], lf['SHA256Sum'][0], lf['Flags'][0], bit('flocallinstructionoptimized', 'focallinstructionoptimized'),
                    bit('flochunkencrypted', 'fochunkencrypted'), bit('flochunkcompressed', 'fochunkcompressed')]),
        enc['tail'] if enc else 0, 'true' if block64 else 'false', json.dumps(slice_id.replace(chr(26), '')), names.index('BaseFilename') if 'BaseFilename' in names else -1)

if __name__ == '__main__':
    seen = {}
    for d in sys.argv[1:]:
        r = row(d)
        seen[r.split(',')[0]] = r
    print('\n'.join(seen.values()))
