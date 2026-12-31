'use strict';
// ---------- Saved battles: where they are kept (menu and battle) ----------
// The battles themselves lie in IndexedDB of this browser; a short list of them, enough for the
// menu, in localStorage. The last few are kept, the oldest makes way. Nothing leaves the device.
(function installSavedGamesStore(root) {
  const DB = 'nrts-slagen', STORE = 'slagen', LIST = 'nrts-bewaard', MOST = 3;
  const list = () => { try { const l = JSON.parse(localStorage.getItem(LIST)); return Array.isArray(l) ? l.filter(q => q && q.id && q.at) : []; } catch { return []; } };
  const note = l => { try { localStorage.setItem(LIST, JSON.stringify(l)); return true; } catch { return false; } };
  let opened = null;
  const open = () => opened ||= new Promise((ok, no) => {
    const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(STORE);
    q.onsuccess = () => ok(q.result); q.onerror = () => { opened = null; no(q.error); };
  });
  async function act(mode, work) {
    const db = await open();
    return new Promise((ok, no) => { const t = db.transaction(STORE, mode), r = work(t.objectStore(STORE)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
  }
  // `about` tells the menu what it is: { id, at, map, elapsed, ... }.
  async function put(about, text) {
    const old = list().filter(q => q.id !== about.id).sort((a, b) => b.at - a.at), gone = old.splice(MOST - 1);
    await act('readwrite', s => { for (const q of gone) s.delete(q.id); return s.put(text, about.id); });
    return note([about, ...old]);
  }
  const get = id => act('readonly', s => s.get(id));
  async function drop(id) { note(list().filter(q => q.id !== id)); await act('readwrite', s => s.delete(id)); }
  root.NRTS_SAVED_GAMES = Object.freeze({ list: () => list().sort((a, b) => b.at - a.at), put, get, drop, most: MOST });
})(window);
