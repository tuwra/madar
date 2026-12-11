'use strict';
/* ---------- sync through the user's own Google Drive ----------
 * Files live in a "Madar Sync" folder the app creates (drive.file scope: the app can only see
 * files it made). madar.json holds everything except notebook pages; each notebook's pages go in
 * nb-<id>.json; images, PDFs and attachments go up once each as b_<key>.
 */
const GCFG = window.MADAR_GOOGLE || {};
const isIOS = !!window.Capacitor?.isNativePlatform?.();
const cloud = { status: 'off', email: '', lastSync: 0, error: '', busy: false, folder: null, files: null, timer: null, dirtyTimer: null };
const SCOPE = 'https://www.googleapis.com/auth/drive.file openid email';
const CAL_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly';
// `test` lets the browser test suite run the sync against a fake Drive
const isWeb = !isIOS && !desktop;
const configured = () => GCFG.test || (isIOS ? !!GCFG.iosId : desktop ? !!(GCFG.desktopId && GCFG.desktopSecret) : !!GCFG.webId);

/* ---------- tokens ---------- */
const tokens = {
  async load() {
    try {
      const raw = desktop ? await desktop.secret.get('google') : localStorage.getItem('madar-google');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  },
  async save(t) {
    const raw = t ? JSON.stringify(t) : '';
    if (desktop) await desktop.secret.set('google', raw); else if (raw) localStorage.setItem('madar-google', raw); else localStorage.removeItem('madar-google');
  },
};
let tok = null;
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = n => b64url(crypto.getRandomValues(new Uint8Array(n)));
function client() {
  if (isIOS) {
    const id = GCFG.iosId, scheme = 'com.googleusercontent.apps.' + id.replace('.apps.googleusercontent.com', '');
    return { id, secret: null, redirect: `${scheme}:/oauth2redirect` };
  }
  return { id: GCFG.desktopId, secret: GCFG.desktopSecret, redirect: null };
}
async function tokenRequest(params) {
  const c = client();
  const body = new URLSearchParams({ client_id: c.id, ...(c.secret ? { client_secret: c.secret } : {}), ...params });
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = await res.json();
  if (!res.ok) throw new Error(j.error_description || j.error || 'token error');
  return j;
}
/* ---------- the website: a browser can't keep a client secret, so Google hands it a short-lived
 * token directly. Google's own sign-in script opens a small Google window and passes the token back
 * to this page in memory. The token never appears in the page's address: a page on github.io that
 * received a Google token in its address is what Chrome's safety check flagged as dangerous. */
function gisLoad() { // load Google's sign-in script once (https://accounts.google.com/gsi/client)
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return gisLoad.p ||= new Promise((resolve, reject) => {
    const s = document.createElement('script'); // a script tag for Google's sign-in library
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = resolve; // ready to use
    s.onerror = () => { gisLoad.p = null; reject(new Error('ما قدرت أحمّل تسجيل دخول قوقل')); }; // allow another try later
    document.head.appendChild(s);
  });
}
// ask Google for a token; must start inside a tap or click, or the browser blocks the Google window
function webToken(withCal, prompt) {
  return new Promise((resolve, reject) => {
    const scope = withCal ? `${SCOPE} ${CAL_SCOPE}` : SCOPE;
    google.accounts.oauth2.initTokenClient({
      client_id: GCFG.webId, scope, include_granted_scopes: true, prompt, login_hint: tok?.email || undefined,
      callback: r => r.access_token ? resolve(r) : reject(new Error(r.error === 'access_denied' ? 'cancelled' : r.error_description || r.error || 'cancelled')),
      error_callback: e => reject(new Error(e?.type === 'popup_closed' ? 'cancelled' : e?.type === 'popup_failed_to_open' ? 'المتصفح منع نافذة قوقل. اسمح بالنوافذ المنبثقة لهذا الموقع وجرّب مرة ثانية' : e?.message || e?.type || 'cancelled')),
    }).requestAccessToken();
  });
}
const webExpired = () => isWeb && !GCFG.test && tok && !(tok.exp > Date.now() + 60000);
async function webSignIn(withCal, renew = false) {
  setStatus('signing');
  try {
    if (!window.google?.accounts?.oauth2) await gisLoad(); // normally loaded already when the page opened
    const r = await webToken(withCal, renew ? '' : 'select_account'); // a renewal skips the account picker
    const cal = withCal && google.accounts.oauth2.hasGrantedAllScopes(r, CAL_SCOPE); // the calendar box can be unticked on Google's page
    let email = tok?.email || '';
    try { email = (await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${r.access_token}` } })).json()).email || email; } catch { /* name only */ }
    tok = { access: r.access_token, exp: Date.now() + (+r.expires_in || 3600) * 1000, email, cal };
    await tokens.save(tok);
    cloud.email = email;
    if (!renew) toast('سجّلت دخول بقوقل. أبدأ المزامنة…');
    startSyncLoop(); syncNow();
    if (cal) syncCalendar(!renew);
  } catch (e) {
    setStatus(tok ? 'ok' : 'off', e.message === 'cancelled' ? '' : e.message);
    if (e.message !== 'cancelled') toast('ما زبط تسجيل الدخول: ' + e.message, 4000);
  }
}
async function signIn(withCal = !!tok?.cal) {
  if (!configured()) return ask('المزامنة ما انعدّت في هذي النسخة للحين.', null);
  if (isWeb && !GCFG.test) return webSignIn(withCal);
  const c = client(), verifier = rand(48);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  let redirect = c.redirect, code;
  setStatus('signing');
  try {
    if (!isIOS) redirect = `http://127.0.0.1:${await desktop.oauth.listen()}`;
    const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: c.id, redirect_uri: redirect, response_type: 'code', scope: withCal ? `${SCOPE} ${CAL_SCOPE}` : SCOPE, access_type: 'offline', prompt: 'consent',
      code_challenge: challenge, code_challenge_method: 'S256',
    });
    if (isIOS) {
      const { Browser, App } = window.Capacitor.Plugins;
      code = await new Promise((resolve, reject) => {
        let handle;
        App.addListener('appUrlOpen', ev => {
          if (!ev.url.startsWith(redirect)) return;
          handle?.remove?.(); Browser.close().catch(() => {});
          const u = new URL(ev.url); u.searchParams.get('code') ? resolve(u.searchParams.get('code')) : reject(new Error(u.searchParams.get('error') || 'cancelled'));
        }).then(h => { handle = h; });
        Browser.open({ url, presentationStyle: 'popover' });
        Browser.addListener?.('browserFinished', () => setTimeout(() => reject(new Error('cancelled')), 1500));
      });
    } else {
      window.open(url, '_blank');
      const r = await desktop.oauth.wait();
      if (!r.code) throw new Error(r.error || 'cancelled');
      code = r.code;
    }
    const t = await tokenRequest({ code, code_verifier: verifier, redirect_uri: redirect, grant_type: 'authorization_code' });
    const email = t.id_token ? JSON.parse(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email : '';
    tok = { refresh: t.refresh_token, access: t.access_token, exp: Date.now() + t.expires_in * 1000, email, cal: withCal };
    await tokens.save(tok);
    cloud.email = email;
    toast('سجّلت دخول بقوقل. أبدأ المزامنة…');
    startSyncLoop(); syncNow();
    if (withCal) syncCalendar(true);
  } catch (e) {
    setStatus(tok ? 'ok' : 'off', e.message === 'cancelled' ? '' : e.message);
    if (e.message !== 'cancelled') toast('ما زبط تسجيل الدخول: ' + e.message, 4000);
  }
}
async function signOut() {
  stopSyncLoop(); tok = null; await tokens.save(null);
  cloud.email = ''; cloud.folder = null; setStatus('off');
  if (state.sync) state.sync.seen = {};
  save();
}
async function accessToken() {
  if (!tok) throw new Error('signed out');
  if (GCFG.test) return 'test';
  if (tok.access && tok.exp > Date.now() + 60000) return tok.access;
  if (isWeb) throw new Error('انتهت جلسة قوقل. سجّل دخول مرة ثانية');
  const t = await tokenRequest({ refresh_token: tok.refresh, grant_type: 'refresh_token' });
  tok = { ...tok, access: t.access_token, exp: Date.now() + t.expires_in * 1000 };
  await tokens.save(tok);
  return tok.access;
}

/* ---------- Drive ---------- */
async function gfetch(url, opts = {}, retry = true) {
  const res = await fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${await accessToken()}` } });
  if (res.status === 401 && retry) { tok.exp = 0; return gfetch(url, opts, false); }
  if (!res.ok) { let m = res.statusText; try { m = (await res.json()).error?.message || m; } catch { /* ignore */ } throw new Error(`Drive ${res.status}: ${m}`); }
  return res;
}
const DRIVE = 'https://www.googleapis.com/drive/v3/files';
async function ensureFolder() {
  if (cloud.folder) return cloud.folder;
  const q = "name='Madar Sync' and mimeType='application/vnd.google-apps.folder' and trashed=false";
  const r = await (await gfetch(`${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)&spaces=drive`)).json();
  if (r.files?.[0]) return (cloud.folder = r.files[0].id);
  const made = await (await gfetch(`${DRIVE}?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Madar Sync', mimeType: 'application/vnd.google-apps.folder' }) })).json();
  return (cloud.folder = made.id);
}
async function listFiles() {
  const folder = await ensureFolder(), files = new Map();
  let page = '';
  do {
    const q = `'${folder}' in parents and trashed=false`;
    const r = await (await gfetch(`${DRIVE}?q=${encodeURIComponent(q)}&fields=nextPageToken,files(id,name,modifiedTime,size)&pageSize=1000${page ? '&pageToken=' + page : ''}`)).json();
    for (const f of r.files || []) files.set(f.name, f);
    page = r.nextPageToken || '';
  } while (page);
  return (cloud.files = files);
}
const download = async id => gfetch(`${DRIVE}/${id}?alt=media`);
// multipart upload: metadata + content in one request (creates, or replaces the content of `id`)
async function upload(name, blob, id) {
  const folder = await ensureFolder(), boundary = 'madar' + rand(12);
  const meta = id ? {} : { name, parents: [folder] };
  const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: ${blob.type || 'application/octet-stream'}\r\n\r\n`, blob, `\r\n--${boundary}--`]);
  const url = `https://www.googleapis.com/upload/drive/v3/files${id ? '/' + id : ''}?uploadType=multipart&fields=id,name,modifiedTime`;
  const f = await (await gfetch(url, { method: id ? 'PATCH' : 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json();
  cloud.files?.set(f.name || name, f);
  return f;
}
const jsonBlob = o => new Blob([JSON.stringify(o)], { type: 'application/json' });
const blobName = key => 'b_' + String(key).replace(/[^a-zA-Z0-9_-]/g, '_');

/* ---------- the sync itself ---------- */
function blobKeys(st) {
  const keys = new Set();
  for (const p of st.pages || []) { if (p.cover?.img) keys.add(p.cover.img); for (const b of p.blocks || []) if (b.blob) keys.add(b.blob); }
  for (const nb of st.notebooks || []) { if (nb.localOnly) continue; if (nb.pdf) keys.add(nb.pdf); for (const pg of nb.pages || []) for (const it of pg.items || []) if (it.blob) keys.add(it.blob); }
  return keys;
}
function userIsEditing() {
  const a = document.activeElement;
  return !!(a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) || $('#dlg').open;
}
let pendingRender = false;
async function syncNow(manual = false) {
  if (!tok || cloud.busy || !configured()) return;
  cloud.busy = true; setStatus('syncing');
  try {
    const M = window.MadarMerge;
    M.stamp(state);
    const sync = state.sync, seen = sync.seen ||= {}, up = sync.up ||= {};
    const files = await listFiles();
    // what the cloud has
    let remote = null;
    const coreF = files.get('madar.json');
    if (coreF) {
      remote = await (await download(coreF.id)).json();
      remote.notebooks = await Promise.all((remote.notebooks || []).map(async nb => {
        const f = files.get(`nb-${nb.id}.json`), mine = state.notebooks.find(x => x.id === nb.id);
        // unchanged since our own last upload: it equals what we already have, so skip the download
        if (f && mine && seen[f.name] === f.modifiedTime) return { ...nb, pages: mine.pages };
        if (!f) return { ...nb, pages: [] };
        return { ...nb, pages: (await (await download(f.id)).json()).pages || [] };
      }));
    }
    let changedHere = 0;
    if (remote && !sync.lastSync) { M.dropStarter(state, migrate(seed())); changedHere = 1; }
    // merge, then apply without disturbing objects that didn't change
    // anything changed while Drive was answering (a calendar refresh, say) is noted now, right before
    // the merge: otherwise a task removed meanwhile looks like one the cloud has and we lack, and comes back
    M.stamp(state);
    if (remote) {
      const merged = M.merge(state, remote);
      for (const c of ['lists', 'tasks', 'events', 'pages', 'habits', 'notebooks']) {
        const before = new Set(state[c] || []);
        if ((merged[c] || []).some(x => !before.has(x)) || merged[c].length !== (state[c] || []).length) changedHere++;
      }
      for (const nb of merged.notebooks) {
        const mine = state.notebooks.find(x => x.id === nb.id);
        if (mine && mine !== nb) { Object.assign(mine, nb); merged.notebooks[merged.notebooks.indexOf(nb)] = mine; }
      }
      Object.assign(state, merged);
      if (M.dedupeStarter(state, migrate(seed()))) changedHere++;
      // the notebook on screen may have been one of the removed copies
      if (ui.notebookId && !state.notebooks.some(n => n.id === ui.notebookId)) { ui.notebookId = null; inkApi = null; pendingRender = false; render(); changedHere = 0; }
    }
    // what this sync has seen: taken now, not after the uploads, so a change made during them
    // still counts as a change (and a delete still leaves a tombstone) at the next sync
    const seenPrints = M.prints(state);
    // send ours up: the core file, each changed notebook, and any attachment the cloud doesn't have
    const cloudObj = M.forCloud(state);
    const core = { ...cloudObj, v: 2, at: Date.now(), notebooks: cloudObj.notebooks.map(({ pages, ...m }) => m) };
    const corePrint = M.fp({ ...core, at: 0 });
    if (up.core !== corePrint || !coreF) { const f = await upload('madar.json', jsonBlob(core), coreF?.id); up.core = corePrint; seen['madar.json'] = f.modifiedTime; }
    for (const nb of state.notebooks) {
      if (nb.localOnly) continue;
      const name = `nb-${nb.id}.json`, print = M.fp({ pages: nb.pages });
      if (up[name] === print && files.get(name)) continue;
      const f = await upload(name, jsonBlob({ id: nb.id, pages: nb.pages }), files.get(name)?.id);
      up[name] = print; seen[name] = f.modifiedTime;
    }
    for (const key of blobKeys(state)) {
      const name = blobName(key);
      if (files.get(name)) continue;
      const b = await store.getBlob(key, true);
      if (b) await upload(name, b);
    }
    // a notebook switched to this device only leaves the cloud
    const synced = blobKeys(state);
    for (const nb of state.notebooks) {
      if (!nb.localOnly) continue;
      const names = [`nb-${nb.id}.json`, ...[...blobKeys({ notebooks: [{ ...nb, localOnly: false }] })].filter(k => !synced.has(k)).map(blobName)];
      for (const name of names) {
        const f = files.get(name);
        if (f) { await gfetch(`${DRIVE}/${f.id}`, { method: 'DELETE' }); files.delete(name); }
      }
    }
    state.sync.prints = seenPrints;
    cloud.lastSync = Date.now(); state.sync.lastSync = cloud.lastSync;
    localSave();
    setStatus('ok');
    if (changedHere) { if (userIsEditing() || (inkApi && ui.view === 'ink')) pendingRender = true; else render(); }
    if (manual) toast('تمت المزامنة ✓');
  } catch (e) {
    console.error(e); setStatus('error', e.message);
    if (manual) toast('ما زبطت المزامنة: ' + e.message, 4000);
  } finally { cloud.busy = false; }
}
// save to this device only (a sync shouldn't trigger another sync)
function localSave() { cloud.quiet = true; flush(); cloud.quiet = false; }

// attachments that came from another device are fetched the first time they're needed
const localGetBlob = store.getBlob.bind(store);
store.getBlob = async (key, localOnly = false) => {
  const b = await localGetBlob(key);
  if (b || localOnly || !tok) return b;
  try {
    const files = cloud.files || await listFiles(), f = files.get(blobName(key));
    if (!f) return null;
    const blob = await (await download(f.id)).blob();
    await store.setBlob(key, blob);
    return blob;
  } catch { return null; }
};

function startSyncLoop() {
  stopSyncLoop();
  cloud.timer = setInterval(() => syncNow(), 60 * 1000);
}
function stopSyncLoop() { clearInterval(cloud.timer); cloud.timer = null; }
// a change syncs a few seconds later
window.addEventListener('madar-saved', () => {
  if (!tok || cloud.quiet) return;
  clearTimeout(cloud.dirtyTimer); cloud.dirtyTimer = setTimeout(() => syncNow(), 4000);
});
window.addEventListener('focus', () => { if (tok) syncNow(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && tok) syncNow(); });
document.addEventListener('focusout', () => { if (pendingRender) setTimeout(() => { if (pendingRender && !userIsEditing() && !(inkApi && ui.view === 'ink')) { pendingRender = false; render(); } }, 300); });

/* ---------- status in the sidebar and the sync window ---------- */
function setStatus(s, err = '') {
  cloud.status = s; cloud.error = err;
  const el = $('[data-act="backup"] span');
  if (el) el.textContent = { off: 'الحفظ والمزامنة', signing: 'يسجّل الدخول…', syncing: 'يزامن…', ok: 'متزامن ✓', error: 'المزامنة ⚠︎' }[s] || 'الحفظ والمزامنة';
  const box = $('#cloud-box'); if (box) box.outerHTML = cloudSection();
}
function cloudSection() {
  const when = cloud.lastSync ? relTime(cloud.lastSync) : '';
  if (!configured()) return `<div id="cloud-box" class="store-now"><b>المزامنة بين أجهزتك</b><div class="hint">المزامنة عن طريق قوقل ما انعدّت في هذي النسخة للحين.</div></div>`;
  if (!tok) return `<div id="cloud-box" class="store-now"><b>زامن الماك والويندوز والآيباد والآيفون</b>
    <div class="hint">سجّل دخول بحساب قوقل في كل جهاز، وبياناتك تتزامن بينها عن طريق مجلد «Madar Sync» في قوقل درايف حقك.</div>
    <button class="btn primary" data-act="cloud-signin" type="button">تسجيل الدخول بقوقل</button></div>`;
  if (webExpired()) return `<div id="cloud-box" class="store-now"><b>انتهت جلسة قوقل</b><div class="hint">${esc(cloud.email)}. بياناتك هنا محفوظة، سجّل دخول عشان تكمل المزامنة.</div><button class="btn primary" data-act="cloud-signin" type="button">تسجيل الدخول بقوقل</button></div>`;
  return `<div id="cloud-box" class="store-now ${cloud.status === 'error' ? '' : 'ok'}"><b>${cloud.status === 'syncing' ? 'يزامن…' : cloud.status === 'error' ? 'المزامنة متوقفة' : '✓ متزامن عن طريق قوقل'}</b>
    <div class="hint">${esc(cloud.email)}${when ? ' · آخر مزامنة ' + when : ''}${cloud.error ? ' · ' + esc(cloud.error) : ''}</div>
    <div class="row wrap"><button class="btn small" data-act="cloud-sync" type="button">زامن الحين</button><button class="btn small ghost danger" data-act="cloud-signout" type="button">تسجيل الخروج</button></div>
    <div class="row wrap" style="margin-top:8px">${tok.cal ? '<span class="hint grow">✓ تقويم قوقل مربوط</span><button class="btn small" data-act="gcal-refresh" type="button">حدّث المواعيد</button><button class="btn small ghost" data-act="gcal-off" type="button">فصل</button>' : '<button class="btn small" data-act="gcal-on" type="button">ربط تقويم قوقل</button><span class="hint grow">مواعيدك تظهر في مدار، للقراءة فقط</span>'}</div>
    ${tok.cal ? `<div class="row wrap" style="margin-top:8px"><span class="hint grow">${calTasksOn() ? '✓ المواعيد اللي على يوم كامل في تقويمك تنزل مهام في يومها' : 'المواعيد اللي على يوم كامل تظهر مواعيد بس'}</span><button class="btn small ghost" data-act="gcal-tasks" type="button">${calTasksOn() ? 'خلّها مواعيد' : 'خلّها مهام'}</button></div>` : ''}</div>`;
}
/* ---------- Google Calendar: read only, kept as events marked `gcal` ---------- */
let calBusy = false, calLast = 0;
async function syncCalendar(manual = false) {
  if (!tok?.cal || calBusy || (!manual && Date.now() - calLast < 15 * 60000)) return;
  calBusy = true;
  try {
    const td = parseYmd(todayStr()), from = new Date(td); from.setDate(from.getDate() - 14);
    const to = new Date(td); to.setDate(to.getDate() + 120);
    const API = 'https://www.googleapis.com/calendar/v3';
    const list = await (await gfetch(`${API}/users/me/calendarList`)).json();
    const items = []; // every event, with the calendar it came from
    for (const c of (list.items || []).filter(x => x.selected !== false)) {
      let page = ''; // every page: a missing page would look like deleted events
      do {
        const q = new URLSearchParams({ singleEvents: 'true', orderBy: 'startTime', maxResults: '500', timeMin: from.toISOString(), timeMax: to.toISOString(), ...(page ? { pageToken: page } : {}) });
        const j = await (await gfetch(`${API}/calendars/${encodeURIComponent(c.id)}/events?${q}`)).json();
        for (const e of j.items || []) items.push({ event: e, cal: c });
        page = j.nextPageToken || '';
      } while (page);
    }
    // one-day all-day events on your own calendars become tasks (unless turned off in the sync window)
    const CT = window.MadarCalTasks; // the pure logic in caltasks.js
    const win = { from: ymd(from), to: ymd(to) }; // the dates just fetched: deletions count only inside them
    const plan = calTasksOn() ? CT.plan({ items, today: todayStr(), tasks: state.tasks, window: win, now: Date.now() }) : { tasks: [], hide: new Set(), remove: new Set(), update: [] };
    const sy = state.sync ||= { prints: {}, deleted: {} }; sy.deleted ||= {}; sy.prints ||= {};
    for (const u of plan.update) Object.assign(state.tasks.find(t => t.id === u.id) || {}, u); // renamed or moved in the calendar
    const gone = state.tasks.filter(t => plan.remove.has(t.id)).length;
    if (gone) {
      state.tasks = state.tasks.filter(t => !plan.remove.has(t.id)); // its event was deleted or cancelled
      // a tombstone now, so the copy in Drive can't bring it back on this device or any other
      for (const id of plan.remove) { sy.deleted[`tasks:${id}`] = Date.now(); delete sy.prints[`tasks:${id}`]; }
    }
    for (const t of plan.tasks) delete sy.deleted[`tasks:${t.id}`]; // an event back in the calendar brings its task back
    state.tasks.push(...plan.tasks);
    const out = []; // the rest stay events, read only
    for (const { event: e, cal: c } of items) if (!plan.hide.has(e.id)) out.push(...calEvents(e, c.backgroundColor));
    state.events = [...state.events.filter(e => !e.gcal), ...out];
    calLast = Date.now(); save();
    if (userIsEditing()) pendingRender = true; else render(); // show the new list right away
    const n = plan.tasks.length, newTasks = n === 1 ? 'مهمة جديدة' : `${n} مهام جديدة`; // how many tasks came in, in words
    const removed = gone ? (gone === 1 ? 'وانشالت مهمة انحذف موعدها' : `وانشالت ${gone} مهام انحذفت مواعيدها`) : '';
    if (manual) toast([`تحدّثت مواعيد تقويم قوقل (${out.length})`, n && 'نزلت ' + newTasks, removed].filter(Boolean).join('، '));
    else if (n || gone) toast([n && `نزلت ${newTasks} من تقويم قوقل`, removed].filter(Boolean).join('، '));
  } catch (e) {
    if (manual) ask(/40[13]/.test(e.message) ? 'قوقل رفض طلب التقويم. تأكد إن «Google Calendar API» مفعّل في مشروعك على Google Cloud، وبعدها اربط التقويم مرة ثانية.' : 'ما قدرت أجيب المواعيد: ' + esc(e.message), null);
  } finally { calBusy = false; }
}
// on unless turned off on this device; kept in prefs like the other per-device choices
const calTasksOn = () => state.prefs?.calTasks !== false;
// an all-day event of several days becomes one entry per day
function calEvents(e, color) {
  if (e.status === 'cancelled') return [];
  const base = { title: e.summary || 'بدون عنوان', color: color || COLORS[1], gcal: true, created: 0 };
  if (e.start?.date) {
    const out = [];
    for (let d = e.start.date, i = 0; d < e.end.date && i < 31; d = addDays(d, 1), i++) out.push({ ...base, id: `g_${e.id}_${i}`, date: d, start: '', end: '' });
    return out;
  }
  const s = new Date(e.start.dateTime), en = new Date(e.end.dateTime), hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return [{ ...base, id: `g_${e.id}`, date: ymd(s), start: hm(s), end: ymd(en) === ymd(s) ? hm(en) : '23:59' }];
}
A['gcal-on'] = () => { dlg.close(); signIn(true); };
A['gcal-refresh'] = () => syncCalendar(true);
A['gcal-tasks'] = () => { // turn "all-day events become tasks" on or off, then fetch again
  state.prefs = { ...(state.prefs || {}), calTasks: !calTasksOn() }; save();
  const box = $('#cloud-box'); if (box) box.outerHTML = cloudSection(); // redraw the switch
  syncCalendar(true);
};
A['gcal-off'] = async () => { tok.cal = false; await tokens.save(tok); state.events = state.events.filter(e => !e.gcal); save(); dlg.close(); render(); toast('فصلت تقويم قوقل'); };
setInterval(() => syncCalendar(), 5 * 60000);

A['cloud-signin'] = () => signIn();
A['cloud-sync'] = () => syncNow(true);
A['cloud-signout'] = () => ask('تسجّل الخروج؟ بياناتك تبقى على هذا الجهاز وفي قوقل درايف، بس ما راح تتزامن.', 'تسجيل الخروج', signOut);

// back on the website after the hour-long token ran out: the next tap renews it. Google's window
// opens and closes by itself while you're still signed in to Google (a tap is needed, or the browser blocks it)
let renewTried = 0;
document.addEventListener('pointerdown', e => {
  if (e.target.closest?.('[data-act="cloud-signin"]')) return; // that button signs in by itself
  if (!webExpired() || !configured() || cloud.status === 'signing' || Date.now() - renewTried < 10 * 60000) return;
  if (!window.google?.accounts?.oauth2) return; // script not ready: the sync box still offers the sign-in button
  renewTried = Date.now(); webSignIn(!!tok.cal, true);
}, true);

window.madarCloudTest = { setToken: t => { tok = t; }, syncNow, cloud };
(async () => {
  tok = await tokens.load();
  if (isWeb && !GCFG.test && configured()) gisLoad().catch(() => {}); // ready before the first tap on "sign in"
  if (isWeb && location.hash.includes('state=')) history.replaceState(null, '', location.pathname + location.search); // drop an old-style sign-in answer from the address
  if (tok && configured()) { cloud.email = tok.email || ''; cloud.lastSync = state?.sync?.lastSync || 0; setStatus('ok'); startSyncLoop(); setTimeout(() => syncNow(), 2500); setTimeout(() => syncCalendar(), 4000); }
})();
