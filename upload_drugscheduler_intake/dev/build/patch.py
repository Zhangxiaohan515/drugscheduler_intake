import sys
src_path, out_path, css_path, js_path = sys.argv[1:5]
s = open(src_path, encoding='utf-8').read()
css = open(css_path, encoding='utf-8').read()
js = open(js_path, encoding='utf-8').read()
log = []

def rep(old, new, name):
    global s
    n = s.count(old)
    if n != 1:
        raise SystemExit(f'[{name}] expected 1 match, found {n}')
    s = s.replace(old, new)
    log.append(name)

# ---------- CSS ----------
rep("</style>\n</head>", css + "</style>\n</head>", 'css')

# ---------- state ----------
rep("let modal = null; // add/edit state: productType, medicationStatus, categoryId, item, purpose(s), frequency, dose, timing, importance\n",
    "let modal = null; // add/edit state: productType, medicationStatus, categoryId, item, purpose(s), frequency, dose, timing, importance\n"
    "// v20: interface-only state. Never saved with the response.\n"
    "let UI = { q:'', filter:'all', limit:{supp:5,med:5}, sideOpen:true, noteOpen:false, lastData:null };\n"
    "let INLINE_MED = { query:'', rows:[], loading:false, error:'' };\n"
    "let INLINE_MED_TIMER = null, INLINE_MED_TOKEN = 0;\n"
    "let aboutModal = null; // optional questions after submitting: { i: question index }\n",
    'ui-state')

rep("    confirmed:false,\n  };\n}\nlet S = freshState();",
    "    // v20: optional questions asked after submitting (see ABOUT_QUESTIONS)\n"
    "    about:{ stage:null, stageOther:'', sources:[], sourcesOther:'', wants:[], wantsOther:'', done:false, answeredAt:null },\n"
    "    confirmed:false,\n  };\n}\nlet S = freshState();", 'freshState-about')

rep("    S.prefs=migratePrefsV21(parsed.prefs||{});\n",
    "    S.prefs=migratePrefsV21(parsed.prefs||{});\n    S.about=Object.assign({}, base.about, parsed.about||{});\n", 'loadDraft-about')

rep("  S.goals = record.goals || [];\n",
    "  S.goals = record.goals || [];\n  S.about = Object.assign(freshState().about, record.about || {});\n", 'hydrate-about')

rep("    prefs: S.prefs,\n  };\n}\n\nfunction recordFromDbRow(row){",
    "    prefs: S.prefs,\n    about: S.about,\n    uiVersion: 'v24',\n  };\n}\n\nfunction recordFromDbRow(row){", 'record-about')

rep("    prefs: migratePrefsV21(payload.prefs || {}),\n  };\n}",
    "    prefs: migratePrefsV21(payload.prefs || {}),\n    about: Object.assign(freshState().about, payload.about || {}),\n  };\n}", 'dbrow-about')

rep("goals:S.goals, context:S.context, prefs:S.prefs, step:S.step,",
    "goals:S.goals, context:S.context, prefs:S.prefs, about:S.about, step:S.step,", 'snapshot-about')

# ---------- catalog load refreshes the on-page search ----------
rep("x.setSelectionRange(x.value.length,x.value.length); } }\n    }\n  }\n}\n\nfunction brandsForCurrentItem(){",
    "x.setSelectionRange(x.value.length,x.value.length); } }\n    } else if(!modal){\n      refreshInlineSearch();\n    }\n  }\n}\n\nfunction brandsForCurrentItem(){",
    'catalog-refresh')

# ---------- shell: right rail ----------
rep("""  stage.className='app-stage with-rail';
  stage.innerHTML = `
    <aside class="app-rail" aria-label="Study progress">${renderRail()}</aside>
    <div class="app-column">
      ${renderHeader()}
      <main class="app-main scroll-hide" id="main"><div class="main-inner">${renderStep(stepId)}</div></main>
      ${renderFooter(stepId)}
    </div>
    ${modal ? renderModal() : ''}
  `;""",
"""  const previousSideScroll=document.querySelector('.app-side')?.scrollTop||0;
  stage.className='app-stage with-rail'+(UI.sideOpen?'':' side-collapsed');
  stage.innerHTML = `
    <aside class="app-rail" aria-label="Study progress">${renderRail()}</aside>
    <div class="app-column">
      ${renderHeader()}
      <main class="app-main scroll-hide" id="main"><div class="main-inner">${renderStep(stepId)}</div></main>
      ${renderFooter(stepId)}
    </div>
    <aside class="app-side scroll-hide" aria-label="Your stack so far">${renderSide(stepId)}</aside>
    ${modal ? renderModal() : ''}
  `;
  const side=document.querySelector('.app-side');
  if(side)side.scrollTop=previousSideScroll;""", 'shell-side')

