"""Turn the Arabic grammar teaching document (Markdown) into an import file for the grammar section of the
reading app (library/). The text is copied as it is, never retyped; the result is checked against the source.

python3 make_grammar.py "قواعد اللغة الإنجليزية.md" "OUT - import.json"

The document's shape: one '# ' title and an introduction, then '# الجزء N: …' for each part; '## ' headings are the
sections (each one gets a "finished" toggle in the app), '### ' sub-headings, plain paragraphs, **bold**, '---' rules.
The part families come from the bold lines of the introduction's contents list («**العائلة …**» then «الجزء N: …»).
"""
import hashlib, html, json, re, sys

src_path, out_path = sys.argv[1], sys.argv[2]
src = open(src_path, encoding='utf-8').read()
AR = re.compile('[؀-ۿ]')

# runs of English inside an Arabic paragraph are isolated, so their words stay in English order
RUN = re.compile(r"-?[A-Za-z0-9](?:[A-Za-z0-9'’\-./+=?!,…→ ]*[A-Za-z0-9?!'’])?")
def inline(text, arabic):
    t = re.sub(r'\*\*(.+?)\*\*', '\ue000\\1\ue001', text)        # bold, kept as markers while English runs are wrapped
    if t.count('\ue000') != t.count('\ue001') or '*' in t: sys.exit('unexpected * in: ' + text[:80])
    out, at = [], 0
    for m in (RUN.finditer(t) if arabic else []):
        if not re.search('[A-Za-z]', m.group(0)): continue
        out.append(html.escape(t[at:m.start()], quote=False))
        out.append('<span class="l">' + html.escape(m.group(0), quote=False) + '</span>'); at = m.end()
    out.append(html.escape(t[at:], quote=False))
    return ''.join(out).replace('\ue000', '<b>').replace('\ue001', '</b>')

def block(line):
    s = line.strip()
    if s.startswith('### '):
        return {'k': 'h3', 'h': inline(s[4:], True)}
    ar = bool(AR.search(s.replace('**', '')))
    return {'k': 'p' if ar else 'en', 'h': inline(s, ar)}

lines = src.split('\n')
# families from the contents list
fam_of, fam = {}, None
for l in lines:
    m = re.match(r'^\*\*(العائلة [^*]+)\*\*\s*$', l.strip())
    if m: fam = m.group(1); continue
    m = re.match(r'^الجزء (\d+):', l.strip())
    if m and fam: fam_of.setdefault(int(m.group(1)), fam)

parts, cur, sec = [], None, None
def new_part(n, title):
    p = {'index': len(parts), 'n': n, 'title': title, 'th': inline(title, True), 'fam': fam_of.get(n, 'المقدمة') if n else 'المقدمة', 'lead': [], 'secs': []}
    parts.append(p); return p
for l in lines:
    s = l.strip()
    if not s or s == '---': continue
    if s.startswith('# '):
        m = re.match(r'^# الجزء (\d+):\s*(.+)$', s)
        if m: cur = new_part(int(m.group(1)), m.group(2).strip()); sec = None
        else: cur = new_part(0, 'قبل أن تبدأ'); cur['book'] = s[2:].strip(); sec = None
        continue
    if s.startswith('## '):
        sec = {'id': 's' + str(len(cur['secs']) + 1), 't': inline(s[3:], True), 'blocks': []}
        cur['secs'].append(sec); continue
    if s.startswith('#') and not s.startswith('### '): sys.exit('unexpected heading: ' + s)
    (sec['blocks'] if sec else cur['lead']).append(block(s))

# check: every line of text in the source is in the result, in order, once
def plain(h): return html.unescape(re.sub(r'<[^>]+>', '', h))
got = []
for p in parts:
    got.append(p.get('book') or ('الجزء ' + str(p['n']) + ': ' + p['title']))
    got += [plain(b['h']) for b in p['lead']]
    for s in p['secs']:
        got.append(plain(s['t'])); got += [plain(b['h']) for b in s['blocks']]
want = []
for l in lines:
    s = l.strip()
    if not s or s == '---': continue
    want.append(re.sub(r'^#+ ', '', s).replace('**', ''))
assert got == want, 'text check failed'
assert [p['n'] for p in parts] == list(range(len(parts))), 'parts out of order'
assert all(p['secs'] for p in parts), 'a part without sections'

version = hashlib.sha1(src.encode()).hexdigest()[:12]
for p in parts: p['version'] = version
data = {'type': 'kais-library-grammar', 'version': version, 'title': parts[0].get('book', ''), 'parts': parts}
big = [p['n'] for p in parts if len(json.dumps(p, ensure_ascii=False).encode()) > 900_000]
if big: sys.exit('part too large for one Firestore document: ' + str(big))
json.dump(data, open(out_path, 'w', encoding='utf-8'), ensure_ascii=False)
print(f"{len(parts)} parts (intro + {len(parts) - 1}), {sum(len(p['secs']) for p in parts)} sections, "
      f"{len(json.dumps(data, ensure_ascii=False).encode()) // 1024} KB, version {version} — text check OK")
for p in parts: print(p['n'], p['fam'], '|', p['title'], '|', len(p['secs']), 'sections')
