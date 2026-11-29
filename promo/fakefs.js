// In-memory stand-in for Firestore, shared by every app frame on the promo page.
// Used only while recording the promo video: the real Firebase SDK is blocked, so nothing
// ever reaches the real cloud workspace. Supports the calls app.js makes.
(function () {
  const store = new Map();            // path -> data (plain JSON)
  const listeners = new Set();        // {kind:'doc'|'q', path, filters, cb}
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  let autoId = 0;

  const docSnap = (path) => {
    const d = store.get(path);
    return { id: path.split('/').pop(), exists: d !== undefined, data: () => clone(d), ref: new DocRef(path),
      metadata: { hasPendingWrites: false, fromCache: false } };
  };
  const match = (d, f) => {
    const v = d[f[0]], w = f[2];
    switch (f[1]) { case '==': return v === w; case '>': return v > w; case '<': return v < w; case '>=': return v >= w; case '<=': return v <= w; case '!=': return v !== w; }
    return true;
  };
  const querySnap = (path, filters) => {
    const pre = path + '/';
    const docs = [];
    store.forEach((d, p) => {
      if (!p.startsWith(pre) || p.slice(pre.length).includes('/')) return;
      if (filters.every(f => match(d, f))) docs.push(docSnap(p));
    });
    return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn),
      docChanges: () => docs.map(doc => ({ type: 'added', doc })), metadata: { hasPendingWrites: false, fromCache: false } };
  };
  const fire = (l) => { try { l.kind === 'doc' ? l.cb(docSnap(l.path)) : l.cb(querySnap(l.path, l.filters)); } catch (e) { console.warn('fakefs listener', e); } };
  const changed = (path) => {
    const parent = path.split('/').slice(0, -1).join('/');
    listeners.forEach(l => { if ((l.kind === 'doc' && l.path === path) || (l.kind === 'q' && l.path === parent)) setTimeout(() => fire(l), 0); });
  };
  const write = (path, data, merge) => {
    data = clone(data);
    store.set(path, merge && store.has(path) ? Object.assign(clone(store.get(path)), data) : data);
    changed(path);
  };

  class DocRef {
    constructor(path) { this.path = path; this.id = path.split('/').pop(); }
    collection(n) { return new ColRef(this.path + '/' + n); }
    get() { return Promise.resolve(docSnap(this.path)); }
    set(d, o) { write(this.path, d, o && o.merge); return Promise.resolve(); }
    update(d) { write(this.path, d, true); return Promise.resolve(); }
    delete() { store.delete(this.path); changed(this.path); return Promise.resolve(); }
    onSnapshot(cb) { const l = { kind: 'doc', path: this.path, cb }; listeners.add(l); setTimeout(() => fire(l), 0); return () => listeners.delete(l); }
  }
  class Query {
    constructor(path, filters) { this.path = path; this.filters = filters || []; }
    where(f, op, v) { return new Query(this.path, this.filters.concat([[f, op, v]])); }
    orderBy() { return this; } limit() { return this; }
    get() { return Promise.resolve(querySnap(this.path, this.filters)); }
    onSnapshot(cb) { const l = { kind: 'q', path: this.path, filters: this.filters, cb }; listeners.add(l); setTimeout(() => fire(l), 0); return () => listeners.delete(l); }
  }
  class ColRef extends Query {
    constructor(path) { super(path, []); }
    doc(id) { return new DocRef(this.path + '/' + (id || ('auto' + (++autoId) + Date.now()))); }
    add(d) { const r = this.doc(); return r.set(d).then(() => r); }
  }
  const db = {
    collection: n => new ColRef(n),
    runTransaction(fn) {
      const ops = [];
      const tx = { get: r => r.get(), set: (r, d, o) => { ops.push(() => r.set(d, o)); return tx; },
        update: (r, d) => { ops.push(() => r.update(d)); return tx; }, delete: r => { ops.push(() => r.delete()); return tx; } };
      return Promise.resolve().then(() => fn(tx)).then(v => { ops.forEach(o => o()); return v; });
    },
    batch() { const ops = []; const b = { set: (r, d, o) => { ops.push(() => r.set(d, o)); return b; }, update: (r, d) => { ops.push(() => r.update(d)); return b; }, delete: r => { ops.push(() => r.delete()); return b; }, commit: () => { ops.forEach(o => o()); return Promise.resolve(); } }; return b; },
    enablePersistence: () => Promise.resolve(), settings: () => {},
  };
  window.__FAKE_FS = { db, store };
})();