rep("  bindRailEvents();\n  bindStepEvents(stepId);", "  bindRailEvents();\n  bindSideEvents();\n  bindStepEvents(stepId);", 'bind-side')

# ---------- stack page ----------
rep("""      <p class="screen-sub">Add each medication or supplement you take every day, then answer a few quick questions about how you take it.</p>
    </div>

    <div class="flow-section stack-products-section">""",
"""      <p class="screen-sub">Your stack is everything you take every day: supplements, vitamins and medications. Search for each one, then answer a few quick questions about how you take it.</p>
    </div>

    ${renderInlineSearch()}

    <div class="flow-section stack-products-section">""", 'stack-search')

rep("""      <button class="add-product-btn" data-action="open-add">
        <span aria-hidden="true">+</span> Add medication or supplement
      </button>""",
"""      <button class="add-product-btn secondary" data-action="open-add">
        Or add one step by step
      </button>""", 'stack-add-btn')

rep("function bindStackEvents(){\n  const openBtn = document.querySelector('[data-action=\"open-add\"]');",
    "function bindStackEvents(){\n  bindInlineSearchEvents();\n  const openBtn = document.querySelector('[data-action=\"open-add\"]');", 'bind-stack')

# ---------- add window: letter keys ----------
rep("""body=`<div class="tile-grid">${PRODUCT_TYPES.map(t=>`<button class="tile" data-product-type="${t.id}"><div class="tile-icon">${ICONS[t.icon]}</div><div class="tile-label">${t.label}</div>""",
    """body=`<div class="tile-grid">${PRODUCT_TYPES.map((t,i)=>`<button class="tile" data-product-type="${t.id}" data-key="${'ab'[i]}"><div class="tile-icon">${ICONS[t.icon]}</div><div class="tile-label"><span class="key-badge">${'AB'[i]}</span>${t.label}</div>""",
    'key-type')

rep("""${MEDICATION_STATUSES.map(s=>`<button class="chip block ${modal.medicationStatus===s.id?'selected':''}" data-med-status="${s.id}"><span><b>${s.label}</b></span>""",
    """${MEDICATION_STATUSES.map((s,i)=>`<button class="chip block ${modal.medicationStatus===s.id?'selected':''}" data-med-status="${s.id}" data-key="${'abc'[i]}"><span class="chip-lead"><span class="key-badge">${'ABC'[i]}</span><b>${s.label}</b></span>""",
    'key-status')

rep("""<span class="field-label">How many times a day do you take it?</span><div class="chip-grid">${DAILY_FREQUENCIES.map(f=>`<button type="button" class="chip ${modal.frequency===f.value?'selected':''}" data-frequency="${escapeHtml(f.value)}">${escapeHtml(f.label)}</button>`).join('')}</div></div>`;""",
    """<span class="field-label">How many times a day do you take it? <span class="hint">(pick one)</span></span><div class="chip-grid">${DAILY_FREQUENCIES.map((f,i)=>`<button type="button" class="chip ${modal.frequency===f.value?'selected':''}" data-frequency="${escapeHtml(f.value)}" data-key="${'abc'[i]}"><span class="key-badge">${'ABC'[i]}</span>${escapeHtml(f.label)}</button>`).join('')}</div></div>`;""",
    'key-frequency')

# ---------- add window: Rx/OTC asked in place when it is still unknown ----------
rep("""    const medicationIdentity=isMedication?`<div class="compact-meta-row"><span>${escapeHtml(statusLabel)}</span>${modal.catalogSelection?'':'<button class="btn-text btn-sm" data-change-med-status>Change</button>'}</div>`:'';""",
"""    const medicationIdentity=!isMedication?'':(!modal.medicationStatus
      ? `<div class="field-block"><span class="field-label">Is this prescription or over-the-counter? <span class="hint">(pick one)</span></span><div class="chip-grid">${MEDICATION_STATUSES.map(s=>`<button type="button" class="chip small" data-med-status="${s.id}">${escapeHtml(s.label)}</button>`).join('')}</div></div>`
      : `<div class="compact-meta-row"><span>${escapeHtml(statusLabel)}</span>${modal.catalogSelection?'':'<button class="btn-text btn-sm" data-change-med-status>Change</button>'}</div>`);""",
    'status-inline')

