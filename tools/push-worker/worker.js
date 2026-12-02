// Phone notifications like WhatsApp, with no extra app (2 Dec 2026).
// A free Cloudflare Worker (https://cg-push.cg-facility.workers.dev) that keeps each phone's push subscription
// and sends Web Push messages to it. Deploy with `node tools/push-worker/deploy.mjs` (see HANDOVER.md).
//
// Who is who (nothing secret is written here; the manager's email lives only in the Firestore rules):
//   The caller sends its Firebase ID token. The Worker asks Firestore, with that same token, for
//     cg_access/{uid}             → readable only by that phone; holds staffId  → staff:<staffId>
//     buffet_workspaces/{WS}      → readable only by the manager's account      → mgr
//   Firestore checks the token's signature and the rules decide, so a forged token gets nothing.
// Storage (KV namespace SUBS): key "mgr" or "staff:<id>" → JSON list of push subscriptions.
// Routes: GET /vapid · POST /diag (no sign-in: why «تفعيل» failed on a phone) · POST /subscribe {sub} · POST /unsubscribe {endpoint} · POST /send {to, title, body, url}
//   staff may send to "mgr" only; the manager to anyone; "self" = the caller's own phones (test button).
// Secret VAPID_PRIVATE_JWK (set by deploy.mjs, never in the repo); VAPID_PUBLIC is a plain variable.

const PROJECT = 'consualtancy-group';
const WS = 'cg_secure_5a6b7488be127234cd776487';
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/`;
const SUBJECT = 'https://consultancygroup-eg.github.io/';
const MAX_SUBS = 8;

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400' };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

const enc = new TextEncoder();
const b64u = buf => { let s = ''; new Uint8Array(buf).forEach(b => s += String.fromCharCode(b)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = str => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)); const a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; };
const cat = (...arrs) => { const n = arrs.reduce((a, x) => a + x.length, 0); const out = new Uint8Array(n); let o = 0; arrs.forEach(x => { out.set(x, o); o += x.length; }); return out; };

// ---------- who is calling ----------
function tokenUid(tok) {
    try {
        const p = JSON.parse(new TextDecoder().decode(unb64u(tok.split('.')[1])));
        if (p.aud !== PROJECT || p.iss !== 'https://securetoken.google.com/' + PROJECT) return null;
        if (!p.exp || p.exp * 1000 < Date.now()) return null;
        return p.user_id || p.sub || null;
    } catch (e) { return null; }
}
async function whoIs(req) {
    const tok = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
    const uid = tok && tokenUid(tok);
    if (!uid) return null;
    const h = { Authorization: 'Bearer ' + tok };
    const a = await fetch(FS + 'cg_access/' + encodeURIComponent(uid), { headers: h });
    if (a.ok) {
        const d = await a.json();
        const sid = d.fields && d.fields.staffId && d.fields.staffId.stringValue;
        if (sid) return { role: 'staff', key: 'staff:' + sid };
    }
    const w = await fetch(FS + 'buffet_workspaces/' + WS + '?mask.fieldPaths=cgPushCheck', { headers: h });
    if (w.ok) return { role: 'mgr', key: 'mgr' };
    return null;
}

// ---------- Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) ----------
async function hkdf(salt, ikm, info, len) {
    const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, len * 8));
}
async function encrypt(sub, payload) {
    const uaPub = unb64u(sub.keys.p256dh), auth = unb64u(sub.keys.auth);
    const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
    const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
    const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
    const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, cat(enc.encode(payload), new Uint8Array([2]))));
    const rs = new Uint8Array(4); new DataView(rs.buffer).setUint32(0, 4096);
    return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}
let vapidKey = null;
async function vapidAuth(env, endpoint) {
    if (!vapidKey) vapidKey = await crypto.subtle.importKey('jwk', JSON.parse(env.VAPID_PRIVATE_JWK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const u = new URL(endpoint);
    const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const body = b64u(enc.encode(JSON.stringify({ aud: u.origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
    const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, vapidKey, enc.encode(head + '.' + body));
    return `vapid t=${head}.${body}.${b64u(sig)}, k=${env.VAPID_PUBLIC}`;
}
async function pushOne(env, sub, payload) {
    const body = await encrypt(sub, payload);
    const r = await fetch(sub.endpoint, { method: 'POST', body, headers: { Authorization: await vapidAuth(env, sub.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' } });
    return r.status;
}

// ---------- storage ----------
async function subsOf(env, key) { try { return JSON.parse(await env.SUBS.get(key)) || []; } catch (e) { return []; } }
const putSubs = (env, key, list) => list.length ? env.SUBS.put(key, JSON.stringify(list)) : env.SUBS.delete(key);
const goodSub = s => s && typeof s.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.keys && typeof s.keys.p256dh === 'string' && typeof s.keys.auth === 'string';

export default {
    async fetch(req, env) {
        if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
        const path = new URL(req.url).pathname;
        if (req.method === 'GET' && path === '/vapid') return json({ key: env.VAPID_PUBLIC });
        if (req.method !== 'POST') return json({ error: 'not-found' }, 404);
        if (path === '/diag') { // why «تفعيل» failed on a phone (no sign-in needed; small, kept 7 days)
            const t = (await req.text()).slice(0, 600);
            await env.SUBS.put('diag:' + new Date().toISOString(), t, { expirationTtl: 7 * 86400 });
            return json({ ok: true });
        }
        let data; try { data = await req.json(); } catch (e) { return json({ error: 'bad-json' }, 400); }
        const who = await whoIs(req);
        if (!who) return json({ error: 'not-allowed' }, 403);

        if (path === '/subscribe') {
            const s = data.sub;
            if (!goodSub(s)) return json({ error: 'bad-sub' }, 400);
            const clean = { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth }, at: Date.now(), ua: String(data.device || '').slice(0, 60) };
            const list = (await subsOf(env, who.key)).filter(x => x.endpoint !== s.endpoint);
            list.unshift(clean);
            await putSubs(env, who.key, list.slice(0, MAX_SUBS));
            return json({ ok: true, as: who.key, count: Math.min(list.length, MAX_SUBS) });
        }
        if (path === '/unsubscribe') {
            const list = await subsOf(env, who.key);
            await putSubs(env, who.key, list.filter(x => x.endpoint !== data.endpoint));
            return json({ ok: true });
        }
        if (path === '/send') {
            let to = String(data.to || '');
            if (to === 'self') to = who.key;
            if (!(to === 'mgr' || /^staff:[\w-]{1,64}$/.test(to))) return json({ error: 'bad-to' }, 400);
            if (who.role === 'staff' && to !== 'mgr' && to !== who.key) return json({ error: 'not-allowed' }, 403);
            const msg = JSON.stringify({ title: String(data.title || '').slice(0, 120), body: String(data.body || '').slice(0, 400), url: String(data.url || '').slice(0, 300), tag: String(data.tag || '').slice(0, 60) });
            const list = await subsOf(env, to);
            const res = await Promise.all(list.map(s => pushOne(env, s, msg).catch(() => 0)));
            const keep = list.filter((s, i) => res[i] !== 404 && res[i] !== 410);
            if (keep.length !== list.length) await putSubs(env, to, keep);
            return json({ ok: true, sent: res.filter(c => c >= 200 && c < 300).length, phones: list.length, codes: res });
        }
        return json({ error: 'not-found' }, 404);
    }
};
