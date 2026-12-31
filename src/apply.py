#!/usr/bin/env python3
"""Put src/building.js, src/building.css and src/staff-send.js into the built program files.

Run from the repository root: python3 src/apply.py "2026-12-31 · 2"
It can run again and again: the old copy between the markers is replaced. After a new build of the program
(which writes new app.min.js, style.min.css and the two HTML copies), run it once more.
"""
import json, re, sys, time

label = sys.argv[1]
now = int(time.time() * 1000)
read = lambda p: open(p, encoding='utf8', newline='').read()
def write(p, t): open(p, 'w', encoding='utf8', newline='').write(t)
START, END = '/*CG-SRC-START*/', '/*CG-SRC-END*/'
block = lambda t: START + '\n' + t.strip() + '\n' + END
strip = lambda t: re.sub(r'\n?' + re.escape(START) + r'.*?' + re.escape(END), '', t, flags=re.S)
def stamp(t):
    t, n = re.subn(r"APP_BUILD='[^']*',APP_BUILD_T=Number\('\d+'\)", f"APP_BUILD='{label}',APP_BUILD_T=Number('{now}')", t)
    assert n == 1, n
    return t

js, css = block(read('src/building.js')), block(read('src/building.css'))
write('app.min.js', stamp(strip(read('app.min.js'))).rstrip('\n') + '\n' + js + '\n')
write('style.min.css', strip(read('style.min.css')).rstrip('\n') + '\n' + css + '\n')
for p in ('ConsultancyGroup_App.html', 'ConsultancyGroup_Web.html'):
    t = stamp(strip(read(p)))
    i = t.index('</style>', t.index('<!-- Application Stylesheet -->'))
    t = t[:i].rstrip('\n') + '\n' + css + '\n' + t[i:]
    i = t.rindex('</script>')
    t = t[:i].rstrip('\n') + '\n' + js + '\n' + t[i:]
    write(p, t)
write('staff/staff.js', strip(read('staff/staff.js')).rstrip('\n') + '\n' + block(read('src/staff-send.js')) + '\n')
s, n = re.subn(r'(staff\.(?:js|css)\?v=)[^"]+', lambda m: m.group(1) + str(now), read('staff/index.html'))
assert n == 2, n
write('staff/index.html', s)
write('version.json', json.dumps({'t': now, 'build': label}, ensure_ascii=False, separators=(',', ':')) + '\n')