rep("""document.querySelectorAll('[data-med-status]').forEach(b=>b.addEventListener('click',()=>{modal.medicationStatus=b.getAttribute('data-med-status');if(modal.returnToRefineAfterStatus){""",
    """document.querySelectorAll('[data-med-status]').forEach(b=>b.addEventListener('click',()=>{modal.medicationStatus=b.getAttribute('data-med-status');if(modal.phase==='refine'){render();return;}if(modal.returnToRefineAfterStatus){""",
    'status-handler')

# ---------- add window: two columns on wide screens ----------
rep("""    body=`${medicationIdentity}${ndcBrandBlock}${brandBlock}${freqBlock}${usualBlock}${purposeBlock}${doseBlock}${missingNote}`;""",
    """    body=`<div class="refine-cols"><div class="refine-col">${medicationIdentity}${ndcBrandBlock}${brandBlock}${freqBlock}${usualBlock}</div><div class="refine-col">${purposeBlock}${doseBlock}</div></div>${missingNote}`;""",
    'refine-cols')

# ---------- add window: bold the match in its own search too ----------
rep("""          <span class="catalog-row-name">${escapeHtml(x.label)}</span>
          ${(x.brands||[]).length?`<span class="catalog-row-meta">${escapeHtml((x.brands||[]).slice(0,3).join(' · '))}</span>`:''}""",
    """          <span class="catalog-row-name">${searchActive?hlMatch(x.label,q):escapeHtml(x.label)}</span>
          ${(x.brands||[]).length?`<span class="catalog-row-meta">${escapeHtml((x.brands||[]).slice(0,3).join(' · '))}</span>`:''}""",
    'modal-hl')

# ---------- add window: back arrow + progress + close ----------
rep("""  return `<div class="modal-overlay ${animate?'enter':''}"><div class="modal-panel"><div class="modal-head"><span class="modal-crumb">${crumb}</span><button class="modal-close" data-modal-close aria-label="Close">${ICONS.x}</button></div><div class="modal-body"><div class="modal-title">${title}</div>${body}</div>${foot?`<div class="modal-foot ${footClass}">${foot}</div>`:''}</div></div>`;""",
"""  // v20: back arrow on the left, progress in the middle, close on the right.
  const showFlow=modal.mode==='add' && !modal.fromInline;
  const phaseIdx=modal.phase==='product-type'?0:modal.phase==='refine'?2:1;
  const headMid=showFlow
    ? `<div class="modal-progress" role="img" aria-label="Step ${phaseIdx+1} of 3">${[0,1,2].map(i=>`<span class="modal-progress-seg ${i<phaseIdx?'done':i===phaseIdx?'current':''}"></span>`).join('')}</div>`
    : `<span class="modal-crumb">${crumb}</span>`;
  const showBack=modal.phase!=='product-type' && !(modal.mode==='edit' && modal.phase==='refine');
  const headBack=showBack?`<button type="button" class="modal-backarrow" data-modal-headback aria-label="Back">←</button>`:`<span class="modal-backarrow-spacer"></span>`;
  return `<div class="modal-overlay ${animate?'enter':''}"><div class="modal-panel ${modal.phase==='refine'?'is-refine':''}"><div class="modal-head">${headBack}${headMid}<button class="modal-close" data-modal-close aria-label="Close">${ICONS.x}</button></div><div class="modal-body">${showFlow&&crumb?`<span class="modal-crumb modal-eyebrow">${crumb}</span>`:''}<div class="modal-title">${title}</div>${body}</div>${foot?`<div class="modal-foot ${footClass}">${foot}</div>`:''}</div></div>`;""",
    'modal-head')

rep("""  document.querySelectorAll('[data-modal-close]').forEach(b=>b.addEventListener('click',closeModal));
  document.querySelectorAll('[data-product-type]')""",
"""  document.querySelectorAll('[data-modal-close]').forEach(b=>b.addEventListener('click',closeModal));
  const headBack=document.querySelector('[data-modal-headback]');
  if(headBack) headBack.addEventListener('click',()=>{
    // Opened from the on-page search: stepping back from the first screen returns to the search.
    if(modal.fromInline && modal.phase===modal.entryPhase){ closeModal(); return; }
    const footBack=document.querySelector('.modal-foot [data-modal-back],.modal-foot [data-modal-back-refine],.modal-foot [data-medication-back]');
    if(footBack){ footBack.click(); return; }
    if(modal.phase==='item'){ modal.phase='product-type'; render(); return; }
    closeModal();
  });
  document.querySelectorAll('[data-product-type]')""", 'modal-headback')

rep("""  if(back) back.addEventListener('click',()=>{
    if(modal.phase==='medication-status') {""",
"""  if(back) back.addEventListener('click',()=>{
    if(modal.fromInline && modal.phase===modal.entryPhase){ closeModal(); return; }
    if(modal.phase==='medication-status') {""", 'modal-back-inline')

