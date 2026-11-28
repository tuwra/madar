'use strict';
/* ---------- notes like a vault: [[links]], backlinks, folders, a graph, and Markdown that formats as you type ----------
 * A link is an <a class="wl" data-page="id"> inside a block's html, so it survives renaming the note
 * and syncs like any other text. Folders are pages with kind: 'folder'.
 */
const FOLDER_ICON = '<svg class="fold-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/></svg>';
const isNote = p => p.kind !== 'folder';
const pageTitle = p => p ? (p.title || (isNote(p) ? 'بدون عنوان' : 'مجلد بدون اسم')) : 'ملاحظة محذوفة';

/* ---------- links ---------- */
// ids this page links to: [[links]] in its text, and sub-page / link-page blocks
function linksOf(p) {
  const out = new Set();
  for (const b of p.blocks || []) {
    if (b.type === 'page' && b.pageId) out.add(b.pageId);
    const html = (b.html || '') + (b.body || '');
    for (const m of html.matchAll(/data-page="([a-z0-9]+)"/g)) out.add(m[1]);
  }
  out.delete(p.id);
  return out;
}
const backlinksOf = p => state.pages.filter(x => x.id !== p.id && isNote(x) && linksOf(x).has(p.id));
function pageByTitle(title, create) {
  const t = title.trim(), low = t.toLowerCase();
  const hit = state.pages.find(p => isNote(p) && (p.title || '').trim().toLowerCase() === low);
  if (hit || !create) return hit || null;
  const p = blankPage(curPage?.parentId || null); p.title = t.slice(0, 120);
  state.pages.push(p); renderPageList();
  return p;
}

/* the side panel: what links here, what this links to, and the page's headings */
function docSide(p) {
  const back = backlinksOf(p), out = [...linksOf(p)].map(id => state.pages.find(x => x.id === id)), heads = p.blocks.filter(b => /^h[123]$/.test(b.type) && plain(b.html).trim());
  const item = x => x ? `<button class="ds-item" data-act="open-page" data-page="${x.id}"><span>${x.icon}</span><span class="page-item-title">${esc(pageTitle(x))}</span></button>` : '<div class="ds-item missing">ملاحظة محذوفة</div>';
  const snippet = x => { const b = x.blocks.find(bb => (bb.html || '').includes(`data-page="${p.id}"`)); return b ? `<small class="ds-snip">${esc(plain(b.html).slice(0, 90))}</small>` : ''; };
  return `<aside class="doc-side">
    <section><h4>روابط لهذي الملاحظة <span>${back.length}</span></h4>${back.map(x => `<div class="ds-back">${item(x)}${snippet(x)}</div>`).join('') || '<p class="hint">ما فيه ملاحظة تربط هنا للحين. اكتب <code>[[</code> في أي ملاحظة ثانية.</p>'}</section>
    <section><h4>روابط منها <span>${out.length}</span></h4>${out.map(item).join('') || '<p class="hint">اكتب <code>[[</code> عشان تربطها بملاحظة ثانية.</p>'}</section>
    ${heads.length ? `<section><h4>العناوين</h4>${heads.map(h => `<button class="ds-head ds-${h.type}" data-act="toc-go" data-to="${h.id}">${esc(plain(h.html))}</button>`).join('')}</section>` : ''}
  </aside>`;
}

