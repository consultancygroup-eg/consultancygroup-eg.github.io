// Records the promo video from the real program.
// Usage (from the repo root, with `python3 -m http.server 8765` running there):
//   node promo/render.js preview 2 out_dir   -> one PNG every 1/2 s into out_dir (quick check)
//   node promo/render.js video 30 out.mp4    -> full video (silent; mux music separately)
//   PAGE=mobile.html node promo/render.js ...  -> the portrait version for phones (1080x1920)
// The real Firebase SDK is blocked; the app frames get an in-memory stand-in (fakefs.js), so nothing
// reaches the real cloud workspace.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const [mode = 'preview', fpsArg = '2', out = 'frames', fromArg = '0', toArg = '9999'] = process.argv.slice(2);
const FROM = +fromArg, TO = +toArg;
const PAGE = process.env.PAGE || 'promo.html', PORTRAIT = /mobile/.test(PAGE);
const FPS = +fpsArg;
const INIT = `(() => {
  if (window.top === window) return;
  window.firebase = { apps: [], initializeApp(c) { const a = { options: c }; this.apps.push(a); return a; }, app() { return this.apps[0]; },
    firestore: Object.assign(() => window.top.__FAKE_FS.db, { FieldValue: {} }) };
  window.confirm = () => true; window.alert = () => {}; window.print = () => {}; window.open = () => null;
})();`;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: PORTRAIT ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  await ctx.route(/gstatic\.com\/firebasejs|firestore\.googleapis\.com|firebaseio|identitytoolkit/, r => r.abort());
  await ctx.addInitScript(INIT);
  const p = await ctx.newPage();
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
  await p.goto('http://localhost:8765/promo/' + PAGE);
  await p.evaluate(() => document.fonts.ready);
  const info = await p.evaluate(() => prep());
  console.log('prep', JSON.stringify(info).slice(0, 300));
  if (mode === 'debug') { const code = require('fs').readFileSync(out, 'utf8'); console.log(JSON.stringify(await p.evaluate(code), null, 1)); await b.close(); return; }
  const total = await p.evaluate(() => TOTAL);
  console.log('TOTAL', total, await p.evaluate(() => JSON.stringify(SCENES)));
  let ff = null;
  if (mode === 'video') ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-preset', 'medium', '-crf', '18', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
  else require('fs').mkdirSync(out, { recursive: true });
  const n = Math.round(total * FPS);
  for (let i = 0; i <= n; i++) {
    const t = i / FPS;
    await p.evaluate(t => { tick(t); seek(t); }, t);
    if (t > TO) break;
    await p.waitForTimeout(mode === 'video' ? 15 : (t < FROM ? 30 : 60));
    if (mode !== 'video' && t < FROM) continue;
    if (ff) { const buf = await p.screenshot({ type: 'jpeg', quality: 92 }); if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r)); }
    else await p.screenshot({ path: `${out}/f_${String(t.toFixed(1)).padStart(5, '0')}.png` });
    if (i % (FPS * 10) === 0) console.log('t', t.toFixed(1));
  }
  if (ff) { ff.stdin.end(); await new Promise(r => ff.on('close', r)); }
  await b.close();
})();
