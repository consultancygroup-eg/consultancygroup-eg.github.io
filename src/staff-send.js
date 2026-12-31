// Buffet staff phone: a request that did not leave the phone must be impossible to miss, and must keep trying.
// Readable source. src/apply.py puts it at the end of staff/staff.js.
const CG_SEND_LIMIT = 20000; // one try; a weak connection used to keep a single try open and block all the next ones
function cgSendLimit(p) { return Promise.race([p, new Promise((ok, no) => setTimeout(() => no(new Error('slow')), CG_SEND_LIMIT))]); }
// the old words («تم الإرسال. في انتظار موافقة…») were read as "approved"
const CG_WAIT_TEXT = 'الطلب وصل لمدير المرافق، ولسه ماوافقش عليه.';
{ const a = saMsgFollow; saMsgFollow = function () { a.apply(this, arguments); if (SA.msg && SA.msg.kind === 'wait' && /^تم الإرسال/.test(SA.msg.text)) SA.msg.text = CG_WAIT_TEXT; }; }
saFlush = function () {
    if (saFlushing || !cloudDb || !SA.cloudOk) return;
    const box = saOutbox();
    if (!box.length) return;
    saFlushing = true;
    const col = staffRef('staff_requests');
    // the request id is fixed on the phone, so trying again never makes a second copy
    const one = r => {
        const ref = col.doc(r.id), data = Object.assign({}, r);
        delete data._voice;
        const voice = r._voice ? staffRef('staff_voice').doc(r.id).set({ dataUrl: r._voice, staffId: r.staffId || '', createdAt: r.createdAt, authKey: EXPECTED_PASSWORD_HASH }) : Promise.resolve();
        return cgSendLimit(voice.then(() => cloudDb.runTransaction(tx => tx.get(ref).then(d => { if (!d.exists) tx.set(ref, data); })))).then(() => {
            if (!saOutbox().some(x => x.id === r.id)) return; // the live list already saw it arrive
            saSetOutbox(saOutbox().filter(x => x.id !== r.id));
        }).then(() => {
            const n = (r.items || []).length;
            cgPushMgr('طلب صرف جديد', (r.staffName || '') + ' (' + (r.floor || '') + ') ' + (n ? 'طلب ' + n + ' صنف' : 'أرسل رسالة صوتية') + (r.voice && n ? ' ومعه رسالة صوتية' : ''));
            if (SA.msg && SA.msg.reqId === r.id) SA.msg = { kind: 'wait', reqId: r.id, text: CG_WAIT_TEXT };
        }).catch(e => console.warn('request not sent yet:', e));
    };
    Promise.all(box.map(one)).finally(() => { saFlushing = false; saMsgFollow(); saRender(true); });
};
function cgSendNow() { if (!navigator.onLine) { showToast('مفيش إنترنت على الموبايل. افتح الواي فاي أو الباقة.', 'info'); return; } saFlush(); saRender(true); }

// a clear strip above every page while something is still on the phone only
{ const a = saRender; saRender = function () {
    a.apply(this, arguments);
    const app = document.getElementById('staff-app'), bar = app && app.querySelector('.sa-bar'), n = saOutbox().length, old = document.getElementById('cg-unsent');
    cgSendMark(n);
    if (old) old.remove();
    if (!bar || !n) return;
    bar.insertAdjacentHTML('afterend', `<div id="cg-unsent" role="alert" style="padding:12px 16px;background:#b3261e;color:#fff;font-size:16px;line-height:1.7"><b>${n === 1 ? 'طلبك لسه ماوصلش' : 'فيه ' + n + ' طلبات لسه ماوصلتش'} لمدير المرافق</b><br>${navigator.onLine ? 'بيتبعت دلوقتي. ماتقفلش التطبيق لحد ما الرسالة دي تختفي.' : 'مفيش إنترنت. افتح النت وخلّي التطبيق مفتوح لحد ما الرسالة دي تختفي.'}<br><button type="button" onclick="cgSendNow()" style="margin-top:8px;min-height:44px;padding:0 18px;border:0;border-radius:8px;background:#fff;color:#252525;font:inherit;font-weight:800">ابعت دلوقتي</button></div>`);
}; }

// tell sw.js that a request is waiting: when the internet is back and the app is closed, it reminds the employee to open it
let cgSendMarked = null;
function cgSendMark(n) {
    if (cgSendMarked === n || !('serviceWorker' in navigator) || !('caches' in window)) return;
    cgSendMarked = n;
    caches.open('cg-unsent').then(c => (n ? c.put('/cg-unsent', new Response(String(n))) : c.delete('/cg-unsent')))
        .then(() => (n ? navigator.serviceWorker.ready.then(r => r.sync && r.sync.register('cg-unsent')) : null)).catch(() => {});
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) saFlush(); });
window.addEventListener('pageshow', () => saFlush());
setInterval(() => { if (saOutbox().length) saFlush(); }, 8000);
