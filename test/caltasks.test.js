// All-day Google Calendar events become Madar tasks once, on every device, and never come back after a delete.
require('../src/merge.js');
require('../src/caltasks.js');
const { stamp, remember, merge, forCloud } = globalThis.MadarMerge;
const { plan, knownTaskIds, isTaskEvent } = globalThis.MadarCalTasks;
const assert = require('assert');
const clone = o => JSON.parse(JSON.stringify(o));

const mine = { id: 'me@gmail.com', accessRole: 'owner' };        // the user's own calendar
const holidays = { id: 'holidays', accessRole: 'reader' };       // a calendar they only read
const allDay = (id, date, end, extra = {}) => ({ id, summary: 'task ' + id, start: { date }, end: { date: end }, ...extra });
const today = '2026-12-11';
const items = [
  { event: allDay('a', '2026-12-11', '2026-12-12'), cal: mine },                       // today: a task
  { event: allDay('b', '2026-12-10', '2026-12-11'), cal: mine },                       // yesterday: a task (for the late-task review)
  { event: allDay('c', '2026-12-01', '2026-12-02'), cal: mine },                       // older: stays an event
  { event: allDay('d', '2026-12-20', '2026-12-23'), cal: mine },                       // several days: stays an event
  { event: allDay('e', '2026-12-12', '2026-12-13'), cal: holidays },                   // read-only calendar: stays an event
  { event: allDay('f', '2026-12-12', '2026-12-13', { eventType: 'birthday' }), cal: mine }, // birthday: stays an event
  { event: { id: 'g', summary: 'meeting', start: { dateTime: '2026-12-11T10:00:00+03:00' }, end: { dateTime: '2026-12-11T11:00:00+03:00' } }, cal: mine }, // timed: stays an event
  { event: allDay('h', '2027-03-01', '2027-03-02'), cal: mine },                       // more than 60 days ahead: an event for now
  { event: allDay('i', '2026-12-12', '2026-12-13', { status: 'cancelled' }), cal: mine }, // cancelled: nothing
];

// which events count
assert.ok(isTaskEvent(items[0].event, mine));
assert.ok(!isTaskEvent(items[3].event, mine), 'a multi-day event is not a task');
assert.ok(!isTaskEvent(items[4].event, holidays), 'a read-only calendar is not tasks');
assert.ok(!isTaskEvent(items[5].event, mine), 'a birthday is not a task');
assert.ok(!isTaskEvent(items[6].event, mine), 'a timed event is not a task');

// first sync: today's and yesterday's become tasks, and those events are left out of the calendar
const base = { lists: [{ id: 'inbox' }], tasks: [], events: [], pages: [], notebooks: [] };
let mac = clone(base);
let p = plan({ items, known: knownTaskIds(mac), today, now: 1 });
assert.deepStrictEqual(p.tasks.map(t => t.id).sort(), ['gt_a', 'gt_b']);
assert.deepStrictEqual([...p.hide].sort(), ['a', 'b']);
assert.strictEqual(p.tasks.find(t => t.id === 'gt_a').due, '2026-12-11');
mac.tasks.push(...p.tasks);

// the next sync makes nothing new, and still hides those events
p = plan({ items, known: knownTaskIds(mac), today, now: 2 });
assert.strictEqual(p.tasks.length, 0, 'no duplicates on the next sync');
assert.deepStrictEqual([...p.hide].sort(), ['a', 'b']);

// the user finishes one, moves the other: neither is touched or made again
mac.tasks.find(t => t.id === 'gt_a').done = true;
mac.tasks.find(t => t.id === 'gt_b').due = today;
p = plan({ items, known: knownTaskIds(mac), today, now: 3 });
assert.strictEqual(p.tasks.length, 0);
assert.ok(mac.tasks.find(t => t.id === 'gt_a').done && mac.tasks.find(t => t.id === 'gt_b').due === today);

// sync through the cloud, then delete one on the iPad: it never comes back, on either device
let cloud = null;
function sync(dev, now) {
  stamp(dev, now);
  const merged = cloud ? merge(dev, cloud) : dev;
  cloud = clone(forCloud(merged));
  remember(merged);
  return merged;
}
mac = sync(mac, 10);
let ipad = sync(clone(base), 11);
assert.ok(ipad.tasks.some(t => t.id === 'gt_b'), 'the iPad gets the tasks from the Mac');
ipad.tasks = ipad.tasks.filter(t => t.id !== 'gt_b');                     // deleted on the iPad
p = plan({ items, known: knownTaskIds(ipad), today, now: 12 });            // before the iPad syncs again
assert.ok(!p.tasks.some(t => t.id === 'gt_b'), 'a deleted task is not made again before the next sync');
ipad = sync(ipad, 13);
mac = sync(mac, 14);
assert.ok(!mac.tasks.some(t => t.id === 'gt_b'), 'the delete reaches the Mac');
p = plan({ items, known: knownTaskIds(mac), today, now: 15 });
assert.ok(!p.tasks.some(t => t.id === 'gt_b'), 'a deleted task is not made again on the Mac');
assert.ok(p.hide.has('b'), 'and its event stays hidden');

// two devices importing the same event at the same time keep one task after merging
cloud = null;
let one = clone(base), two = clone(base);
one.tasks.push(...plan({ items, known: knownTaskIds(one), today, now: 20 }).tasks);
two.tasks.push(...plan({ items, known: knownTaskIds(two), today, now: 21 }).tasks);
one = sync(one, 22); two = sync(two, 23); one = sync(one, 24);
assert.strictEqual(one.tasks.filter(t => t.id === 'gt_a').length, 1);
assert.strictEqual(two.tasks.filter(t => t.id === 'gt_a').length, 1);

console.log('caltasks: all good');
