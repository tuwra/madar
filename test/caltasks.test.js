// Imported Google Calendar tasks mirror the calendar: added, removed, renamed and moved with it,
// on every device, and a Drive sync running at the same moment can't bring a removed task back.
require('../src/merge.js');
require('../src/caltasks.js');
const M = globalThis.MadarMerge;
const { plan, isTaskEvent } = globalThis.MadarCalTasks;
const assert = require('assert');
const clone = o => JSON.parse(JSON.stringify(o));

const mine = { id: 'me@gmail.com', accessRole: 'owner' };        // the user's own calendar
const holidays = { id: 'holidays', accessRole: 'reader' };       // a calendar they only read
const allDay = (id, date, extra = {}) => ({ id, summary: 'task ' + id, start: { date }, end: { date: next(date) }, ...extra });
const next = ds => new Date(Date.parse(ds + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
const today = '2026-12-11', win = { from: '2026-11-27', to: '2027-04-10' };
const ev = list => list.map(e => ({ event: e, cal: e.cal || mine }));

// which events count
assert.ok(isTaskEvent(allDay('a', today), mine));
assert.ok(!isTaskEvent({ ...allDay('a', today), end: { date: '2026-12-14' } }, mine), 'several days: an event');
assert.ok(!isTaskEvent(allDay('a', today), holidays), 'a read-only calendar: events');
assert.ok(!isTaskEvent(allDay('a', today, { eventType: 'birthday' }), mine), 'a birthday: an event');
assert.ok(!isTaskEvent({ id: 'g', start: { dateTime: '2026-12-11T10:00:00+03:00' }, end: { dateTime: '2026-12-11T11:00:00+03:00' } }, mine), 'timed: an event');

// one device applying a refresh, the way cloud.js does
function refresh(st, events, now, oldWay = false) {
  const p = plan({ items: ev(events), today, tasks: st.tasks, window: win, now });
  for (const u of p.update) Object.assign(st.tasks.find(t => t.id === u.id), u);
  st.sync ||= { prints: {}, deleted: {} };
  if (!oldWay) for (const id of p.remove) { st.sync.deleted[`tasks:${id}`] = now; delete st.sync.prints[`tasks:${id}`]; }
  st.tasks = st.tasks.filter(t => !p.remove.has(t.id));
  for (const t of p.tasks) delete st.sync.deleted[`tasks:${t.id}`];
  st.tasks.push(...p.tasks);
  return p;
}
const titles = st => st.tasks.filter(t => t.from === 'gcal').map(t => t.title).sort();
const base = () => ({ lists: [{ id: 'inbox' }], tasks: [{ id: 'hand', title: 'made by hand', due: today, done: false }], events: [], pages: [], notebooks: [], sync: { prints: {}, deleted: {} } });

// ---- every one-day all-day event in range becomes one task; nothing else does ----
let st = base();
const old4 = ['old1', 'old2', 'old3', 'old4'].map(id => allDay(id, today));
let p = refresh(st, [...old4, allDay('far', '2027-03-01'), allDay('ro', today, { cal: holidays })], 1);
assert.deepStrictEqual(titles(st), ['task old1', 'task old2', 'task old3', 'task old4'], 'more than 60 days ahead and read-only calendars stay events');
refresh(st, old4, 2);
assert.strictEqual(titles(st).length, 4, 'no duplicates on the next refresh');

// ---- the reported case: 4 events deleted, 6 new ones added on the same day ----
const new6 = ['n1', 'n2', 'n3', 'n4', 'n5', 'n6'].map(id => allDay(id, today));
p = refresh(st, new6, 3);
assert.strictEqual(p.remove.size, 4);
assert.deepStrictEqual(titles(st), new6.map(e => e.summary).sort(), 'exactly the six new ones');
assert.ok(st.tasks.some(t => t.id === 'hand'), 'a task made by hand is never touched');
p = refresh(st, new6, 4);
assert.strictEqual(p.remove.size + p.tasks.length + p.update.length, 0, 'a second refresh changes nothing');

// ---- renamed and moved in the calendar: the same task follows ----
p = refresh(st, new6.map(e => e.id === 'n1' ? { ...e, summary: 'renamed' } : e.id === 'n2' ? allDay('n2', '2026-12-15') : e), 5);
assert.strictEqual(st.tasks.filter(t => t.from === 'gcal').length, 6, 'a rename or move is not a new task');
assert.strictEqual(st.tasks.find(t => t.eventId === 'n1').title, 'renamed');
assert.strictEqual(st.tasks.find(t => t.eventId === 'n2').due, '2026-12-15');
// a title changed only in Madar is kept
st.tasks.find(t => t.eventId === 'n1').title = 'my wording';
p = refresh(st, new6.map(e => e.id === 'n1' ? { ...e, summary: 'renamed' } : e.id === 'n2' ? allDay('n2', '2026-12-15') : e), 6);
assert.strictEqual(st.tasks.find(t => t.eventId === 'n1').title, 'my wording');

// ---- cancelled counts as deleted; an event that gets a time leaves the task list too ----
p = refresh(st, new6.map(e => e.id === 'n3' ? { ...e, status: 'cancelled' } : e.id === 'n4' ? { id: 'n4', summary: 'x', start: { dateTime: '2026-12-11T10:00:00Z' }, end: { dateTime: '2026-12-11T11:00:00Z' } } : e), 7);
assert.ok(p.remove.has('gt_n3') && p.remove.has('gt_n4'));

// ---- outside the dates fetched nothing is removed; a deleted task comes back if its event does ----
st = base(); refresh(st, [allDay('z', today)], 8);
st.tasks.find(t => t.eventId === 'z').eventDate = '2027-09-01'; // its event is far beyond what was fetched
assert.strictEqual(plan({ items: [], today, tasks: st.tasks, window: win }).remove.size, 0);
assert.strictEqual(plan({ items: [], today, tasks: st.tasks }).remove.size, 0, 'no window, no removals');
st = base(); refresh(st, [allDay('y', today)], 9); refresh(st, [], 10);
assert.ok(st.sync.deleted['tasks:gt_y']);
refresh(st, [allDay('y', today)], 11);
assert.ok(st.tasks.some(t => t.id === 'gt_y') && !st.sync.deleted['tasks:gt_y'], 'restored in the calendar, back in Madar');

// ---- older imports (no event id kept) are matched by their id, and not moved back if moved by hand ----
st = base(); st.tasks.push({ id: 'gt_legacy', title: 'task legacy', due: '2026-12-12', from: 'gcal', done: false });
p = refresh(st, [allDay('legacy', today)], 12);
assert.strictEqual(p.tasks.length, 0, 'no second copy');
const lg = st.tasks.find(t => t.id === 'gt_legacy');
assert.ok(lg.eventId === 'legacy' && lg.due === '2026-12-12');

// ---- across devices, through Drive, with a refresh landing in the middle of a sync ----
let drive = null;
// the steps syncNow takes; `during` runs while Drive is being read, `late` while uploading
function sync(dev, now, { during, late, oldWay } = {}) {
  M.stamp(dev, now);
  const remote = drive && clone(drive);
  during?.();
  if (!oldWay) M.stamp(dev, now + 0.5);              // the fix: note changes made meanwhile
  let merged = dev;
  if (remote) { merged = M.merge(dev, remote); Object.assign(dev, merged); }
  const seen = M.prints(dev);
  drive = clone(M.forCloud(dev));
  late?.();
  if (oldWay) M.remember(dev); else dev.sync.prints = seen;
  return dev;
}
for (const oldWay of [true, false]) {
  drive = null;
  let mac = base(), web = base();
  refresh(mac, old4, 20); sync(mac, 21, { oldWay }); sync(web, 22, { oldWay });
  assert.strictEqual(titles(web).length, 4, 'the website gets the Mac\'s tasks');
  // on the website: the calendar refresh lands while a sync is reading Drive
  sync(web, 30, { oldWay, during: () => refresh(web, new6, 31, oldWay) });
  sync(web, 40, { oldWay });
  const back = titles(web).filter(t => t.startsWith('task old')).length;
  if (oldWay) { assert.strictEqual(back, 4, 'the old way: the removed tasks come back from Drive (the bug)'); continue; }
  assert.strictEqual(back, 0, 'removed tasks stay removed');
  assert.deepStrictEqual(titles(web), new6.map(e => e.summary).sort());
  sync(mac, 50); refresh(mac, new6, 51); sync(mac, 52);
  assert.deepStrictEqual(titles(mac), new6.map(e => e.summary).sort(), 'the Mac ends the same');
  // a refresh during the upload: its removal still reaches Drive at the next sync
  refresh(web, new6, 60);
  sync(web, 61, { late: () => refresh(web, new6.slice(1), 62) });
  sync(web, 70); sync(mac, 71);
  assert.ok(!mac.tasks.some(t => t.id === 'gt_n1'), 'a removal made during an upload reaches the other device');
  assert.ok(web.tasks.some(t => t.id === 'hand') && mac.tasks.some(t => t.id === 'hand'));
}

console.log('caltasks: all good');