rep("""  if(backRef) backRef.addEventListener('click',()=>{
    modal.phase=modal.isOther?'other-detail':'item';""",
"""  if(backRef) backRef.addEventListener('click',()=>{
    if(modal.fromInline && modal.entryPhase==='refine'){ closeModal(); return; }
    modal.phase=modal.isOther?'other-detail':'item';""", 'modal-backref-inline')

rep("""if(confirm)confirm.addEventListener('click',()=>{commitProductFromModal();modal=null;render();});""",
    """if(confirm)confirm.addEventListener('click',()=>{const inl=!!modal.fromInline;commitProductFromModal();modal=null;if(inl)resetInlineSearch();render();if(inl)focusInlineSearch();});""",
    'confirm-inline')

rep("""if(again)again.addEventListener('click',()=>{if(again.hasAttribute('disabled'))return;commitProductFromModal();modal=newModalState('add');modal._animated=true;render();});""",
    """if(again)again.addEventListener('click',()=>{if(again.hasAttribute('disabled'))return;const inl=!!modal.fromInline;commitProductFromModal();if(inl){modal=null;resetInlineSearch();render();focusInlineSearch();return;}modal=newModalState('add');modal._animated=true;render();});""",
    'again-inline')


# ---------- details window opened from search: one save button (both would return to the search) ----------
rep("""foot=`<button class="btn btn-ghost" data-modal-back-refine>Back</button><button class="btn btn-ghost" data-confirm-add-again ${dis}>Save &amp; add another</button><button class="btn btn-primary" data-confirm-add ${dis}>Save product</button>`;""",
    """foot=`<button class="btn btn-ghost" data-modal-back-refine>Back</button>${modal.fromInline?'':`<button class="btn btn-ghost" data-confirm-add-again ${dis}>Save &amp; add another</button>`}<button class="btn btn-primary" data-confirm-add ${dis}>${modal.fromInline?'Save to my stack':'Save product'}</button>`;""",
    'refine-foot-inline')


# ---------- v20.1: no separate Rx/OTC screen. The catalog already knows it; it is asked in the details window only when unknown ----------
rep("""if(modal.productType==='medication'){modal.categoryId='common';modal.phase='medication-status';}""",
    """if(modal.productType==='medication'){modal.categoryId='common';modal.phase='item';}""", 'skip-status-screen')
rep("""else if(modal.phase==='item') modal.phase=modal.productType==='medication'?'medication-status':'product-type';""",
    """else if(modal.phase==='item') modal.phase='product-type';""", 'skip-status-back')


# ---------- v20.2: site menu, step descriptions, about page ----------
rep("""const STEP_SPEED = { routine:'~30 sec', prefs:'~30 sec' };""",
    """const STEP_SPEED = { routine:'~30 sec', prefs:'~30 sec' };
const STEP_DESC = { stack:'What you take every day', routine:'Wake-up, meals and bedtime', prefs:'How many times a day', review:'Check and submit' };""", 'step-desc')
rep("""<span class="rail-step-name">${STEP_LABELS[s]}</span>""",
    """<span class="rail-step-name">${STEP_LABELS[s]}<small>${STEP_DESC[s]||''}</small></span>""", 'rail-desc')
rep("""      <div class="header-status">
        <span class="save-dot" id="save-dot"><span class="dot"></span><span class="label">Saved</span></span>
        <div class="step-count">${S.step+1} / ${STEPS.length}</div>""",
    """      <div class="header-status">
        ${topNavHtml()}
        <span class="save-dot" id="save-dot"><span class="dot"></span><span class="label">Saved</span></span>
        <div class="step-count">${S.step+1} / ${STEPS.length}</div>""", 'header-nav')
rep("""    <div class="welcome-brand"><span class="brand-mark">${ICONS.pill}</span> StackOptimize</div>
    <h1 class="screen-title">View your schedule</h1>""",
    """    <div class="welcome-brand"><span class="brand-mark">${ICONS.pill}</span> StackOptimize</div>
    ${pageNavHtml()}
    <h1 class="screen-title">View your schedule</h1>""", 'lookup-nav')
rep("""    if(IS_SCHEDULE_VIEW){
      document.getElementById('stage').innerHTML = renderScheduleLookup();""",
    """    if(IS_ABOUT_VIEW){
      document.getElementById('stage').innerHTML = renderAbout();
      const target=location.hash?document.getElementById(location.hash.slice(1)):null;
      if(target) target.scrollIntoView();
      return;
    }
    if(IS_SCHEDULE_VIEW){
      document.getElementById('stage').innerHTML = renderScheduleLookup();""", 'about-route')
