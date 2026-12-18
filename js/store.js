// تخزين داخلي على الجهاز — IndexedDB. لا يُرفع أي شيء لأي خادم.
const DB_NAME = 'pdf2word';
const DB_VER = 1;
let _db = null;

export function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('docs')) {
        const s = db.createObjectStore('docs', { keyPath: 'id' });
        s.createIndex('createdAt', 'createdAt');
        s.createIndex('name', 'name');
      }
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'k' });
    };
    r.onsuccess = () => { _db = r.result; res(_db); };
    r.onerror = () => rej(r.error);
  });
}

function tx(store, mode = 'readonly') {
  return openDB().then(db => db.transaction(store, mode).objectStore(store));
}
const wrap = req => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

export const store = {
  async putDoc(doc) { return wrap((await tx('docs', 'readwrite')).put(doc)); },
  async getDoc(id) { return wrap((await tx('docs')).get(id)); },
  async allDocs() { return wrap((await tx('docs')).getAll()); },
  async deleteDoc(id) {
    const s = await tx('docs', 'readwrite');
    return wrap(s.delete(id));
  },
  async putBlob(id, dataUrl) { return wrap((await tx('blobs', 'readwrite')).put({ id, dataUrl })); },
  async getBlob(id) {
    const r = await wrap((await tx('blobs')).get(id));
    return r ? r.dataUrl : null;
  },
  async setSetting(k, v) { return wrap((await tx('settings', 'readwrite')).put({ k, v })); },
  async settings() {
    const rows = await wrap((await tx('settings')).getAll());
    const o = {};
    for (const r of rows) o[r.k] = r.v;
    return o;
  },
};

export function uid() {
  return 'd-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}
