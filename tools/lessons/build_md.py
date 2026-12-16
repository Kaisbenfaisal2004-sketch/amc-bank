"""Turn one long teaching file (Markdown, «الجزء N» parts) into one lesson page per part for the lessons app.

python3 build_md.py BOOK.md OUTDIR --subject "صحة المرأة الجديد" --id-prefix wh-new --tag AMC
Writes OUTDIR/NN.html (self-contained pages, design v2) and OUTDIR/index.json (titles and orders for make_import.py).

Layout read from the file: '# ' = section (e.g. «القسم الأول: أمراض النساء»), '## الجزء N: title' = one lesson,
'## الخريطة…' / '## خريطة صغيرة…' = a map, shown on the first page of the next lesson, '### ' = one page (section with a
«finished» tick) inside the lesson, a line that is only **bold** = sub-heading, '- ' / '1. ' = lists.
The text is copied as it is; only its look is added. No lesson text is kept in this repository.
"""
import argparse, html as H, json, os, re

ap = argparse.ArgumentParser()
ap.add_argument('md'); ap.add_argument('out')
ap.add_argument('--subject', required=True); ap.add_argument('--id-prefix', required=True); ap.add_argument('--tag', default='AMC')
ap.add_argument('--figs', help='JSON list of {part, heading, file, caption, credit}: a picture at the top of that page, '
                'shown as lesson-img:iNN; the picture itself is added at upload time (index.json lists name -> file)')
a = ap.parse_args()
TPL = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'md_template.html'), encoding='utf-8').read()
lines = open(a.md, encoding='utf-8').read().replace('\r\n', '\n').split('\n')
AR = str.maketrans('٠١٢٣٤٥٦٧٨٩', '0123456789')

# ---------- inline text: escape, bold, italics, keep numbers with units and ranges left-to-right ----------
UNIT_RE = re.compile(r'(?<![\w/.])(\d[\d,.]*(?:\s?[–-]\s?\d[\d,.]*)?\s?(?:mmol/mol|mmol/L|mg/mmol|mg/dL|IU/L|mIU/mL|mmHg|mm|cm|mg|mcg|µg|kg|g|mL|ml|L|IU|units|bpm|%)(?![A-Za-z]))')
def inline(t):
    t = H.escape(t, quote=False)
    t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t)
    t = re.sub(r'(?<![\w*])\*(?!\s)([^*]+?)\*(?![\w*])', r'<i>\1</i>', t)
    t = UNIT_RE.sub(lambda m: f'<bdi dir="ltr">{m.group(1)}</bdi>', t)
    t = re.sub(r'(?<![\w>.,/])(\d[\d.,]*\s?[–−-]\s?\d[\d.,]*)(?![\w.,/]|</bdi>)', r'<bdi dir="ltr">\1</bdi>', t)
    t = re.sub(r'(?<![\w+])(\d+\+\d+)(?![\w+])', r'<bdi dir="ltr">\1</bdi>', t)
    t = re.sub(r'(?<![A-Za-z0-9.,/>])([−+]\d+(?:[.,]\d+)?)(?![\w\d.,]|</bdi>)', r'<bdi dir="ltr">\1</bdi>', t)
    return t

def spans(t):
    parts = re.split(r'(?<=[.؟!?])\s+', t); out = []
    for p in parts:
        if out and any(out[-1].count('<' + x) != out[-1].count('</' + x + '>') for x in ('b', 'i', 'bdi')): out[-1] += ' ' + p
        else: out.append(p)
    out = [p for p in out if p.strip()]
    return ''.join(f'<span class="s">{x}</span>' for x in out) if len(out) > 1 else t

def para(t):
    if t.startswith('أي باختصار:'): return '<p class="key">' + spans(inline(t)) + '</p>'
    cls = ''
    if t.startswith('**نقطة القرار'): cls = ' class="dec"'
    elif t.startswith('**الفرق'): cls = ' class="diff"'
    elif t.startswith('تخيّل') or t.startswith('تخيل'): cls = ' class="img-like"'
    return f'<p{cls}>' + spans(inline(t)) + '</p>'

LIST = re.compile(r'\s*(?:-|\*|\d+\.|[١-٩][٠-٩]*\.)\s+')
def render(block):
    out, i = [], 0
    while i < len(block):
        s = block[i].strip()
        if not s or s == '---': i += 1; continue
        if s.startswith('#### ') or re.fullmatch(r'\*\*[^*]+\*\*:?', s):
            t = re.sub(r'^#### ', '', s).strip('*').strip().rstrip(':').strip()
            out.append(f'<h4{" class=\"dec-h\"" if t.startswith("نقطة القرار") else ""}>{inline(t)}</h4>'); i += 1; continue
        if LIST.match(block[i]) and LIST.match(block[i]).end() < len(block[i]):
            tag = 'ul' if s[0] in '-*' else 'ol'; items = []
            while i < len(block) and LIST.match(block[i]):
                items.append(LIST.sub('', block[i], count=1).strip()); i += 1
            out.append(f'<{tag} class="list">' + ''.join(f'<li>{inline(x)}</li>' for x in items) + f'</{tag}>'); continue
        buf = []
        while i < len(block) and block[i].strip() and block[i].strip() != '---' and not LIST.match(block[i]) \
                and not re.fullmatch(r'\*\*[^*]+\*\*:?', block[i].strip()) and not block[i].startswith('#'):
            buf.append(block[i].strip()); i += 1
        if not buf: buf.append(s); i += 1
        out.append(para(' '.join(buf)))
    return '\n'.join(out)