rep("""  if(IS_SCHEDULE_VIEW && !IS_ADMIN){
    renderApp();""",
    """  if((IS_SCHEDULE_VIEW || IS_ABOUT_VIEW) && !IS_ADMIN){
    renderApp();""", 'about-boot')


# ---------- v20.4: "focused work or study" anchor (from the Examine review: caffeine about 30 min before focus) ----------
rep("""  { id:'workout', label:'Pre or post workout', icon:'⚡', period:null, anchor:'workout' },""",
    """  { id:'workout', label:'Pre or post workout', icon:'⚡', period:null, anchor:'workout' },
  { id:'focus', label:'Before focused work or study', icon:'📚', period:null, anchor:'focus' },""", 'usual-focus')
rep("""  { id:'workout', label:'Workout / exercise', icon:'🏋️', defaultTime:'16:00', defaultOn:false, kind:'event', group:'activity', hint:'Tap if you exercise on most days' },""",
    """  { id:'workout', label:'Workout / exercise', icon:'🏋️', defaultTime:'16:00', defaultOn:false, kind:'event', group:'activity', hint:'Tap if you exercise on most days' },
  { id:'focus', label:'Focused work or study', icon:'📚', defaultTime:'09:00', defaultOn:false, kind:'event', group:'activity', hint:'Tap if you start a block of work or study at a usual time' },""", 'anchor-focus')
rep("""  const usesWorkout=(S.stack||[]).some(p=>productUsualTimes(p).includes('workout'));""",
    """  const usesWorkout=(S.stack||[]).some(p=>productUsualTimes(p).includes('workout'));
  const usesFocus=(S.stack||[]).some(p=>productUsualTimes(p).includes('focus'));""", 'routine-usesfocus')
rep("""    if(!on && def.id==='workout' && usesWorkout) sub=`<span class="anchor-sub nudge">You take something around workouts — add your usual time</span>`;""",
    """    if(!on && def.id==='workout' && usesWorkout) sub=`<span class="anchor-sub nudge">You take something around workouts — add your usual time</span>`;
    else if(!on && def.id==='focus' && usesFocus) sub=`<span class="anchor-sub nudge">You take something before focused work — add your usual time</span>`;""", 'routine-focus-nudge')
rep("""            <div class="admin-detail-row"><span class="k">Workout</span><span class="v">${ra.workout&&ra.workout.on?escapeHtml(ra.workout.time||'Yes'):'No'}</span></div>""",
    """            <div class="admin-detail-row"><span class="k">Workout</span><span class="v">${ra.workout&&ra.workout.on?escapeHtml(ra.workout.time||'Yes'):'No'}</span></div>
            <div class="admin-detail-row"><span class="k">Focused work / study</span><span class="v">${ra.focus&&ra.focus.on?escapeHtml(ra.focus.time||'Yes'):'No'}</span></div>""", 'admin-focus')
rep("""'workout_on','workout_time','coffee_on',""", """'workout_on','workout_time','focus_on','focus_time','coffee_on',""", 'csv-focus-h')
rep("""workout_time:(rt.anchors&&rt.anchors.workout&&rt.anchors.workout.on)?rt.anchors.workout.time:'',""",
    """workout_time:(rt.anchors&&rt.anchors.workout&&rt.anchors.workout.on)?rt.anchors.workout.time:'',
      focus_on:csvBool(!!(rt.anchors&&rt.anchors.focus&&rt.anchors.focus.on)), focus_time:(rt.anchors&&rt.anchors.focus&&rt.anchors.focus.on)?rt.anchors.focus.time:'',""", 'csv-focus-v')

# ---------- success page: optional questions ----------
rep("""        <div class="post-actions">
          <button class="btn btn-ghost" data-view-schedule>View my schedule</button>""",
"""        ${S.about&&S.about.done
          ? `<div class="result-card"><div class="result-card-title">Thank you</div><div class="result-card-copy">Your answers were saved with your submission.</div><button type="button" class="btn-text btn-sm" data-about-open>Change my answers</button></div>`
          : `<div class="result-card about-card"><div class="result-card-title">While you wait: 3 quick questions <span class="section-optional">Optional</span></div><div class="result-card-copy">They help us understand how people manage their stacks. We don't ask for your name or any health details, and the answers stay with your anonymous code.</div><button type="button" class="btn btn-primary btn-sm" data-about-open>Answer 3 questions</button></div>`}

        <div class="post-actions">
          <button class="btn btn-ghost" data-view-schedule>View my schedule</button>""", 'success-about-card')

