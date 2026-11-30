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
out = html.replace('<link rel="stylesheet" href="style.min.css">', '<style>\n' + css + '\n</style>') \
          .replace('<script src="app.min.js"></script>', '<script>\n' + js + '\n</script>')
assert 'initApp' in out and '<script src="app.min.js">' not in out and 'href="style.min.css"' not in out
for n in ('ConsultancyGroup_Web.html', 'ConsultancyGroup_App.html'):
    open(os.path.join(d, n), 'w', encoding='utf-8-sig', newline='').write(out)
print('Bundle OK:', len(out.encode('utf-8')), 'bytes')
