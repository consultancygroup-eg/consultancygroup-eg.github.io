// The building view: which floors were recorded today, and recording one floor after another.
// Readable source. src/apply.py puts it at the end of the built program files, where it replaces the screens below.
// It only draws and calls the program's own save functions; saving and cloud code is not touched.
const cgB = { quiet: false, last: '', auto: '', sel: '', pushDay: {} };
const cgBNum = f => ({ 'الدور الرابع': 4, 'الدور الخامس': 5, 'الدور السادس': 6, 'الدور السابع': 7, 'الدور الثامن': 8, 'الدور التاسع': 9 })[f] || '';
const cgBTop = () => FURN_FLOORS.slice().reverse(); // 9 at the top, as in the building
const cgBPending = () => (typeof staffPending !== 'undefined' && Array.isArray(staffPending) ? staffPending : []);
const cgBAr = () => currentLang === 'ar';
const cgBT = (ar, en) => (cgBAr() ? ar : en);

function cgBCount(n) {
    if (!cgBAr()) return n + (n === 1 ? ' item' : ' items');
    return n === 1 ? 'صنف واحد' : n === 2 ? 'صنفين' : n + (n <= 10 ? ' أصناف' : ' صنف');
}
function cgBDate(ymd) {
    const d = new Date(String(ymd) + 'T12:00:00');
    return isNaN(d) ? String(ymd || '') : d.toLocaleDateString(cgBAr() ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
function cgBRows(floor, date) { return transactions.filter(t => t && t.floor === floor && t.date === date); }
function cgBGroup(rows) { // one line for each item
    const m = new Map();
    rows.forEach(t => {
        const it = inventory.find(i => i.id === t.itemId);
        const g = m.get(t.itemId) || { name: it ? it.name : 'صنف محذوف', unit: it ? it.unit : '', qty: 0 };
        g.qty += Number(t.qty) || 0; m.set(t.itemId, g);
    });
    return [...m.values()];
}
function cgBWho(rows) { return [...new Set(rows.map(t => t.recipient).filter(Boolean))].join('، '); }
function cgBTime(rows) { // the id of a record is the moment it was saved
    const d = new Date(Math.max(0, ...rows.map(t => Number(t.id) || 0)));
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` === localTodayStr()
        ? d.toLocaleTimeString(cgBAr() ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: 'numeric', minute: '2-digit' }) : '';
}
function cgBState(floor) {
    const rows = cgBRows(floor, localTodayStr()), req = cgBPending().find(r => r.floor === floor);
    if (rows.length) return { floor, done: true, req, state: cgBT('اتسجل ', 'Recorded, ') + cgBCount(cgBGroup(rows).length), sub: [cgBWho(rows), cgBTime(rows)].filter(Boolean).join(cgBT('، ', ', ')) };
    if (req) return { floor, req, state: cgBT('طلب منتظر موافقتك', 'Request waiting for you'), sub: req.staffName + cgBT('، ', ', ') + cgBCount((req.items || []).length) };
    const last = transactions.reduce((a, t) => (t && t.floor === floor && t.date && t.date > a ? t.date : a), '');
    return { floor, state: cgBT('لسه ماتسجلش', 'Not recorded yet'), sub: last ? cgBT('آخر صرف ', 'Last issue ') + cgBDate(last) : cgBT('مفيش صرف قبل كده', 'No issues so far') };
}
function cgBLeftText() {
    const n = FURN_FLOORS.filter(f => !cgBRows(f, localTodayStr()).length).length;
    if (!cgBAr()) return n ? `${n} floor${n > 1 ? 's' : ''} left today` : 'All floors recorded today';
    return !n ? 'كل الأدوار اتسجلت النهارده' : n === 1 ? 'باقي دور واحد النهارده' : n === 2 ? 'باقي دورين النهارده' : `باقي ${n} أدوار النهارده`;
}
function cgBNext(cur, date) { // the next floor down with nothing recorded that day; a floor with a waiting request comes last
    const l = cgBTop(), i = l.indexOf(cur), order = l.slice(i + 1).concat(l.slice(0, i)).filter(f => !cgBRows(f, date).length);
    return order.find(f => !cgBPending().some(r => r.floor === f)) || order[0] || '';
}
function cgBHouse(act, sel) {
    return `<div class="cgb-house">${cgBTop().map(f => {
        const s = cgBState(f);
        return `<button type="button" class="cgb-floor${s.done ? ' lit' : ''}${sel === f ? ' sel' : ''}" data-f="${f}" onclick="${act}(this.dataset.f)"><b>${cgBNum(f)}</b><span><strong>${escHtml(s.state)}</strong><small>${escHtml(s.sub)}</small></span><i class="cgb-win${s.req && !s.done ? ' one' : ''}" aria-hidden="true"><u></u><u></u><u></u><u></u><u></u></i></button>`;
    }).join('')}</div>`;
}

// ---------- is it saved? ----------
function cgBSync() {
    let dirty = false, seen = false;
    try { dirty = cgCloudDirty(); } catch (e) {}
    try { seen = !!cloudDb && !!cgCloudSeen; } catch (e) {}
    if (dirty) return navigator.onLine ? { k: 'wait', t: cgBT('محفوظ على الجهاز، بيترفع', 'Saved here, uploading') } : { k: 'wait', t: cgBT('محفوظ على الجهاز، مستني النت', 'Saved here, waiting for internet') };
    if (!navigator.onLine) return { k: 'wait', t: cgBT('مفيش نت، سجّل عادي', 'No internet, keep recording') };
    return seen ? { k: 'ok', t: cgBT('كله محفوظ ومتزامن', 'Everything saved and synced') } : { k: 'wait', t: cgBT('بيتصل بالسحابة', 'Connecting') };
}
function cgBSyncPaint() {
    const pill = document.getElementById('cloud-sync-pill');
    if (pill && !document.getElementById('cgb-sync-desk')) pill.insertAdjacentHTML('afterend', '<span id="cgb-sync-desk" class="cgb-sync no-print" role="status"></span>');
    const s = cgBSync();
    document.querySelectorAll('.cgb-sync').forEach(el => { if (el.textContent !== s.t) el.textContent = s.t; el.classList.toggle('ok', s.k === 'ok'); });
}
{ const a = updateCloudStatusBadge; updateCloudStatusBadge = function () { const r = a.apply(this, arguments); cgBSyncPaint(); return r; }; }
{ const a = cgSetDirty; cgSetDirty = function () { const r = a.apply(this, arguments); cgBSyncPaint(); return r; }; }
window.addEventListener('online', cgBSyncPaint);
window.addEventListener('offline', cgBSyncPaint);

// after a save the gold strip says it was saved; the pop-up said it again on top of the save button
{ const a = showToast; showToast = function (m, kind) { if (cgB.quiet && kind === 'success') return; return a.apply(this, arguments); }; }
function cgBQuiet(fn) { cgB.quiet = true; try { return fn(); } finally { cgB.quiet = false; } }

// ---------- phone: first screen ----------
{ const a = mRenderHome; mRenderHome = function () {
    a.apply(this, arguments);
    const stack = document.querySelector('#pane-m-home .m-stack');
    if (!stack) return;
    stack.insertAdjacentHTML('afterbegin', `<div class="cgb-top"><h2>${cgBLeftText()}</h2><p>${cgBDate(localTodayStr())}</p><span class="cgb-sync" role="status"></span></div>${cgBHouse('cgBPhoneFloor')}`);
    cgBSyncPaint();
}; }
function cgBPhoneFloor(f) {
    if (!cgBRows(f, localTodayStr()).length && cgBPending().some(r => r.floor === f)) { switchTab('m-req'); return; }
    M.qFloor = f; M.qWho = ''; M.qDate = localTodayStr(); cgB.auto = M.qDate; cgB.last = '';
    switchTab('m-quick');
}

// ---------- phone: record a floor, then the next one ----------
mRenderQuick = function () {
    const pane = document.getElementById('pane-m-quick');
    if (!pane) return;
    const today = localTodayStr();
    // an app left open overnight must not keep recording with yesterday's date
    if (!M.qDate || (M.qDate === cgB.auto && cgB.auto !== today)) { M.qDate = today; cgB.auto = today; }
    const staff = issueFloorStaff(M.qFloor), stock = getStockBalances('CURRENT'), done = cgBGroup(cgBRows(M.qFloor, M.qDate));
    if (!M.qWho && staff.length === 1) M.qWho = staff[0].name;
    const names = staff.map(s => s.name), other = M.qWho && !names.includes(M.qWho);
    const item = it => `<div class="cgb-item"><span><b>${escHtml(it.name)}</b><small>في المخزن ${mNum(stockOf(stock, it).available)} ${escHtml(it.unit)}</small></span>
        <button type="button" aria-label="زوّد ${escHtml(it.name)}" onclick="cgBStep(${it.id},1)">+</button><input type="number" inputmode="numeric" min="0" placeholder="0" value="${M.qQty[it.id] || ''}" id="cgb-q-${it.id}" aria-label="عدد ${escHtml(it.name)}" onfocus="this.select()" onchange="cgBSetQty(${it.id}, this.value)"><button type="button" aria-label="قلّل ${escHtml(it.name)}" onclick="cgBStep(${it.id},-1)">−</button></div>`;
    pane.innerHTML = `<div class="cgb-entry">
        <div class="cgb-head"><b>${cgBNum(M.qFloor)}</b><h2>تسجيل صرف ${escHtml(M.qFloor)}</h2></div>
        ${cgB.last ? `<p class="cgb-saved" role="status">${escHtml(cgB.last)} اتحفظ</p>` : ''}
        <div class="cgb-pad">
            <div class="cgb-pick" role="group" aria-label="الدور">${cgBTop().map(f => `<button type="button" class="${cgBRows(f, M.qDate).length ? 'lit' : ''}${f === M.qFloor ? ' sel' : ''}" aria-label="${f}" data-f="${f}" onclick="M.qFloor=this.dataset.f; M.qWho=''; cgB.last=''; mRenderQuick()">${cgBNum(f)}</button>`).join('')}</div>
            ${done.length ? `<p class="cgb-already">متسجل للدور ده في نفس اليوم: ${done.map(g => `${escHtml(g.name)} ${g.qty}`).join('، ')}. اللي هتحفظه هيتضاف عليهم.</p>` : ''}
            <div class="m-lbl">المستلم</div>
            <div class="m-chips">${staff.map(s => `<button type="button" class="m-chip${M.qWho === s.name ? ' on' : ''}" data-n="${escHtml(s.name)}" onclick="M.qWho=this.dataset.n; mRenderQuick()">${escHtml(s.name)}${s.sub ? ' <small>(بديل)</small>' : ''}</button>`).join('')}${other ? `<button type="button" class="m-chip on">${escHtml(M.qWho)}</button>` : ''}<button type="button" class="m-chip add" onclick="mOtherNameSheet()">اسم آخر</button></div>
            <label class="cgb-date${M.qDate === today ? '' : ' old'}"><span>تاريخ الصرف${M.qDate === today ? ' (اليوم)' : ''}</span><input type="date" value="${M.qDate}" onchange="M.qDate=this.value; cgB.auto=''; mRenderQuick()"></label>
        </div>
        ${[...new Set(inventory.map(i => i.cat))].map(c => `<h3 class="cgb-cat">${escHtml(c)}</h3><div class="cgb-items">${inventory.filter(i => i.cat === c).map(item).join('')}</div>`).join('')}
        <p class="cgb-note"><span class="cgb-sync" role="status"></span></p>
    </div>`;
    mIcons(pane);
    mQuickBar();
    cgBSyncPaint();
};
function cgBSetQty(id, v) {
    const it = inventory.find(x => x.id === id);
    if (!it) return;
    const av = Math.max(0, stockOf(getStockBalances('CURRENT'), it).available);
    let q = Math.max(0, Math.floor(Number(v) || 0));
    if (q > av) { showToast(`الموجود في المخزن ${av} بس`, 'warning'); q = av; }
    M.qQty[id] = q;
    const el = document.getElementById('cgb-q-' + id);
    if (el) el.value = q || '';
    mQuickBar();
}
function cgBStep(id, d) { cgBSetQty(id, (M.qQty[id] || 0) + d); }
mQuickBar = function () {
    const bar = document.getElementById('m-actbar');
    if (!bar) return;
    if (activeTab !== 'm-quick') { bar.hidden = true; return; }
    const n = Object.values(M.qQty).filter(q => q > 0).length, next = cgBNext(M.qFloor, M.qDate || localTodayStr());
    bar.hidden = false;
    // keep the same button: replacing it while a typed number is being confirmed would swallow the tap on it
    let b = bar.querySelector('.cgb-save');
    if (!b) { bar.innerHTML = '<button type="button" class="m-gold-btn cgb-save" onclick="mQuickSubmit()"></button>'; b = bar.firstElementChild; }
    b.textContent = !M.qWho ? 'اختر المستلم' : !n ? 'اختر الأصناف' : next ? `احفظ وانتقل ل${next.replace(/^ا/, '')}` : 'احفظ، وكده كل الأدوار خلصت';
};
{ const a = mQuickSubmit; mQuickSubmit = function () {
    const el = document.activeElement;
    if (el && el.id && el.id.startsWith('cgb-q-')) el.blur(); // a number typed and not confirmed yet
    const n = transactions.length, floor = M.qFloor, date = M.qDate || localTodayStr(), last = !cgBNext(floor, date);
    if (last) a.apply(this, arguments); else cgBQuiet(() => a.apply(this, arguments));
    if (transactions.length <= n) return; // nothing was saved: the program already said why
    const next = cgBNext(floor, date);
    if (!next) { cgB.last = ''; switchTab('m-home'); return; }
    cgB.last = floor; M.qFloor = next; M.qWho = '';
    mRenderQuick();
    const body = document.querySelector('.content-body');
    if (body) body.scrollTop = 0;
}; }

// ---------- requests ----------
function cgBReqDate(r) { return r.date || String(r.createdAt || '').slice(0, 10); }
function cgBReqNote(r) { // a request that arrived late, or for a floor already recorded that day
    const d = cgBReqDate(r), rows = cgBRows(r.floor, d), out = [];
    if (d && d < localTodayStr()) out.push(`الطلب ده بتاريخ ${cgBDate(d)}، ولو وافقت هيتسجل بالتاريخ ده.`);
    if (rows.length) out.push(`انتبه: ${r.floor} متسجل له صرف في نفس اليوم (${cgBGroup(rows).map(g => g.name + ' ' + g.qty).join('، ')}). لو وافقت هيتخصم مرة تانية.`);
    return out.join('\n');
}
mRenderReq = function () {
    const pane = document.getElementById('pane-m-req');
    if (!pane) return;
    const list = cgBPending(), stock = getStockBalances('CURRENT');
    const card = r => {
        const note = cgBReqNote(r), id = escHtml(r.id);
        return `<section class="cgb-req"><div class="cgb-req-h"><b>${cgBNum(r.floor)}</b><div><strong>${escHtml(r.staffName)}</strong><small>${escHtml(r.floor)}، ${escHtml(staffReqTime(r))}${r.bio ? '، مؤكد بالبصمة' : ''}</small></div></div>
        ${note ? `<p class="cgb-already">${escHtml(note).replace(/\n/g, '<br>')}</p>` : ''}${cgVoiceHtml(r)}
        ${(r.items || []).length ? (r.items || []).map(i => { const it = inventory.find(x => x.id === i.itemId), av = it ? stockOf(stock, it).available : 0; return `<div class="cgb-line"><span>${escHtml(it ? it.name : i.name)}<small class="${av < i.qty ? 'm-bad' : ''}">في المخزن ${mNum(av)}</small></span><b>${Number(i.qty) || 0}</b></div>`; }).join('') : '<div class="m-hint">رسالة صوتية فقط. اسمعها واضغط «عدّل الطلب» لإضافة الأصناف.</div>'}
        <div class="cgb-acts admin-only"><button type="button" class="m-gold-btn" onclick="staffDecide('${id}', true)">راجع ووافق</button><button type="button" class="m-line-btn" onclick="mReqEditSheet('${id}')">عدّل الطلب</button><button type="button" class="m-line-btn m-bad" onclick="staffDecide('${id}', false)">ارفض</button></div></section>`;
    };
    const ok = new Map();
    transactions.forEach(t => { if (t && t.approvedAt && t.approvedBy) { const k = t.approvedAt + t.floor; ok.set(k, (ok.get(k) || []).concat(t)); } });
    const past = [...ok.values()].sort((x, y) => String(y[0].approvedAt).localeCompare(String(x[0].approvedAt))).slice(0, 4);
    pane.innerHTML = `<div class="m-stack"><div id="m-acc-box">${staffAccHtml()}</div>
        <h2 class="cgb-title">${!cloudDb ? 'الطلبات محتاجة نت' : !list.length ? 'مفيش طلبات منتظرة' : list.length === 1 ? 'طلب واحد منتظر' : list.length === 2 ? 'طلبين منتظرين' : list.length + ' طلبات منتظرة'}</h2>
        ${!cloudDb ? '<p class="cgb-already">الطلبات بتظهر هنا لما البرنامج يتصل بالإنترنت. تسجيلك انت شغال عادي.</p>' : list.map(card).join('')}
        ${past.length ? `<div class="cgb-past"><h3>آخر الموافقات</h3>${past.map(g => `<div><strong>${escHtml(g[0].floor)}، ${cgBCount(g.length)}</strong><small>${escHtml(cgReqApproval(g[0]))}</small></div>`).join('')}</div>` : ''}
        <button type="button" class="m-link admin-only" onclick="cgPhotosOpen()">صور الأصناف</button><button type="button" class="m-link" onclick="mOpenDesk('staff')">الموظفين وروابطهم («المستخدمين»)</button></div>`;
    mIcons(pane);
};
// the approval question also says when the floor is already recorded, and the employee's notification names the day of the request
{ const a = staffDecide; staffDecide = function (id, yes) {
    const r = cgBPending().find(x => x.id === id);
    if (r) cgB.pushDay[r.staffId] = cgBReqDate(r);
    const note = yes && r ? cgBReqNote(r) : '', ask = window.confirm;
    if (!note) return a.apply(this, arguments);
    window.confirm = m => ask.call(window, note + '\n\n' + m);
    try { return a.apply(this, arguments); } finally { window.confirm = ask; }
}; }
{ const a = cgPushStaff; cgPushStaff = function (staffId, title, body) {
    const d = cgB.pushDay[staffId];
    if (d && /طلب الصرف/.test(title || '')) { delete cgB.pushDay[staffId]; return a.call(this, staffId, title + ' بتاريخ ' + cgBDate(d), body); }
    return a.apply(this, arguments);
}; }

// ---------- phone: words under the bottom icons ----------
Object.assign(M_TITLES, { 'm-home': 'المبنى', 'm-quick': 'تسجيل الصرف' });
{ const short = { 'لوحة التحكم': 'المبنى', 'طلبات الصرف': 'الطلبات', 'تحليل الطوابق للأصول': 'الطوابق', 'المكاتب والأقسام': 'الأقسام', 'مقر الإدارة العليا': 'المقر', 'طباعة الجرد': 'طباعة', 'الأقسام الرئيسية': 'الرئيسية', 'شحن الكهرباء': 'الكهرباء', 'طلبات الشراء': 'الشراء' };
  const a = mRenderNav; mRenderNav = function () {
    a.apply(this, arguments);
    document.querySelectorAll('#m-nav .m-nav-btn:not(.m-nav-lbl)').forEach(b => {
        const l = short[b.title] || b.title;
        b.classList.add('m-nav-lbl'); b.setAttribute('aria-label', l);
        b.insertAdjacentHTML('beforeend', `<small>${escHtml(l)}</small>`);
    });
}; }

// ---------- computer: first screen ----------
function cgBDesk() {
    const pane = document.getElementById('pane-dash');
    if (!pane || mIsOn()) return;
    let box = document.getElementById('cgb-desk');
    if (!box) { pane.insertAdjacentHTML('afterbegin', '<div id="cgb-desk" class="no-print"></div>'); box = document.getElementById('cgb-desk'); }
    const today = localTodayStr();
    if (!cgB.sel || !cgBRows(cgB.sel, today).length) cgB.sel = cgBTop().find(f => cgBRows(f, today).length) || '';
    const rows = cgB.sel ? cgBRows(cgB.sel, today) : [], stock = getStockBalances('CURRENT'), low = mLowItems(stock).slice(0, 5);
    box.innerHTML = `<div class="cgb-main"><h2>${cgBLeftText()}</h2><p>${cgBDate(today)}</p>${cgBHouse('cgBDeskFloor', cgB.sel)}</div>
        <aside>${rows.length ? `<section class="cgb-detail"><h3>${escHtml(trText(cgB.sel))} ${cgBT('النهارده', 'today')}</h3><p>${escHtml(cgBState(cgB.sel).sub)}</p>${cgBGroup(rows).map(g => `<div class="cgb-line"><span>${escHtml(trText(g.name))}</span><b>${g.qty}</b></div>`).join('')}
            <div class="cgb-btns"><button type="button" class="btn btn-primary" onclick="switchTab('history')">${cgBT('عدّل أو اطبع من السجل', 'Edit or print in the log')}</button><button type="button" class="btn btn-secondary admin-only" onclick="cgBDeskRecord(cgB.sel)">${cgBT('سجّل صرف تاني', 'Record more')}</button></div></section>`
            : `<section class="cgb-detail"><h3>${cgBT('لسه مفيش صرف النهارده', 'Nothing recorded today')}</h3><p>${cgBT('اضغط على أي دور علشان تبدأ تسجيل.', 'Pick a floor to start.')}</p></section>`}
        ${low.length ? `<section class="cgb-low"><h3>${cgBT('قرّب يخلص', 'Running low')}</h3>${low.map(i => `<div class="cgb-line"><span>${escHtml(trText(i.name))}</span><b>${mNum(stockOf(stock, i).available)} ${escHtml(trText(i.unit))}</b></div>`).join('')}<button type="button" class="m-link" onclick="switchTab('po')">${cgBT('اعمل أمر شراء', 'Make a purchase order')}</button></section>` : ''}</aside>`;
}
function cgBDeskFloor(f) {
    if (cgBRows(f, localTodayStr()).length) { cgB.sel = f; cgBDesk(); return; }
    if (cgBPending().some(r => r.floor === f)) { switchTab('staff'); return; }
    cgBDeskRecord(f);
}
function cgBDeskRecord(f) { cgB.last = ''; switchTab('terminal'); selectTerminalFloor(f); }
{ const a = renderDashboardTable; renderDashboardTable = function () { const r = a.apply(this, arguments); cgBDesk(); return r; }; }
{ const a = staffUpdateBadges; staffUpdateBadges = function () { const r = a.apply(this, arguments); if (activeTab === 'dash') cgBDesk(); if (activeTab === 'terminal') cgBTerm(); return r; }; }

// ---------- computer: record a floor, then the next one ----------
function cgBTermDate() { const d = document.getElementById('issue-date'); return (d && d.value) || localTodayStr(); }
function cgBTerm() {
    const pane = document.getElementById('pane-terminal');
    if (!pane || mIsOn()) return;
    const date = cgBTermDate();
    pane.querySelectorAll('.floor-select-card').forEach(c => {
        const rows = cgBRows(c.dataset.floor, date), req = cgBPending().some(r => r.floor === c.dataset.floor);
        let s = c.querySelector('.cgb-st');
        if (!s) { s = document.createElement('small'); s.className = 'cgb-st'; c.appendChild(s); }
        s.textContent = rows.length ? cgBT('اتسجل ', 'Recorded, ') + cgBCount(cgBGroup(rows).length) : req ? cgBT('طلب منتظر موافقتك', 'Request waiting for you') : cgBT('لسه ماتسجلش', 'Not recorded yet');
        c.classList.toggle('lit', !!rows.length);
    });
    let h = document.getElementById('cgb-term-head');
    if (!h) { pane.querySelector('.issue-meta-bar').insertAdjacentHTML('beforebegin', '<div id="cgb-term-head"></div>'); h = document.getElementById('cgb-term-head'); }
    const done = cgBGroup(cgBRows(terminalFloor, date));
    h.innerHTML = `<div class="cgb-head"><b>${cgBNum(terminalFloor)}</b><h2>${cgBT('تسجيل صرف ', 'Record issue: ')}${escHtml(trText(terminalFloor))}</h2></div>${cgB.last ? `<p class="cgb-saved" role="status">${escHtml(trText(cgB.last))} ${cgBT('اتحفظ', 'saved')}</p>` : ''}${done.length ? `<p class="cgb-already">${cgBT('متسجل للدور ده في نفس اليوم: ', 'Already recorded that day: ')}${done.map(g => `${escHtml(trText(g.name))} ${g.qty}`).join(cgBT('، ', ', '))}. ${cgBT('اللي هتحفظه هيتضاف عليهم.', 'What you save is added to it.')}</p>` : ''}`;
    const btn = pane.querySelector('[data-i18n="btnConfirmIssue"]'), next = cgBNext(terminalFloor, date);
    if (btn) btn.textContent = next ? cgBT('احفظ وانتقل ل' + next.replace(/^ا/, ''), 'Save, then ' + trText(next)) : cgBT('احفظ', 'Save');
}
{ const a = selectTerminalFloor; selectTerminalFloor = function (f) { if (f !== terminalFloor) cgB.last = ''; const r = a.apply(this, arguments); cgBTerm(); return r; }; }
{ const a = renderSmartTerminal; renderSmartTerminal = function () {
    // numbers typed and not saved yet stay when another device's change redraws the table
    const keep = {};
    document.querySelectorAll('.terminal-qty-field').forEach(i => { if (Number(i.value) > 0) keep[i.dataset.itemId] = i.value; });
    a.apply(this, arguments);
    document.querySelectorAll('.terminal-qty-field').forEach(i => { if (keep[i.dataset.itemId]) i.value = keep[i.dataset.itemId]; });
    if (Object.keys(keep).length) calculateTerminalSummary();
    cgBTerm();
}; }
{ const a = submitSmartIssue; submitSmartIssue = function (andPrint) {
    const n = transactions.length, floor = terminalFloor, last = !cgBNext(floor, cgBTermDate());
    if (last) a.call(this, andPrint); else cgBQuiet(() => a.call(this, andPrint));
    if (transactions.length <= n) return;
    document.querySelectorAll('.terminal-qty-field').forEach(i => { i.value = ''; });
    calculateTerminalSummary();
    const next = cgBNext(floor, transactions[0].date);
    if (!next) { cgB.sel = floor; if (!andPrint) switchTab('dash'); return; }
    if (!andPrint) { switchTab('terminal'); if (Array.isArray(cgTabTrail)) cgTabTrail = cgTabTrail.filter((t, i, l) => !(i === l.length - 1 && t === 'history')); }
    selectTerminalFloor(next);
    cgB.last = floor; cgBTerm();
    const body = document.querySelector('.content-body');
    if (body) body.scrollTop = 0;
}; }
document.addEventListener('change', e => { if (e.target && e.target.id === 'issue-date') cgBTerm(); });
document.addEventListener('DOMContentLoaded', cgBSyncPaint);
