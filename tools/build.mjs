// Builds what the live site serves (1 Dec 2026):
//   app.min.js / style.min.css  — the whole program, obfuscated (comments gone, names and texts scrambled);
//   staff/                      — the buffet staff phone app on its own page, with ONLY the staff code in it,
//                                 so a staff phone never downloads the manager's program.
// The sources (app.js, style.css, the .md docs …) are not published (see _config.yml).
// Run through: python3 update_bundle.py   (installs the tools in tools/node_modules the first time)
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import JavaScriptObfuscator from 'javascript-obfuscator';
import CleanCSS from 'clean-css';
import { staffClosure } from './staff_deps.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = n => fs.readFileSync(path.join(root, n), 'utf8').replace(/^﻿/, '');
const wr = (n, s) => { fs.mkdirSync(path.dirname(path.join(root, n)), { recursive: true }); fs.writeFileSync(path.join(root, n), s); };

const OBF = {
    compact: true, simplify: true, renameGlobals: false, identifierNamesGenerator: 'hexadecimal',
    stringArray: true, stringArrayEncoding: ['base64'], stringArrayThreshold: 0.85, stringArrayRotate: true, stringArrayShuffle: true,
    stringArrayCallsTransform: false, stringArrayWrappersCount: 1, splitStrings: false,
    controlFlowFlattening: false, deadCodeInjection: false, selfDefending: false, debugProtection: false,
    transformObjectKeys: false, unicodeEscapeSequence: false, numbersToExpressions: false, target: 'browser'
};
const obf = code => JavaScriptObfuscator.obfuscate(code, OBF).getObfuscatedCode();

const cssSrc = rd('style.css');
// «مش واصلك آخر تحديث»: stamp the build time into the program, and publish it in version.json for the check
const buildT = Date.now();
const appSrc = rd('app.js').replace("'__CG_BUILD_T__'", "'" + buildT + "'");
const build = (appSrc.match(/const APP_BUILD = '([^']+)'/) || [, ''])[1];
import crypto from 'crypto';
// the staff page's version = APP_BUILD + a hash of the sources, so every change gets a new one even when
// APP_BUILD wasn't bumped (the staff phone compares it with the live page to update itself)
const srcHash = crypto.createHash('sha1').update(appSrc).update(cssSrc).digest('hex').slice(0, 8);
const v = encodeURIComponent(build.replace(/\s/g, '')) + '-' + srcHash;

fs.writeFileSync(path.join(root, 'version.json'), JSON.stringify({ t: buildT, build }) + '\n');
// ---------- whole program ----------
wr('app.min.js', obf(appSrc));
const cssMin = new CleanCSS({ level: 1 }).minify(cssSrc).styles;
wr('style.min.css', cssMin);

// ---------- staff page ----------
const decls = staffClosure(appSrc, ['cgStaffAppStart', 'cgStaffLoginStart', 'cgStaffCode', 'cgStaffMode']);
const boot = `
(function () {
    // same rule as the program: dark when chosen, or when the phone is in dark mode and nothing was chosen
    try { if (!localStorage.getItem('buffet_v9_theme_auto_v2')) { if (localStorage.getItem('buffet_v9_theme') === 'light') localStorage.removeItem('buffet_v9_theme'); localStorage.setItem('buffet_v9_theme_same_v1', '1'); localStorage.setItem('buffet_v9_theme_auto_v2', '1'); } } catch (e) {}
    const dark = () => { try { const t = localStorage.getItem('buffet_v9_theme'); return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } };
    document.body.classList.toggle('dark', dark());
    try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { document.body.classList.toggle('dark', dark()); }); } catch (e) {}
    const code = cgStaffCode();
    if (code) cgStaffAppStart(code);
    else { try { localStorage.setItem(STAFF_MODE_KEY, '1'); } catch (e) {} cgStaffLoginStart(); }
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('../sw.js').catch(function () {});
})();`;
wr('staff/staff.js', obf(decls.map(d => d.text).join('\n') + boot));

// staff CSS: only the rules the staff screens use (tokens, base, toasts, .sa-*, .cl-*)
const keep = sel => /:root|^(html|body)\b|^\*|#staff-app|\.sa-|\.cl-|toast|staff-mode|sa-mic-blink|sa-photo-big|^body\.(dark|light)/.test(sel.trim());
function filterCss(css) {
    let out = '', i = 0;
    while (i < css.length) {
        const open = css.indexOf('{', i); if (open < 0) break;
        const head = css.slice(i, open).trim();
        let depth = 1, j = open + 1;
        while (j < css.length && depth) { if (css[j] === '{') depth++; else if (css[j] === '}') depth--; j++; }
        const body = css.slice(open + 1, j - 1);
        if (head.startsWith('@media') || head.startsWith('@supports')) { const inner = filterCss(body); if (inner) out += `${head}{${inner}}`; }
        else if (head.startsWith('@keyframes') || head.startsWith('@font-face')) out += `${head}{${body}}`;
        else if (head.startsWith('@')) { /* skip other at-rules */ }
        else if (head.split(',').some(keep)) out += `${head}{${body}}`;
        i = j;
    }
    return out;
}
wr('staff/staff.css', filterCss(cssMin));
wr('staff/manifest.webmanifest', JSON.stringify({
    name: 'تطبيق البوفيه', short_name: 'البوفيه', id: './', start_url: './', scope: './', display: 'standalone', dir: 'rtl', lang: 'ar',
    background_color: '#ffffff', theme_color: '#1f1d19', // white like the main app: the phone's start screen shows the white icon on white, then the full logo (below)
    icons: [{ src: '../assets/pwa_icon_192.png', sizes: '192x192', type: 'image/png' }, { src: '../assets/pwa_icon_512.png', sizes: '512x512', type: 'image/png' }, { src: '../assets/pwa_icon_maskable_512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
}, null, 1));
// the full logo (star + company name) on white while the installed app opens, same as the main program
const splashM = rd('index.html').match(/<div id="cg-launch-splash"[\s\S]*?<\/div>\s*<script>[\s\S]*?<\/script>/);
if (!splashM) throw new Error('cg-launch-splash not found in index.html');
const splash = splashM[0];
wr('staff/index.html', `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>تطبيق البوفيه</title>
<meta name="robots" content="noindex">
<meta name="theme-color" content="#1f1d19">
<meta name="color-scheme" content="light dark">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="البوفيه">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="../assets/pwa_icon_192.png">
<link rel="apple-touch-icon" href="../assets/pwa_icon_192.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="staff.css?v=${v}">
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js"></script>
<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script>
</head>
<body class="staff-mode">
${splash}
<div id="toast-container"></div>
<script src="staff.js?v=${v}"></script>
</body>
</html>
`);
console.log('build', build, '| app.min.js', fs.statSync(path.join(root, 'app.min.js')).size, '| staff.js', fs.statSync(path.join(root, 'staff/staff.js')).size, '(', decls.length, 'parts ) | staff.css', fs.statSync(path.join(root, 'staff/staff.css')).size);
