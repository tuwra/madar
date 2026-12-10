'use strict';
/* ---------- statistics: what got done, what slipped, and why ----------
 * Every task you said you didn't do (or that got dropped for being too late) leaves a "slip" in
 * state.slips with a reason. This screen counts a week (Sunday to Saturday) or a month, shows the
 * pattern, and gives a fixed tip for the most common reason. No AI: the tips are written here.
 */
const REASONS = {
  time: { label: 'ما كان عندي وقت', tip: 'يومك أزحم من خطتك. حط ٣ مهام بس لكل يوم، وخل الباقي في «مهام الأسبوع» بدون يوم محدد.' },
  forgot: { label: 'نسيتها', tip: 'حط لكل مهمة مهمة وقت محدد، وابدأ يومك بـ«خطّط يومك» عشان تشوفها الصبح.' },
  big: { label: 'كبيرة أو صعبة', tip: 'قسّمها لمهام فرعية صغيرة، وابدأ بأسهل جزء ولو ١٠ دقايق في جلسة تركيز.' },
  mood: { label: 'ما كان لي خلق', tip: 'ابدأ بخمس دقايق بس. الحماس يجي بعد ما تبدأ مو قبل. وحط المهام الثقيلة في الوقت اللي تكون فيه نشيط.' },
  urgent: { label: 'صار شي طارئ', tip: 'الطوارئ تصير، لا تلوم نفسك. خل في يومك وقت فاضي احتياط، وانقل المهمة ليوم ثاني بدل ما تتركها.' },
  unneeded: { label: 'ما عادت مهمة', tip: 'كويس إنك انتبهت. قبل ما تضيف مهمة اسأل نفسك: وش يصير لو ما سويتها؟' },
  other: { label: 'سبب ثاني', tip: 'اكتب السبب كل مرة، ومع الوقت بيبان لك النمط.' },
  unsaid: { label: 'ما حددت', tip: 'لما تقول «لا» اختر السبب، عشان الإحصائية تعرف وش يأخرك.' },
  noreply: { label: 'تأخرت وانحذفت', tip: 'مهام كثيرة تتأخر وتنحذف بدون رد. افتح مدار كل يوم ولو دقيقة، وشيّك على مهامك.' },
};
const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

function logSlip(t, reason, note = '') {
  (state.slips ||= []).push({ id: uid(), taskId: t.id, title: t.title, listId: t.listId, due: t.due || todayStr(), reason: REASONS[reason] ? reason : 'unsaid', note: note.trim().slice(0, 200), at: Date.now() });
}

// the dates a week (Sunday to Saturday) or month covers, `off` periods back from now
function statsRange(kind, off) {
  const td = todayStr();
  if (kind === 'month') {
    const d = parseYmd(td.slice(0, 8) + '01'); d.setMonth(d.getMonth() + off);
    const from = ymd(d); d.setMonth(d.getMonth() + 1); d.setDate(0);
    return { from, to: ymd(d), label: fmt(from, { month: 'long', year: 'numeric' }) };
  }
  const from = addDays(td, -parseYmd(td).getDay() + 7 * off), to = addDays(from, 6);
  return { from, to, label: off === 0 ? 'هذا الأسبوع' : off === -1 ? 'الأسبوع اللي فات' : `${fmt(from, { day: 'numeric', month: 'long' })} – ${fmt(to, { day: 'numeric', month: 'long' })}` };
}

