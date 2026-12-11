'use strict';
/* ---------- Google Calendar items that become Madar tasks ----------
 * An all-day event of one day, on a calendar the user owns or can edit, is a to-do more often than
 * an appointment (holiday and birthday calendars are read-only or a special kind, so they stay events).
 * Each such event becomes a task on its date, once: its task id comes from the event id, so every
 * sync and every device makes the same id, and the merge keeps one copy. A task the user finishes,
 * moves or deletes is never made again: it still exists, or its id is in the sync record.
 * The calendar stays the source for what it imported: when an event is deleted or cancelled its
 * open task goes too, and a new event title renames the task. Tasks made in Madar are never touched.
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

  // ids of tasks this device has seen before: still kept, or deleted since (from the sync record)
  function knownTaskIds(st) {
    const out = new Set((st.tasks || []).map(t => t.id));
    for (const k of [...Object.keys(st.sync?.prints || {}), ...Object.keys(st.sync?.deleted || {})]) {
      if (k.startsWith('tasks:')) out.add(k.slice(6));
    }
    return out;
  }

  const title = e => (e.summary || '').trim() || 'بدون عنوان';
  // a task this file made: from Google Calendar, with the event it came from
  const imported = t => t.from === 'gcal' || (typeof t.id === 'string' && t.id.startsWith('gt_'));
  const eventIdOf = t => t.eventId || t.id.slice(3);

  /* items: [{ event, cal }] from Google; known: ids from knownTaskIds; today: "YYYY-MM-DD".
   * tasks: the tasks in Madar now; window: { from, to }, the dates that were fetched from Google.
   * Returns the new tasks to add, the ids of events to leave out of the calendar because they are
   * (or were) tasks, the imported tasks to remove (their event is gone), and title updates. */
  function plan({ items, known, today, now = Date.now(), tasks: current = [], window: win = null }) {
    const from = plusDays(today, -DAYS_BACK), to = plusDays(today, DAYS_AHEAD);
    const tasks = [], hide = new Set(), made = new Set();
    for (const { event: e, cal } of items || []) {
      if (!isTaskEvent(e, cal)) continue;
      const id = taskId(e), date = e.start.date, inRange = date >= from && date <= to;
      if (known.has(id) || inRange) hide.add(e.id);
      if (known.has(id) || made.has(id) || !inRange) continue;
      made.add(id);
      tasks.push({ id, title: title(e), listId: 'inbox', due: date, time: null, priority: 0, notes: '', done: false, doneAt: null, created: now, from: 'gcal', eventId: e.id, eventDate: date, calTitle: title(e) });
    }
    // what the calendar still has: every fetched event by id (cancelled ones count as gone)
    const live = new Map();
    for (const { event: e } of items || []) if (e?.id && e.status !== 'cancelled') live.set(e.id, e);
    const remove = new Set(), update = [];
    for (const t of current) {
      if (!imported(t)) continue;                                  // made by hand in Madar: never touched
      const eid = eventIdOf(t), e = live.get(eid), fix = {};
      if (!t.eventId) fix.eventId = eid;                           // tasks imported before this kept it only in the id
      if (!e) {
        // only when the event's own date was fetched, so an event outside the window is not taken for deleted
        const d = t.eventDate || t.due;
        if (win && !t.done && d && d >= win.from && d <= win.to) { remove.add(t.id); continue; }
      } else {
        if (e.start?.date && e.start.date !== t.eventDate) fix.eventDate = e.start.date;
        const fresh = title(e);                                    // renamed in the calendar: rename the task,
        if (fresh !== (t.calTitle ?? t.title)) { fix.title = fresh; fix.calTitle = fresh; } // unless only Madar's copy was renamed
        else if (t.calTitle === undefined) fix.calTitle = fresh;
      }
      if (Object.keys(fix).length) update.push({ id: t.id, ...fix });
    }
    return { tasks, hide, remove, update };
  }

  root.MadarCalTasks = { isTaskEvent, knownTaskIds, plan, taskId, imported, DAYS_BACK, DAYS_AHEAD };
})(typeof window !== 'undefined' ? window : globalThis);
