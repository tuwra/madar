'use strict';
/* ---------- goals: monthly and yearly ----------
 * A goal belongs to a month (2026-11) or a year (2026). Tasks link to it with t.goalId;
 * its progress is the share of linked tasks that are done, or its own tick when it has none.
 */
const goalPeriod = kind => kind === 'year' ? todayStr().slice(0, 4) : todayStr().slice(0, 7);
const goalTasks = g => state.tasks.filter(t => t.goalId === g.id);
function goalPct(g) {
  const ts = goalTasks(g);
  if (!ts.length) return g.done ? 100 : 0;
  return Math.round(ts.filter(t => t.done).length / ts.length * 100);
}
function goalLabel(g) {
  return g.kind === 'year' ? `سنة ${g.period}` : fmt(g.period + '-01', { month: 'long', year: 'numeric' });
}
// the goals a task can be linked to: this month's and this year's, plus the one it already has
function goalOptions(cur) {
  const live = state.goals.filter(g => g.period === goalPeriod(g.kind) || g.id === cur);
  return `<option value="">بدون هدف</option>` + live.map(g => `<option value="${g.id}" ${g.id === cur ? 'selected' : ''}>${g.kind === 'year' ? '🎯 سنوي' : '📅 شهري'}: ${esc(g.title)}</option>`).join('');
}

function goalCard(g) {
  const ts = goalTasks(g).sort(byTask), pct = goalPct(g), full = pct === 100;
  return `<div class="goal ${full ? 'done' : ''}" data-goal="${g.id}">
    <div class="goal-top">
      ${ts.length ? `<span class="goal-pct">${pct}%</span>` : `<button class="check ${g.done ? 'on' : ''}" data-act="goal-tick" aria-label="أنجزت الهدف"></button>`}
      <b class="grow">${esc(g.title)}</b>
      <button class="btn small ghost" data-act="goal-edit">تعديل</button>
    </div>
    <div class="goal-bar"><i style="width:${pct}%"></i></div>
    ${ts.length ? `<div class="goal-tasks">${ts.map(t => `<div class="goal-task ${t.done ? 'done' : ''}" data-task="${t.id}"><button class="check p${t.priority} ${t.done ? 'on' : ''}" data-act="toggle" aria-label="إنجاز"></button><span>${esc(t.title)}</span>${t.due ? `<small>${dueLabel(t)}</small>` : ''}</div>`).join('')}</div>` : ''}
    <form class="goal-add" data-goal-task="${g.id}"><input name="t" placeholder="+ مهمة لهذا الهدف" autocomplete="off"></form>
  </div>`;
}

function renderGoals() {
  state.goals ||= [];
  const m = goalPeriod('month'), y = goalPeriod('year');
  const month = state.goals.filter(g => g.kind === 'month' && g.period === m);
  const year = state.goals.filter(g => g.kind === 'year' && g.period === y);
  const old = state.goals.filter(g => g.period !== goalPeriod(g.kind)).sort((a, b) => b.period.localeCompare(a.period));
  const all = [...month, ...year], avg = all.length ? Math.round(all.reduce((n, g) => n + goalPct(g), 0) / all.length) : 0;
  const section = (title, list, kind) => `<section class="goal-sec"><h2>${title}</h2>
    ${list.length ? `<div class="goal-grid">${list.map(goalCard).join('')}</div>` : `<div class="hint">ما حطيت أهداف ${kind === 'year' ? 'لهذي السنة' : 'لهذا الشهر'}.</div>`}</section>`;
  view.innerHTML = `<div class="wrap wide goals">
    <div class="page-head"><div class="ph-title">${ring(avg, 52)}<div><h1>الأهداف</h1><div class="sub">${all.length ? `متوسط تقدّمك ${avg}%` : 'حط أهدافك، واربط فيها مهامك'}</div></div></div></div>
    <form class="goal-new" data-goal-new><input name="title" placeholder="هدف جديد… مثلًا: أخلص كورس البرمجة" autocomplete="off" required>
      <select name="kind"><option value="month">شهري</option><option value="year">سنوي</option></select><button class="btn primary">أضف</button></form>
    ${section(`أهداف ${fmt(m + '-01', { month: 'long' })}`, month, 'month')}
    ${section(`أهداف ${y}`, year, 'year')}
    ${old.length ? `<details class="goal-old"><summary>أهداف سابقة (${old.length})</summary>${old.map(g => `<div class="goal-row"><span>${goalPct(g) === 100 ? '✅' : '◻️'} ${esc(g.title)}</span><small>${goalLabel(g)} · ${goalPct(g)}%</small></div>`).join('')}</details>` : ''}
  </div>`;
}

document.addEventListener('submit', e => {
  const f = e.target;
  if (f.matches('form[data-goal-new]')) {
    e.preventDefault();
    const title = f.elements.title.value.trim(); if (!title) return;
    const kind = f.elements.kind.value;
    state.goals.push({ id: uid(), title, kind, period: goalPeriod(kind), done: false, created: Date.now() });
    save(); render(); toast('انضاف الهدف');
  } else if (f.matches('form[data-goal-task]')) {
    e.preventDefault();
    const text = f.elements.t.value.trim(); if (!text) return;
    const p = parseQuick(text, {});
    state.tasks.push({ ...newTask(p.title, 'inbox', p.due, p.priority), time: p.time, goalId: f.dataset.goalTask });
    save(); render(); $(`form[data-goal-task="${f.dataset.goalTask}"] input`)?.focus();
  }
});
const goalOf = a => state.goals.find(g => g.id === a.closest('[data-goal]').dataset.goal);
A['goal-tick'] = a => { const g = goalOf(a); g.done = !g.done; save(); render(); };
A['goal-edit'] = a => {
  const g = goalOf(a);
  openDialog(`<h3>تعديل الهدف</h3><input name="title" class="title-input" value="${esc(g.title)}" required>
    <label>النوع<select name="kind"><option value="month" ${g.kind === 'month' ? 'selected' : ''}>شهري</option><option value="year" ${g.kind === 'year' ? 'selected' : ''}>سنوي</option></select></label>
    <p class="note">حذف الهدف ما يحذف مهامه، بس يفكها منه.</p>${actions(true)}`, (fd, v) => {
    if (v === 'delete') { state.goals = state.goals.filter(x => x !== g); for (const t of state.tasks) if (t.goalId === g.id) delete t.goalId; }
    else { const kind = fd.get('kind'); if (kind !== g.kind) g.period = goalPeriod(kind); Object.assign(g, { title: fd.get('title').trim() || g.title, kind }); }
    save(); render();
  });
};