/* ---------- [[ picker ---------- */
const linkPick = { open: false, el: null, block: null, start: 0, items: [], idx: 0, q: '' };
function checkLink(t, b) {
  const off = caretOffset(t), before = t.textContent.slice(0, off);
  const full = before.match(/\[\[([^[\]\n]{1,120})\]\]$/);
  if (full) { // typed out in full: [[name]]
    closeLink();
    deleteText(t, off - full[0].length, off); setCaret(t, off - full[0].length);
    insertLink(t, b, pageByTitle(full[1], true));
    return;
  }
  const m = before.match(/\[\[([^[\]\n]{0,60})$/);
  if (!m) return closeLink();
  if (!linkPick.open || linkPick.block !== b) openLink(t, b, off - m[0].length);
  filterLink(m[1]);
}
function openLink(t, b, start) {
  closeLink(); closeSlash();
  Object.assign(linkPick, { open: true, block: b, start, idx: 0 });
  linkPick.el = Object.assign(document.createElement('div'), { className: 'slash link-pick' });
  document.body.appendChild(linkPick.el);
  linkPick.el.addEventListener('mousedown', e => e.preventDefault());
  linkPick.el.addEventListener('click', e => { const it = e.target.closest('[data-i]'); if (it) chooseLink(linkPick.items[+it.dataset.i]); });
  const r = getSelection().getRangeAt(0).getBoundingClientRect(), box = r.width || r.height ? r : t.getBoundingClientRect();
  const h = Math.min(320, innerHeight - 24);
  let top = box.bottom + 6; if (top + h > innerHeight) top = Math.max(12, box.top - h - 6);
  Object.assign(linkPick.el.style, { top: top + 'px', right: Math.max(12, innerWidth - box.right - 10) + 'px', maxHeight: h + 'px' });
}
function filterLink(q) {
  linkPick.q = q;
  const s = q.trim().toLowerCase();
  const notes = state.pages.filter(p => isNote(p) && p.id !== curPage.id && (!s || (p.title || '').toLowerCase().includes(s)))
    .sort((a, b) => (s ? ((a.title || '').toLowerCase().startsWith(s) ? 0 : 1) - ((b.title || '').toLowerCase().startsWith(s) ? 0 : 1) : 0) || b.updated - a.updated).slice(0, 8);
  linkPick.items = notes.map(p => ({ page: p }));
  if (s && !notes.some(p => (p.title || '').trim().toLowerCase() === s)) linkPick.items.push({ create: q.trim() });
  linkPick.idx = Math.min(linkPick.idx, Math.max(0, linkPick.items.length - 1));
  linkPick.el.innerHTML = `<div class="slash-g">رابط لملاحظة</div>` + (linkPick.items.map((it, i) => `<button class="slash-it ${i === linkPick.idx ? 'on' : ''}" data-i="${i}">${it.page
    ? `<span class="si">${it.page.icon}</span><span><b>${esc(pageTitle(it.page))}</b><small>${ancestors(it.page).map(a => esc(pageTitle(a))).join(' / ') || 'الملاحظات'}</small></span>`
    : `<span class="si">＋</span><span><b>ملاحظة جديدة «${esc(it.create)}»</b><small>تنسوّى وتنربط</small></span>`}</button>`).join('') || '<div class="slash-empty">اكتب اسم الملاحظة</div>');
  linkPick.el.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
}
function linkKey(e) {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const n = linkPick.items.length; if (!n) return true;
    linkPick.idx = (linkPick.idx + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; filterLink(linkPick.q); return true;
  }
  if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (linkPick.items[linkPick.idx]) chooseLink(linkPick.items[linkPick.idx]); else closeLink(); return true; }
  if (e.key === 'Escape') { e.preventDefault(); closeLink(); return true; }
  return false;
}
function closeLink() { linkPick.el?.remove(); Object.assign(linkPick, { open: false, el: null, block: null }); }
function chooseLink(it) {
  const b = linkPick.block, t = $(`[data-blk="${b.id}"] .blk-text`);
  const end = caretOffset(t), start = linkPick.start;
  closeLink();
  deleteText(t, start, end); setCaret(t, start);
  insertLink(t, b, it.page || pageByTitle(it.create, true));
}
function insertLink(t, b, page) {
  if (!page) return;
  const a = Object.assign(document.createElement('a'), { className: 'wl', textContent: pageTitle(page) });
  a.dataset.page = page.id;
  const sel = getSelection(); if (!sel.rangeCount) return;
  const r = sel.getRangeAt(0); r.deleteContents(); r.insertNode(a);
  const space = document.createTextNode(' '); a.after(space);
  const c = document.createRange(); c.setStart(space, 1); c.collapse(true); sel.removeAllRanges(); sel.addRange(c);
  b.html = sanitize(t.innerHTML); touchPage();
  if ($('.doc-side')) $('.doc-side').outerHTML = docSide(curPage);
}
// a link always shows its note's current name
function refreshLinkNames(root = document) {
  for (const a of root.querySelectorAll('a.wl[data-page]')) {
    const p = state.pages.find(x => x.id === a.dataset.page);
    a.classList.toggle('broken', !p);
    if (p && a.textContent !== pageTitle(p) && !a.closest('[contenteditable="true"]:focus')) a.textContent = pageTitle(p);
  }
}
document.addEventListener('click', e => {
  const a = e.target.closest?.('a.wl[data-page]'); if (!a) return;
  e.preventDefault(); e.stopPropagation();
  if (!state.pages.some(p => p.id === a.dataset.page)) return toast('الملاحظة هذي انحذفت');
  go('notes', { pageId: a.dataset.page });
}, true);

/* ---------- Markdown that formats as you type ---------- */
const LIVE = [
  [/\*\*([^*\n]+)\*\*$/, 'b'], [/__([^_\n]+)__$/, 'b'],
  [/(?<![*\p{L}\p{N}])\*([^*\s][^*\n]*)\*$/u, 'i'], [/(?<![_\p{L}\p{N}])_([^_\s][^_\n]*)_$/u, 'i'],
  [/`([^`\n]+)`$/, 'code'], [/==([^=\n]+)==$/, 'mark'], [/~~([^~\n]+)~~$/, 's'],
];
function liveMarks(t) {
  const sel = getSelection(); if (!sel.rangeCount || !sel.isCollapsed) return false;
  const r = sel.getRangeAt(0), node = r.startContainer;
  if (node.nodeType !== 3 || !t.contains(node) || node.parentElement.closest('code, a')) return false;
  const before = node.data.slice(0, r.startOffset);
  for (const [re, tag] of LIVE) {
    const m = before.match(re); if (!m) continue;
    const range = document.createRange();
    range.setStart(node, r.startOffset - m[0].length); range.setEnd(node, r.startOffset); range.deleteContents();
    const el = document.createElement(tag); el.textContent = m[1];
    if (tag === 'mark') el.dataset.c = 'yellow';
    range.insertNode(el);
    // keep typing outside the new formatting
    const rest = document.createTextNode('​'); el.after(rest);
    const c = document.createRange(); c.setStart(rest, 1); c.collapse(true); sel.removeAllRanges(); sel.addRange(c);
    return true;
  }
  return false;
}

/* ---------- folders ---------- */
function newFolder(parentId = null) {
  const f = { ...blankPage(parentId), kind: 'folder', icon: '📁', title: 'مجلد جديد', blocks: [] };
  state.pages.push(f); if (parentId) ui.expanded[parentId] = true;
  save(); go('notes', { pageId: f.id });
  setTimeout(() => { const t = $('.doc-title'); if (t) { t.focus(); document.execCommand('selectAll'); } });
}
function renderFolder() {
  const f = curPage, kids = childrenOf(f.id).sort((a, b) => ((b.kind === 'folder') - (a.kind === 'folder')) || b.updated - a.updated);
  ui.expanded[f.id] = true;
  for (const a of ancestors(f)) ui.expanded[a.id] = true;
  view.innerHTML = `<div class="split notes-split">${notesSide()}
    <section class="doc-wrap"><div class="doc folder-doc">
      <div class="doc-top"><div class="crumbs">${ancestors(f).map(c => `<button class="crumb" data-act="open-page" data-page="${c.id}">${esc(pageTitle(c))}</button><span>/</span>`).join('')}</div><span class="grow"></span>
        <button class="btn small ghost danger" data-act="del-page">حذف المجلد</button></div>
      <div class="folder-head">${FOLDER_ICON}<div class="doc-title" contenteditable="true" data-ph="مجلد بدون اسم" spellcheck="false">${esc(f.title)}</div></div>
      <div class="folder-actions"><button class="btn primary" data-act="new-subpage" data-page="${f.id}">＋ ملاحظة هنا</button><button class="btn" data-act="new-folder" data-page="${f.id}">مجلد داخله</button></div>
      <div class="folder-list">${kids.map(p => `<button class="folder-item" data-act="${isNote(p) ? 'open-page' : 'folder-click'}" data-page="${p.id}"><span class="fi-ic">${isNote(p) ? p.icon : FOLDER_ICON}</span><span class="grow"><b>${esc(pageTitle(p))}</b><small>${isNote(p) ? (blockPreview(p) || 'ملاحظة فاضية') : `${childrenOf(p.id).length} عنصر`}</small></span><time>${relTime(p.updated)}</time></button>`).join('') || '<div class="empty-box"><span>المجلد فاضي. أضف ملاحظة، أو اسحب ملاحظة من القائمة لهنا.</span></div>'}</div>
    </div></section></div>`;
  renderPageList();
  const title = $('.doc-title');
  title.addEventListener('input', () => { f.title = title.textContent; touchPage(); renderPageList(); });
  title.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  $('#page-search').addEventListener('input', e => { ui.pageSearch = e.target.value; renderPageList(); });
}

/* drag notes and folders in the list: onto a folder or note to put it inside, onto the header for the top level */
const isInside = (id, parentId) => { for (let p = state.pages.find(x => x.id === parentId); p; p = state.pages.find(x => x.id === p.parentId)) if (p.id === id) return true; return false; };
document.addEventListener('dragstart', e => {
  const row = e.target.closest?.('.page-row[data-row]'); if (!row) return;
  e.dataTransfer.setData('text/x-page', row.dataset.row); e.dataTransfer.effectAllowed = 'move';
});
const pageDropTarget = e => e.target.closest?.('.page-row[data-row], [data-drop-root], .folder-doc');
document.addEventListener('dragover', e => {
  if (!e.dataTransfer.types.includes('text/x-page')) return;
  const tg = pageDropTarget(e); if (!tg) return;
  e.preventDefault();
  $$('.drop-on').forEach(x => x !== tg && x.classList.remove('drop-on')); tg.classList.add('drop-on');
});
document.addEventListener('dragend', () => $$('.drop-on').forEach(x => x.classList.remove('drop-on')));
document.addEventListener('drop', e => {
  const id = e.dataTransfer.getData('text/x-page'); if (!id) return;
  const tg = pageDropTarget(e); if (!tg) return;
  e.preventDefault(); tg.classList.remove('drop-on');
  const p = state.pages.find(x => x.id === id);
  const to = tg.dataset.row || (tg.matches('.folder-doc') ? curPage.id : null);
  if (!p || to === id || (to && isInside(id, to)) || (p.parentId || null) === to) return;
  p.parentId = to; p.updated = Date.now(); if (to) ui.expanded[to] = true;
  save(); render();
  toast(to ? `انتقلت إلى «${pageTitle(state.pages.find(x => x.id === to))}»` : 'انتقلت للمستوى الأول');
});

/* ---------- graph ---------- */
let graphRaf = 0;
function renderGraph() {
  ui.graphTree ??= false;
  view.innerHTML = `<div class="split notes-split">${notesSide()}
    <section class="graph-wrap">
      <div class="graph-head"><div><h1>خريطة الملاحظات</h1><div class="sub">كل نقطة ملاحظة، والخطوط روابط <code>[[ ]]</code> بينها. اسحب النقاط وكبّر بعجلة الماوس، واضغط أي نقطة عشان تفتحها.</div></div>
        <label class="check-row"><input type="checkbox" id="g-tree" ${ui.graphTree ? 'checked' : ''}> اربط الصفحات الفرعية بأهلها</label></div>
      <canvas id="graph"></canvas>
    </section></div>`;
  renderPageList();
  $('#page-search').addEventListener('input', e => { ui.pageSearch = e.target.value; renderPageList(); });
  $('#g-tree').addEventListener('change', e => { ui.graphTree = e.target.checked; render(); });
  startGraph($('#graph'));
  cleanup = () => cancelAnimationFrame(graphRaf);
}
function startGraph(cv) {
  const notes = state.pages.filter(isNote), byId = new Map(notes.map(p => [p.id, p]));
  const edges = [];
  for (const p of notes) {
    for (const id of linksOf(p)) if (byId.has(id)) edges.push([p.id, id, false]);
    if (ui.graphTree && p.parentId && byId.has(p.parentId)) edges.push([p.parentId, p.id, true]);
  }
  const deg = new Map(); for (const [a, b] of edges) { deg.set(a, (deg.get(a) || 0) + 1); deg.set(b, (deg.get(b) || 0) + 1); }
  const N = notes.map((p, i) => { const ang = i * 2.399963, rad = 30 + 14 * Math.sqrt(i); return { p, x: Math.cos(ang) * rad, y: Math.sin(ang) * rad, vx: 0, vy: 0, r: 4 + Math.min(9, Math.sqrt(deg.get(p.id) || 0) * 2.4) }; });
  const at = new Map(N.map(n => [n.p.id, n]));
  const E = edges.map(([a, b, tree]) => ({ a: at.get(a), b: at.get(b), tree }));
  const css = getComputedStyle(document.body), col = v => css.getPropertyValue(v).trim();
  const C = { text: col('--text') || '#222', muted: col('--muted') || '#888', line: col('--line') || '#ddd', accent: col('--accent') || '#4f46e5' };
  const ctx = cv.getContext('2d');
  // a small vault starts zoomed in, so a handful of notes doesn't look lost in the middle
  const cam = { x: 0, y: 0, k: N.length < 12 ? 1.9 : N.length < 40 ? 1.3 : 1 };
  let W = 0, H = 0, hover = null, drag = null, heat = 1;
  const size = () => { const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); };
  size(); new ResizeObserver(() => { size(); heat = Math.max(heat, 0.3); }).observe(cv);
  const toWorld = (sx, sy) => [(sx - W / 2) / cam.k + cam.x, (sy - H / 2) / cam.k + cam.y];
  const nodeAt = (sx, sy) => { const [x, y] = toWorld(sx, sy); return N.find(n => (n.x - x) ** 2 + (n.y - y) ** 2 <= (n.r + 4 / cam.k) ** 2) || null; };
  const linked = n => new Set(E.filter(e => e.a === n || e.b === n).flatMap(e => [e.a, e.b]));
  function step() {
    if (heat > 0.01) {
      for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
        const a = N[i], b = N[j]; let dx = a.x - b.x, dy = a.y - b.y, d2 = dx * dx + dy * dy || 0.01;
        if (d2 > 90000) continue;
        const f = 900 / d2, d = Math.sqrt(d2); dx /= d; dy /= d;
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
      for (const { a, b, tree } of E) {
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, f = (d - (tree ? 70 : 100)) * 0.02;
        a.vx += dx / d * f; a.vy += dy / d * f; b.vx -= dx / d * f; b.vy -= dy / d * f;
      }
      for (const n of N) {
        if (n === drag?.n) continue;
        n.vx -= n.x * 0.004; n.vy -= n.y * 0.004;
        n.vx *= 0.82; n.vy *= 0.82;
        n.x += Math.max(-12, Math.min(12, n.vx)) * heat; n.y += Math.max(-12, Math.min(12, n.vy)) * heat;
      }
      heat *= 0.995;
    }
    draw();
    graphRaf = requestAnimationFrame(step);
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(cam.k, cam.k); ctx.translate(-cam.x, -cam.y);
    const near = hover ? linked(hover) : null;
    for (const e of E) {
      const on = hover && (e.a === hover || e.b === hover);
      ctx.strokeStyle = on ? C.accent : C.line; ctx.globalAlpha = hover && !on ? 0.35 : 1;
      ctx.lineWidth = (on ? 1.8 : 1) / cam.k; ctx.setLineDash(e.tree ? [4 / cam.k, 4 / cam.k] : []);
      ctx.beginPath(); ctx.moveTo(e.a.x, e.a.y); ctx.lineTo(e.b.x, e.b.y); ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const n of N) {
      const dim = near && !near.has(n) && n !== hover;
      ctx.globalAlpha = dim ? 0.3 : 1;
      ctx.fillStyle = n === hover || n.p.id === curPage?.id ? C.accent : (deg.get(n.p.id) ? C.text : C.muted);
      ctx.beginPath(); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.font = `${12 / cam.k}px "IBM Plex Sans Arabic", system-ui`; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const showAll = cam.k > 0.8 || N.length < 40;
    for (const n of N) {
      if (!showAll && n !== hover && !(near && near.has(n))) continue;
      ctx.globalAlpha = near && !near.has(n) && n !== hover ? 0.35 : 1;
      ctx.fillStyle = n === hover ? C.text : C.muted;
      ctx.fillText(pageTitle(n.p).slice(0, 28), n.x, n.y + n.r + 3 / cam.k);
    }
    ctx.restore();
  }
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect(), n = nodeAt(e.clientX - r.left, e.clientY - r.top);
    cv.setPointerCapture(e.pointerId);
    drag = { n, sx: e.clientX, sy: e.clientY, cx: cam.x, cy: cam.y, moved: false };
  });
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    if (!drag) { hover = nodeAt(sx, sy); cv.style.cursor = hover ? 'pointer' : 'grab'; return; }
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 3) drag.moved = true;
    if (drag.n) { const [x, y] = toWorld(sx, sy); drag.n.x = x; drag.n.y = y; drag.n.vx = drag.n.vy = 0; heat = Math.max(heat, 0.5); }
    else { cam.x = drag.cx - (e.clientX - drag.sx) / cam.k; cam.y = drag.cy - (e.clientY - drag.sy) / cam.k; cv.style.cursor = 'grabbing'; }
  });
  cv.addEventListener('pointerup', () => {
    const d = drag; drag = null;
    if (d?.n && !d.moved) go('notes', { pageId: d.n.p.id });
  });
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const r = cv.getBoundingClientRect(), [wx, wy] = toWorld(e.clientX - r.left, e.clientY - r.top);
    cam.k = Math.max(0.25, Math.min(4, cam.k * Math.exp(-e.deltaY * 0.0015)));
    const [nx, ny] = toWorld(e.clientX - r.left, e.clientY - r.top);
    cam.x += wx - nx; cam.y += wy - ny;
  }, { passive: false });
  graphRaf = requestAnimationFrame(step);
}

Object.assign(A, {
  'notes-graph': () => go('notes', { pageId: 'graph' }),
  'new-folder': a => newFolder(a.dataset.page || null),
  'folder-click': a => { ui.expanded[a.dataset.page] = true; go('notes', { pageId: a.dataset.page }); },
  'doc-side': () => { ui.hideDocSide = !ui.hideDocSide; render(); },
});
// names inside links follow renames
window.addEventListener('madar-saved', () => { if (ui.view === 'notes') refreshLinkNames(); });
