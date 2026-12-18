/* ThreadKeeper – local storage in IndexedDB. Nothing leaves the computer. */
(function () {
  'use strict';
  const DB_NAME = 'threadkeeper';
  const VERSION = 2;
  const STORES = ['conversations', 'messages', 'calls', 'blobs', 'annotations', 'sources', 'settings', 'incidents'];
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) {
          if (db.objectStoreNames.contains(s)) continue;
          if (s === 'blobs' || s === 'settings') db.createObjectStore(s);
          else db.createObjectStore(s, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbp;
  }

  function done(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
    });
  }

  async function getAll(store) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function get(store, key) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const req = db.transaction(store).objectStore(store).get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  /** Write many records in batches so very large imports do not hold one giant transaction. */
  async function putMany(store, items, batch = 5000) {
    const db = await open();
    for (let i = 0; i < items.length; i += batch) {
      const tx = db.transaction(store, 'readwrite');
      const os = tx.objectStore(store);
      for (const it of items.slice(i, i + batch)) os.put(it);
      await done(tx);
    }
  }

  /** Write [key, value] pairs to a store without a keyPath (blobs, settings). */
  async function putPairs(store, pairs) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const [k, v] of pairs) os.put(v, k);
    return done(tx);
  }

  async function delMany(store, keys) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const k of keys) os.delete(k);
    return done(tx);
  }

  async function put(store, value, key) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    if (key === undefined) tx.objectStore(store).put(value); else tx.objectStore(store).put(value, key);
    return done(tx);
  }

  async function del(store, key) {
    const db = await open();
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    return done(tx);
  }

  async function clearAll() {
    const db = await open();
    const tx = db.transaction(STORES, 'readwrite');
    for (const s of STORES) tx.objectStore(s).clear();
    return done(tx);
  }

  async function estimate() {
    try { return navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; }
    catch (e) { return null; }
  }

  async function persist() {
    try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) { /* optional */ }
  }

  window.TK = window.TK || {};
  window.TK.store = { open, getAll, get, putMany, putPairs, put, del, delMany, clearAll, estimate, persist };
})();
