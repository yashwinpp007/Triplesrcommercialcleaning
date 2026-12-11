'use strict';
/* Shared storage for the online app. The offline file has no window.TSR_SYNC, so none of this runs there.
   store.sync[id] = {v, c}: the server version and content this device last agreed on.
   A document is "edited here" when its content differs from c. */
const SYNC_URL = window.TSR_SYNC;
let syncBusy = false, syncAgain = false, syncTimer, syncOff = !SYNC_URL, firstPull = true;

const content = o => JSON.stringify(o);
const isBlank = d => !d.client && !d.contact && !d.scope && !d.notes && !d.items.some(i => i.title || i.detail || parseFloat(i.rate));
const needsPush = d => store.sync[d.id] ? content(d) !== store.sync[d.id].c : !isBlank(d);
const settingsEdited = () => content(S()) !== (store.syncSettings ? store.syncSettings.c : content(DEFAULT_SETTINGS));

function syncStatus(text, bad) {
  const e = $('#sync-status');
  if (e) { e.textContent = text; e.classList.toggle('bad', !!bad); }
}
const saveLocal = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* persist() reports this */ } };

function queueSync() {
  if (syncOff) return;
  clearTimeout(syncTimer);
  syncStatus('Saving…');
  syncTimer = setTimeout(syncNow, 1200);
}

async function api(method, body) {
  const res = await fetch(SYNC_URL, { method, cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (res.status === 401) throw new Error('signed-out');
  const data = await res.json();
  if (!res.ok && res.status !== 409 && data.error !== 'no-storage') throw new Error(data.error || res.status);
  return { status: res.status, data };
}

/* Keeps this device's version as a separate draft, so nothing typed is ever lost. */
function keepCopy(d) {
  store.docs.push({ ...structuredClone(d), id: uid(), no: d.no + '-COPY', status: 'draft' });
}

/* Brings the server's state into this device. Returns whether anything visible changed, plus messages. */
function merge(server) {
  let changed = false;
  const notes = [];
  const remote = new Map(server.docs.map(({ v, ...d }) => [d.id, { v, d }]));

  for (const [id, r] of remote) {
    const i = store.docs.findIndex(x => x.id === id), seen = store.sync[id], rc = content(r.d);
    if (i < 0) {
      if (seen && seen.v === r.v) continue; // deleted here, not yet sent
      store.docs.push(r.d); store.sync[id] = { v: r.v, c: rc }; changed = true;
      continue;
    }
    const lc = content(store.docs[i]);
    if (lc !== rc) {
      if (!seen || lc !== seen.c) {
        if (seen && seen.v === r.v) continue; // only we changed it: push later
        notes.push(`${store.docs[i].no} was also changed on another device. Your version is saved as ${store.docs[i].no}-COPY.`);
        keepCopy(store.docs[i]);
      }
      store.docs[i] = r.d; changed = true;
    }
    store.sync[id] = { v: r.v, c: rc };
  }

  for (const d of [...store.docs]) {
    const seen = store.sync[d.id];
    if (remote.has(d.id)) continue;
    if (seen) { // deleted on another device
      if (content(d) !== seen.c) { notes.push(`${d.no} was deleted on another device. Your edited version is saved as ${d.no}-COPY.`); keepCopy(d); }
      store.docs.splice(store.docs.indexOf(d), 1); delete store.sync[d.id]; changed = true;
    } else if (firstPull && remote.size && isBlank(d)) { // the empty draft a new device starts with
      store.docs.splice(store.docs.indexOf(d), 1); changed = true;
    }
  }
  for (const id of Object.keys(store.sync)) if (!remote.has(id)) delete store.sync[id];

  if (server.settings) {
    const { v, ...values } = server.settings;
    const next = { ...DEFAULT_SETTINGS, ...values }, rc = content(next), lc = content(S()), seen = store.syncSettings;
    if (lc === rc) store.syncSettings = { v, c: rc };
    else if (!(seen && seen.v === v && lc !== seen.c)) {
      if (settingsEdited()) notes.push('Business settings were replaced with the shared ones.');
      store.settings = next; store.syncSettings = { v, c: rc }; changed = true;
    }
  }

  if (changed) {
    store.docs.sort((a, b) => b.date.localeCompare(a.date) || b.no.localeCompare(a.no));
    if (!store.docs.length) store.docs.push(newDoc('quote'));
    if (!cur()) store.current = store.docs[0].id;
  }
  return { changed, notes };
}

async function push() {
  let changed = false, problem = '';
  for (const id of Object.keys(store.sync)) {
    if (store.docs.some(d => d.id === id)) continue;
    const { status } = await api('DELETE', { id, base: store.sync[id].v });
    if (status === 409) syncAgain = true; // edited elsewhere: the next pull brings it back
    delete store.sync[id];
  }
  for (const d of [...store.docs]) {
    if (!needsPush(d)) continue;
    for (let attempt = 0; attempt < 5; attempt++) {
      const sent = content(d), base = store.sync[d.id]?.v || 0;
      const { status, data } = await api('PUT', { kind: 'doc', base, doc: JSON.parse(sent) });
      if (status === 200) { store.sync[d.id] = { v: data.v, c: sent }; break; }
      if (data.error !== 'number-taken') { syncAgain = true; break; }
      if (base) { problem = `${d.no} is already used. Change the number.`; break; }
      d.no = nextNumber(d.type); changed = true; // a new document: take the next free number
    }
  }
  if (settingsEdited()) {
    const sent = content(S());
    const { status, data } = await api('PUT', { kind: 'settings', base: store.syncSettings?.v || 0, settings: JSON.parse(sent) });
    if (status === 200) store.syncSettings = { v: data.v, c: sent }; else syncAgain = true;
  }
  return { changed, problem };
}

async function syncNow() {
  if (syncOff) return;
  if (syncBusy) { syncAgain = true; return; }
  syncBusy = true; syncAgain = false;
  let changed = false, notes = [];
  try {
    const { status, data } = await api('GET');
    if (status === 503) { syncOff = true; syncStatus('This device only: shared storage is not set up', true); return; }
    ({ changed, notes } = merge(data));
    firstPull = false;
    const pushed = await push();
    changed = changed || pushed.changed;
    syncStatus(pushed.problem || 'All changes saved', !!pushed.problem);
  } catch (e) {
    syncStatus(e.message === 'signed-out' ? 'Signed out: reload to sign in' : 'Not synced yet, will retry', true);
  } finally {
    syncBusy = false;
    saveLocal();
    if (changed) renderAll();
    if (notes.length) alert(notes.join('\n'));
    if (syncAgain && !syncOff) queueSync();
  }
}

if (SYNC_URL) {
  store.sync ||= {};
  syncNow();
  window.addEventListener('focus', syncNow);
  window.addEventListener('online', syncNow);
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 30000);
}
