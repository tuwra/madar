"use strict";const LAB_KEY="madar-lab",lab=(()=>{try{return JSON.parse(localStorage.getItem(LAB_KEY)||"{}")}catch{return{}}})();lab.today||="dash",lab.notes||="paper",lab.side||="cards";const labSave=()=>{try{localStorage.setItem(LAB_KEY,JSON.stringify(lab))}catch{}},lookSwitch=(t,n,s)=>`<div class="seg-tabs look-seg" title="غيّر شكل الصفحة">${s.map(([e,l])=>`<button class="${n===e?"on":""}" data-act="${t}" data-l="${e}">${l}</button>`).join("")}</div>`;A["today-look"]=t=>{lab.today=t.dataset.l,labSave(),render()},A["notes-look"]=t=>{lab.notes=t.dataset.l,labSave(),render()},A["notes-side"]=t=>{lab.side=t.dataset.l,labSave(),render()};const renderTodayClassic=renderToday;renderToday=function(){if(lab.today!=="dash"){renderTodayClassic(),$(".dash-head")?.insertAdjacentHTML("afterbegin",`<div class="look-float">${lookSwitch("today-look",lab.today,[["dash","لوحة"],["classic","عادي"]])}</div>`);return}const t=todayStr(),n=new Date().getHours();(!ui.labDay||ui.labDayFor!==t)&&(ui.labDay=t,ui.labDayFor=t,ui.labWeek=0);const s=ui.labDay,e=s===t,l=state.tasks.filter(o=>o.due===s).sort((o,a)=>o.done-a.done||byTask(o,a)),i=e?state.tasks.filter(o=>!o.done&&o.due&&o.due<t).sort(byTask):[],c=l.filter(o=>!o.done).length,p=l.length-c,u=l.length?Math.round(p/l.length*100):0,r=n<5?"ليلة سعيدة":n<12?"صباح الخير":n<17?"نهارك سعيد":"مساء الخير",b=e?c?`باقي لك ${c===1?"مهمة وحدة":c===2?"مهمتين":c+" مهام"}. وحدة وحدة.`:l.length?"خلّصت كل شي اليوم 🎉":"يومك فاضي. وش تبي تسوي؟":`${l.length?`${l.length} مهام في هذا اليوم`:"يوم فاضي"}`;view.innerHTML=`<div class="wrap wide lab-dash">
    <div class="lab-bar">${lookSwitch("today-look",lab.today,[["dash","لوحة"],["classic","عادي"]])}</div>
    <div class="lab-grid">
      <section class="lab-hero">
        <div class="lh-num">${parseYmd(s).getDate()}</div>
        <div class="lh-text">
          <small>${fmt(s,{weekday:"long",day:"numeric",month:"long"})} · ${hijri(s)}</small>
          <h1>${e?r:fmt(s,{weekday:"long"})}</h1>
          <p class="lh-sub">${b}</p>
        </div>
        ${labWeekStrip(s,t)}
      </section>
      ${labSoFar(s,l,u,c,e)}
      ${labDayLine(s,e)}
      ${labMonth(s,t)}
      ${labIntent(s)}
      <section class="card lab-sched">
        <div class="card-head"><h3>${e?"مهام اليوم":"مهام "+fmt(s,{weekday:"long"})}</h3><span class="hint">${p}/${l.length}</span></div>
        ${quickAdd({due:s,placeholder:e?"وش بتسوي اليوم؟":"أضف مهمة لهذا اليوم…"})}
        <div class="card-list">
          ${i.length?`<div class="lab-late">متأخرة (${i.length})</div>${taskList2(i)}`:""}
          ${l.length?taskList2(l):`<div class="empty-box">${EMPTY_ART}<span>ما فيه مهام</span></div>`}
        </div>
      </section>
    </div>
    <div class="lab-more">${todayHabits()}</div>
  </div>`};function labWeekStrip(t,n){const s=addDays(weekStart(n),7*(ui.labWeek||0)),e=Array.from({length:7},(i,c)=>addDays(s,c)),l=new Set(state.tasks.filter(i=>i.due&&!i.done).map(i=>i.due));for(const i of state.events)i.date&&l.add(i.date);return`<div class="lh-week">
    <button class="lh-arrow" data-act="lab-week" data-n="-1" aria-label="الأسبوع اللي قبل">→</button>
    ${e.map(i=>`<button class="lh-day ${i===t?"on":""} ${i===n?"today":""}" data-act="lab-day" data-d="${i}"><small>${DOW_SHORT[parseYmd(i).getDay()]}</small><b>${parseYmd(i).getDate()}</b>${l.has(i)?"<i></i>":""}</button>`).join("")}
    <button class="lh-arrow" data-act="lab-week" data-n="1" aria-label="الأسبوع الجاي">←</button>
  </div>`}A["lab-day"]=t=>{ui.labDay=t.dataset.d,render()},A["lab-week"]=t=>{ui.labWeek=(ui.labWeek||0)+ +t.dataset.n,render()};function labSoFar(t,n,s,e,l){const i=typeof habits=="function"?habits().filter(o=>isDue(o,t)):[],c=i.filter(o=>doneOn(o,t)).length,p=state.sessions.filter(o=>o.day===t).reduce((o,a)=>o+(a.mins||0),0)+(l&&typeof workedNow=="function"?Math.floor(workedNow()/6e4):0),u=eventsOn(t).length,r=46,b=2*Math.PI*r;return`<section class="card lab-sofar">
    <div class="card-head"><h3>${l?"يومك لين الحين":"هذا اليوم"}</h3><span class="hint">${n.length-e}/${n.length}</span></div>
    <div class="ls-ring" role="img" aria-label="${s}%">
      <svg viewBox="0 0 110 110"><circle class="trk" cx="55" cy="55" r="${r}"/><circle class="arc" cx="55" cy="55" r="${r}" style="stroke-dasharray:${b.toFixed(1)};stroke-dashoffset:${(b*(1-s/100)).toFixed(1)}"/></svg>
      <div><b>${s}%</b><small>${e?`باقي ${e}`:n.length?"خلصت":"فاضي"}</small></div>
    </div>
    <div class="ls-tiles">
      <button class="ls-tile" data-act="go" data-view="habits"><b>${c}/${i.length}</b><small>العادات</small></button>
      <button class="ls-tile" data-act="go" data-view="focus"><b>${p}</b><small>دقيقة تركيز</small></button>
      <button class="ls-tile" data-act="go" data-view="calendar"><b>${u}</b><small>مواعيد</small></button>
    </div>
  </section>`}function labDayLine(t,n){const s=360-DAY_START,e=1440-DAY_START,l=e-s,i=a=>Math.min(100,Math.max(0,(a-s)/l*100)),{evs:c,tks:p}=dayItems(t),u=[...c.map(({e:a,s:d,en:v})=>({kind:"ev",s:d,en:v,title:a.title,time:a.start,c:a.color,id:a.id})),...p.map(({t:a,m:d})=>({kind:"tk",s:d,en:d,title:a.title,time:a.time,done:a.done,id:a.id}))].sort((a,d)=>a.s-d.s),r=n?nowOffset(t):null,b=r!==null?u.find(a=>a.s>=r&&!a.done):null,o=[6,9,12,15,18,21];return`<section class="card lab-line">
    <div class="card-head"><h3>يومك</h3><span class="hint">${b?`الجاي: ${esc(b.title)} الساعة ${b.time}`:u.length?"":"ما فيه مواعيد بوقت محدد"}</span><button class="btn small ghost" data-act="add-event" data-day="${t}">＋ موعد</button></div>
    <div class="ll-scroll"><div class="ll-track">
      <div class="ll-rail"></div>
      ${r!==null?`<div class="ll-done" style="width:${i(r)}%"></div><div class="ll-now" style="inset-inline-start:${i(r)}%"></div>`:""}
      ${u.map((a,d)=>a.kind==="ev"?`<button class="ll-ev ${d%2?"low":""}" data-act="event" data-ev="${a.id}" style="--c:${a.c};inset-inline-start:${i(a.s)}%;width:${Math.max(1.2,i(a.en)-i(a.s))}%"><span>${a.time} ${esc(a.title)}</span></button>`:`<button class="ll-tk ${a.done?"done":""} ${d%2?"low":""}" data-act="edit" data-task="${a.id}" style="inset-inline-start:${i(a.s)}%"><span>${a.time} ${esc(a.title)}</span></button>`).join("")}
    </div>
    <div class="ll-hours">${o.map(a=>`<span style="inset-inline-start:${i(a*60-DAY_START)}%">${a===12?"12 م":a<12?a+" ص":a-12+" م"}</span>`).join("")}</div></div>
  </section>`}function labMonth(t,n){const s=parseYmd(t),e=s.getFullYear(),l=s.getMonth(),i=ymd(new Date(e,l,1)),c=new Date(e,l,1).getDay(),p=new Date(e,l+1,0).getDate(),u=new Set(state.tasks.filter(o=>o.due&&o.due.startsWith(i.slice(0,7))).map(o=>o.due)),r=new Set([...u].filter(o=>state.tasks.filter(a=>a.due===o).every(a=>a.done))),b=Array.from({length:c},()=>"<span></span>").join("")+Array.from({length:p},(o,a)=>{const d=addDays(i,a);return`<button class="lm-d ${d===n?"today":""} ${d===t?"on":""} ${u.has(d)?r.has(d)?"all":"busy":""}" data-act="lab-day" data-d="${d}">${a+1}</button>`}).join("");return`<section class="card lab-month">
    <div class="card-head"><h3>${fmt(t,{month:"long",year:"numeric"})}</h3><span class="hint">${u.size} يوم فيه مهام</span></div>
    <div class="lm-grid">${DOW_SHORT.map(o=>`<small>${o[0]}</small>`).join("")}${b}</div>
  </section>`}const INTENT_KEY="madar-intent",intents=()=>{try{return JSON.parse(localStorage.getItem(INTENT_KEY)||"{}")}catch{return{}}};function labIntent(t){const n=intents(),s=n[t]||"";return`<section class="card lab-intent">
    <div class="card-head"><h3>✦ نيّة اليوم</h3></div>
    <div class="li-text" contenteditable="true" data-intent="${t}" data-ph="اليوم أبي أكون…" spellcheck="false">${esc(s)}</div>
    <div class="li-hint">${s?"تنحفظ على هذا الجهاز":"سطر واحد يذكّرك ليش تسوي اللي تسويه"}</div>
  </section>`}document.addEventListener("input",t=>{const n=t.target.closest?.("[data-intent]");if(!n)return;const s=intents(),e=n.textContent.trim();e?s[n.dataset.intent]=e:delete s[n.dataset.intent];try{localStorage.setItem(INTENT_KEY,JSON.stringify(s))}catch{}}),document.addEventListener("keydown",t=>{t.key==="Enter"&&t.target.closest?.("[data-intent]")&&(t.preventDefault(),t.target.blur())});const notesSideClassic=notesSide;notesSide=function(){return lab.notes!=="paper"?notesSideClassic():`<aside class="side lab-side">
    <div class="ls-head"><h3>الصفحات</h3>${lookSwitch("notes-look",lab.notes,[["paper","ورق"],["classic","عادي"]])}<button class="ls-new" data-act="new-page" title="صفحة جديدة" aria-label="صفحة جديدة">＋</button></div>
    <input type="search" id="page-search" placeholder="ابحث في الملاحظات…" value="${esc(ui.pageSearch)}">
    <div class="seg-tabs side-seg">${[["cards","الأحدث"],["tree","المجلدات"]].map(([t,n])=>`<button class="${lab.side===t?"on":""}" data-act="notes-side" data-l="${t}">${n}</button>`).join("")}</div>
    <div class="page-list"></div>
    <div class="ls-foot"><button class="side-item ${ui.pageId==="home"?"active":""}" data-act="notes-home"><span>🏠</span>الرئيسية</button><button class="side-item ${ui.pageId==="graph"?"active":""}" data-act="notes-graph"><span>🕸️</span>الخريطة</button></div>
  </aside>`};const renderPageListClassic=renderPageList;renderPageList=function(){if(lab.notes!=="paper"||lab.side!=="cards")return renderPageListClassic();const t=$(".page-list");if(!t)return;const n=ui.pageSearch.trim(),s=state.pages.filter(e=>e.kind!=="folder"&&(!n||e.title.includes(n)||e.blocks.some(l=>textOf(l).includes(n)))).sort((e,l)=>l.updated-e.updated);t.innerHTML=s.map(e=>`<button class="np-card ${e.id===ui.pageId?"active":""}" data-act="open-page" data-page="${e.id}">
      <span class="np-top"><b>${e.icon} ${esc(e.title||"بدون عنوان")}</b><time>${fmt(ymd(new Date(e.updated)),{day:"numeric",month:"short"})}</time></span>
      <small>${blockPreview(e)||"صفحة فاضية"}</small>
    </button>`).join("")||'<div class="hint" style="padding:10px">ما فيه نتائج</div>'};const renderNotesClassic=renderNotes;renderNotes=function(){renderNotesClassic();const t=$(".notes-split");if(!t)return;t.classList.toggle("lab-notes",lab.notes==="paper"),(lab.notes==="paper"?null:$(".doc-top")||$(".notes-home .page-head"))?.insertAdjacentHTML("afterbegin",`<div class="look-inline">${lookSwitch("notes-look",lab.notes,[["paper","ورق"],["classic","عادي"]])}</div>`),lab.notes==="paper"&&$(".doc")&&$(".doc").insertAdjacentHTML("afterbegin",NOTE_TOOLBAR)};const NOTE_TOOLBAR=`<div class="note-tools" role="toolbar" aria-label="تنسيق">
  <div class="nt-group"><button data-nt="h1" title="عنوان كبير">H1</button><button data-nt="h2" title="عنوان">H2</button><button data-nt="p" title="نص عادي">نص</button></div>
  <span class="nt-sep"></span>
  <div class="nt-group"><button data-nt="bold" title="عريض"><b>B</b></button><button data-nt="italic" title="مائل"><i>I</i></button><button data-nt="underline" title="تحته خط"><u>U</u></button><button data-nt="strikeThrough" title="مشطوب"><s>S</s></button></div>
  <span class="nt-sep"></span>
  <div class="nt-group"><button data-nt="bullet" title="قائمة">•</button><button data-nt="num" title="قائمة مرقمة">1.</button><button data-nt="todo" title="مهام">☐</button><button data-nt="quote" title="اقتباس">❝</button><button data-nt="divider" title="فاصل">—</button></div>
  <span class="nt-sep"></span>
  <div class="nt-group">${["yellow","green","blue"].map(t=>`<button data-nt="mark" data-c="${t}" class="mk mk-${t}" title="تظليل"></button>`).join("")}</div>
</div>`;let labBlock=null;document.addEventListener("focusin",t=>{const n=t.target.closest?.(".blk-text");n&&curPage&&(labBlock=blockOf(n)?.id||labBlock)}),document.addEventListener("mousedown",t=>{t.target.closest(".note-tools")&&t.preventDefault()},!0),document.addEventListener("click",t=>{const n=t.target.closest(".note-tools [data-nt]");if(!n||!curPage)return;const s=n.dataset.nt,e=curPage.blocks.find(l=>l.id===labBlock)||curPage.blocks[curPage.blocks.length-1];if(e){if(["bold","italic","underline","strikeThrough","mark"].includes(s))return getSelection().isCollapsed?toast("حدد النص أول"):applyFmt(s,n.dataset.c);if(s==="divider"){insertAfter(e,blk("divider"));const l=insertAfter(curPage.blocks[curPage.blocks.indexOf(e)+1],blk("p"));renderBlocks(),focusBlock(l.id,0),touchPage();return}isText(e)&&convertBlock(e,e.type===s?"p":s)}});
