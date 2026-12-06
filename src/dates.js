'use strict';
/* ---------- dates: what's coming up, and shared schedules ----------
 * A shared schedule (an exam timetable, say) is a JSON file published with the website under
 * feeds/. Anyone can subscribe from the Dates screen; its items then appear as read-only events
 * (e.feed = schedule id) in the calendar, Today and the Mac Calendar. Only the repository owner
 * can change the files, so students only ever receive, never send.
 */
let FEEDS_URL = 'https://tuwra.github.io/madar/feeds/';
const subs = () => state.prefs?.feeds || [];
let feedList = null; // the schedules on offer, fetched on demand

async function getJSON(name) {
  const r = await fetch(FEEDS_URL + name + '?t=' + Math.floor(Date.now() / 60000), { cache: 'no-store' });
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
// fetch each subscribed schedule and put its items into state.events
async function refreshFeeds(quiet = true) {
  let changed = false;
  for (const id of subs()) {
    try {
      const f = await getJSON(id + '.json');
      const items = (f.items || []).filter(x => x.id && x.title && /^\d{4}-\d{2}-\d{2}$/.test(x.date));
      const mine = items.map(x => ({ id: `feed-${id}-${x.id}`, feed: id, feedName: f.name, title: x.title, date: x.date, start: x.start || null, end: x.end || null, note: x.note || '', color: x.color || f.color || COLORS[3] }));
      const before = JSON.stringify(state.events.filter(e => e.feed === id));
      state.events = [...state.events.filter(e => e.feed !== id), ...mine];
      if (before !== JSON.stringify(mine)) changed = true;
    } catch (err) { if (!quiet) toast('ما قدرت أجيب الجدول، شيّك على النت'); }
  }
  if (changed) { save(); render(); }
}
function subscribe(id, on) {
  const now = subs().filter(x => x !== id);
  if (on) now.push(id); else state.events = state.events.filter(e => e.feed !== id);
  state.prefs = { ...(state.prefs || {}), feeds: now };
  save(); render();
  if (on) refreshFeeds(false).then(() => toast('اشتركت، والمواعيد انضافت لتقويمك'));
}

function countdown(ds) {
  const n = Math.round((parseYmd(ds) - parseYmd(todayStr())) / 864e5);
  return n === 0 ? 'اليوم' : n === 1 ? 'بكرة' : n === 2 ? 'بعد بكرة' : n < 0 ? `قبل ${-n} يوم` : n <= 10 ? `بعد ${n} أيام` : `بعد ${n} يوم`;
}
function dateRow(e) {
  const t = e.start ? `<small dir="ltr">${e.start}${e.end ? '–' + e.end : ''}</small>` : '';
  return `<div class="dt-row ${e.feed ? 'shared' : ''}" style="--c:${e.color}" ${e.feed ? '' : `data-ev="${e.id}"`}>
    <i class="dt-dot"></i><div class="grow"><b>${esc(e.title)}</b>${e.feed ? `<span class="dt-src">${esc(e.feedName || 'جدول مشترك')}</span>` : ''}${e.note ? `<span class="dt-src">${esc(e.note)}</span>` : ''}</div>${t}</div>`;
}

function renderDates() {
  const td = todayStr(), list = [...state.events].sort((a, b) => a.date.localeCompare(b.date) || (a.start || '').localeCompare(b.start || ''));
  const next = list.filter(e => (e.endDate || e.date) >= td && e.date <= addDays(td, 120));
  const past = list.filter(e => e.feed && e.date < td && e.date >= addDays(td, -30)).reverse();
  const days = new Map(); for (const e of next) { const d = e.date < td ? td : e.date; days.set(d, [...(days.get(d) || []), e]); }
  const first = next[0];
  view.innerHTML = `<div class="wrap wide dates">
    <div class="page-head"><div><h1>المواعيد</h1><div class="sub">${first ? `أقرب موعد: ${esc(first.title)} · ${countdown(first.date)}` : 'ما عندك مواعيد قادمة'}</div></div>
      <button class="btn primary" data-act="new-event">موعد جديد</button></div>
    <section class="card dt-subs"><h3>جداول مشتركة</h3><div class="hint">اشترك في جدول مدرستك، وتنضاف مواعيده لتقويمك وتتحدث بروحها.</div><div id="feed-list"><span class="hint">يحمّل…</span></div></section>
    ${days.size ? [...days].map(([d, es]) => `<section class="dt-day"><div class="dt-head"><b>${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}</b><span class="dt-left ${d <= addDays(td, 2) ? 'soon' : ''}">${countdown(d)}</span></div>${es.map(dateRow).join('')}</section>`).join('') : '<div class="hint dt-none">ما فيه شي قادم. أضف موعد أو اشترك في جدول.</div>'}
    ${past.length ? `<details class="dt-past"><summary>مواعيد فاتت من الجداول (${past.length})</summary>${past.map(e => `<div class="dt-pastrow"><span>${esc(e.title)}</span><small>${fmt(e.date, { day: 'numeric', month: 'long' })}</small></div>`).join('')}</details>` : ''}
  </div>`;
  paintFeedList();
}
async function paintFeedList() {
  try { feedList ||= (await getJSON('index.json')).feeds || []; } catch { feedList = null; }
  const box = $('#feed-list'); if (!box) return;
  if (!feedList) { box.innerHTML = '<span class="hint">ما قدرت أجيب الجداول، شيّك على النت.</span>'; return; }
  box.innerHTML = feedList.map(f => {
    const on = subs().includes(f.id), n = state.events.filter(e => e.feed === f.id).length;
    return `<div class="feed-row"><div class="grow"><b>${esc(f.name)}</b><span class="dt-src">${esc(f.about || '')}${on ? ` · ${n} موعد` : ''}</span></div>
      <button class="btn small ${on ? 'ghost' : 'primary'}" data-act="feed-sub" data-id="${esc(f.id)}" data-on="${on ? 0 : 1}">${on ? 'إلغاء الاشتراك' : 'اشترك'}</button></div>`;
  }).join('') || '<span class="hint">ما فيه جداول للحين.</span>';
}
A['feed-sub'] = a => {
  const id = a.dataset.id, f = feedList?.find(x => x.id === id);
  if (a.dataset.on === '1') subscribe(id, true);
  else ask(`تلغي الاشتراك في «${esc(f?.name || id)}»؟ مواعيده تنشال من تقويمك.`, 'إلغاء الاشتراك', () => subscribe(id, false));
};
A['new-event'] = () => eventDialog(null, todayStr());

// keep subscribed schedules fresh: at start, when coming back to the app, and every 3 hours
setTimeout(() => refreshFeeds(), 2500);
document.addEventListener('visibilitychange', () => { if (!document.hidden && subs().length) refreshFeeds(); });
setInterval(() => refreshFeeds(), 3 * 3600e3);
