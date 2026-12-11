'use strict';
/* ---------- Google Calendar items that become Madar tasks ----------
 * An all-day event of one day, on a calendar the user owns or can edit, is a to-do more often than
 * an appointment (holiday and birthday calendars are read-only or a special kind, so they stay events).
 * Each such event becomes a task on its date; its task id comes from the event id, so every sync and
 * every device makes the same id, and the merge keeps one copy. Imported tasks mirror the calendar:
 * an event deleted or cancelled in Google removes its task, a renamed or moved event changes it, and
 * an event still in the calendar always has its task. Tasks made in Madar are never touched.
 * Pure functions, no DOM: shared by the app and its tests.
 */
(function (root) {
  const EDIT = new Set(['owner', 'writer']);          // calendars the user writes to
  const DAYS_BACK = 1, DAYS_AHEAD = 60;               // yesterday (for the late-task review) to two months ahead

  // "YYYY-MM-DD" plus n days, without time-zone surprises
  function plusDays(ds, n) {
    const [y, m, d] = ds.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
  }
  const taskId = e => 'gt_' + e.id;                  // the same id on every sync and every device

  // a one-day all-day event of the normal kind, on a calendar the user owns or can edit
  function isTaskEvent(e, cal) {
    if (!e || e.status === 'cancelled' || !e.start?.date || !e.end?.date) return false;
    if (!EDIT.has(cal?.accessRole)) return false;
    if (e.eventType && e.eventType !== 'default') return false;
    return plusDays(e.start.date, 1) === e.end.date;
  }

  const title = e => (e.summary || '').trim() || 'بدون عنوان';
  // a task this file made: from Google Calendar, with the event it came from
  const imported = t => t.from === 'gcal' || (typeof t.id === 'string' && t.id.startsWith('gt_'));
  const eventIdOf = t => t.eventId || t.id.slice(3);

  /* The calendar is the source for the tasks it imported: this works out how to make them mirror it.
   * items: [{ event, cal }] from Google; today: "YYYY-MM-DD"; tasks: the tasks in Madar now;
   * window: { from, to }, the dates that were fetched, so an event outside them is never taken for deleted.
   * Returns new tasks to add, ids of events to leave out of the calendar (they are tasks), ids of
   * imported tasks to remove, and changes to imported tasks (title, date). Tasks made in Madar are
   * never in any of these. `_u` is set on everything it makes or changes, so a sync running at the
   * same moment treats it as the newest version. */
  function plan({ items, today, now = Date.now(), tasks: current = [], window: win = null }) {
    const from = plusDays(today, -DAYS_BACK), to = plusDays(today, DAYS_AHEAD);
    const live = new Map(), wanted = new Map();       // every event still there; the ones that should be tasks
    for (const { event: e, cal } of items || []) {
      if (!e?.id || e.status === 'cancelled') continue;
      live.set(e.id, e);
      if (isTaskEvent(e, cal)) wanted.set(e.id, e);
    }
    const mine = new Map();                           // event id -> the imported tasks for it
    for (const t of current) if (imported(t)) { const k = eventIdOf(t); mine.set(k, [...(mine.get(k) || []), t]); }

    const tasks = [], hide = new Set(), remove = new Set(), update = [];
    for (const [eid, e] of wanted) {
      const have = mine.get(eid) || [], date = e.start.date, inRange = date >= from && date <= to;
      if (have.length || inRange) hide.add(eid);
      for (const extra of have.slice(1)) remove.add(extra.id);      // one task per event
      const t = have[0];
      if (!t) {
        if (inRange) tasks.push({ id: taskId(e), title: title(e), listId: 'inbox', due: date, time: null, priority: 0, notes: '', done: false, doneAt: null, created: now, from: 'gcal', eventId: eid, eventDate: date, calTitle: title(e), _u: now });
        continue;
      }
      const fix = {};
      if (!t.eventId) fix.eventId = eid;
      // moved in the calendar: the task follows. A task imported before the date was kept may have been
      // moved by hand in Madar, so for those only the date is recorded.
      if (t.eventDate === undefined) fix.eventDate = date;
      else if (t.eventDate !== date) { fix.eventDate = date; fix.due = date; }
      // renamed in the calendar: the task follows, unless only Madar's copy was renamed
      const fresh = title(e);
      if (fresh !== (t.calTitle ?? t.title)) { fix.title = fresh; fix.calTitle = fresh; }
      else if (t.calTitle === undefined) fix.calTitle = fresh;
      if (Object.keys(fix).length) update.push({ id: t.id, ...fix, _u: now });
    }
    // imported tasks whose event is gone, cancelled, or no longer a one-day all-day event
    for (const [eid, ts] of mine) {
      if (wanted.has(eid)) continue;
      for (const t of ts) {
        const d = t.eventDate || t.due;
        const fetched = win && d && d >= win.from && d <= win.to;
        if (live.has(eid) || fetched) remove.add(t.id);   // still there but now timed or several days, or truly gone
      }
    }
    return { tasks, hide, remove, update };
  }

  root.MadarCalTasks = { isTaskEvent, plan, taskId, imported, DAYS_BACK, DAYS_AHEAD };
})(typeof window !== 'undefined' ? window : globalThis);
