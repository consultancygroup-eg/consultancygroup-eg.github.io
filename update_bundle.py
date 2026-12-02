# Builds the published files, then the two single-file bundles. Run: python3 update_bundle.py
# 1. tools/build.mjs: app.min.js + style.min.css (obfuscated / minified) and the staff page in staff/
#    (installs its tools in tools/node_modules the first time; needs node + npm).
# 2. Inlines style.min.css and app.min.js into ConsultancyGroup_Web.html and ConsultancyGroup_App.html
#    (LF line endings, UTF-8 with BOM).
# The sources (index.html, style.css, app.js) are edited by hand; the live site serves the built files (see _config.yml).
import os, subprocess
d = os.path.dirname(os.path.abspath(__file__))
tools = os.path.join(d, 'tools')
if not os.path.isdir(os.path.join(tools, 'node_modules', 'javascript-obfuscator')):
    subprocess.run(['npm', 'install', '--no-audit', '--no-fund'], cwd=tools, check=True)
subprocess.run(['node', os.path.join(tools, 'build.mjs')], cwd=d, check=True)
def rd(n): return open(os.path.join(d, n), encoding='utf-8-sig', newline='').read()
html, css, js = rd('index.html'), rd('style.min.css'), rd('app.min.js')
# 2 Dec 2026: a «</script>» inside the code (the obfuscator leaves some strings readable, at random) ended the
# inlined <script> early, so the desktop copy had a syntax error and its sign-in button did nothing.
# Inside JS strings «<\/script» and «<\!--» mean the same thing, so escape them before inlining.
import re
js = re.sub(r'</(script)', r'<\\/\1', js, flags=re.I).replace('<!--', '<\\!--')
css = re.sub(r'</(style)', r'<\\/\1', css, flags=re.I)
out = html.replace('<link rel="stylesheet" href="style.min.css">', '<style>\n' + css + '\n</style>') \
          .replace('<script src="app.min.js"></script>', '<script>\n' + js + '\n</script>')
assert 'initApp' in out and '<script src="app.min.js">' not in out and 'href="style.min.css"' not in out
# every inline script of the bundle must parse, or the build stops (the desktop copy must never ship broken)
import tempfile
for i, m in enumerate(re.finditer(r'<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>', out, re.S)):
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False, encoding='utf-8') as f: f.write(m.group(1))
    r = subprocess.run(['node', '--check', f.name], capture_output=True, text=True)
    os.unlink(f.name)
    if r.returncode: raise SystemExit('Bundle NOT written: inline script %d does not parse:\n%s' % (i, r.stderr[-600:]))
for n in ('ConsultancyGroup_Web.html', 'ConsultancyGroup_App.html'):
    open(os.path.join(d, n), 'w', encoding='utf-8-sig', newline='').write(out)
print('Bundle OK:', len(out.encode('utf-8')), 'bytes')
