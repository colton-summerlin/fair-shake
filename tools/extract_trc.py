"""Extract typical-cost tables from the live Texas Repair Costs pages into data/prices.json.

Usage: python3 tools/extract_trc.py slugs.txt data/prices.json
Each slug is fetched from https://texasrepaircosts.com/<slug>; the first cost table and the
numbered Sources list are parsed. Nothing is invented: every range keeps its [n] source refs."""
import re, html, json, os, sys, time, urllib.request
SLUGS = [l.strip() for l in open(sys.argv[1]) if l.strip()]
def fetch(slug):
    req = urllib.request.Request(f'https://texasrepaircosts.com/{slug}', headers={'User-Agent': 'fair-shake-extractor'})
    return urllib.request.urlopen(req, timeout=30).read().decode('utf-8')
FAMILIES = {'ac-repair-cost': 'ac_repair', 'roof-repair-cost': 'roof_repair',
            'water-heater-replacement-cost': 'water_heater', 'slab-leak-repair-cost': 'slab_leak',
            'foundation-repair-cost': 'foundation_repair'}
def txt(x): return html.unescape(re.sub(r'<[^>]+>', '', x)).strip()
def money(v): return int(v.replace(',', ''))
def parse_ranges(cell):
    out = []
    for m in re.finditer(r'\$([\d,]+)\s*(?:–|-|to)\s*\$([\d,]+)(\+?)((?:\s*\[\d+\])*)', cell):
        out.append({'low': money(m.group(1)), 'high': money(m.group(2)), 'plus': bool(m.group(3)),
                    'refs': [int(r) for r in re.findall(r'\[(\d+)\]', m.group(4))]})
    return out
def city_of(slug, fam):
    rest = slug[len(fam):].strip('-')
    rest = re.sub(r'-?(tx|texas)$', '', rest)
    return rest.replace('-', ' ').title() if rest else 'Texas (statewide)'
pages = []
for slug in SLUGS:
    fam = next((k for k in FAMILIES if slug.startswith(k)), None)
    if not fam: continue
    s = fetch(slug); time.sleep(0.3)
    t = re.search(r'<table[^>]*>(.*?)</table>', s, re.S)
    if not t: continue
    rows = []
    for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', t.group(1), re.S):
        tds = re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)
        if len(tds) < 2: continue
        cell = txt(tds[1])
        rows.append({'item': txt(tds[0]), 'text': cell, 'ranges': parse_ranges(cell)})
    srcblk = re.search(r'<h2[^>]*>Sources</h2>\s*<ol[^>]*>(.*?)</ol>', s, re.S)
    sources = []
    if srcblk:
        for a in re.findall(r'<li[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', srcblk.group(1), re.S):
            sources.append({'url': a[0], 'title': txt(a[1])})
    pages.append({'job': FAMILIES[fam], 'city': city_of(slug, fam), 'slug': slug,
                  'page': f'https://texasrepaircosts.com/{slug}', 'rows': rows, 'sources': sources})
json.dump({'note': 'Typical published ranges compiled by Texas Repair Costs from cited cost sites. Not quotes.',
           'extracted_from': 'live texasrepaircosts.com pages', 'extracted_at': time.strftime('%Y-%m-%d'), 'pages': pages},
          open(sys.argv[2] if len(sys.argv) > 2 else 'prices-raw.json', 'w'), indent=1, ensure_ascii=False)
print(len(pages), 'pages')