rep("""          <button class="btn-text btn-sm" data-restart>Start a new response</button>
        </div>
      </div>
    </main>
  `;""",
"""          <button class="btn-text btn-sm" data-restart>Start a new response</button>
        </div>
      </div>
    </main>
    ${aboutModal ? renderAboutModal() : ''}
  `;""", 'success-about-modal')

rep("function bindSuccessEvents(){\n  const copy=document.querySelector('[data-copy-code]');",
    "function bindSuccessEvents(){\n  bindAboutEvents();\n  const copy=document.querySelector('[data-copy-code]');", 'bind-about')

# ---------- admin: show and export the new answers ----------
rep("""          <div class="admin-detail-block">
            <h4>Context &amp; preferences</h4>""",
"""          <div class="admin-detail-block">
            <h4>Optional questions (after submit)</h4>
            <div class="admin-detail-row"><span class="k">Where they are</span><span class="v">${escapeHtml(aboutAnswerText('stage',r.about)||'—')}</span></div>
            <div class="admin-detail-row"><span class="k">Advice sources</span><span class="v">${escapeHtml(aboutAnswerText('sources',r.about)||'—')}</span></div>
            <div class="admin-detail-row"><span class="k">Wants help with</span><span class="v">${escapeHtml(aboutAnswerText('wants',r.about)||'—')}</span></div>
          </div>
          <div class="admin-detail-block">
            <h4>Context &amp; preferences</h4>""", 'admin-about')

rep("""'time_preference','meal_relationship','manageable_intake_times','other_suggestions','max_items_per_sitting','daily_anchor','reminder_style',""",
    """'time_preference','meal_relationship','manageable_intake_times','other_suggestions','max_items_per_sitting','daily_anchor','reminder_style',
    'about_stage','about_stage_other','about_sources','about_sources_other','about_wants','about_wants_other','about_answered_at','ui_version',""",
    'csv-about-headers')

rep("""      time_preference:pf.timeOfDay||'', meal_relationship:pf.mealRelationship||'',""",
    """      about_stage:(r.about||{}).stage||'', about_stage_other:(r.about||{}).stageOther||'', about_sources:csvJoin((r.about||{}).sources||[]), about_sources_other:(r.about||{}).sourcesOther||'',
      about_wants:csvJoin((r.about||{}).wants||[]), about_wants_other:(r.about||{}).wantsOther||'', about_answered_at:(r.about||{}).answeredAt||'', ui_version:r.uiVersion||'',
      time_preference:pf.timeOfDay||'', meal_relationship:pf.mealRelationship||'',""",
    'csv-about-values')

rep("""    scheduleCode: payload.scheduleCode || null,
    source: payload.source || 'unknown',""",
    """    scheduleCode: payload.scheduleCode || null,
    uiVersion: payload.uiVersion || '',
    source: payload.source || 'unknown',""", 'dbrow-uiversion')

# ---------- boot: tell the on-page search when the backend is not reachable ----------
rep("""    if(!SB){
      BACKEND_READY = false;
      if(IS_ADMIN){""",
"""    if(!SB){
      BACKEND_READY = false;
      if(!IS_ADMIN) refreshInlineSearch();
      if(IS_ADMIN){""", 'boot-nosb')

rep("""    }else{
      setSaveDot('error', 'Saved locally');
    }
  }
}

boot();""",
"""    }else{
      setSaveDot('error', 'Saved locally');
      refreshInlineSearch();
    }
  }
}

boot();""", 'boot-catch')

# ---------- v21: result journey on the schedule page ----------
rep("""      resultHtml=`${compareHtml}<div class="result-card"><div class="result-card-title">Your schedule</div>${renderSchedulePlan(showingAlt?alt:sc)}</div>
        ${feedbackHtml}
        <div class="inline-note" style="margin-top:12px;">${ICONS.info}<span>This schedule is a research prototype output. Check with your clinician before changing how you take prescription medication.</span></div>`;""",
"""      resultHtml=renderResultJourney(sc, showingAlt?alt:sc, compareHtml, feedbackHtml);""", 'journey-result')

rep("""    <h1 class="screen-title">View your schedule</h1>
    <p class="screen-sub">Enter the code you received after submitting your stack.</p>
    <div class="lookup-form">""",
"""    ${IS_DEMO_VIEW?`<h1 class="screen-title">Example schedule</h1>
    <p class="screen-sub">What you see after we build your schedule. Have a code? <a href="${escapeHtml(viewUrl('schedule'))}">View your own schedule</a>.</p>`:`<h1 class="screen-title">View your schedule</h1>
    <p class="screen-sub">Enter the code you received after submitting your stack.</p>
    <div class="lookup-form">""", 'journey-head-a')

