#!/usr/bin/env python3
"""Baut aus js/, css/ und data/ die eigenständige index.html (ohne Abhängigkeiten, nur Python 3).

  python tools/build.py           index.html, service-worker.js, Manifest und Icons erzeugen
  python tools/build.py --check   nur prüfen: Importe, Daten, Verweise und ob index.html aktuell ist
"""
import hashlib, json, os, re, struct, sys, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMP = re.compile(r"^import\s*\{([^}]*)\}\s*from\s*'([^']+)';[ \t]*\n?", re.M)
VERSION = '1.0.0'


def read(p):
    with open(os.path.join(ROOT, p), encoding='utf-8-sig') as f:
        return f.read().replace('\r\n', '\n')


def write(p, data):
    full = os.path.join(ROOT, p)
    os.makedirs(os.path.dirname(full), exist_ok=True)
    mode = 'wb' if isinstance(data, bytes) else 'w'
    with open(full, mode, **({} if mode == 'wb' else {'encoding': 'utf-8', 'newline': '\n'})) as f:
        f.write(data)


def bundle(entry):
    """Verpackt ein Modul samt Abhängigkeiten in geordnete Funktionsblöcke."""
    src, deps, used, order, busy = {}, {}, {}, [], set()

    def visit(path):
        if path in src and path not in busy:
            return
        if path in busy:
            raise SystemExit(f'Zirkulärer Import: {path}')
        if not os.path.exists(os.path.join(ROOT, path)):
            raise SystemExit(f'Modul fehlt: {path}')
        busy.add(path)
        src[path] = read(path)
        deps[path] = []
        for names, target in IMP.findall(src[path]):
            t = os.path.normpath(os.path.join(os.path.dirname(path), target)).replace('\\', '/')
            pairs = [tuple(x.strip().split(' as ')) for x in names.split(',') if x.strip()]
            deps[path].append((t, pairs))
            visit(t)
            used.setdefault(t, set()).update(p[0].strip() for p in pairs)
        busy.discard(path)
        order.append(path)

    visit(entry)
    ident = {p: '$' + re.sub(r'\W', '_', p[3:-3]) for p in order}
    out = []
    for p in order:
        head = ''.join('const { %s } = %s;\n' % (', '.join(a[0].strip() if len(a) == 1 else f'{a[0].strip()}: {a[1].strip()}' for a in pairs), ident[t]) for t, pairs in deps[p])
        body = IMP.sub('', src[p])
        body = re.sub(r'^export\s*\{[^}]*\};?[ \t]*$', '', body, flags=re.M)
        body = re.sub(r'^export\s+(?=(async\s+)?(const|let|function|class)\b)', '', body, flags=re.M)
        if re.search(r'^\s*(import|export)\b', body, re.M):
            raise SystemExit(f'Nicht unterstützte Import/Export-Form in {p}')
        for n in used.get(p, ()):
            if not re.search(r'\b%s\b' % re.escape(n), body):
                raise SystemExit(f'{p} exportiert {n} nicht')
        body = re.sub(r'^[ \t]*//.*\n', '', body, flags=re.M)
        out.append(f'// {p}\nconst {ident[p]} = (() => {{\n{head}{body}\nreturn {{ {", ".join(sorted(used.get(p, ())))} }};\n}})();')
    return '\n'.join(out)


def safe(js):
    return js.replace('</script', '<\\/script').replace('<!--', '<\\!--')


ICON = ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#ff9a3c"/><path d="M0 48Q32 34 64 48V64H0Z" fill="#7a4f33"/><g stroke="#2b1a33" stroke-width="2.4"><ellipse cx="32" cy="35" rx="17" ry="18" fill="#6c5a7d"/><ellipse cx="32" cy="42" rx="10" ry="9" fill="#e9d6c4"/><path d="M14 27Q16 9 32 9T50 27Z" fill="#ffc52e"/><circle cx="32" cy="17" r="4.4" fill="#fff"/><circle cx="25" cy="31" r="5" fill="#fff"/><circle cx="39" cy="31" r="5" fill="#fff"/><ellipse cx="32" cy="39" rx="5" ry="4" fill="#ff86ab"/></g><circle cx="26" cy="32" r="2.1" fill="#2b1a33"/><circle cx="38" cy="32" r="2.1" fill="#2b1a33"/></svg>')


