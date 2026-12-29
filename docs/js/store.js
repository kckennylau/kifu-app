// IndexedDB storage.
// games:   { id, sgf, cursor, free, updated, folder, order, + summary fields }
// folders: { id, name, order }
// Lists sort by ascending order. New items use -Date.now(), so they go on top.
import { parseSgf, summaryOf } from './core.js';

let dbp;
const open = () => (dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('kifu', 2);
  r.onupgradeneeded = (e) => {
    const db = r.result;
    if (e.oldVersion < 1) db.createObjectStore('games', { keyPath: 'id' });
    if (e.oldVersion < 2) db.createObjectStore('folders', { keyPath: 'id' });
    if (e.oldVersion === 1) {
      r.transaction.objectStore('games').openCursor().onsuccess = (ev) => {
        const c = ev.target.result;
        if (!c) return;
        const g = { ...c.value, folder: null, order: -c.value.updated };
        try { Object.assign(g, summaryOf(parseSgf(g.sgf)[0])); } catch { /* keep the old summary */ }
        c.update(g);
        c.continue();
      };
    }
  };
  r.onsuccess = () => {
    r.result.onversionchange = () => { r.result.close(); dbp = null; };
    ok(r.result);
  };
  r.onblocked = () => no(new Error('Kifu is open somewhere else. Close it there and try again.'));
  r.onerror = () => { dbp = null; no(r.error); };
}));
async function run(name, mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction(name, mode), req = fn(tx.objectStore(name));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
// Changes some fields of several records in one transaction: [[id, changes], ...]
const patchAll = (name) => (list) => run(name, 'readwrite', (s) => {
  for (const [id, changes] of list)
    s.get(id).onsuccess = (e) => e.target.result && s.put({ ...e.target.result, ...changes });
});

export const put = (g) => run('games', 'readwrite', (s) => s.put(g));
export const get = (id) => run('games', 'readonly', (s) => s.get(id));
export const remove = (id) => run('games', 'readwrite', (s) => s.delete(id));
export const all = async () => (await run('games', 'readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated);
export const patchGames = patchAll('games');

export const folders = async () => (await run('folders', 'readonly', (s) => s.getAll())).sort((a, b) => a.order - b.order);
export const putFolder = (f) => run('folders', 'readwrite', (s) => s.put(f));
export const removeFolder = (id) => run('folders', 'readwrite', (s) => s.delete(id));
export const patchFolders = patchAll('folders');

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
