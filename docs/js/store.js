// Games live in IndexedDB as { id, sgf, cursor, updated, summary fields }.
let dbp;
const open = () => (dbp ||= new Promise((ok, no) => {
  const r = indexedDB.open('kifu', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('games', { keyPath: 'id' });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => { dbp = null; no(r.error); };
}));
async function run(mode, fn) {
  const db = await open();
  return new Promise((ok, no) => {
    const tx = db.transaction('games', mode), req = fn(tx.objectStore('games'));
    tx.oncomplete = () => ok(req.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
}
export const put = (g) => run('readwrite', (s) => s.put(g));
export const get = (id) => run('readonly', (s) => s.get(id));
export const remove = (id) => run('readwrite', (s) => s.delete(id));
export const all = async () => (await run('readonly', (s) => s.getAll())).sort((a, b) => b.updated - a.updated);
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
