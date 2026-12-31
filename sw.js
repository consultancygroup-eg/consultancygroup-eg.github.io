// Service worker for the installed phone/laptop app (PWA).
// Fast open (30 Nov 2026, changed 1 Dec: own files network-first with a 3 s limit, see fetch): the saved copy opens at once, even with no internet, and the newest version is
// downloaded in the background at the same time. When something changed, the open page is told and shows
// «فيه نسخة أحدث» (one tap reloads it), so updates still arrive without sending files.
// The data itself is not handled here: it stays in the browser storage and syncs through Firestore as before.
const CACHE = 'cg-facility-v1';
const CACHE_HOSTS = [self.location.host, 'www.gstatic.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== 'cg-unsent').map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});

function sameStamp(a, b) {
    if (!a || !b) return false;
    const k = r => (r.headers.get('etag') || '') + '|' + (r.headers.get('last-modified') || '') + '|' + (r.headers.get('content-length') || '');
    const ka = k(a), kb = k(b);
    return ka !== '||' && ka === kb;
}
let notifyTimer = null;
function tellUpdated() {
    clearTimeout(notifyTimer);
    // wait a moment so the page, script and styles are all new before offering the reload
    notifyTimer = setTimeout(() => self.clients.matchAll({ type: 'window' }).then(list => list.forEach(c => c.postMessage({ type: 'cg-updated' }))), 2500);
}

self.addEventListener('fetch', (e) => {
    const req = e.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (!CACHE_HOSTS.includes(url.host)) return; // Firestore and other live traffic go straight to the network
    const own = url.host === self.location.host;
    e.respondWith(caches.open(CACHE).then(async cache => {
        const key = own ? (req.mode === 'navigate' ? new Request(url.origin + url.pathname) : req) : req;
        const cached = await cache.match(key, { ignoreSearch: own });
        // 20 Dec 2026: an update asked by the program («حدّث الآن», or the phone updating itself) waits for the whole
        // new file and saves it before answering, with no 3 s limit, so the reload right after opens the new version.
        if (own && req.cache === 'reload') {
            try {
                const res = await fetch(req, { cache: 'no-store' });
                if (res && res.ok) { await cache.put(key, res.clone()); return res; }
            } catch (er) {}
            return cached || Response.error();
        }
        let changed = false, servedCached = true;
        const fromNet = fetch(req, { cache: 'no-store' }).then(res => {
            if (res && (res.ok || res.type === 'opaque')) {
                if (own && cached && res.ok && !sameStamp(cached, res)) changed = true;
                cache.put(key, res.clone()).catch(() => {});
            }
            return res;
        });
        if (cached) {
            // 1 Dec 2026: the program's own files come from the internet first, so a phone opens the newest version
            // right away (no need to update another device or wait for «فيه نسخة أحدث»). If the internet is slow
            // or off, the saved copy opens after 3 seconds at most.
            if (own) {
                const late = new Promise(res => setTimeout(() => res(null), 3000));
                const net = fromNet.then(r => (r && r.ok ? r : null), () => null);
                // «فيه نسخة أحدث» only when the saved copy had to be shown and the internet one turned out newer
                e.waitUntil(fromNet.then(() => new Promise(r => setTimeout(r, 100))).then(() => { if (changed && servedCached) tellUpdated(); }, () => {}));
                return Promise.race([net, late]).then(r => { if (r) { servedCached = false; return r; } return cached; });
            }
            e.waitUntil(fromNet.then(() => { if (changed) tellUpdated(); }, () => {})); // refresh in the background
            return cached;
        }
        return fromNet.catch(() => Promise.resolve(req.mode === 'navigate' ? cache.match('./', { ignoreSearch: true }) : undefined).then(hit => hit || Response.error()));
    }));
});
// A buffet employee's request still on the phone (marked by staff/staff.js in the cache 'cg-unsent'): when the internet
// is back and the staff app is closed, a notification asks them to open it, which sends the request.
self.addEventListener('sync', (e) => {
    if (e.tag !== 'cg-unsent') return;
    e.waitUntil(new Promise(r => setTimeout(r, 15000)).then(async () => {
        const left = await (await caches.open('cg-unsent')).match('/cg-unsent');
        if (!left) return;
        const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        if (open.some(c => /\/staff\//.test(c.url) && c.visibilityState === 'visible')) throw new Error('still sending'); // the browser tries again later
        const base = self.registration.scope;
        await self.registration.showNotification('طلب الصرف لسه ماوصلش', {
            body: 'اضغط هنا وافتح التطبيق علشان الطلب يتبعت لمدير المرافق.', dir: 'rtl', lang: 'ar', tag: 'cg-unsent', requireInteraction: true,
            icon: base + 'assets/pwa_icon_192.png', badge: base + 'assets/pwa_icon_192.png', data: { url: base + 'staff/?app=staff' }
        });
    }));
});
// Phone notifications (2 Dec 2026): the Worker cg-push.cg-facility.workers.dev sends {title, body, url, tag},
// encrypted; the browser decrypts it and wakes this file even when the program is closed.
self.addEventListener('push', (e) => {
    let d = {};
    try { d = e.data ? e.data.json() : {}; } catch (er) { d = { body: e.data ? e.data.text() : '' }; }
    const base = self.registration.scope;
    e.waitUntil(self.registration.showNotification(d.title || 'إدارة المرافق', {
        body: d.body || '', dir: 'rtl', lang: 'ar',
        icon: base + 'assets/pwa_icon_192.png', badge: base + 'assets/pwa_icon_192.png',
        tag: d.tag || undefined, renotify: !!d.tag, data: { url: d.url || '' }, vibrate: [120, 60, 120]
    }));
});
self.addEventListener('notificationclick', (e) => {
    e.notification.close();
    const want = (e.notification.data && e.notification.data.url) || '';
    const staff = /\/staff\//.test(want);
    e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
        // open the right app: the staff page for staff notifications, the program for the manager's
        const w = list.find(c => c.url.startsWith(self.registration.scope) && (/\/staff\//.test(c.url) === staff));
        return w ? w.focus() : self.clients.openWindow(want || './');
    }));
});