rep("""      <button class="btn btn-primary" data-lookup-go ${LOOKUP.loading?'disabled':''}>${LOOKUP.loading?'Checking…':'View schedule'}</button>
    </div>""",
"""      <button class="btn btn-primary" data-lookup-go ${LOOKUP.loading?'disabled':''}>${LOOKUP.loading?'Checking…':'View schedule'}</button>
    </div>`}""", 'journey-head-b')

rep("""function bindScheduleLookupEvents(){
  const input=document.getElementById('lookup-code');""",
"""function bindScheduleLookupEvents(){
  bindResultJourneyEvents();
  const input=document.getElementById('lookup-code');""", 'journey-bind')

rep("""  if((IS_SCHEDULE_VIEW || IS_ABOUT_VIEW) && !IS_ADMIN){
    renderApp();
    if(isValidScheduleCode(LOOKUP.code)) runScheduleLookup();""",
"""  if((IS_SCHEDULE_VIEW || IS_ABOUT_VIEW) && !IS_ADMIN){
    if(loadDemoSchedule()){ renderApp(); return; }
    renderApp();
    if(isValidScheduleCode(LOOKUP.code)) runScheduleLookup();""", 'journey-demo-boot')

rep("""${e.strength?` <span class="plan-strength">${escapeHtml(e.strength)}</span>`:''}""",
"""${e.strength?` <span class="plan-strength ${strengthTier(e.strength)}">${escapeHtml(e.strength)}</span>`:''}""", 'evidence-tier')

# ---------- v21: workout / focus are not every day ----------
rep("""    return `<div class="anchor-row ${on?'on':''} ${locked?'locked':''}">
      <button type="button" class="anchor-toggle" data-anchor-toggle="${def.id}" aria-pressed="${on}" ${locked?'disabled':''}>
        ${checkMark(on)}
        <span class="anchor-icon" aria-hidden="true">${def.icon}</span>
        <span class="anchor-copy"><span class="anchor-label">${escapeHtml(def.label)}</span>${sub}</span>
      </button>
      <input type="time" step="300" class="anchor-time" data-anchor-time="${def.id}" value="${a.time||''}" aria-label="${escapeHtml(def.label)} time" ${on?'':'disabled'}>
    </div>`;""",
"""    return `<div class="anchor-row ${on?'on':''} ${locked?'locked':''}">
      <button type="button" class="anchor-toggle" data-anchor-toggle="${def.id}" aria-pressed="${on}" ${locked?'disabled':''}>
        ${checkMark(on)}
        <span class="anchor-icon" aria-hidden="true">${def.icon}</span>
        <span class="anchor-copy"><span class="anchor-label">${escapeHtml(def.label)}</span>${sub}</span>
      </button>
      <input type="time" step="300" class="anchor-time" data-anchor-time="${def.id}" value="${a.time||''}" aria-label="${escapeHtml(def.label)} time" ${on?'':'disabled'}>
    </div>${on&&ANCHOR_DAYS_FOR.includes(def.id)?anchorDaysHtml(def.id,a.days):''}`;""", 'anchor-days-row')

rep("""    if(a.on&&a.time) anchors.push({id:def.id,label:def.label,kind:def.kind,time:a.time});""",
"""    if(a.on&&a.time) anchors.push({id:def.id,label:def.label,kind:def.kind,time:a.time,days:ANCHOR_DAYS_FOR.includes(def.id)?(a.days||null):undefined});""", 'anchor-days-input')

rep("""    return `<div class="review-row"><span class="k">${def.icon} ${def.label}</span><span class="v">${escapeHtml(formatClockFriendly(a.time))}</span></div>`;""",
"""    return `<div class="review-row"><span class="k">${def.icon} ${def.label}</span><span class="v">${escapeHtml(formatClockFriendly(a.time))}${a.days?` · ${escapeHtml(anchorDaysLabel(a.days))}`:''}</span></div>`;""", 'anchor-days-review')

rep("""'workout_on','workout_time','focus_on','focus_time',""",
"""'workout_on','workout_time','workout_days','focus_on','focus_time','focus_days',""", 'anchor-days-csv-h')
rep("""focus_on:csvBool(!!(rt.anchors&&rt.anchors.focus&&rt.anchors.focus.on)),""",
"""workout_days:(rt.anchors&&rt.anchors.workout&&rt.anchors.workout.on&&rt.anchors.workout.days)||'', focus_days:(rt.anchors&&rt.anchors.focus&&rt.anchors.focus.on&&rt.anchors.focus.days)||'',
      focus_on:csvBool(!!(rt.anchors&&rt.anchors.focus&&rt.anchors.focus.on)),""", 'anchor-days-csv-v')