function statsFor(from, to) {
  const td = todayStr(), inR = d => d && d >= from && d <= to;
  const dueIn = state.tasks.filter(t => inR(t.due) && !t.repeat);
  const done = dueIn.filter(t => t.done).length;
  const late = dueIn.filter(t => !t.done && t.due < td).length;
  const slips = (state.slips || []).filter(s => inR(s.due));
  const total = done + late + slips.length;
  const reasons = Object.entries(slips.reduce((m, s) => (m[s.reason] = (m[s.reason] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]);
  const byTitle = Object.entries(slips.reduce((m, s) => (m[s.title] = (m[s.title] || 0) + 1, m), {})).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const byDay = WEEKDAYS.map(() => 0); for (const s of slips) byDay[parseYmd(s.due).getDay()]++;
  return { done, late, slipped: slips.length, total, pct: total ? Math.round(done / total * 100) : 0, reasons, byTitle, byDay, notes: slips.filter(s => s.note).slice(-5).reverse() };
}

function renderStats() {
  const kind = ui.statsKind || 'week', off = ui.statsOff || 0, r = statsRange(kind, off), s = statsFor(r.from, r.to);
  const max = Math.max(1, ...s.reasons.map(x => x[1])), maxDay = Math.max(1, ...s.byDay);
  const top = s.reasons[0], worstDay = s.slipped ? s.byDay.indexOf(Math.max(...s.byDay)) : -1, again = s.byTitle.find(x => x[1] > 1);
  view.innerHTML = `<div class="wrap wide st-page">
    <div class="page-head"><div><h1>الإحصائية</h1><div class="sub">${esc(r.label)}</div></div>
      <div class="row"><div class="seg-tabs"><button class="${kind === 'week' ? 'on' : ''}" data-act="stats-kind" data-k="week">أسبوع</button><button class="${kind === 'month' ? 'on' : ''}" data-act="stats-kind" data-k="month">شهر</button></div>
      <button class="btn small ghost" data-act="stats-move" data-n="-1" aria-label="اللي قبل">→</button><button class="btn small ghost" data-act="stats-move" data-n="1" ${off >= 0 ? 'disabled' : ''} aria-label="اللي بعد">←</button></div></div>
    <div class="st-grid">
      <section class="card st-num">${ring(s.pct, 64)}<div><b>نسبة الإنجاز</b><small>من المهام اللي كان موعدها في الفترة</small></div></section>
      <section class="card st-num"><b class="big ok">${s.done}</b><small>خلّصتها</small></section>
      <section class="card st-num"><b class="big bad">${s.slipped}</b><small>سوّفتها</small></section>
      <section class="card st-num"><b class="big warn">${s.late}</b><small>متأخرة للحين</small></section>
    </div>
    ${top ? `<section class="card st-tip"><h3>💡 نصيحة</h3><p>أكثر سبب يأخرك: <b>${REASONS[top[0]].label}</b>. ${REASONS[top[0]].tip}</p>
      ${again ? `<p>«${esc(again[0])}» تأجلت ${again[1]} مرات. إذا هي مهمة فعلًا قسّمها لخطوات أصغر، وإذا لا شيلها من قائمتك.</p>` : ''}
      ${worstDay >= 0 && s.slipped > 2 ? `<p>أكثر يوم تسوّف فيه: <b>${WEEKDAYS[worstDay]}</b>. خفّف مهامه أو حط فيه الأسهل.</p>` : ''}</section>` : ''}
    <div class="st-cols">
      <section class="card"><h3>ليش سوّفت؟</h3>${s.reasons.length ? s.reasons.map(([k, n]) => `<div class="st-bar"><span>${REASONS[k].label}</span><i><b style="width:${n / max * 100}%"></b></i><small>${n}</small></div>`).join('') : '<div class="hint">ما سوّفت ولا مهمة في هذي الفترة 👏</div>'}
        ${s.notes.length ? `<div class="st-notes">${s.notes.map(x => `<div>«${esc(x.note)}» <small>${esc(x.title)}</small></div>`).join('')}</div>` : ''}</section>
      <section class="card"><h3>أكثر المهام تسويفًا</h3>${s.byTitle.length ? s.byTitle.map(([t, n]) => `<div class="st-row"><span>${esc(t)}</span><small>${n}×</small></div>`).join('') : '<div class="hint">ولا وحدة</div>'}</section>
      <section class="card"><h3>التسويف حسب اليوم</h3><div class="st-days">${s.byDay.map((n, i) => `<div><i><b style="height:${n / maxDay * 100}%"></b></i><small>${WEEKDAYS[i].replace('ال', '').slice(0, 3)}</small></div>`).join('')}</div></section>
    </div>
  </div>`;
}
A['stats-kind'] = a => { ui.statsKind = a.dataset.k; ui.statsOff = 0; render(); };
A['stats-move'] = a => { ui.statsOff = Math.min(0, (ui.statsOff || 0) + +a.dataset.n); render(); };
