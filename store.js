// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Gelert case store: cases and their entries, kept in this browser's IndexedDB. Nothing here talks to a network.
// If the browser refuses storage (some private windows do), it falls back to memory and says so.
const Store = (() => {
  "use strict";
  let dbp = null; const mem = { cases: new Map(), entries: new Map(), meta: new Map() };
  const api = { persistent: true };
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve) => {
      let req; try { req = indexedDB.open("gelert", 1); } catch (_) { api.persistent = false; return resolve(null); }
      req.onupgradeneeded = () => { const db = req.result; db.createObjectStore("cases", { keyPath: "id" }); db.createObjectStore("entries", { keyPath: "id" }).createIndex("case", "caseId"); db.createObjectStore("meta"); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = req.onblocked = () => { api.persistent = false; resolve(null); };
    });
    return dbp;
  }
  const done = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  async function tx(store, mode, fn) { const db = await open(); if (!db) return fn(null); return fn(db.transaction(store, mode).objectStore(store)); }
  api.listCases = () => tx("cases", "readonly", async (s) => (s ? await done(s.getAll()) : [...mem.cases.values()]).sort((a, b) => (a.created < b.created ? 1 : -1)));
  api.putCase = (c) => tx("cases", "readwrite", (s) => (s ? done(s.put(c)) : mem.cases.set(c.id, c)));
  api.listEntries = (caseId) => tx("entries", "readonly", async (s) => (s ? await done(s.index("case").getAll(caseId)) : [...mem.entries.values()].filter((e) => e.caseId === caseId)).sort((a, b) => (a.at < b.at ? -1 : 1)));
  api.putEntry = (e) => tx("entries", "readwrite", (s) => (s ? done(s.put(e)) : mem.entries.set(e.id, e)));
  api.deleteEntry = (id) => tx("entries", "readwrite", (s) => (s ? done(s.delete(id)) : mem.entries.delete(id)));
  api.deleteCase = async (id) => { for (const e of await api.listEntries(id)) await api.deleteEntry(e.id); return tx("cases", "readwrite", (s) => (s ? done(s.delete(id)) : mem.cases.delete(id))); };
  api.getMeta = (k) => tx("meta", "readonly", (s) => (s ? done(s.get(k)) : mem.meta.get(k)));
  api.setMeta = (k, v) => tx("meta", "readwrite", (s) => (s ? done(s.put(v, k)) : mem.meta.set(k, v)));
  api.ready = open;
  return api;
})();
