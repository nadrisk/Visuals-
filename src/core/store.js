// Tiny IndexedDB wrapper: autosaves the project and imported files on this device.
let dbp;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('nv-studio', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('assets'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode); const s = t.objectStore(store);
    const r = fn(s); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
  });
}
export const kvGet = (k) => tx('kv', 'readonly', (s) => s.get(k));
export const kvSet = (k, v) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const assetGet = (k) => tx('assets', 'readonly', (s) => s.get(k));
export const assetSet = (k, v) => tx('assets', 'readwrite', (s) => s.put(v, k));
export const assetDel = (k) => tx('assets', 'readwrite', (s) => s.delete(k));
export const assetClear = () => tx('assets', 'readwrite', (s) => s.clear());
export const kvDel = (k) => tx('kv', 'readwrite', (s) => s.delete(k));
export const assetKeys = () => tx('assets', 'readonly', (s) => s.getAllKeys());