def words(h): return len(re.sub('<[^>]+>', ' ', h).split())

# ---------- walk the book ----------
lessons, maps, section, cur, kind = [], [], '', None, None
for raw in lines:
    s = raw.strip()
    if raw.startswith('# '):
        section = re.sub(r'^القسم \S+:\s*', '', raw[2:].strip())
        if lessons or maps: maps.append({'title': raw[2:].strip(), 'lines': []}); kind = 'map'   # a section's own opening words
        else: kind = None                                                                       # the book's title
        continue
    if raw.startswith('## '):
        h = raw[3:].strip()
        m = re.match(r'الجزء\s*([٠-٩0-9]+)\s*:\s*(.+)', h)
        if m:
            cur = {'n': int(m.group(1).translate(AR)), 'title': m.group(2).strip(), 'section': section, 'spec': '',
                   'maps': maps, 'intro': [], 'groups': []}
            maps = []; lessons.append(cur); kind = 'part'
        elif 'خريطة' in h:
            maps.append({'title': h, 'lines': []}); kind = 'map'
        else:
            kind = None
        continue
    if kind == 'map': maps[-1]['lines'].append(raw); continue
    if kind != 'part': continue
    if raw.startswith('### '):
        h = raw[4:].strip(); lab, nm = (h.split(':', 1) if ':' in h and len(h.split(':', 1)[0]) <= 14 else ('', h))
        cur['groups'].append({'label': lab.strip(), 'name': nm.strip(), 'lines': []}); continue
    m = re.fullmatch(r'\*\*التخصص:\s*(.+?)\*\*', s)
    if m and not cur['groups'] and not cur['spec']: cur['spec'] = m.group(1); continue
    (cur['groups'][-1]['lines'] if cur['groups'] else cur['intro']).append(raw)
assert not maps, ('map after the last part', [x['title'] for x in maps])

FIGS = json.load(open(a.figs, encoding='utf-8')) if a.figs else []
os.makedirs(a.out, exist_ok=True)
index, total = [], len(lessons)
for L in lessons:
    pages, G = [], []
    pre = ''.join(f'<h3>{inline(mp["title"])}</h3>' + render(mp['lines']) for mp in L['maps'])
    intro = render(L['intro'])
    if pre or intro.strip():
        body = pre + ('<h3>هذا الجزء</h3>' if pre and intro.strip() else '') + intro
        pages.append(('قبل أن نبدأ', 'خريطة الطريق', body))
    want = [f for f in FIGS if f['part'] == L['n']]; names = {}
    for g in L['groups']:
        figs = ''
        for f in want:
            if f['heading'] == g['name']:
                nm = names.setdefault(f['file'], 'i%02d' % (len(names) + 1)); f['used'] = True
                figs += (f'<figure class="fig"><img src="lesson-img:{nm}" alt="{H.escape(f["caption"])}" loading="lazy">'
                         f'<figcaption>{inline(f["caption"])}<small>{H.escape(f["credit"])}</small></figcaption></figure>')
        pages.append((g['label'], g['name'], figs + render(g['lines'])))
    html_pages = []
    for k, (lab, nm, body) in enumerate(pages):
        G.append({'label': lab, 'name': inline(nm), 'mins': max(2, round(words(body) / 110))})
        html_pages.append(f'<div class="page" data-g="{k}" hidden><h2>' + (f'<small>{H.escape(lab)}</small>' if lab else '') + f'{inline(nm)}</h2>{body}</div>')
    lid = f'{a.id_prefix}-{L["n"]:02d}'
    sub = f'الجزء {L["n"]} من {total}' + (f' · {L["section"]}' if L['section'] else '')
    out = TPL
    for k, v in {'{{PTITLE}}': H.escape(L['title'], quote=False), '{{NSEC}}': str(len(pages)), '{{TAG}}': H.escape(a.tag),
                 '{{SUB}}': H.escape(sub, quote=False), '{{H1}}': inline(L['title']), '{{KEY}}': json.dumps(lid),
                 '{{G}}': json.dumps(G, ensure_ascii=False).replace('</', '<\\/'), '{{PAGES}}': '\n'.join(html_pages)}.items():
        assert k in out, k
        out = out.replace(k, v)
    fn = f'{L["n"]:02d}.html'
    open(os.path.join(a.out, fn), 'w', encoding='utf-8').write(out)
    index.append({'file': fn, 'id': lid, 'order': L['n'], 'title': f'Part {L["n"]} {L["title"]}', 'sections': len(pages),
                  'words': sum(words(p[2]) for p in pages), 'figs': {v: k for k, v in names.items()}})
    print(lid, len(pages), 'pages', index[-1]['words'], 'words', len(out) // 1024, 'KB')
assert [x['order'] for x in index] == list(range(1, total + 1)), 'parts out of order or missing'
assert all(f.get('used') for f in FIGS), ('picture with no matching page', [f['heading'] for f in FIGS if not f.get('used')])
json.dump(index, open(os.path.join(a.out, 'index.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
