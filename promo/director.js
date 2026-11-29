// Promo video director: drives the real program (desktop + two phones) on a fixed timeline.
// render.js calls prep() once, then for every frame: tick(t) (runs due actions on the live app) and seek(t)
// (sets every scripted animation on this page to time t), then takes a screenshot.
'use strict';
// every animation here is driven by seek(): keep it paused and never let the browser drop it as "replaced"
{ const anim = Element.prototype.animate; Element.prototype.animate = function (...a) { const x = anim.apply(this, a); x.persist(); x.pause(); return x; }; }
lucide.createIcons();
const $ = s => document.querySelector(s);
const E = 'cubic-bezier(.2,.7,.2,1)';
const EASE = 'cubic-bezier(.45,.05,.25,1)';

// ---------------- animation presets (text scenes) ----------------
const P = {
  fadeUp: [[{ opacity: 0, transform: 'translateY(26px)' }, { opacity: 1, transform: 'none' }], .6, E],
  fadeIn: [[{ opacity: 0 }, { opacity: 1 }], .45, 'ease'],
  slideR: [[{ opacity: 0, transform: 'translateX(-70px)' }, { opacity: 1, transform: 'none' }], .8, E],
  slideUp: [[{ transform: 'translateY(110%)' }, { transform: 'none' }], .5, E],
  settle: [[{ transform: 'scale(1.08)' }, { transform: 'none' }], 1.2, E],
  splashIn: [[{ opacity: 0, transform: 'scale(.35)', borderRadius: '40px' }, { opacity: 1, transform: 'none', borderRadius: '0px' }], .35, E],
  zoomIn: [[{ opacity: 0, transform: 'scale(1.12)' }, { opacity: 1, transform: 'none' }], 1.1, E],
  pop: [[{ opacity: 0, transform: 'scale(.82)' }, { opacity: 1, transform: 'scale(1.04)', offset: .7 }, { opacity: 1, transform: 'none' }], .5, 'ease-out'],
  growX: [[{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], .9, E],
  rowGold: [[{ background: '#fff' }, { background: '#fef2ce', boxShadow: 'inset 0 0 0 2px #d9aa28' }], .3, 'ease', 'forwards'],
};
const run = (el, name, t, dur) => {
  const [kf, d, e, fill] = P[name];
  return el.animate(kf, { delay: t * 1000, duration: (dur || d) * 1000, easing: e, fill: fill || 'both' });
};
const startOf = el => { for (let n = el; n; n = n.parentElement) if (n.__t != null) return n.__t; return 0; };

// ---------------- event engine ----------------
const EV = [];   // {t, fn}
const TW = [];   // {t0, t1, fn(p)}
let NOW = 0;
const at = (t, fn) => { EV.push({ t, fn, k: EV.length }); EV.sort((a, b) => a.t - b.t || a.k - b.k); };
const tween = (t0, dur, fn) => TW.push({ t0, t1: t0 + dur, fn });
const PINNED = () => [document.scrollingElement, document.body, document.documentElement, ...document.querySelectorAll('.win,.vp,.cam,.phone,.scr,.pcam')];
window.tick = (t) => {
  NOW = t;
  while (EV.length && EV[0].t <= t + 1e-6) { const e = EV.shift(); try { e.fn(e.t); } catch (err) { console.error('event', err); } }
  for (let i = TW.length - 1; i >= 0; i--) {
    const w = TW[i]; if (w.t0 > t) continue;
    const p = Math.min(1, (t - w.t0) / (w.t1 - w.t0));
    try { w.fn(p < 1 ? (p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2) : 1); } catch (err) { console.error('tween', err); }
    if (p >= 1) TW.splice(i, 1);
  }
  PINNED().forEach(n => { if (n.scrollTop) n.scrollTop = 0; if (n.scrollLeft) n.scrollLeft = 0; });
};
window.seek = s => document.getAnimations().forEach(a => { a.pause(); a.currentTime = s * 1000; });

// ---------------- windows (live app frames) ----------------
const W = {
  desk: { frame: $('#desk'), ov: $('#deskOv'), cam: $('#deskCam'), camS: { tx: 0, ty: 0, z: 1 }, cur: null, curP: { x: 1300, y: 900 }, k: .78 },
  pA: { frame: $('#pA'), ov: $('#pAOv') },
  pB: { frame: $('#pB'), ov: $('#pBOv') },
};
const doc = w => W[w].frame.contentDocument;
const win = w => W[w].frame.contentWindow;
const ev = (w, code) => win(w).eval(code);
function q(w, spec) {
  if (spec instanceof Element) return spec;
  const [sel, text] = spec.split('|');
  const all = [...doc(w).querySelectorAll(sel)].filter(e => e.getClientRects().length);
  if (!text) return all[0] || null;
  return all.find(e => e.textContent.replace(/\s+/g, ' ').trim().includes(text)) || null;
}
function rectOf(w, specs) {
  const rs = [].concat(specs).map(s => q(w, s)).filter(Boolean).map(e => e.getBoundingClientRect());
  if (!rs.length) return null;
  const x0 = Math.min(...rs.map(r => r.left)), y0 = Math.min(...rs.map(r => r.top));
  const x1 = Math.max(...rs.map(r => r.right)), y1 = Math.max(...rs.map(r => r.bottom));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const center = (w, spec) => { const r = rectOf(w, spec); return r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null; };

// camera (desktop only): frame a rect of the app (app px) inside the 1170x780 viewport
function camTo(T, r, dur = .9, maxZ = 1.75, pad = 40) {
  if (T > NOW + 1e-6) { at(T, () => camTo(T, r, dur, maxZ, pad)); return; }
  const D = W.desk, k = D.k, VW = 1170, VH = 780;
  let z = 1, tx = 0, ty = 0;
  if (r) {
    const w = (r.w + pad * 2) * k, h = (Math.min(r.h, 900) + pad * 2) * k;
    z = Math.max(1, Math.min(maxZ, VW / w, VH / h));
    const cx = (r.x + r.w / 2) * k, cy = (r.y + Math.min(r.h, 900) / 2) * k;
    tx = Math.min(0, Math.max(VW - 1500 * k * z, VW / 2 - cx * z));
    ty = Math.min(0, Math.max(VH - 1000 * k * z, VH / 2 - cy * z));
  }
  const a = D.camS, b = { tx, ty, z };
  D.cam.animate([{ transform: `translate(${a.tx}px,${a.ty}px) scale(${a.z})` }, { transform: `translate(${b.tx}px,${b.ty}px) scale(${b.z})` }],
    { delay: T * 1000, duration: dur * 1000, easing: EASE, fill: 'forwards' });
  D.camS = b;
}
const camOn = (T, specs, dur, maxZ, pad) => at(T, () => camTo(T, rectOf('desk', specs), dur, maxZ, pad));

// cursor (desktop) / tap (phones)
const CUR = '<svg viewBox="0 0 24 24" width="40" height="40"><path d="M4 2l16 9.5-7 1.6-3.6 6.9z" fill="#fff" stroke="#1b1a17" stroke-width="1.5" stroke-linejoin="round"/></svg>';
function ripple(w, x, y, T, big) {
  const r = document.createElement('div'); r.className = 'ripple';
  if (big) { r.style.width = r.style.height = '84px'; r.style.margin = '-42px 0 0 -42px'; }
  r.style.left = x + 'px'; r.style.top = y + 'px'; W[w].ov.appendChild(r);
  r.animate([{ opacity: .95, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(1.35)' }], { delay: T * 1000, duration: 550, fill: 'forwards' });
}
function cursorTo(T, spec, dur = .7, click = false, onClick) { at(T, () => cursorNow(T, spec, dur, click, onClick)); }
function cursorNow(T, spec, dur, click, onClick) {
  const D = W.desk;
  if (!D.cur) { D.cur = document.createElement('div'); D.cur.className = 'cursor'; D.cur.innerHTML = CUR; D.ov.appendChild(D.cur); }
  const p = typeof spec === 'object' && spec.x != null ? spec : center('desk', spec);
  if (!p) { console.warn('cursor target missing', spec); return; }
  const a = D.curP, b = { x: p.x - 7, y: p.y - 4 };
  D.cur.animate([{ transform: `translate(${a.x}px,${a.y}px)`, opacity: 1 }, { transform: `translate(${b.x}px,${b.y}px)`, opacity: 1 }],
    { delay: T * 1000, duration: dur * 1000, easing: EASE, fill: 'forwards' });
  D.curP = b;
  if (click) {
    at(T + dur, (t) => {
      ripple('desk', p.x, p.y, t);
      D.cur.firstChild.animate([{ transform: 'scale(1)' }, { transform: 'scale(.82)' }, { transform: 'scale(1)' }], { delay: t * 1000, duration: 220, fill: 'forwards' });
      const el = typeof spec === 'string' ? q('desk', spec) : null;
      try { onClick ? onClick() : el && el.click(); } catch (e) { console.error(e); }
    });
  }
}
const cursorHide = T => W.desk.cur && W.desk.cur.animate([{ opacity: 1 }, { opacity: 0 }], { delay: T * 1000, duration: 300, fill: 'forwards' });
function tap(w, T, spec, onTap) {
  at(T, (t) => {
    const p = center(w, spec);
    if (p) ripple(w, p.x, p.y, t, true);
    const el = q(w, spec);
    try { onTap ? onTap(el) : el && el.click(); } catch (e) { console.error(e); }
  });
}
function typeIn(w, T, spec, text, cps = 22, setter) {
  at(T, () => { const el = q(w, spec); if (el) { el.focus({ preventScroll: true }); el.value = ''; } });
  [...text].forEach((ch, i) => at(T + .05 + i / cps, () => {
    const el = q(w, spec); if (!el) return;
    el.value += ch; el.dispatchEvent(new (win(w).Event)('input', { bubbles: true }));
  }));
  at(T + .1 + text.length / cps, () => { const el = q(w, spec); if (el) { el.dispatchEvent(new (win(w).Event)('change', { bubbles: true })); if (setter) setter(el); } });
}
function scrollerOf(w, el) {
  for (let n = el && el.parentElement; n; n = n.parentElement) {
    const s = win(w).getComputedStyle(n);
    if (/(auto|scroll)/.test(s.overflowY) && n.scrollHeight > n.clientHeight + 5) return n;
  }
  return doc(w).scrollingElement;
}
function scrollTo(w, T, spec, dur = .8, offset = 110) {
  at(T, () => {
    const el = typeof spec === 'number' ? null : q(w, spec);
    const sc = el ? scrollerOf(w, el) : doc(w).scrollingElement;
    const from = sc.scrollTop;
    const to = el ? Math.max(0, from + el.getBoundingClientRect().top - (sc === doc(w).scrollingElement ? 0 : sc.getBoundingClientRect().top) - offset) : spec;
    tween(T, dur, p => { sc.scrollTop = from + (to - from) * p; });
  });
}
function ring(T, specs, dur = 1.6, w = 'desk') {
  at(T, (t) => {
    const r = rectOf(w, specs); if (!r) return;
    const el = document.createElement('div'); el.className = 'ring';
    Object.assign(el.style, { left: (r.x - 8) + 'px', top: (r.y - 8) + 'px', width: (r.w + 16) + 'px', height: (r.h + 16) + 'px' });
    W[w].ov.appendChild(el);
    el.animate([{ opacity: 0, transform: 'scale(1.04)' }, { opacity: 1, transform: 'none', offset: .18 }, { opacity: 1, offset: .82 }, { opacity: 0 }], { delay: t * 1000, duration: dur * 1000, fill: 'forwards' });
  });
}
function goHome(T, card) {
  at(T, () => { const c = doc('desk').getElementById('toast-container'); if (c) c.innerHTML = ''; });
  cursorTo(T, '.portal-return-btn', .55, true);
  ring(T + .75, '.portal-option-card|' + card, 1.5);
  cursorTo(T + 1.3, '.portal-option-card|' + card, .6, true);
}
const nav = (T, tab, dur = .6) => cursorTo(T, `[onclick="switchTab('${tab}')"]`, dur, true);
const appScrollTop = (w, T) => at(T, () => { const d = doc(w); d.scrollingElement.scrollTop = 0; d.querySelectorAll('.main-content,.content-area,main').forEach(m => m.scrollTop = 0); });

// ---------------- stage layout ----------------
const LAYOUT = {
  none: { desk: { o: 0, t: 'translate(0,40px) scale(.96)' }, A: { o: 0, t: 'translateX(-60px)' }, B: { o: 0, t: 'translateX(-60px)' } },
  full: { desk: { o: 1, t: 'none' }, A: { o: 0, t: 'translateX(-60px)' }, B: { o: 0, t: 'translateX(-60px)' } },
  splitA: { desk: { o: 1, t: 'translate(330px,80px) scale(.76)' }, A: { o: 1, t: 'none' }, B: { o: 0, t: 'translateX(-60px)' } },
  splitB: { desk: { o: 1, t: 'translate(330px,80px) scale(.76)' }, A: { o: 0, t: 'translateX(-60px)' }, B: { o: 1, t: 'none' } },
};
let curLayout = 'none';
function layout(T, name, dur = .8) {
  const a = LAYOUT[curLayout], b = LAYOUT[name];
  [['desk', '#deskWin'], ['A', '#phA'], ['B', '#phB']].forEach(([k, s]) => {
    $(s).animate([{ opacity: a[k].o, transform: a[k].t }, { opacity: b[k].o, transform: b[k].t }], { delay: T * 1000, duration: dur * 1000, easing: E, fill: T === 0 ? 'both' : 'forwards' });
  });
  curLayout = name;
}

// ---------------- the story: what happens on the real program for each point ----------------
const ACT = {
  // home screen
  home1(T) { at(T - .3, () => { ev('desk', "openHomePortal()"); }); camTo(T, null, .01); ring(T + .3, '.portal-option-card|مصروفات البوفيه', 1.9); },
  home2(T) { ring(T + .1, '.portal-option-card|جرد أصول الشركة', 1.9); },
  home3(T) { ring(T + .1, '.portal-option-card|مقر الإدارة العليا', 1.9); },
  home4(T) { ring(T + .1, '.portal-option-card|العهدة', 1.9); cursorTo(T + 1.2, '.portal-option-card|مصروفات البوفيه', .9); },
  // buffet
  b_dash(T) { cursorTo(T, '.portal-option-card|مصروفات البوفيه', .25, true); },
  b_inv(T) { camTo(T, null, .6); nav(T + .2, 'inventory'); },
  b_issue(T) {
    camTo(T, null, .6); nav(T + .2, 'terminal');
    cursorTo(T + 1.6, '#pane-terminal .floor-select-card[data-floor="الدور السادس"]', .6, true);
    cursorTo(T + 2.4, '#issue-recipient', .5, true);
    typeIn('desk', T + 3.0, '#issue-recipient', 'احمد ابراهيم', 26);
    cursorTo(T + 3.9, '.terminal-qty-field[data-item-id="1"]', .45, true); typeIn('desk', T + 4.4, '.terminal-qty-field[data-item-id="1"]', '12', 10);
    cursorTo(T + 4.7, '.terminal-qty-field[data-item-id="3"]', .35, true); typeIn('desk', T + 5.1, '.terminal-qty-field[data-item-id="3"]', '6', 10);
    cursorTo(T + 5.3, '.terminal-qty-field[data-item-id="4"]', .35, true); typeIn('desk', T + 5.7, '.terminal-qty-field[data-item-id="4"]', '2', 10);
    cursorTo(T + 6.0, 'button[onclick="submitSmartIssue(false)"]', .6, true);
  },
  b_hist(T) { nav(T + .1, 'history'); },
  b_floors(T) { camTo(T, null, .6); nav(T + .1, 'floors'); cursorTo(T + .9, 'button[onclick="toggleFloorsCompare()"]', .6, true); },
  b_cmp(T) { camTo(T, null, .6); nav(T + .1, 'compare'); scrollTo('desk', T + 2.3, '#cmp-table-body', .8, 160); camTo(T + 2.3, null, .8); },
  b_po(T) { scrollTo('desk', T, 0, .4); nav(T + .1, 'po'); },
  // staff requests (desktop + staff phone)
  s_dist(T) { layout(T - .1, 'splitA'); camTo(T, null, .6); nav(T + .2, 'staff', .6); camOn(T + 1.1, '#staff-floors', 1, 1.4, 20); },
  s_login(T) {
    tap('pA', T + .5, '.sa-names button|احمد ابراهيم');
    typeIn('pA', T + 1.4, '#sl-pw', '2580', 6);
    typeIn('pA', T + 2.4, '#sl-pw2', '2580', 6);
    tap('pA', T + 3.5, '.sa-send');
  },
  s_req(T) {
    const plus = id => `#sa-pk-${id} .sa-step button[onclick*=",1)"]`;
    at(T + .2, () => scrollPhone('pA', '#sa-pk-15', 260));
    tap('pA', T + .8, plus(15)); tap('pA', T + 1.15, plus(15)); tap('pA', T + 1.6, plus(16)); tap('pA', T + 1.95, plus(16)); tap('pA', T + 2.3, plus(16)); tap('pA', T + 2.7, plus(17));
    at(T + 3.1, () => scrollPhone('pA', '.sa-send', 520));
    tap('pA', T + 3.7, '.sa-send');
  },
  s_ok(T) { at(T + .2, () => scrollPhoneTop('pA')); tap('pA', T + .5, '.sa-tabs button|طلباتي');
    camOn(T + .5, '#staff-req-card', .9, 1.5, 20); cursorTo(T + 1.6, '#staff-req-list .staff-ok', .8, true); camTo(T + 3.3, null, .8); },
  s_hist(T) { at(T + .1, () => scrollPhoneTop('pA')); tap('pA', T + .4, '.sa-tabs button|اللي اتصرف'); },
  // assets
  a_floor(T) { layout(T - .2, 'full'); camTo(T, null, .5); goHome(T + .2, 'جرد أصول الشركة');
    cursorTo(T + 2.7, '[onclick="selectFurnitureFloor(\'الدور السادس\')"]', .6, true); },
  a_cat(T) { camTo(T, null, .5); scrollTo('desk', T + .2, '#pane-furniture .category-filter-bar', .8, 90); cursorTo(T + 1.0, '#pane-furniture .category-filter-bar button|الكراسي', .6, true); },
  a_matrix(T) { camTo(T, null, .5); scrollTo('desk', T, 0, .4); nav(T + .2, 'furniture-matrix'); },
  a_depts(T) { camTo(T, null, .5); nav(T + .2, 'furniture-depts'); },
  // hq
  h_all(T) { scrollTo('desk', T, 0, .3); goHome(T + .2, 'مقر الإدارة العليا'); },
  h_cat(T) { },
  h_rep(T) { camTo(T, null, .5); ring(T + .6, ['[onclick="printHqReport()"]', '[onclick="exportHqToCSV()"]'], 1.8); },
  // custody
  c_ledger(T) { scrollTo('desk', T, 0, .3); goHome(T + .2, 'العهدة'); },
  c_po(T) { camTo(T, null, .5); cursorTo(T + .3, '[onclick="switchCustodySubtab(\'suppliers\')"]', .6, true); },
  c_core(T) { camTo(T, null, .5); cursorTo(T + .3, '[onclick="switchCustodySubtab(\'monthly\')"]', .6, true); },
  c_elec(T) { nav(T + .1, 'elec'); },
  c_preq(T) { camTo(T, null, .5); nav(T + .1, 'preq'); },
  // live sync: manager phone + desktop
  y_phone(T) {
    layout(T - .2, 'splitB'); camTo(T, null, .5); cursorHide(T); at(T, () => { ev('desk', "enterPortalSection('buffet'); switchTab('history');"); });
    at(T + .1, () => ev('pB', "enterPortalSection('buffet'); switchTab('terminal');"));
    at(T + .4, () => scrollPhone('pB', '#pane-terminal .floor-select-card[data-floor="الدور الرابع"]', 150));
    tap('pB', T + 1.0, '.floor-select-card[data-floor="الدور السابع"]');
    tap('pB', T + 1.5, '#issue-recipient'); typeIn('pB', T + 1.7, '#issue-recipient', 'شريهان شعبان', 24);
    at(T + 2.4, () => scrollPhone('pB', '.terminal-qty-field[data-item-id="15"]', 360));
    tap('pB', T + 2.9, '.terminal-qty-field[data-item-id="15"]'); typeIn('pB', T + 3.0, '.terminal-qty-field[data-item-id="15"]', '4', 8);
    tap('pB', T + 3.6, 'button[onclick="submitSmartIssue(false)"]');
    camOn(T + 4.0, ['#pane-history tbody tr:nth-child(1)', '#pane-history tbody tr:nth-child(4)', '#pane-history .category-filter-bar'], .9, 1.5, 20);
  },
  y_desk(T) {
    camTo(T, null, .5);
    at(T + .1, () => { ev('pB', "switchTab('history')"); });
    at(T + .3, () => scrollPhone('pB', '#pane-history .category-filter-bar', 40));
    nav(T + .3, 'terminal');
    cursorTo(T + 1.1, '#pane-terminal .floor-select-card[data-floor="الدور الثامن"]', .5, true);
    cursorTo(T + 1.7, '#issue-recipient', .4, true); typeIn('desk', T + 2.1, '#issue-recipient', 'أحمد عبد المجيد', 30);
    cursorTo(T + 2.8, '.terminal-qty-field[data-item-id="2"]', .4, true); typeIn('desk', T + 3.2, '.terminal-qty-field[data-item-id="2"]', '8', 10);
    cursorTo(T + 3.5, 'button[onclick="submitSmartIssue(false)"]', .5, true);
  },
  y_all(T) { nav(T + .1, 'dash'); },
  // the program opening on the phone, after the splash screens: the real app (phone B) takes the mock phone's place
  m_open(T) {
    at(T, () => { ev('pB', "openHomePortal()"); scrollPhoneTop('pB'); });
    const ph = $('#phB'), mk = $('#mPhone');
    ph.animate([{ opacity: 0, transform: 'translateX(240px)' }, { opacity: 0, transform: 'translateX(240px)' }], { delay: T * 1000, duration: 10, fill: 'forwards' });
    ph.animate([{ opacity: 0, transform: 'translateX(240px)' }, { opacity: 1, transform: 'translateX(240px)' }], { delay: (T + 2.75) * 1000, duration: 450, fill: 'forwards' });
    mk.animate([{ opacity: 1 }, { opacity: 0 }], { delay: (T + 3.2) * 1000, duration: 10, fill: 'forwards' });
    ph.animate([{ opacity: 1, transform: 'translateX(240px)' }, { opacity: 0, transform: 'translateX(240px)' }], { delay: (T + 4.5) * 1000, duration: 500, fill: 'forwards' });
  },
};
function scrollPhone(w, spec, off = 300) { const el = q(w, spec); if (!el) return; const sc = scrollerOf(w, el); const top = el.getBoundingClientRect().top - (sc === doc(w).scrollingElement ? 0 : sc.getBoundingClientRect().top); sc.scrollTop += top - off; }
function scrollPhoneTop(w) { doc(w).scrollingElement.scrollTop = 0; doc(w).querySelectorAll('#staff-app,.sa-body').forEach(n => n.scrollTop = 0); }

// ---------------- build the timeline ----------------
const LEAD = 1.0, FADE = .5;
let t = 0;
const scenes = [...document.querySelectorAll('.scene')];
const SCENE_LAYOUT = { sIntro: 'none', sHome: 'full', sBuffet: 'full', sStaff: null, sAssets: null, sHq: null, sCustody: null, sSync: null, sMobile: 'none', sOutro: 'none' };
scenes.forEach((sc, i) => {
  const s = Math.max(0, t - (i ? FADE : 0));
  sc.__t = s;
  let dur;
  if (sc.classList.contains('sec')) {
    const lis = [...sc.querySelectorAll('ol.feats li')];
    let c = s + LEAD; const F = [];
    lis.forEach((li, k) => {
      const d = +li.dataset.d; F.push([c, c + d]);
      li.innerHTML = `<span class="n"><span>${k + 1}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg></span><span>${li.innerHTML}</span>`;
      li.animate([{ opacity: 0, transform: 'translateX(40px)' }, { opacity: 1, transform: 'none' }], { delay: (s + .35 + k * .09) * 1000, duration: 500, easing: E, fill: 'both' });
      li.animate([{ background: 'rgba(255,255,255,.02)', color: 'rgba(244,239,227,.5)', borderColor: 'rgba(255,255,255,.06)', transform: 'none' },
        { background: '#d9aa28', color: '#1b1a17', borderColor: '#d9aa28', transform: 'translateX(-10px)' }], { delay: c * 1000, duration: 350, easing: E, fill: 'forwards' });
      const n = li.querySelector('.n'), num = n.querySelector('span'), ck = n.querySelector('svg');
      n.animate([{ borderColor: 'rgba(217,170,40,.5)', background: 'transparent' }, { borderColor: '#1b1a17', background: '#1b1a17' }], { delay: c * 1000, duration: 350, fill: 'forwards' });
      if (k < lis.length - 1) {
        li.animate([{ background: '#d9aa28', color: '#1b1a17', borderColor: '#d9aa28', transform: 'translateX(-10px)' },
          { background: 'rgba(217,170,40,.07)', color: 'rgba(244,239,227,.82)', borderColor: 'rgba(217,170,40,.2)', transform: 'none' }], { delay: (c + d) * 1000, duration: 350, easing: E, fill: 'forwards' });
        n.animate([{ background: '#1b1a17', borderColor: '#1b1a17' }, { background: '#d9aa28', borderColor: '#d9aa28' }], { delay: (c + d) * 1000, duration: 350, fill: 'forwards' });
        num.animate([{ opacity: 1 }, { opacity: 0 }], { delay: (c + d) * 1000, duration: 200, fill: 'forwards' });
        ck.animate([{ opacity: 0, color: '#1b1a17' }, { opacity: 1, color: '#1b1a17' }], { delay: (c + d) * 1000, duration: 250, fill: 'forwards' });
      }
      if (li.dataset.act) { const fn = ACT[li.dataset.act]; const st = c; at(st, () => fn(st)); }
      c += d;
    });
    dur = (c - s) + .6;
    sc.querySelectorAll('[data-f]').forEach(scr => {
      const [a, b] = scr.dataset.f.split('-').map(Number);
      const last = b == null ? a : b, st = F[a][0], en = F[last][1];
      scr.__t = st;
      scr.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { delay: st * 1000, duration: 380, easing: E, fill: 'both' });
      if (last < lis.length - 1) scr.animate([{ opacity: 1 }, { opacity: 0 }], { delay: (en - .05) * 1000, duration: 250, fill: 'forwards' });
    });
  } else dur = +sc.dataset.dur;
  sc.animate([{ opacity: i ? 0 : 1 }, { opacity: 1 }], { delay: s * 1000, duration: FADE * 1000, fill: 'both' });
  if (!sc.hasAttribute('data-last')) sc.animate([{ opacity: 1 }, { opacity: 0 }], { delay: (s + dur - FADE) * 1000, duration: FADE * 1000, fill: 'forwards' });
  const L = SCENE_LAYOUT[sc.id];
  if (L) { const st = i ? s : 0; if (st === 0) layout(0, L, .01); else at(st, () => layout(st, L)); }
  t = s + dur;
});
const TOTAL = Math.ceil(t * 10) / 10;

// text-scene element presets and mock-phone taps
document.querySelectorAll('[data-a]').forEach(el => {
  const base = startOf(el.hasAttribute('data-f') ? el.parentElement : el);
  el.dataset.a.split('|').forEach(spec => { const [name, off, d] = spec.trim().split(/\s+/); run(el, name, base + (+off || 0), d ? +d : undefined); });
});
document.querySelectorAll('[data-tap]').forEach(tp => {
  const base = startOf(tp), box = tp.parentElement;
  tp.dataset.tap.split(';').forEach((p, i) => {
    const [id, tt] = p.trim().slice(1).split(',');
    const r = document.getElementById(id).getBoundingClientRect(), b = box.getBoundingClientRect();
    const el = i ? tp.cloneNode() : tp; if (i) { el.removeAttribute('data-tap'); box.appendChild(el); }
    el.style.left = (r.left - b.left + r.width / 2) + 'px'; el.style.top = (r.top - b.top + r.height / 2) + 'px';
    el.animate([{ opacity: .95, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(1.3)' }], { delay: (base + +tt) * 1000, duration: 550, fill: 'both' });
  });
});
$('#emblemBg').animate([{ transform: 'rotate(0)' }, { transform: 'rotate(80deg)' }], { duration: TOTAL * 1000, fill: 'both' });
$('#prog').animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: TOTAL * 1000, fill: 'both' });
const s1 = scenes[1].__t, sl = scenes[scenes.length - 1].__t;
$('#cornerLogo').animate([{ opacity: 0 }, { opacity: 0, offset: s1 / TOTAL }, { opacity: .9, offset: (s1 + .6) / TOTAL }, { opacity: .9, offset: sl / TOTAL }, { opacity: 0, offset: (sl + .5) / TOTAL }, { opacity: 0 }], { duration: TOTAL * 1000, fill: 'both' });
window.TOTAL = TOTAL;
window.SCENES = scenes.map(s => [s.id, s.__t]);

// ---------------- preparation: realistic demo data, real program in every frame ----------------
const sleep = ms => new Promise(r => setTimeout(r, ms));
const loadFrame = (w, url) => new Promise(res => { const f = W[w].frame; f.onload = () => res(); f.src = url; });
const SEED = `(() => {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const people = { 'الدور الرابع': ['محمود جمال', 'زيناهم نجاح'], 'الدور الخامس': ['محمد مشاحيت', 'زبيدة مصطفى'], 'الدور السادس': ['احمد ابراهيم'],
    'الدور السابع': ['شريهان شعبان', 'حسن محمد حسن'], 'الدور الثامن': ['أحمد عبد المجيد', 'حسن محمد حسن'], 'الدور التاسع': ['حسن محمد حسن'] };
  const plan = [[1, 6, 14], [2, 3, 8], [3, 2, 5], [16, 1, 3], [17, 1, 1], [15, 2, 5], [4, 1, 2], [5, 1, 2], [14, 1, 1], [21, 1, 1]];
  const out = []; let id = 9000000;
  const add = (date) => Object.keys(people).forEach(f => {
    const who = people[f][ri(0, people[f].length - 1)];
    plan.forEach(([item, a, b]) => { if (rnd() < .55) out.push({ id: id++, itemId: item, qty: ri(a, b), floor: f, date, recipient: who, notes: '' }); });
  });
  const day = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  for (let d = 20; d <= 31; d++) { const dt = new Date(2026, 9, d); if (dt.getDay() !== 5) add(day(2026, 10, d)); }
  for (let d = 1; d <= 18; d++) { const dt = new Date(2026, 10, d); if (dt.getDay() !== 5) add(day(2026, 11, d)); }
  for (let d = 19; d <= 28; d++) { const dt = new Date(2026, 10, d); if (dt.getDay() !== 5) add(day(2026, 11, d)); }
  transactions = out.concat(transactions.filter(x => !String(x.date).startsWith('2026-1')));
  // monthly supply (توريد) at the start of each cycle for whatever ran low, so no balance goes negative
  ['2026-10-19', '2026-11-19'].forEach(day => {
    const st = getStockBalances(getCycleKeyForDate(day));
    inventory.forEach(inv => { const b = stockOf(st, inv);
      if (b.available < Math.max(3, b.issued * .35)) { inv.supplies = (inv.supplies || []).concat([{ id: 'sup' + inv.id + day, date: day, qty: Math.ceil(b.issued * 1.3 - b.available + 3) }]); } });
  });
  ['زيناهم نجاح', 'زبيدة مصطفى', 'شريهان شعبان'].forEach(n => { if (!recipientsList.includes(n)) recipientsList.push(n); });
  const prefixN = { '1.1': [6, 16], '1.2': [10, 28], '1.3': [1, 3], '1.4': [2, 8], '2.1': [4, 10], '2.2': [3, 12], '2.3': [0, 2], '3.1': [2, 9], '4.1': [2, 6] };
  furnitureInventory.forEach(it => { const p = String(it.code || it.cat || '').slice(0, 3); const r = prefixN[p] || [0, 4];
    Object.keys(it.floors || {}).forEach(f => { it.floors[f] = ri(r[0], r[1]); }); });
  hqInventory.forEach(it => { it.qty = ri(1, 6); });
  const S = (id, name, floor, code, extra) => Object.assign({ id, name, floor, code, leave: false, sub: '', until: '' }, extra || {});
  buffetStaff = [S('st1', 'زيناهم نجاح', 'الدور الرابع', 'K7Q2MZ'), S('st2', 'محمود جمال', 'الدور الرابع', 'P3X9LA'),
    S('st3', 'زبيدة مصطفى', 'الدور الخامس', 'W4N8TC'), S('st4', 'محمد مشاحيت', 'الدور الخامس', 'H2R6YE'),
    S('st5', 'احمد ابراهيم', 'الدور السادس', 'D9V3KB'), S('st6', 'شريهان شعبان', 'الدور السابع', 'M5J7QF'),
    S('st7', 'محمد عبد النبي', 'الدور السابع', 'B8T4WN', { leave: true, sub: 'st9', until: '2026-12-15' }),
    S('st8', 'أحمد عبد المجيد', 'الدور الثامن', 'R6C2PH'), S('st9', 'حسن محمد حسن', 'الدور الثامن', 'Z3L9GD')];
  localStorage.setItem('buffet_v9_staff', JSON.stringify(buffetStaff));
  persistState();
  localStorage.setItem('buffet_v9_auth_token', EXPECTED_PASSWORD_HASH);
  localStorage.setItem('buffet_v9_role', 'admin');
  return transactions.length;
})()`;
const HIDE_CSS = '#pane-staff code{display:none!important} .toast-container,.toast{z-index:99999}';
function dressUp(w) { const st = doc(w).createElement('style'); st.textContent = HIDE_CSS; doc(w).head.appendChild(st); }
window.prep = async () => {
  localStorage.clear(); sessionStorage.clear();
  localStorage.setItem('buffet_v9_lang', 'ar');
  await loadFrame('desk', '../index.html?staff=off'); await sleep(1800);
  const n = ev('desk', SEED);
  await loadFrame('desk', '../index.html?staff=off'); await sleep(2500);
  dressUp('desk');
  ev('desk', "applyUserRole('admin'); staffPublishViews();");
  await sleep(600);
  await loadFrame('pB', '../index.html?staff=off'); await sleep(2500); dressUp('pB');
  ev('pB', "enterPortalSection('buffet')");
  await loadFrame('pA', '../index.html?app=staff'); await sleep(2000);
  ev('desk', "openHomePortal()");
  await sleep(500);
  return { n, store: [...__FAKE_FS.store.keys()] };
};