# ---------- v21: up to two items the person cannot move ----------
rep("""          ${suggestions.length?`<div class="anchor-suggest-row"><span class="anchor-suggest-label">Ideas:</span>${suggestions.map(x=>`<button type="button" class="chip small" data-add-custom-suggest="${escapeHtml(x.label)}"><span class="chip-emoji" aria-hidden="true">${x.icon}</span>${escapeHtml(x.label)}</button>`).join('')}</div>`:''}
        </div>
      </div>

    </div>`;
}""",
"""          ${suggestions.length?`<div class="anchor-suggest-row"><span class="anchor-suggest-label">Ideas:</span>${suggestions.map(x=>`<button type="button" class="chip small" data-add-custom-suggest="${escapeHtml(x.label)}"><span class="chip-emoji" aria-hidden="true">${x.icon}</span>${escapeHtml(x.label)}</button>`).join('')}</div>`:''}
        </div>
      </div>

    </div>
    ${fixedItemsHtml()}`;
}""", 'fixed-items-section')

rep("""        goals:x.purposes||[], goalOther:x.purposeOther||'', isMedication:x.productType==='medication'
      };""",
"""        goals:x.purposes||[], goalOther:x.purposeOther||'', isMedication:x.productType==='medication',
        fixed:fixedItemIds().includes(x.id)
      };""", 'fixed-items-input')

# ---------- v21: wording ----------
rep("""      <p class="screen-sub">Help us personalize a schedule that fits smoothly into your real life.</p>""",
    """      <p class="screen-sub">A few choices so your schedule fits the way you actually live.</p>""", 'wording-prefs-sub')
rep("""            <li>We match your stack against known interactions and timing rules.</li>
            <li>Our scheduler fits each item around your routine and preferences.</li>""",
    """            <li>We check every pair of items in your stack against interaction and timing rules drawn from published research.</li>
            <li>Our scheduling model places each item around your meals, sleep and preferences.</li>""", 'wording-next-steps')
rep("""const FEEDBACK_WORDING_VERSION='v1';""", """const FEEDBACK_WORDING_VERSION='v2';""", 'wording-feedback-version')
rep("""            ? `A simpler schedule (${escapeHtml(settingLabel(offer.setting))}) keeps ${escapeHtml(offer.retention_pct)}% of the best possible interaction-aware score. Would you like to switch?`
            : `Your schedule reaches ${escapeHtml(cmp.retention_pct)}% of the best possible interaction-aware score. Taking your stack ${escapeHtml(settingLabel(offer.setting))} would reach ${escapeHtml(offer.retention_pct)}%. Would you like to switch?`;""",
    """            ? `A simpler schedule (${escapeHtml(settingLabel(offer.setting))}) keeps ${escapeHtml(offer.retention_pct)}% of the benefit of the best schedule we found. Would you like to switch?`
            : `Your schedule gets ${escapeHtml(cmp.retention_pct)}% of the benefit of the best schedule we found. Taking your stack ${escapeHtml(settingLabel(offer.setting))} would get ${escapeHtml(offer.retention_pct)}%. Would you like to switch?`;""", 'wording-offer')


# ---------- v24: instant schedule on the success page ----------
rep("""              <div class="result-hero-copy">We'll build your personalized schedule over the next 2–3 days.</div>""",
"""              <div class="result-hero-copy">Your first-look schedule is below. The study team's full schedule follows in 2–3 days.</div>""", 'instant-hero')
rep("""        <div class="result-card">
          <div class="result-card-title">What happens next</div>""",
"""        ${renderInstantBlock()}

        <div class="result-card">
          <div class="result-card-title">What happens next</div>""", 'instant-block')
rep("""function bindSuccessEvents(){
  bindAboutEvents();""","""function bindSuccessEvents(){
  bindAboutEvents();
  bindInstantEvents();""", 'instant-bind')

# ---------- new functions ----------
rep("""/* =========================================================================
   UTIL
   ========================================================================= */
function escapeHtml(str){""",
    js + """/* =========================================================================
   UTIL
   ========================================================================= */
function escapeHtml(str){""", 'new-js')

rep("<!-- StackOptimize intake prototype -->", "<!-- StackOptimize intake prototype · interface v24 (instant schedule in the browser from stack_rules.json; choice experiment e3: counts by level only, no numbers) -->", 'head-comment')

open(out_path, 'w', encoding='utf-8').write(s)
print('applied', len(log), 'patches:', ', '.join(log))