def png(size, full=False):
    """Zeichnet das App-Symbol mit 3-facher Kantenglättung und schreibt es als PNG."""
    ss, n = 3, size * 3
    k = n / 64 * (0.8 if full else 1)
    off = n * 0.1 if full else 0
    px = [bytearray(b'\xff\x9a\x3c\xff' * n) for _ in range(n)]

    def span(y, x0, x1, c):
        a, b = max(0, int(x0 + 0.5)), min(n, int(x1 + 0.5))
        if 0 <= y < n and b > a:
            px[y][a * 4:b * 4] = bytes(c + (255,)) * (b - a)

    def ell(cx, cy, rx, ry, c, y0=-99, y1=999):
        for y in range(max(0, int((max(cy - ry, y0)) * k + off)), min(n, int((min(cy + ry, y1)) * k + off) + 1)):
            v = 1 - (((y + 0.5 - off) / k - cy) / ry) ** 2
            if v > 0:
                w = rx * v ** 0.5
                span(y, (cx - w) * k + off, (cx + w) * k + off, c)

    ink, o = (43, 26, 51), 1.3
    for y in range(n):
        for _ in (0,):
            u = (y - off) / k
            if u > 41:  # Hügel
                w = 32 if u > 48 else 32 * max(0, (u - 41) / 7) ** 0.5
                span(y, 0 if u > 48 else (32 - w) * k + off, n if u > 48 else (32 + w) * k + off, (122, 79, 51))
    for cx, cy, rx, ry, c, y0, y1 in [(32, 35, 17, 18, (108, 90, 125), -99, 999), (32, 42, 10, 9, (233, 214, 196), -99, 999), (32, 27, 18, 18, (255, 197, 46), -99, 27), (32, 17, 4.4, 4.4, (255, 255, 255), -99, 999), (25, 31, 5, 5, (255, 255, 255), -99, 999), (39, 31, 5, 5, (255, 255, 255), -99, 999), (32, 39, 5, 4, (255, 134, 171), -99, 999)]:
        ell(cx, cy, rx + o, ry + o, ink, y0, y1 + o)
        ell(cx, cy, rx - o, ry - o, c, y0, y1 - o)
    ell(26, 32, 2.1, 2.1, ink)
    ell(38, 32, 2.1, 2.1, ink)
    r = 14 * n / 64
    raw = bytearray()
    for y in range(size):
        raw.append(0)
        for x in range(size):
            s, al = [0, 0, 0], 0
            for j in range(ss):
                for i in range(ss):
                    X, Y = x * ss + i, y * ss + j
                    if not full:
                        dx, dy = max(r - X, X - (n - r), 0), max(r - Y, Y - (n - r), 0)
                        if dx * dx + dy * dy > r * r:
                            continue
                    q = px[Y][X * 4:X * 4 + 3]
                    al += 1
                    for c in range(3):
                        s[c] += q[c]
            raw += bytes([v // al for v in s] + [al * 255 // (ss * ss)]) if al else b'\0\0\0\0'
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', size, size, 8, 6, 0, 0, 0)) + ch(b'IDAT', zlib.compress(bytes(raw), 9)) + ch(b'IEND', b'')


def page():
    data = {f: json.loads(read(f'data/{f}.json')) for f in ('items', 'maps', 'game-modes', 'missions', 'achievements')}
    main = bundle('js/main.js')
    main, n = re.subn(r'/\*WORKER\*/.*?/\*END\*/', "worker = new Worker(URL.createObjectURL(new Blob([document.getElementById('bb-worker').textContent], { type: 'text/javascript' })));", main)
    if n != 1 or 'import.meta' in main:
        raise SystemExit('Worker-Einbettung fehlgeschlagen')
    html = read('dev.html')
    fav = "data:image/svg+xml," + re.sub(r'[%#<>"]', lambda m: '%%%02X' % ord(m.group()), ICON)
    html = html.replace('<!--PWA-->', f'<link rel="icon" href="{fav}">\n<meta name="application-name" content="Battle Burrow">\n<meta name="generator" content="tools/build.py {VERSION}">')
    html = html.replace('<link rel="stylesheet" href="css/main.css">', '<style>\n' + read('css/main.css').strip() + '\n</style>')
    js = f'<script type="text/plain" id="bb-worker">\n{safe(bundle("js/ai/worker.js"))}\n</script>\n<script>\n"use strict";\nglobalThis.__BB_DATA__ = {safe(json.dumps(data, ensure_ascii=False, separators=(",", ":")))};\n{safe(main)}\n</script>'
    return html.replace('<script type="module" src="js/main.js"></script>', js)


def extras(html):
    ver = hashlib.sha256(html.encode()).hexdigest()[:12]
    sw = f"""// Von tools/build.py erzeugt. Der Cache-Name ändert sich mit jedem Inhalt von index.html.
const CACHE = 'battle-burrow-{ver}';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/icon-maskable.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, {{ cache: 'reload' }}))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n.startsWith('battle-burrow-') && n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => {{ if (e.data === 'skip') self.skipWaiting(); }});
self.addEventListener('fetch', (e) => {{
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async (c) => (await c.match(e.request, {{ ignoreSearch: true }})) || fetch(e.request)));
}});
"""
    man = json.dumps({'name': 'Battle Burrow – Total Mayhem', 'short_name': 'Battle Burrow', 'description': 'Rundenbasiertes Strategiespiel mit buddelnden Wühlern.', 'lang': 'de', 'start_url': './', 'scope': './', 'display': 'fullscreen', 'orientation': 'landscape', 'background_color': '#2b1a33', 'theme_color': '#2b1a33', 'categories': ['games'], 'icons': [{'src': 'assets/icons/icon-192.png', 'sizes': '192x192', 'type': 'image/png'}, {'src': 'assets/icons/icon-512.png', 'sizes': '512x512', 'type': 'image/png'}, {'src': 'assets/icons/icon-maskable.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'maskable'}]}, ensure_ascii=False, indent=2) + '\n'
    return {'service-worker.js': sw, 'manifest.webmanifest': man}


def check(html):
    """Prüft Datenverweise und dass die Einzeldatei nichts von außen lädt."""
    err = []
    D = {f: json.loads(read(f'data/{f}.json')) for f in ('items', 'maps', 'game-modes', 'missions', 'achievements')}
    items = {i['id'] for i in D['items']['items']}
    worlds = {w['id'] for w in D['maps']['worlds']}
    sprites, ui = read('js/rendering/sprites.js'), read('js/ui/ui.js')
    for i in D['items']['items']:
        if not i.get('hidden') and not re.search(r'\b%s\b' % re.escape(i.get('iconOf', i['id'])), sprites):
            err.append(f"Grafik fehlt: {i['id']}")
        if i.get('cat') not in D['items']['categories'] and not i.get('hidden'):
            err.append(f"Kategorie unbekannt: {i['id']}")
    for m in D['missions']['missions']:
        if m['world'] not in worlds:
            err.append(f"Mission {m['id']}: Welt {m['world']} fehlt")
        for k in m.get('items') or {}:
            if k not in items:
                err.append(f"Mission {m['id']}: Gegenstand {k} fehlt")
    for m in D['game-modes']['modes']:
        if m['icon'] not in items:
            err.append(f"Modus {m['id']}: Symbol {m['icon']} fehlt")
    body = re.sub(r'http://www\.w3\.org/\S+', '', html)
    for u in re.findall(r'(?:src|href)="((?!data:|#)[^"$]+)"', body):
        err.append(f'Externer Verweis in index.html: {u}')
    for u in re.findall(r'https?://[^\s"\'`)<]+', body):
        err.append(f'Adresse in index.html: {u}')
    if err:
        raise SystemExit('\n'.join(err))
    print(f'Prüfung in Ordnung: {len(items)} Gegenstände, {len(worlds)} Welten, {len(D["missions"]["missions"])} Missionen, keine externen Verweise.')


if __name__ == '__main__':
    out = page()
    check(out)
    files = {'index.html': out, **extras(out)}
    if '--check' in sys.argv:
        for f, t in files.items():
            if not os.path.exists(os.path.join(ROOT, f)) or read(f) != t:
                raise SystemExit(f'{f} ist nicht aktuell. Bitte "python tools/build.py" ausführen.')
        for f in ('icon-192', 'icon-512', 'icon-maskable'):
            if not os.path.exists(os.path.join(ROOT, f'assets/icons/{f}.png')):
                raise SystemExit(f'Icon fehlt: {f}')
        print('Alle erzeugten Dateien sind aktuell.')
    else:
        for f, t in files.items():
            write(f, t)
        write('.nojekyll', '')
        for f, s, full in (('icon-192', 192, False), ('icon-512', 512, False), ('icon-maskable', 512, True)):
            if not os.path.exists(os.path.join(ROOT, f'assets/icons/{f}.png')) or '--icons' in sys.argv:
                write(f'assets/icons/{f}.png', png(s, full))
        print(f'index.html: {len(out.encode()) / 1024:.0f} KB')
