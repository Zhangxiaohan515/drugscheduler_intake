/* =========================================================================
   v20 — SEARCH ON THE PAGE, RIGHT RAIL, OPTIONAL QUESTIONS
   Everything in this block is presentation. A product still enters S.stack
   only through commitProductFromModal(), so the saved record and
   schedulerInput keep their existing shape.
   ========================================================================= */

// Escapes the text and bolds the parts that match the query.
function hlMatch(text,q){
  const raw=String(text===null||text===undefined?'':text);
  const terms=String(q||'').trim().split(/\s+/).filter(t=>t.length>=2).map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
  if(!terms.length) return escapeHtml(raw);
  const re=new RegExp('('+terms.join('|')+')','ig');
  return raw.split(re).map((part,i)=>i%2?`<b class="hl">${escapeHtml(part)}</b>`:escapeHtml(part)).join('');
}

function resetInlineSearch(){
  UI.q=''; UI.filter='all'; UI.limit={supp:5,med:5};
  ++INLINE_MED_TOKEN; clearTimeout(INLINE_MED_TIMER);
  INLINE_MED={query:'',rows:[],loading:false,error:''};
}
function focusInlineSearch(){
  if(!window.matchMedia || !window.matchMedia('(min-width:1024px)').matches) return;   // do not pop the keyboard on phones
  requestAnimationFrame(()=>{ const x=document.getElementById('stack-search'); if(x) x.focus({preventScroll:true}); });
}

// Same two catalog RPCs as the add window; results stay in memory only.
async function searchMedsInline(query){
  const token=++INLINE_MED_TOKEN;
  const q=String(query||'').trim();
  if(q.length<2) return;
  if(!SB || !SB_USER){
    INLINE_MED={query:q,rows:[],loading:false,error:'offline'};
    refreshInlineSearch();
    return;
  }
  try{
    const [curated,ndc]=await Promise.all([
      SB.rpc('search_intake_catalog',{p_query:q,p_kind:'medication'}),
      SB.rpc('search_intake_ndc_menu',{p_query:q})
    ]);
    if(curated.error) throw curated.error;
    if(ndc.error) throw ndc.error;
    if(token!==INLINE_MED_TOKEN || UI.q.trim()!==q) return;
    INLINE_MED={query:q,loading:false,error:'',rows:[
      ...(curated.data||[]).map(r=>({key:r.catalog_key,source:'curated',name:r.display_name,status:r.medication_status,productIds:r.product_ids||[],brands:[]})),
      ...(ndc.data||[]).map(r=>({key:r.catalog_key,source:'ndc',name:r.display_name,status:r.medication_status,productIds:[],brands:r.brands||[]}))
    ]};
  }catch(err){
    if(token!==INLINE_MED_TOKEN) return;
    console.error('Medication search failed:',err);
    INLINE_MED={query:q,rows:[],loading:false,error:'unavailable'};
  }
  refreshInlineSearch();
}

function inlineSearchData(){
  const q=String(UI.q||'').trim();
  const active=q.length>=2;
  const supp=active && SUPP_CATALOG.source==='supabase' ? rankedMatches(allSupplementEntries(),q) : [];
  let med=[], medLoading=false;
  if(active){
    if(!INLINE_MED.error && INLINE_MED.query.toLowerCase()===q.toLowerCase()) med=INLINE_MED.rows.map(r=>Object.assign({kind:'db'},r));
    // If the catalog cannot be reached, fall back to the reviewed list built into the page.
    else if(INLINE_MED.error || !SB) med=rankedMatches(allMedicationEntries(),q).map(m=>Object.assign({kind:'local'},m));
    else medLoading=true;
  }
  return {q,active,supp,med,medLoading};
}

function inlineZeroStateHtml(d){
  const loaded=SUPP_CATALOG.source==='supabase';
  const failed=!loaded && !SUPP_CATALOG.loading && (SUPP_CATALOG.error || (!SB && BACKEND_ERROR));
  const cats=CATEGORIES.filter(c=>c.id!=='common' && c.id!=='suppother' && (c.items||[]).some(i=>!i.other));
  const common=loaded ? [...allSupplementEntries()].sort((a,b)=>(b.datasetProductIds||[]).length-(a.datasetProductIds||[]).length).slice(0,10) : [];
  const note=d.q.length===1?`<div class="search-transition-note">Keep typing to search, or pick from below.</div>`:'';
  const status=loaded?'':(failed
    ? `<div class="catalog-empty" style="margin-bottom:14px;">The supplement list could not load. Check your connection. <button type="button" class="link-btn" data-inline-retry>Try again</button></div>`
    : `<div class="catalog-empty" style="margin-bottom:14px;">Loading the supplement list…</div>`);
  return `${note}${status}<div class="quick-cols">
    ${common.length?`<div><div class="quick-col-title">Common supplements</div><div class="quick-chips">${common.map(x=>`<button type="button" class="chip small" data-inline-supp="${escapeHtml(x.id)}" data-category-id="${escapeHtml(x.categoryId)}">${escapeHtml(x.label)}</button>`).join('')}</div></div>`:''}
    <div><div class="quick-col-title">Browse by type</div><div class="quick-chips">
      ${cats.map(c=>`<button type="button" class="category-chip" data-inline-browse="${escapeHtml(c.id)}" aria-haspopup="true">${escapeHtml(c.label)}</button>`).join('')}
      <button type="button" class="category-chip" data-inline-browse-med title="Prescription or over-the-counter medicines">Medications</button>
    </div></div>
  </div>
  <div class="browse-fly" id="browse-fly" hidden></div>`;
}

function inlineResultsHtml(){
  const d=inlineSearchData();
  UI.lastData=d;
  if(!d.active) return inlineZeroStateHtml(d);
  const q=d.q, f=UI.filter, terms=q.toLowerCase().split(/\s+/).filter(Boolean);
  const inStack=x=>(S.stack||[]).some(p=>p.itemId===x.id && p.productType!=='medication');
  const brandHit=b=>terms.some(t=>String(b).toLowerCase().includes(t))?1:0;
  const brandsMeta=x=>{
    const bs=[...(x.brands||[])].sort((a,b)=>brandHit(b)-brandHit(a)).slice(0,3);
    return bs.length?` · ${bs.map(b=>hlMatch(b,q)).join(' · ')}`:'';
  };
  const suppRow=x=>`<button type="button" class="catalog-row" data-inline-supp="${escapeHtml(x.id)}" data-category-id="${escapeHtml(x.categoryId)}">
      <span class="catalog-row-main"><span class="catalog-row-name">${hlMatch(x.label,q)}</span><span class="catalog-row-meta">${escapeHtml(x.categoryLabel||'Supplement')}${brandsMeta(x)}</span></span>
      <span class="catalog-row-action">${inStack(x)?'In your stack · add another':'+ Add'}</span>
    </button>`;
  const medRow=(m,i)=>{
    const name=m.kind==='db'?m.name:m.label;
    const meta=m.kind==='db'
      ? `${m.status==='otc'?'Over-the-counter':'Prescription'}${m.source==='ndc'&&(m.brands||[]).length?` · ${m.brands.slice(0,2).map(b=>hlMatch(b,q)).join(' · ')}`:''}`
      : `${escapeHtml(m.groupLabel||'Medication')}${(m.brandNames||[]).length?` · ${m.brandNames.slice(0,2).map(b=>hlMatch(b,q)).join(' · ')}`:''}`;
    return `<button type="button" class="catalog-row" data-inline-med="${i}">
      <span class="catalog-row-main"><span class="catalog-row-name">${hlMatch(name,q)}</span><span class="catalog-row-meta">${meta}</span></span>
      <span class="catalog-row-action">+ Add</span>
    </button>`;
  };
  const nS=d.supp.length, nM=d.med.length;
  const tabs=[['all','All',d.medLoading?'…':nS+nM],['supp','Supplements',nS],['med','Medications',d.medLoading?'…':nM]];
  let out=`<div class="search-filter-row" aria-label="Filter results">${tabs.map(([id,label,n])=>`<button type="button" class="category-chip ${f===id?'selected':''}" data-inline-filter="${id}" aria-pressed="${f===id}">${label}<span>${n}</span></button>`).join('')}</div><div class="catalog-results">`;
  if(f!=='med'){
    out+=`<div class="catalog-group-label">Supplements</div>`;
    if(SUPP_CATALOG.source!=='supabase') out+=`<div class="catalog-empty">${SUPP_CATALOG.loading||(!SUPP_CATALOG.error&&!BACKEND_ERROR)?'Loading the supplement list…':'The supplement list could not load. You can still add the item yourself below.'}</div>`;
    else if(!nS) out+=`<div class="catalog-empty">No supplement matches “${escapeHtml(q)}”.</div>`;
    else{
      out+=d.supp.slice(0,UI.limit.supp).map(suppRow).join('');
      if(nS>UI.limit.supp) out+=`<button type="button" class="btn-text btn-sm search-more" data-inline-more="supp">Show ${Math.min(10,nS-UI.limit.supp)} more supplements</button>`;
    }
  }
  if(f!=='supp'){
    out+=`<div class="catalog-group-label">Medications</div>`;
    if(d.medLoading) out+=`<div class="catalog-empty">Searching medications…</div>`;
    else if(!nM) out+=`<div class="catalog-empty">No medication matches “${escapeHtml(q)}”.</div>`;
    else{
      out+=d.med.slice(0,UI.limit.med).map(medRow).join('');
      if(nM>UI.limit.med) out+=`<button type="button" class="btn-text btn-sm search-more" data-inline-more="med">Show ${Math.min(10,nM-UI.limit.med)} more medications</button>`;
    }
  }
  out+=`<div class="catalog-group-label">Not in the list?</div>
    ${f!=='med'?`<button type="button" class="catalog-row fallback" data-inline-other="supplement"><span class="catalog-row-main"><span class="catalog-row-name">Add “${escapeHtml(q)}” as a supplement</span><span class="catalog-row-meta">Enter the details yourself</span></span><span class="catalog-row-action">+ Add</span></button>`:''}
    ${f!=='supp'?`<button type="button" class="catalog-row fallback" data-inline-other="medication"><span class="catalog-row-main"><span class="catalog-row-name">Add “${escapeHtml(q)}” as a medication</span><span class="catalog-row-meta">Enter the details yourself</span></span><span class="catalog-row-action">+ Add</span></button>`:''}
  </div>
  <div class="search-kbd-hint"><kbd>↑</kbd><kbd>↓</kbd> to move · <kbd>Enter</kbd> to add · <kbd>Esc</kbd> to clear</div>`;
  return out;
}

function renderInlineSearch(){
  return `<div class="flow-section stack-search-section">
      <div class="section-head">${ICONS.search}<h2>Find what you take</h2></div>
      <div class="stack-search">
        <div class="search-wrap big">${ICONS.search}<input type="text" class="text-field" id="stack-search" placeholder="Search a supplement, medication or brand" value="${escapeHtml(UI.q)}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Search supplements and medications"><button type="button" class="search-clear" data-inline-clear aria-label="Clear search" ${UI.q?'':'hidden'}>×</button></div>
        <div id="stack-search-results">${inlineResultsHtml()}</div>
      </div>
    </div>`;
}

// Redraws only the results, so the search box keeps focus while typing.
function refreshInlineSearch(){
  const box=document.getElementById('stack-search-results');
  if(!box) return;
  box.innerHTML=inlineResultsHtml();
  const clear=document.querySelector('[data-inline-clear]');
  if(clear) clear.hidden=!UI.q;
  bindInlineResultEvents();
}

/* ---- open the small details window straight from a search result ---- */
function openRefineForSupplement(entry,q){
  modal=newModalState('add');
  Object.assign(modal,{fromInline:true,entryPhase:'refine',productType:'supplement',categoryId:entry.categoryId,itemId:entry.id,itemLabel:entry.label,supplementTypes:[entry.categoryId],isOther:false,phase:'refine'});
  const ql=String(q||'').toLowerCase();
  const matchedBrand=(entry.brands||[]).find(br=>ql && ql.includes(String(br).toLowerCase()));
  if(matchedBrand) modal.brand=matchedBrand;
  if((entry.datasetProductIds||[]).length){
    const idsByBrand=entry.datasetProductIdsByBrand||{};
    const brandIds=modal.brand&&idsByBrand[modal.brand]?idsByBrand[modal.brand]:null;
    modal.normalization={
      source:entry.catalogSource||'product_ingredient_mapping',
      productConcept:entry.label,
      canonicalProductIds:brandIds&&brandIds.length?brandIds:[...entry.datasetProductIds],
      matchedBrand:modal.brand||null
    };
  }
  render();
}
function openRefineForDbMedication(row){
  modal=newModalState('add');
  Object.assign(modal,{fromInline:true,entryPhase:'refine',productType:'medication',categoryId:'common',itemId:row.key,medicationGroupId:'other',medicationGroups:['other'],
    itemLabel:row.name,genericName:row.name,medicationStatus:row.status||'unsure',isOther:false,
    catalogSelection:{source:row.source,catalogKey:row.key,canonicalProductIds:row.productIds,brandOptions:row.brands,productNdc:null},phase:'refine'});
  render();
}
function openRefineForLocalMedication(m){
  const g=m.groupId||'other';
  modal=newModalState('add');
  Object.assign(modal,{fromInline:true,entryPhase:'refine',productType:'medication',categoryId:'common',itemId:g,medicationGroupId:g,medicationGroups:[g],
    ingredientId:m.ingredientId||null,candidateId:m.candidateId||null,itemLabel:m.label,genericName:m.genericName||m.label,isOther:false,phase:'refine'});
  render();
}
function openManualAdd(type,q){
  modal=newModalState('add');
  Object.assign(modal,{fromInline:true,entryPhase:'other-detail',productType:type,isOther:true,otherQuery:q||'',itemId:'other',phase:'other-detail'});
  if(type==='medication'){ modal.categoryId='common'; modal.medicationGroupId='other'; modal.medicationGroups=['other']; }
  else{ modal.categoryId='suppother'; modal.browseCategoryId='suppother'; modal.supplementTypes=['suppother']; }
  render();
}

function bindInlineSearchEvents(){
  const input=document.getElementById('stack-search');
  if(!input) return;
  input.addEventListener('input',e=>{
    UI.q=e.target.value; UI.limit={supp:5,med:5};
    ++INLINE_MED_TOKEN; clearTimeout(INLINE_MED_TIMER);
    const q=UI.q.trim();
    INLINE_MED={query:'',rows:[],loading:q.length>=2,error:''};
    if(q.length>=2){
      if(!SUPP_CATALOG.loaded && !SUPP_CATALOG.loading && SB) loadSupplementCatalogFromDb();
      INLINE_MED_TIMER=setTimeout(()=>searchMedsInline(q),250);
    }
    refreshInlineSearch();
  });
  input.addEventListener('keydown',e=>{
    const rows=[...document.querySelectorAll('#stack-search-results .catalog-row')];
    if(e.key==='ArrowDown' && rows.length){ e.preventDefault(); rows[0].focus(); }
    else if(e.key==='Enter' && rows.length && UI.q.trim().length>=2 && !e.isComposing){ e.preventDefault(); rows[0].click(); }
    else if(e.key==='Escape' && UI.q){ e.preventDefault(); resetInlineSearch(); input.value=''; refreshInlineSearch(); }
  });
  const clear=document.querySelector('[data-inline-clear]');
  if(clear) clear.addEventListener('click',()=>{ resetInlineSearch(); input.value=''; refreshInlineSearch(); input.focus(); });
  bindInlineResultEvents();
}

function bindInlineResultEvents(){
  const box=document.getElementById('stack-search-results');
  if(!box) return;
  const d=UI.lastData||inlineSearchData();
  box.querySelectorAll('[data-inline-supp]').forEach(b=>b.addEventListener('click',()=>{
    const entry=allSupplementEntries().find(x=>x.id===b.getAttribute('data-inline-supp') && x.categoryId===b.getAttribute('data-category-id'));
    if(!entry) return;
    S.stackEmptyNudge=false;
    openRefineForSupplement(entry,UI.q);
  }));
  box.querySelectorAll('[data-inline-med]').forEach(b=>b.addEventListener('click',()=>{
    const m=d.med[Number(b.getAttribute('data-inline-med'))];
    if(!m) return;
    S.stackEmptyNudge=false;
    if(m.kind==='db') openRefineForDbMedication(m); else openRefineForLocalMedication(m);
  }));
  box.querySelectorAll('[data-inline-other]').forEach(b=>b.addEventListener('click',()=>{
    S.stackEmptyNudge=false;
    openManualAdd(b.getAttribute('data-inline-other'),UI.q.trim());
  }));
  box.querySelectorAll('[data-inline-filter]').forEach(b=>b.addEventListener('click',()=>{ UI.filter=b.getAttribute('data-inline-filter'); refreshInlineSearch(); }));
  box.querySelectorAll('[data-inline-more]').forEach(b=>b.addEventListener('click',()=>{
    const k=b.getAttribute('data-inline-more'); const from=UI.limit[k];
    UI.limit[k]=from+10; refreshInlineSearch();
    const rows=document.querySelectorAll(`#stack-search-results [data-inline-${k}]`); if(rows[from]) rows[from].focus();
  }));
  box.querySelectorAll('[data-inline-browse]').forEach(b=>b.addEventListener('click',()=>{
    S.stackEmptyNudge=false;
    modal=newModalState('add');
    Object.assign(modal,{fromInline:true,entryPhase:'item',productType:'supplement',phase:'item',browseCategoryId:b.getAttribute('data-inline-browse')});
    render(); loadSupplementCatalogFromDb();
  }));
  const browseMed=box.querySelector('[data-inline-browse-med]');
  if(browseMed) browseMed.addEventListener('click',()=>{
    S.stackEmptyNudge=false;
    modal=newModalState('add');
    Object.assign(modal,{fromInline:true,entryPhase:'item',productType:'medication',categoryId:'common',phase:'item'});
    render();
  });
  const retry=box.querySelector('[data-inline-retry]');
  if(retry) retry.addEventListener('click',()=>{
    SUPP_CATALOG.loaded=false; SUPP_CATALOG.error='';
    if(SB) loadSupplementCatalogFromDb();
    else retryRespondentBackendSync().then(()=>loadSupplementCatalogFromDb());
    refreshInlineSearch();
  });
  bindBrowseFlyout(box);
  const rows=[...box.querySelectorAll('.catalog-row')];
  rows.forEach((row,i)=>row.addEventListener('keydown',e=>{
    if(e.key==='ArrowDown'){ e.preventDefault(); (rows[i+1]||row).focus(); }
    else if(e.key==='ArrowUp'){ e.preventDefault(); if(i===0){ const x=document.getElementById('stack-search'); if(x) x.focus(); } else rows[i-1].focus(); }
  }));
}

/* ---- hover preview: resting the pointer on a type shows what is inside, no click needed ---- */
function bindBrowseFlyout(box){
  const fly=box.querySelector('#browse-fly');
  const chips=[...box.querySelectorAll('[data-inline-browse]')];
  if(!fly || !chips.length) return;
  if(!window.matchMedia || !window.matchMedia('(hover:hover)').matches) return;   // touch screens keep the plain tap
  let showT=null, hideT=null;
  const hide=()=>{ fly.hidden=true; fly.innerHTML=''; chips.forEach(c=>c.classList.remove('fly-open')); };
  const show=chip=>{
    const cat=CATEGORIES.find(c=>c.id===chip.getAttribute('data-inline-browse'));
    if(!cat) return;
    const items=(cat.items||[]).filter(i=>!i.other).slice()
      .sort((a,b)=>((b.datasetProductIds||[]).length-(a.datasetProductIds||[]).length)||String(a.label).localeCompare(String(b.label))).slice(0,6);
    const total=(cat.items||[]).filter(i=>!i.other).length;
    fly.innerHTML=`<div class="fly-title">${escapeHtml(cat.label)}</div>
      ${cat.help?`<p class="fly-help">${escapeHtml(cat.help)}</p>`:''}
      <div class="fly-list">${items.map(x=>`<button type="button" class="fly-item" data-fly-supp="${escapeHtml(x.id)}"><span>${escapeHtml(x.label)}</span><span class="fly-add">+ Add</span></button>`).join('')}</div>
      <button type="button" class="fly-all" data-fly-all>All ${total} in ${escapeHtml(cat.label)} →</button>`;
    chips.forEach(c=>c.classList.toggle('fly-open',c===chip));
    fly.hidden=false;
    const br=box.getBoundingClientRect(), cr=chip.getBoundingClientRect();
    fly.style.left=Math.max(0,Math.min(cr.left-br.left, box.clientWidth-fly.offsetWidth))+'px';
    fly.style.top=(cr.bottom-br.top+8)+'px';
    fly.querySelectorAll('[data-fly-supp]').forEach(b=>b.addEventListener('click',()=>{
      const entry=allSupplementEntries().find(x=>x.id===b.getAttribute('data-fly-supp') && x.categoryId===cat.id);
      if(!entry) return;
      S.stackEmptyNudge=false;
      openRefineForSupplement(entry,'');
    }));
    const all=fly.querySelector('[data-fly-all]');
    if(all) all.addEventListener('click',()=>chip.click());
  };
  chips.forEach(chip=>{
    chip.addEventListener('mouseenter',()=>{ clearTimeout(hideT); clearTimeout(showT); showT=setTimeout(()=>show(chip),80); });
    chip.addEventListener('mouseleave',()=>{ clearTimeout(showT); hideT=setTimeout(hide,220); });
    chip.addEventListener('focus',()=>{ clearTimeout(hideT); show(chip); });
  });
  fly.addEventListener('mouseenter',()=>clearTimeout(hideT));
  fly.addEventListener('mouseleave',()=>{ hideT=setTimeout(hide,220); });
  fly.addEventListener('keydown',e=>{ if(e.key==='Escape') hide(); });
}

/* ---- right rail ---- */
function renderSide(stepId){
  const items=S.stack||[], r=S.routine||{}, p=S.prefs||{};
  if(!UI.sideOpen){
    return `<button type="button" class="side-expand" data-side-toggle aria-label="Show your stack panel" title="Show your stack">←</button>
      <div class="side-expand-count" title="Items in your stack">${items.length}</div>`;
  }
  const done=items.filter(x=>!productNeedsReview(x)).length;
  const list=items.map(x=>{
    const needs=productNeedsReview(x);
    const meta=needs?'Add details':[usualTimesLabel(x),frequencyDisplayLabel(x.frequency)].filter(Boolean).join(' · ');
    return `<li><button type="button" class="side-item ${needs?'needs':''}" data-side-edit="${escapeHtml(x.id)}">
        <span class="side-item-dot" aria-hidden="true">${needs?'!':ICONS.check}</span>
        <span class="side-item-copy"><b>${escapeHtml(x.itemLabel||'Item')}${x.brand?` <span style="font-weight:500;color:var(--ink-faint);">· ${escapeHtml(x.brand)}</span>`:''}</b><small>${escapeHtml(meta)}</small></span>
      </button></li>`;
  }).join('');
  const dayText=(r.wake&&r.bed)?`${escapeHtml(formatClockFriendly(r.wake))} to ${escapeHtml(formatClockFriendly(r.bed))}`:'Not set yet';
  const note=String(p.otherSuggestions||'');
  return `
    <div class="side-top"><h2>Your stack <span class="section-count">${items.length}</span></h2><button type="button" class="side-collapse" data-side-toggle aria-label="Hide this panel" title="Hide this panel">→</button></div>
    ${items.length
      ? `<div class="side-progress">${done} of ${items.length} complete · select an item to edit it</div><ul class="side-list">${list}</ul>`
      : `<p class="side-empty">${S.stackNoneFlag?'You told us you are not taking anything right now.':'Nothing added yet. Search for your first item and it will appear here.'}</p>`}
    <dl class="side-facts">
      <div><dt>Your day</dt><dd>${dayText}</dd></div>
      <div><dt>Grouping</dt><dd>${escapeHtml(groupingSummary(p)||'Not chosen yet')}</dd></div>
    </dl>
    <div class="side-actions">
      <button type="button" class="side-action" data-side-note aria-expanded="${!!UI.noteOpen}">${note?'✎ Edit your note to the study team':'✎ Add a note for the study team'}</button>
      ${UI.noteOpen?`<textarea class="text-field" id="side-note" rows="4" maxlength="500" placeholder="Anything about how you take your stack that the form did not ask. Please don't include personal health details.">${escapeHtml(note)}</textarea>`:''}
      <button type="button" class="side-action" data-side-code>↗ View a schedule with a code</button>
    </div>
    <p class="side-note">This tool does not replace advice from a licensed clinician.</p>`;
}
function bindSideEvents(){
  document.querySelectorAll('[data-side-toggle]').forEach(b=>b.addEventListener('click',()=>{ UI.sideOpen=!UI.sideOpen; render(); }));
  document.querySelectorAll('[data-side-edit]').forEach(b=>b.addEventListener('click',()=>openEditModal(b.getAttribute('data-side-edit'))));
  const noteBtn=document.querySelector('[data-side-note]');
  if(noteBtn) noteBtn.addEventListener('click',()=>{
    UI.noteOpen=!UI.noteOpen; render();
    if(UI.noteOpen) setTimeout(()=>{ const x=document.getElementById('side-note'); if(x) x.focus(); },0);
  });
  const note=document.getElementById('side-note');
  if(note) note.addEventListener('input',e=>{ S.prefs.otherSuggestions=e.target.value.slice(0,500); saveDraft(); scheduleSave(); });
  const code=document.querySelector('[data-side-code]');
  if(code) code.addEventListener('click',()=>{ window.open(scheduleViewUrl(''),'_blank','noopener'); });
}

/* ---- optional questions after submitting (one question per screen) ---- */
const ABOUT_QUESTIONS = [
  { id:'stage', type:'single', other:'stageOther',
    title:'Where are you with supplements right now?', hint:'Pick one.',
    options:[
      { id:'cut_down', label:'I take a lot and want to simplify or cut down' },
      { id:'time_better', label:'I take a few and want to time them better' },
      { id:'starting', label:"I'm just starting to build a stack" },
      { id:'unsure_working', label:"I'm not sure they are doing anything" },
      { id:'for_someone', label:'I manage a stack for someone else' },
      { id:'other', label:'Other' },
    ] },
  { id:'sources', type:'multi', other:'sourcesOther',
    lead:'People hear about supplements in many places.',
    title:'Where do you usually get advice on what to take?', hint:'Select all that apply.',
    options:[
      { id:'doctor', label:'Doctor or pharmacist' },
      { id:'nutrition', label:'Nutritionist, dietitian or health coach' },
      { id:'forums', label:'Reddit or forums' },
      { id:'podcasts', label:'Podcasts or YouTube' },
      { id:'social', label:'Social media' },
      { id:'ai', label:'ChatGPT or other AI tools' },
      { id:'friends', label:'Friends or family' },
      { id:'labels', label:'Product labels or brand websites' },
      { id:'research', label:'Research sites or papers' },
      { id:'other', label:'Other' },
    ] },
  { id:'wants', type:'multi', other:'wantsOther',
    title:'What would you most like help with?', hint:'Select all that apply.',
    options:[
      { id:'when', label:'When to take each item' },
      { id:'together_apart', label:'What to take together or apart' },
      { id:'fewer_times', label:'Taking things fewer times a day' },
      { id:'med_check', label:'Fitting supplements around a medication' },
      { id:'what_to_drop', label:'Deciding what to drop' },
      { id:'remembering', label:'Remembering to take them' },
      { id:'other', label:'Other' },
    ] },
];
function aboutAnswerText(qid,about){
  const Q=ABOUT_QUESTIONS.find(x=>x.id===qid), a=about||{};
  if(!Q) return '';
  const ids=Q.type==='single'?[a[qid]].filter(Boolean):(Array.isArray(a[qid])?a[qid]:[]);
  return ids.map(id=>{
    const o=Q.options.find(x=>x.id===id);
    const label=o?o.label:id;
    return id==='other'&&a[Q.other]?`${label}: ${a[Q.other]}`:label;
  }).join('; ');
}
function aboutHasAnswers(a){ return !!(a && (a.stage || (a.sources||[]).length || (a.wants||[]).length)); }

function renderAboutModal(){
  const i=aboutModal.i, Q=ABOUT_QUESTIONS[i], a=S.about, last=i===ABOUT_QUESTIONS.length-1;
  const val=a[Q.id];
  const isOn=id=>Q.type==='single'?val===id:(Array.isArray(val)&&val.includes(id));
  const opts=Q.options.map((o,k)=>Q.type==='single'
    ? `<button type="button" class="chip block ${isOn(o.id)?'selected':''}" data-about-opt="${o.id}" data-key="${'abcdefgh'[k]}" aria-pressed="${isOn(o.id)}"><span class="chip-lead"><span class="key-badge">${'ABCDEFGH'[k]}</span>${escapeHtml(o.label)}</span><span class="tick">${isOn(o.id)?ICONS.check:''}</span></button>`
    : `<button type="button" class="chip small ${isOn(o.id)?'selected':''}" data-about-opt="${o.id}" aria-pressed="${isOn(o.id)}">${escapeHtml(o.label)}</button>`).join('');
  const segs=ABOUT_QUESTIONS.map((_,k)=>`<span class="modal-progress-seg ${k<i?'done':k===i?'current':''}"></span>`).join('');
  const animate=!aboutModal._animated; aboutModal._animated=true;
  return `<div class="modal-overlay ${animate?'enter':''}"><div class="modal-panel about-panel">
    <div class="modal-head">${i>0?`<button type="button" class="modal-backarrow" data-about-back aria-label="Back">←</button>`:`<span class="modal-backarrow-spacer"></span>`}<div class="modal-progress" role="img" aria-label="Question ${i+1} of ${ABOUT_QUESTIONS.length}">${segs}</div><button class="modal-close" data-about-close aria-label="Close">${ICONS.x}</button></div>
    <div class="modal-body">
      ${Q.lead?`<p class="about-lead">${escapeHtml(Q.lead)}</p>`:''}
      <div class="modal-title">${escapeHtml(Q.title)}</div>
      <div class="about-hint">${escapeHtml(Q.hint)}</div>
      <div class="chip-grid ${Q.type==='single'?'stack':''}">${opts}</div>
      ${isOn('other')?`<input type="text" class="text-field" id="about-other" maxlength="120" placeholder="Tell us in a few words" value="${escapeHtml(a[Q.other]||'')}" style="margin-top:10px;">`:''}
    </div>
    <div class="modal-foot"><button type="button" class="btn btn-ghost" data-about-skip>Skip</button><button type="button" class="btn btn-primary" data-about-next>${last?'Done':'Next'}</button></div>
  </div></div>`;
}
function bindAboutEvents(){
  const open=document.querySelector('[data-about-open]');
  if(open) open.addEventListener('click',()=>{ aboutModal={i:0}; render(); });
  if(!aboutModal) return;
  const Q=ABOUT_QUESTIONS[aboutModal.i], a=S.about;
  const finish=()=>{
    if(aboutHasAnswers(a)){ a.done=true; a.answeredAt=new Date().toISOString(); }
    aboutModal=null; render(); saveNow();
  };
  const go=d=>{
    const n=aboutModal.i+d;
    if(n>=ABOUT_QUESTIONS.length){ finish(); return; }
    aboutModal.i=Math.max(0,n); render();
  };
  const close=document.querySelector('[data-about-close]');
  if(close) close.addEventListener('click',()=>{ aboutModal=null; render(); });
  const back=document.querySelector('[data-about-back]');
  if(back) back.addEventListener('click',()=>go(-1));
  document.querySelectorAll('[data-about-opt]').forEach(b=>b.addEventListener('click',()=>{
    const id=b.getAttribute('data-about-opt');
    if(Q.type==='single') a[Q.id]=a[Q.id]===id?null:id;
    else{ const cur=Array.isArray(a[Q.id])?a[Q.id]:[]; a[Q.id]=cur.includes(id)?cur.filter(x=>x!==id):[...cur,id]; }
    const otherOn=Q.type==='single'?a[Q.id]==='other':a[Q.id].includes('other');
    if(!otherOn) a[Q.other]='';
    render();
    if(id==='other'&&otherOn) setTimeout(()=>{ const x=document.getElementById('about-other'); if(x) x.focus(); },0);
  }));
  const other=document.getElementById('about-other');
  if(other){
    other.addEventListener('input',e=>{ a[Q.other]=e.target.value.slice(0,120); });
    other.addEventListener('keydown',e=>{ if(e.key==='Enter'){ e.preventDefault(); go(1); } });
  }
  const skip=document.querySelector('[data-about-skip]');
  if(skip) skip.addEventListener('click',()=>go(1));
  const next=document.querySelector('[data-about-next]');
  if(next) next.addEventListener('click',()=>go(1));
}

/* ---- keyboard: letter keys pick a single-choice option, Esc closes the window ---- */
document.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey) return;
  const t=e.target, tag=t&&t.tagName;
  if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT'||(t&&t.isContentEditable)) return;
  if(e.key==='Escape'){
    if(aboutModal){ aboutModal=null; render(); }
    else if(modal){ closeModal(); }
    return;
  }
  if(!/^[a-z]$/i.test(e.key)) return;
  const scope=document.querySelector('.modal-panel');
  if(!scope) return;
  const el=scope.querySelector(`[data-key="${e.key.toLowerCase()}"]`);
  if(el){ e.preventDefault(); el.click(); }
});

/* ---- v20.2 site menu: clear names, one line of explanation each, and every entry is a real page ---- */
const IS_ABOUT_VIEW = (function(){
  try{ return new URLSearchParams(location.search).get('view')==='about'; }catch(e){ return false; }
})();
function viewUrl(view,hash,extra){
  const u=new URL(location.href);
  u.search=''; u.hash=hash||'';
  if(view) u.searchParams.set('view',view);
  Object.entries(extra||{}).forEach(([k,v])=>u.searchParams.set(k,v));
  return u.toString();
}
const NAV_MENUS = [
  { label:'My schedule', title:'Your schedule', items:[
    { view:'', name:'Build my schedule', desc:'Add your stack, daily routine and preferences' },
    { view:'schedule', name:'View a schedule', desc:'Open a finished schedule with your code' },
    { view:'schedule', extra:{demo:'1'}, name:'See an example', desc:'What a finished schedule looks like, with sample data' },
  ]},
  { label:'About', title:'About StackOptimize', items:[
    { view:'about', name:'About the study', desc:'What it is and who runs it' },
    { view:'about', hash:'privacy', name:'Privacy', desc:'What is saved and what we never ask for' },
  ]},
];
function currentView(){ return IS_ABOUT_VIEW?'about':IS_SCHEDULE_VIEW?(IS_DEMO_VIEW?'schedule-demo':'schedule'):''; }
// Menus open when the pointer rests on them (CSS :hover / :focus-within), no click needed.
function topNavHtml(){
  const here=currentView();
  return `<nav class="top-nav" aria-label="Site">${NAV_MENUS.map(m=>`<div class="nav-item">
      <button type="button" class="nav-trigger" aria-haspopup="true">${escapeHtml(m.label)} <span class="nav-caret" aria-hidden="true">▾</span></button>
      <div class="nav-panel"><div class="nav-panel-title">${escapeHtml(m.title)}</div>
        ${m.items.map(it=>{ const cur=(it.view+(it.extra&&it.extra.demo?'-demo':''))===here && !it.hash; return `<a class="nav-link ${cur?'current':''}" href="${escapeHtml(viewUrl(it.view,it.hash,it.extra))}" ${cur?'aria-current="page"':''}><span>${escapeHtml(it.name)}${cur?'<em>You are here</em>':''}</span><small>${escapeHtml(it.desc)}</small></a>`; }).join('')}
      </div>
    </div>`).join('')}</nav>`;
}
// The same three destinations as plain links on the schedule and about pages.
function pageNavHtml(){
  const here=currentView();
  const links=[['','Build my schedule'],['schedule','View a schedule'],['schedule-demo','See an example'],['about','About the study']];
  return `<nav class="page-nav" aria-label="Site">${links.map(([v,label])=>`<a href="${escapeHtml(v==='schedule-demo'?viewUrl('schedule','',{demo:'1'}):viewUrl(v))}" class="${v===here?'current':''}" ${v===here?'aria-current="page"':''}>${label}</a>`).join('')}</nav>`;
}
function renderAbout(){
  return `<div class="lookup-shell about-page">
    <div class="welcome-brand"><span class="brand-mark">${ICONS.pill}</span> StackOptimize</div>
    ${pageNavHtml()}
    <h1 class="screen-title">About the study</h1>
    <p class="screen-sub">StackOptimize is an academic research prototype for the University of Michigan project <i>Interaction-aware personalized scheduling for your pill stack</i>.</p>
    <div class="result-card"><div class="result-card-title">What it does</div><div class="result-card-copy">You tell us what you take every day and how your day usually runs. We build a schedule that keeps items that work better together at the same time, keeps apart the ones that interfere, and fits your meals and sleep. You get a personal code to view it.</div></div>
    <div class="result-card"><div class="result-card-title">How your schedule is built</div><div class="result-card-copy">
      <b>1. Match.</b> Each product you add is matched to its ingredients from the label.<br>
      <b>2. Check.</b> Every pair of ingredients is checked against our interaction rules. Each rule says whether two ingredients work better together (for example, vitamin C helps the body absorb iron) or should be kept apart (for example, calcium lowers iron absorption), and how strong the effect is. The rules come from published research and were reviewed one by one by the study team.<br>
      <b>3. Schedule.</b> An optimization model places each item at the moments you already have in your day, such as waking, meals and bedtime. It balances three things: absorption, interaction risk and how many times a day you take something. Must-follow rules, such as keeping some supplements away from a prescription medicine, are never broken to save a step.<br>
      <b>4. Your choice.</b> When your stack has a real trade-off, we show you the options and you decide. You can also move items yourself and see the effect right away.</div></div>
    <div class="result-card"><div class="result-card-title">Study team</div><div class="result-card-copy">Kate Astashkina, Ph.D., Assistant Professor of Technology &amp; Operations, Ross School of Business.<br>Amanda (Xiaohan) Zhang, Graduate Researcher in Industrial &amp; Operations Engineering and Applied Statistics.</div></div>
    <div class="result-card" id="privacy"><div class="result-card-title">Privacy</div><div class="result-card-copy">Your progress is saved in this browser and may sync to the research database. We do not ask for your name or email. You may stop at any time; information already saved may be retained for research.</div></div>
    <div class="inline-note" style="margin-top:14px;">${ICONS.info}<span>This tool does not replace advice from a licensed clinician.</span></div>
    <div style="margin-top:18px;"><a class="btn btn-primary" href="${escapeHtml(viewUrl(''))}" style="text-decoration:none;">Build my schedule</a></div>
  </div>`;
}


/* =========================================================================
   v21 RESULT JOURNEY — the schedule page in four steps
   1 Stack check      what interacts in the stack, and whether every rule can be kept
   2 Suggested plan   the optimizer's schedule (renderSchedulePlan, unchanged)
   3 Your choice      only when no schedule keeps every rule: options to choose from
   4 Try changes      move items between intake times and see the effect at once
   Everything here reads optional fields of the schedule JSON; a schedule
   without them shows step 2 and the feedback card only, as before.
     sessions[].id                        stable id for an intake time
     sessions[].items[].key / items[].key one key per product (product_id works)
     pairs[]      {a, b, sign:'+'|'-', weight?, hard?, min_gap_h?, text?, evidence_ids?}
     items[].allowed_sessions / allowed_reason  hard limits on where an item may go
     tradeoffs[]  {id, title, summary?, keeps?[], gives_up?[], retention_pct?, assignment{key:sessionId}}
     diagnosis    {clusterable?, groups_needed?, note?}  overrides what the page computes
   What the person chooses or moves is saved with save_schedule_choice_by_code.
   ========================================================================= */
const IS_DEMO_VIEW = (function(){ try{ const q=new URLSearchParams(location.search); return q.get('view')==='schedule' && q.get('demo')==='1'; }catch(e){ return false; } })();
const JOURNEY_WORDING_VERSION='j6';
let JOURNEY=null;

/* Score of an arrangement: a three-term net utility in the structure of the scheduling model (P1),
     net = gain − loss − friction_cost × (intake times − 1)
     gain     = desirable mechanisms b(+) + effect coordination phi(+) + context compatibility gamma
     loss     = undesirable mechanisms b(-) + negative effect rules (Theta), when the pair is
                together or closer than its gap ΔT (default 4 h)
     friction = number of intake times used (y_k summed over the four slots T1..T4)
   Firm rules (hard:true, e.g. severe prescription interactions) are constraints, not penalties:
   the option search never breaks them and a move that does is flagged, but they add no loss.
   The baseline score (iota_i f_i per dose) is the same for every arrangement and is left out.
   Default weights: Bayesian mean |log r| by Strength (Minor .289, Moderate .465, Major 1.129);
   gamma = .289. The schedule JSON can override any of them (pairs[].weight, weights{}). */
const J_W={ minor:0.231, moderate:0.392, major:0.916, context:0.289, gap_h:4, friction:0.3 }; // strength defaults = ln(median fold change 1.26 / 1.48 / 2.50)
// Default intake times (any number of slots works; the instant schedule uses the person's own times).
const J_SLOT_DEFAULTS=[
  { id:'T1', label:'On waking (empty stomach)', time:'06:30', context:['fasting'] },
  { id:'T2', label:'Breakfast', time:'07:30', context:['meal'] },
  { id:'T3', label:'Lunch', time:'12:30', context:['meal'] },
  { id:'T4', label:'Dinner', time:'18:30', context:['meal'] },
  { id:'T5', label:'Bedtime', time:'22:30', context:['bedtime'] }];
const J_CTX={ with_meal:['meal','With a meal'], empty_stomach:['fasting','On an empty stomach'], bedtime:['bedtime','At bedtime'] };

const DEMO_SCHEDULE = {
  demo:true,
  summary:'Example only: one prescription medicine taken on waking, a fixed morning coffee and seven common supplements, planned around this person’s day.',
  default_gap_h:4,
  slots:J_SLOT_DEFAULTS,
  fixed_anchors:[ { key:'coffee', name:'Morning coffee', slot:'T2', note:'Every day at breakfast' } ],
  sessions:[
    { id:'T1', time:'06:30', label:'On waking (empty stomach)', items:[
      { key:'levo', name:'Levothyroxine', dose:'75 mcg', fixed:true, context:'empty_stomach', instruction:'With water, at least an hour before coffee or breakfast.' } ]},
    { id:'T4', time:'18:30', label:'Dinner', items:[
      { key:'d3', name:'Vitamin D3', brand:'NOW', dose:'2,000 IU', context:'with_meal' },
      { key:'calcium', name:'Calcium Citrate', brand:'Citracal', dose:'500 mg' },
      { key:'fishoil', name:'Fish Oil', brand:'Nordic Naturals', dose:'1 softgel', context:'with_meal' },
      { key:'zinc', name:'Zinc Picolinate', brand:'Thorne', dose:'15 mg', context:'with_meal' } ]},
    { id:'T5', time:'22:30', label:'Bedtime', items:[
      { key:'iron', name:'Iron Bisglycinate', brand:'Thorne', dose:'25 mg', instruction:'Away from calcium, coffee and your thyroid medicine.' },
      { key:'vitc', name:'Vitamin C', brand:'NOW', dose:'500 mg' },
      { key:'magnesium', name:'Magnesium Glycinate', brand:'Thorne', dose:'200 mg', context:'bedtime' } ]}
  ],
  pairs:[
    { a:'iron', b:'vitc', sign:'+', strength:'major', text:'Vitamin C helps the body absorb iron from supplements.' },
    { a:'d3', b:'calcium', sign:'+', strength:'moderate', text:'Vitamin D helps the gut absorb calcium.' },
    { a:'d3', b:'fishoil', sign:'+', strength:'moderate', text:'Vitamin D dissolves in fat, so it is absorbed better with an oily softgel.' },
    { a:'d3', b:'magnesium', sign:'+', kind:'effect', strength:'moderate', text:'Magnesium is needed to turn vitamin D into its active form.' },
    { a:'calcium', b:'iron', sign:'-', strength:'major', text:'Calcium taken close to iron lowers iron absorption.' },
    { a:'calcium', b:'magnesium', sign:'-', strength:'minor', text:'Large doses of calcium and magnesium compete for absorption.' },
    { a:'zinc', b:'iron', sign:'-', strength:'moderate', text:'Zinc and iron compete for absorption.' },
    { a:'calcium', b:'levo', sign:'-', strength:'major', hard:true, text:'Calcium binds levothyroxine in the gut; keep them at least 4 hours apart.' },
    { a:'iron', b:'levo', sign:'-', strength:'major', hard:true, text:'Iron binds levothyroxine in the gut; keep them at least 4 hours apart.' },
    { a:'coffee', b:'levo', sign:'-', strength:'moderate', min_gap_h:1, text:'Coffee lowers levothyroxine absorption when taken within an hour of it.' },
    { a:'coffee', b:'iron', sign:'-', strength:'moderate', text:'Coffee lowers iron absorption.' }
  ],
  notes:['This is an illustrative example with simplified rules, not health advice.']
};

function jSlotCtx(s){
  if(Array.isArray(s.context)) return s.context;
  const l=String(s.label||'').toLowerCase();
  return /wak|empty|fast/.test(l)?['fasting']:/bed|sleep/.test(l)?['bedtime']:/breakfast|lunch|dinner|meal|food/.test(l)?['meal']:[];
}
function jSessions(plan){
  const out=[], seen=new Set();
  const add=(x,i)=>{ const id=String(x.id||('s'+i)); if(seen.has(id)) return; seen.add(id); out.push({ id, time:x.time||'', label:x.label||('Intake '+(i+1)), context:jSlotCtx(x), raw:x }); };
  (Array.isArray(plan.slots)?plan.slots:[]).forEach(add);
  (Array.isArray(plan.sessions)?plan.sessions:[]).forEach(add);
  const raw=Object.fromEntries((plan.sessions||[]).map((x,i)=>[String(x.id||('s'+i)),x]));
  out.forEach(s=>{ if(raw[s.id]) s.raw=raw[s.id]; else s.raw={items:[]}; });
  return out.sort((a,b)=>(jMinutes(a.time)??9999)-(jMinutes(b.time)??9999));
}
function jKey(it){ return String(it.key||it.product_id||it.productId||it.name||''); }
function jUnits(plan){
  const out=[], seen={};
  (Array.isArray(plan.sessions)?plan.sessions:[]).forEach((s,i)=>(s.items||[]).forEach(it=>{
    const key=jKey(it); if(!key) return;
    seen[key]=(seen[key]||0)+1;
    out.push({ uid:key+'#'+seen[key], key, name:it.name||key, brand:it.brand||'', dose:it.dose||'', sid:String(s.id||('s'+i)),
      fixed:!!it.fixed, ctx:J_CTX[it.context]?it.context:'', kind:'item' });
  }));
  (Array.isArray(plan.fixed_anchors)?plan.fixed_anchors:[]).forEach(a=>{
    const key=String(a.key||a.name||''); if(!key||!a.slot) return;
    out.push({ uid:key+'#anchor', key, name:a.name||key, brand:'', dose:a.note||'', sid:String(a.slot), fixed:true, ctx:'', kind:'anchor' });
  });
  return out;
}
function jAllowed(plan){
  const m={};
  (Array.isArray(plan.items)?plan.items:[]).forEach(it=>{ if(Array.isArray(it.allowed_sessions)&&it.allowed_sessions.length) m[jKey(it)]={ ids:it.allowed_sessions.map(String), why:it.allowed_reason||'' }; });
  return m;
}
function jPairs(plan, units){
  const keys=new Set(units.map(u=>u.key)), W=Object.assign({},J_W,plan.weights||{});
  const gap=Number(plan.default_gap_h)>=0&&plan.default_gap_h!=null?Number(plan.default_gap_h):W.gap_h;
  return (Array.isArray(plan.pairs)?plan.pairs:[])
    .map(p=>{ const st=String(p.strength||p.magnitude||'').toLowerCase();
      const w=Number(p.weight)>0?Number(p.weight):(W[st]||W.moderate);
      const sign=p.sign==='-'||p.sign==='negative'?'-':'+';
      return { a:String(p.a), b:String(p.b), sign, kind:p.kind==='effect'?'effect':'mechanism', weight:w, strength:st,
        hard:!!p.hard, effect:p.effect&&Number(p.effect.r)>0?{ r:Number(p.effect.r), estimated:!!p.effect.estimated, on:String(p.effect.on||'') }:null, nRules:Number(p.n_rules)||1,
        gap:sign==='-'?(Number(p.min_gap_h)>=0&&p.min_gap_h!=null?Number(p.min_gap_h):gap):0, text:p.text||'', ev:p.evidence_ids||[] }; })
    .filter(p=>keys.has(p.a)&&keys.has(p.b)&&p.a!==p.b);
}
function jMinutes(t){ const m=/^(\d{1,2}):(\d{2})/.exec(t||''); return m?Number(m[1])*60+Number(m[2]):null; }
function jName(units,key){ const u=units.find(x=>x.key===key); return u?u.name:key; }

/* A helpful pair is kept when some dose of each shares an intake time. A clashing pair is
   kept apart when no doses share a time and every two of their times are at least the gap apart. */
const J_PS_CACHE=new WeakMap(); // per (units, sessions): doses by key and clock minutes by time id
function jPsIndex(units,sessions){
  let c=J_PS_CACHE.get(units); if(c&&c.sessions===sessions) return c;
  const byKey={}; units.forEach(u=>{ (byKey[u.key]=byKey[u.key]||[]).push(u); });
  c={ sessions, byKey, tOf:Object.fromEntries(sessions.map(s=>[s.id,jMinutes(s.time)])) }; J_PS_CACHE.set(units,c); return c;
}
function jPairStatus(p, assign, units, sessions){
  const ix=jPsIndex(units,sessions), ua=ix.byKey[p.a]||[], ub=ix.byKey[p.b]||[], tOf=ix.tOf;
  let together=false, close=false;
  ua.forEach(x=>ub.forEach(y=>{
    const sx=assign[x.uid], sy=assign[y.uid];
    if(sx===sy) together=true;
    else if(p.gap && tOf[sx]!=null && tOf[sy]!=null){ let d=Math.abs(tOf[sx]-tOf[sy]); d=Math.min(d,1440-d); if(d<p.gap*60) close=true; }
  }));
  if(p.sign==='+') return together;
  return !together && !close;
}
function jEvaluate(J, assign){
  const W=J.W;
  const met=J.pairs.map(p=>jPairStatus(p,assign,J.units,J.sessions));
  let posMet=0,posAll=0,negMet=0,negAll=0,hard=0;
  const g={ mech:0, eff:0, ctx:0 }, l={ mech:0, eff:0 };
  J.pairs.forEach((p,i)=>{
    if(p.sign==='+'){ posAll++; if(met[i]){ posMet++; g[p.kind==='effect'?'eff':'mech']+=p.weight; } }
    else { negAll++; if(met[i]) negMet++; else if(p.hard) hard++; else l[p.kind==='effect'?'eff':'mech']+=p.weight; }
  });
  const slotCtx=Object.fromEntries(J.sessions.map(s=>[s.id,s.context]));
  const ctxItems=J.units.filter(u=>u.ctx), ctxMiss=[];
  ctxItems.forEach(u=>{ if((slotCtx[assign[u.uid]]||[]).includes(J_CTX[u.ctx][0])) g.ctx+=W.context; else ctxMiss.push(u); });
  const placeErr=J.units.filter(u=>J.allowed[u.key] && !J.allowed[u.key].ids.includes(assign[u.uid]));
  const seenDose={}; J.units.forEach(u=>{ if(u.kind==='anchor') return; const k=u.key+'@'+assign[u.uid]; if(seenDose[k]) placeErr.push(u); seenDose[k]=1; }); // two doses of one item at the same time
  const friction=new Set(J.units.filter(u=>u.kind!=='anchor').map(u=>assign[u.uid])).size;
  const gain=g.mech+g.eff+g.ctx, loss=l.mech+l.eff, fcost=W.friction*Math.max(0,friction-1);
  return { met, posMet, posAll, negMet, negAll, gain, loss, g, l, fcost, net:gain-loss-fcost, friction, ctxMet:ctxItems.length-ctxMiss.length, ctxAll:ctxItems.length, ctxMiss, hard:hard+placeErr.length, placeErr };
}

/* Structure of the stack (the paper's clusterability test, Davis 1967): join products
   linked by helpful pairs into bundles; the stack can keep every rule if and only if
   no clashing pair falls inside one bundle. Pairs with rules of both signs count as clashing. */
function jDiagnose(J){
  const keys=[...new Set(J.units.map(u=>u.key))];
  const neg=J.pairs.filter(p=>p.sign==='-');
  const negSet=new Set(neg.map(p=>[p.a,p.b].sort().join('|')));
  const pos=J.pairs.filter(p=>p.sign==='+' && !negSet.has([p.a,p.b].sort().join('|')));
  const parent=Object.fromEntries(keys.map(k=>[k,k]));
  const find=k=>parent[k]===k?k:(parent[k]=find(parent[k]));
  pos.forEach(p=>{ parent[find(p.a)]=find(p.b); });
  const tangled=neg.filter(p=>find(p.a)===find(p.b)).map(p=>({ pair:p, path:jPosPath(pos,p.a,p.b) }));
  const nodes=tangled.length?keys:[...new Set(keys.map(find))];
  const nodeOf=k=>tangled.length?k:find(k);
  const edges=neg.map(p=>[nodeOf(p.a),nodeOf(p.b)]).filter(([x,y])=>x!==y);
  const groups=jChromatic(nodes,edges);
  const d={ clusterable:!tangled.length, tangled, groups, nNeg:neg.length, nPos:J.pairs.filter(p=>p.sign==='+').length,
    nHard:J.pairs.filter(p=>p.hard).length+Object.keys(J.allowed).length, nFixed:J.units.filter(u=>u.fixed).length };
  const o=J.plan.diagnosis||{};
  if(typeof o.clusterable==='boolean') d.clusterable=o.clusterable;
  if(Number(o.groups_needed)>0) d.groups=Number(o.groups_needed);
  d.note=o.note||'';
  return d;
}
function jPosPath(pos,a,b){
  const adj={}; pos.forEach(p=>{ (adj[p.a]=adj[p.a]||[]).push(p.b); (adj[p.b]=adj[p.b]||[]).push(p.a); });
  const prev={[a]:null}, q=[a];
  while(q.length){ const x=q.shift(); if(x===b) break; (adj[x]||[]).forEach(y=>{ if(!(y in prev)){ prev[y]=x; q.push(y); } }); }
  if(!(b in prev)) return [];
  const path=[]; for(let x=b;x!=null;x=prev[x]) path.unshift(x); return path;
}
function jChromatic(nodes,edges){
  if(!edges.length) return 1;
  const adj=Object.fromEntries(nodes.map(n=>[n,new Set()]));
  edges.forEach(([x,y])=>{ adj[x].add(y); adj[y].add(x); });
  const order=[...nodes].sort((x,y)=>adj[y].size-adj[x].size);
  for(let k=2;k<=6;k++){
    const col={};
    const ok=i=>{ if(i===order.length) return true; const n=order[i];
      for(let c=0;c<k;c++){ if([...adj[n]].every(m=>col[m]!==c)){ col[n]=c; if(ok(i+1)) return true; delete col[n]; } } return false; };
    if(ok(0)) return k;
  }
  return 7;
}

/* Options to choose from: the backend may send its own (tradeoffs[]); otherwise, for small
   stacks, the page tries every placement of the movable items in the available intake times
   and keeps the best arrangement under four priorities (fixed items stay where they are). */
function jSearch(J){
  const mov=J.units.filter(u=>!u.fixed), S_=J.sessions.map(s=>s.id), n=mov.length;
  const keys=new Set(mov.map(u=>u.key));
  if(keys.size!==mov.length || !n) return null; // items taken several times a day: leave this to the backend
  const total=Math.pow(S_.length,n);
  if(total>300000) return jLocalSearch(J,mov,S_);   // larger stacks: heuristic
  const best={}, assign=Object.assign({},J.base);
  const better=(a,b,f)=>!b||f(a)<f(b)-1e-9;
  for(let c=0;c<total;c++){
    let x=c, bad=false;
    for(let i=0;i<n;i++){ const sid=S_[x%S_.length]; x=Math.floor(x/S_.length); const u=mov[i];
      if(J.allowed[u.key]&&!J.allowed[u.key].ids.includes(sid)){ bad=true; break; } assign[u.uid]=sid; }
    if(bad) continue;
    const e=jEvaluate(J,assign);
    const moved=mov.filter(u=>assign[u.uid]!==J.base[u.uid]).length;
    const cand={ assign:Object.assign({},assign), e, moved };
    const k=(...v)=>v.reduce((s,x,i)=>s+x*Math.pow(1000,v.length-1-i),0);
    if(better(cand,best.loss,v=>k(v.e.hard,Math.round(v.e.loss*100),-Math.round(v.e.gain*100),v.e.friction,v.moved))) best.loss=cand;
    if(better(cand,best.gain,v=>k(v.e.hard,-Math.round(v.e.gain*100),Math.round(v.e.loss*100),v.e.friction,v.moved))) best.gain=cand;
    if(better(cand,best.net,v=>k(v.e.hard,-Math.round(v.e.net*100)+5000,v.e.friction,v.moved))) best.net=cand;
    if(better(cand,best.simple,v=>k(v.e.hard,v.e.friction,-Math.round(v.e.net*100)+5000,v.moved))) best.simple=cand;
  }
  return best;
}
/* Heuristic for larger stacks (no solver needed): start from the suggested schedule and keep
   moving one item at a time to the time that most improves the priority, until no move helps. */
const J_PRIORITIES={
  loss:  e=>[e.hard, e.loss, -e.gain, e.friction],
  gain:  e=>[e.hard, -e.gain, e.loss, e.friction],
  net:   e=>[e.hard, -e.net, e.friction],
  simple:e=>[e.hard, e.friction, -e.net]
};
function jLess(a,b){ for(let i=0;i<a.length;i++){ if(a[i]<b[i]-1e-9) return true; if(a[i]>b[i]+1e-9) return false; } return false; }
function jLocalSearch(J,mov,S_){
  const out={};
  Object.entries(J_PRIORITIES).forEach(([id,key])=>{
    const assign=Object.assign({},J.base); let cur=jEvaluate(J,assign), improved=true, rounds=0;
    while(improved && rounds++<50){
      improved=false;
      mov.forEach(u=>{ const keep=assign[u.uid]; let bestS=keep, bestE=cur;
        S_.forEach(sid=>{ if(sid===keep) return; if(J.allowed[u.key]&&!J.allowed[u.key].ids.includes(sid)) return;
          assign[u.uid]=sid; const e=jEvaluate(J,assign); if(jLess(key(e),key(bestE))){ bestE=e; bestS=sid; } });
        assign[u.uid]=bestS; if(bestS!==keep){ cur=bestE; improved=true; } });
    }
    out[id]={ assign:Object.assign({},assign), e:cur };
  });
  return out;
}
function jBestForB(J,B){
  const mov=J.units.filter(u=>!u.fixed), S_=J.sessions.map(s=>s.id), n=mov.length;
  const key=e=>[e.hard, Math.max(0,e.friction-B), -e.net, e.friction];
  const total=Math.pow(S_.length,n);
  let best=null; const assign=Object.assign({},J.base);
  if(n && new Set(mov.map(u=>u.key)).size===n && total<=EXPERIMENT.exhaustive_limit){
    for(let c=0;c<total;c++){
      let x=c, bad=false;
      for(let i=0;i<n;i++){ const sid=S_[x%S_.length]; x=Math.floor(x/S_.length); const u=mov[i];
        if(J.allowed[u.key]&&!J.allowed[u.key].ids.includes(sid)){ bad=true; break; } assign[u.uid]=sid; }
      if(bad) continue;
      const e=jEvaluate(J,assign);
      if(!best||jLess(key(e),key(best.e))) best={ assign:Object.assign({},assign), e };
    }
    return best;
  }
  return jMultiStart(J,mov,S_,key);
}
/* Heuristic for larger stacks: several starting schedules (the current one, everything at one
   time, a few random ones), each improved by moving one item or swapping two until nothing helps;
   the best result wins. Deterministic enough for a page, and fast for 20+ doses. */
function jMultiStart(J,mov,S_,key,nRandom){
  const ok=(u,sid)=>!(J.allowed[u.key]&&!J.allowed[u.key].ids.includes(sid));
  const starts=[Object.assign({},J.base)];
  S_.forEach(sid=>{ const a=Object.assign({},J.base); mov.forEach(u=>{ if(ok(u,sid)) a[u.uid]=sid; }); starts.push(a); });
  for(let r=0;r<(nRandom==null?12:nRandom);r++){ const a=Object.assign({},J.base); mov.forEach(u=>{ const c=S_.filter(sid=>ok(u,sid)); if(c.length) a[u.uid]=c[Math.floor(jRand()*c.length)]; }); starts.push(a); }
  let best=null;
  starts.forEach(a=>{
    let cur=jEvaluate(J,a), improved=true, rounds=0;
    while(improved && rounds++<40){ improved=false;
      mov.forEach(u=>{ const keep=a[u.uid]; let bs=keep, be=cur;
        S_.forEach(sid=>{ if(sid===keep||!ok(u,sid)) return; a[u.uid]=sid; const e=jEvaluate(J,a); if(jLess(key(e),key(be))){ be=e; bs=sid; } });
        a[u.uid]=bs; if(bs!==keep){ cur=be; improved=true; } });
      for(let i=0;i<mov.length;i++) for(let j=i+1;j<mov.length;j++){ const u=mov[i], v=mov[j], su=a[u.uid], sv=a[v.uid];
        if(su===sv||!ok(u,sv)||!ok(v,su)) continue; a[u.uid]=sv; a[v.uid]=su; const e=jEvaluate(J,a);
        if(jLess(key(e),key(cur))){ cur=e; improved=true; } else { a[u.uid]=su; a[v.uid]=sv; } }
    }
    if(!best||jLess(key(cur),key(best.e))) best={ assign:Object.assign({},a), e:cur };
  });
  return best;
}
function jOptions(J){
  if(Array.isArray(J.plan.tradeoffs) && J.plan.tradeoffs.length){
    return J.plan.tradeoffs.map((t,i)=>{
      const assign=Object.assign({},J.base);
      if(t.assignment) J.units.forEach(u=>{ if(!u.fixed && t.assignment[u.key]) assign[u.uid]=String(t.assignment[u.key]); });
      return { id:String(t.id||('opt'+i)), title:t.title||('Option '+(i+1)), summary:t.summary||'', gives:t.gives_up||null, retention:t.retention_pct, assign };
    });
  }
  const best=jSearch(J); if(!best) return [];
  const out=[], seen=new Set([J.units.map(u=>J.base[u.uid]).join(',')]);
  const be=J.baseEval;
  [['loss','Safety first','Keeps items that interfere apart wherever possible, even if a helpful pairing is lost.',best.loss],
   ['gain','Absorption first','Keeps every helpful pairing it can, even if some items that interfere end up close together.',best.gain],
   ['net','Best overall','The best balance of absorption, interaction risk and effort.',best.net],
   ['simple','Fewer times a day','The best schedule with the fewest times a day.',best.simple]].forEach(([id,title,summary,c])=>{
    if(!c) return;
    const sig=J.units.map(u=>c.assign[u.uid]).join(',');
    if(seen.has(sig)) return;
    // only offer what differs from the suggested schedule in a way that matters
    if(Math.abs(c.e.net-be.net)<1e-9 && c.e.friction===be.friction && Math.abs(c.e.loss-be.loss)<1e-9) return;
    seen.add(sig); out.push({ id, title, summary, assign:c.assign });
  });
  return out;
}

/* =========================================================================
   Choice experiment ("Which would you pick?")
   Model behind it (estimated later, offline, by conditional logit):
       U = Bonus − λ·Conflict − p·Friction
       Bonus    = Σ b⁺ + Σ φ⁺ + Σ γ  (context matches folded into Bonus, as agreed)
       Conflict = Σ b⁻ + Σ Θ
       Friction = number of intake events (times a day)
   Only ratios are identified: λ (bonus vs conflict) and p (goodness vs friction).
   No score is shown anywhere on the page, so choices are not anchored on our own
   weights; people see only concrete attributes (which pairs, how strong, times a day).
   Two kinds of task, each a pair of schedules built from the person's own stack,
   neither better than the other on every attribute:
     A  same times a day; one keeps more helpful pairings but has more conflicts → λ
     B  different times a day; the one with more times is better in some way     → p
   ========================================================================= */
/* e3: each dimension is shown as counts by level (no weighted numbers anywhere, so the prior
   weights are not revealed); tasks need a minimum trade-off: each side of a type A task must differ
   by at least one mild rule (min_delta = weight of a mild rule), and the "goodness" gap of a type B
   task likewise. If no pair passes, the question block is not shown at all. framing_arms is the
   switch for a later framing test ('counts' vs 'numbers'); off (one arm) for now. */
const EXPERIMENT={ id:'e3', score_display:'counts', framing_arms:['counts'], max_a:2, max_b:2, lambda_grid:[0.25,0.5,1,2,4], exhaustive_limit:65536, min_delta:null };
const J_STRENGTH_LABEL={ major:'strong', moderate:'moderate', minor:'mild' };
function jRand(){ try{ const a=new Uint32Array(1); crypto.getRandomValues(a); return a[0]/4294967296; }catch(e){ return Math.random(); } }
function jShuffle(a){ for(let i=a.length-1;i>0;i--){ const j=Math.floor(jRand()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
function jStrength(J,p){
  // a measured size sets the level, so the label always agrees with the number shown
  // (cut points: midpoints between the median sizes ln 1.26, ln 1.48, ln 2.50)
  if(p.effect && !p.effect.estimated){ const m=Math.abs(Math.log(p.effect.r)); return m>=0.654?'strong':m>=0.312?'moderate':'mild'; }
  if(J_STRENGTH_LABEL[p.strength]) return J_STRENGTH_LABEL[p.strength];
  return p.weight>=J.W.major*0.8?'strong':p.weight>=J.W.moderate*0.8?'moderate':'mild'; }

/* Candidate schedules: the best arrangement for each (λ in a grid, times a day ≤ B),
   never breaking a must-follow rule. Exhaustive for small stacks, heuristic otherwise. */
function jCandidates(J){
  const mov=J.units.filter(u=>!u.fixed), S_=J.sessions.map(s=>s.id), n=mov.length;
  if(!n || S_.length<2) return [];
  const combos=[]; EXPERIMENT.lambda_grid.forEach(l=>{ for(let B=1;B<=S_.length;B++) combos.push({l,B}); });
  const key=(c,e)=>[e.hard, Math.max(0,e.friction-c.B), -(e.gain-c.l*e.loss), e.friction];
  const movedOf=a=>mov.filter(u=>a[u.uid]!==J.base[u.uid]).length;
  const best=combos.map(()=>null);
  const total=Math.pow(S_.length,n), assign=Object.assign({},J.base);
  if(total<=EXPERIMENT.exhaustive_limit && new Set(mov.map(u=>u.key)).size===n){
    for(let c=0;c<total;c++){
      let x=c, bad=false;
      for(let i=0;i<n;i++){ const sid=S_[x%S_.length]; x=Math.floor(x/S_.length); const u=mov[i];
        if(J.allowed[u.key]&&!J.allowed[u.key].ids.includes(sid)){ bad=true; break; } assign[u.uid]=sid; }
      if(bad) continue;
      const e=jEvaluate(J,assign), m=movedOf(assign);
      combos.forEach((cb,i)=>{ const k=key(cb,e).concat([m]); if(!best[i]||jLess(k,best[i].k)) best[i]={ k, assign:Object.assign({},assign), e }; });
    }
  } else {
    combos.forEach((cb,i)=>{ best[i]=jMultiStart(J,mov,S_,e=>key(cb,e),2); });
  }
  const out=new Map();
  best.forEach(b=>{ if(!b||b.e.hard) return;
    const sig=[b.e.gain,b.e.loss,b.e.friction].map(x=>(+x).toFixed(3)).join('|'), m=movedOf(b.assign);
    if(!out.has(sig)||m<out.get(sig).moved) out.set(sig,{ assign:b.assign, e:b.e, moved:m }); });
  return [...out.values()];
}
function jDiffCount(J,x,y){ let n=0; J.pairs.forEach((p,i)=>{ if(x.e.met[i]!==y.e.met[i]) n++; });
  J.units.forEach(u=>{ if(u.ctx && x.e.ctxMiss.includes(u)!==y.e.ctxMiss.includes(u)) n++; }); return n; }
function jPick(list,target,spread){
  if(!list.length) return [];
  const d=t=>Math.abs(Math.log(Math.max(t.ratio,1e-6)/target));
  const sorted=[...list].sort((a,b)=>(d(a)-d(b))||(a.diffs-b.diffs)||(a.dF||0)-(b.dF||0));
  const first=sorted[0], picked=[first];
  const second=sorted.find(t=>t!==first && Math.abs(Math.log(t.ratio/first.ratio))>=Math.log(2));
  if(second && spread>1) picked.push(second);
  return picked;
}
function jBuildTasks(J){
  const C=jCandidates(J), eps=Math.max(1e-6,(EXPERIMENT.min_delta!=null?EXPERIMENT.min_delta:J.W.minor)-1e-6), A=[], B=[];
  for(let i=0;i<C.length;i++) for(let j=i+1;j<C.length;j++){
    const x=C[i], y=C[j];
    if(x.e.friction===y.e.friction){
      const hi=x.e.gain>y.e.gain?x:y, lo=hi===x?y:x;
      if(hi.e.gain-lo.e.gain>eps && hi.e.loss-lo.e.loss>eps)
        A.push({ type:'A', x:hi, y:lo, ratio:(hi.e.gain-lo.e.gain)/(hi.e.loss-lo.e.loss), diffs:jDiffCount(J,hi,lo) });
    } else {
      const hi=x.e.friction>y.e.friction?x:y, lo=hi===x?y:x;
      const good=(hi.e.gain-hi.e.loss)-(lo.e.gain-lo.e.loss);
      if(good>eps) B.push({ type:'B', x:hi, y:lo, ratio:good/(hi.e.friction-lo.e.friction), dF:hi.e.friction-lo.e.friction, diffs:jDiffCount(J,hi,lo) });
    }
  }
  const BB=B.filter(t=>t.dF===1).length?B.filter(t=>t.dF===1):B;
  const tasks=[...jPick(A,1,EXPERIMENT.max_a), ...jPick(BB,J.W.friction,EXPERIMENT.max_b)];
  return jShuffle(tasks).map((t,i)=>Object.assign(t,{ id:t.type+(i+1), left:jRand()<0.5?'x':'y', chosen:null, rt_ms:null, shown_at:null }));
}
function jTaskLines(J,mine,other){
  const pros=[], cons=[];
  J.pairs.forEach((p,i)=>{ const m=mine.e.met[i], o=other.e.met[i]; if(m===o) return;
    const a=jName(J.units,p.a), b=jName(J.units,p.b), st=jStrength(J,p), fx=jEffectText(J,p,true)?` (${jEffectText(J,p,true)})`:'';
    if(p.sign==='+') (m?pros:cons).push((m?`${a} taken with ${b}`:`${a} not taken with ${b}`)+fx, st);
    else { const same=J.units.some(u=>u.key===p.a&&J.units.some(v=>v.key===p.b&&mine.assign[u.uid]===mine.assign[v.uid]));
      (m?pros:cons).push((m?`${a} and ${b} kept apart`:`${a} and ${b} ${same||!p.gap?'taken together':`less than ${p.gap} h apart`}`)+fx, st); }
  });
  J.units.forEach(u=>{ if(!u.ctx) return; const m=!mine.e.ctxMiss.includes(u), o=!other.e.ctxMiss.includes(u); if(m===o) return;
    const what=J_CTX[u.ctx][1].toLowerCase(); (m?pros:cons).push(m?`${u.name} ${what}`:`${u.name} not ${what}`, 'timing'); });
  const pairUp=arr=>{ const out=[]; for(let i=0;i<arr.length;i+=2) out.push([arr[i],arr[i+1]]); return out; };
  return { pros:pairUp(pros), cons:pairUp(cons) };
}
function jTaskCard(J,t,side){
  const key=side==='left'?t.left:(t.left==='x'?'y':'x');
  const mine=t[key], other=t[key==='x'?'y':'x'];
  const L=jTaskLines(J,mine,other);
  const used=J.sessions.filter(s=>J.units.some(u=>u.kind!=='anchor'&&mine.assign[u.uid]===s.id));
  const full=used.map(s=>`<li><b>${escapeHtml(s.label)}</b>: ${J.units.filter(u=>u.kind!=='anchor'&&mine.assign[u.uid]===s.id).map(u=>escapeHtml(u.name)).join(', ')}</li>`).join('');
  return `<div class="task-card">
    <div class="task-card-head">Schedule ${side==='left'?'A':'B'}</div>
    ${jDimStrip(J,mine.e,null)}
    <div class="task-times"><span>${used.map(s=>escapeHtml(s.label.toLowerCase())).join(' · ')}</span></div>
    <ul class="task-lines">
      ${L.pros.map(([x,st])=>`<li class="pro">✓ ${escapeHtml(x)} <em>${escapeHtml(st)}</em></li>`).join('')}
      ${L.cons.map(([x,st])=>`<li class="con">✗ ${escapeHtml(x)} <em>${escapeHtml(st)}</em></li>`).join('')}
    </ul>
    <details class="task-full"><summary>See the whole schedule</summary><ul>${full}</ul></details>
    <button type="button" class="btn btn-primary btn-sm task-pick" data-task-pick="${side}">Choose schedule ${side==='left'?'A':'B'}</button>
  </div>`;
}
function jTasksHtml(J){
  const T=J.tasks, k=T.findIndex(t=>!t.chosen);
  if(k<0) return `<div class="task-done">${ICONS.check}<span><b>Thank you — that's all ${T.length} questions.</b> Your answers help us learn how people weigh these trade-offs. You can still adjust your own schedule below.</span></div>`;
  const t=T[k]; if(!t.shown_at) t.shown_at=Date.now();
  return `<div class="task-progress"><span>Question ${k+1} of ${T.length}</span><span class="task-dots">${T.map((x,i)=>`<i class="${x.chosen?'done':i===k?'cur':''}"></i>`).join('')}</span></div>
    <p class="task-q">${t.type==='A'?'Both schedules take the same number of times a day. Which would you rather follow?':'These schedules take a different number of times a day. Which would you rather follow?'}</p>
    <p class="task-note">More boosts is better; fewer clashes is better. Everything not listed below is the same in both.</p>
    <div class="task-grid">${jTaskCard(J,t,'left')}${jTaskCard(J,t,'right')}</div>
    <button type="button" class="link-btn task-none" data-task-pick="none">No preference</button>`;
}
function jTaskPayload(J){
  const opt=o=>({ bonus:+o.e.gain.toFixed(4), conflict:+o.e.loss.toFixed(4), friction:o.e.friction,
    bonus_parts:{ mechanisms:+o.e.g.mech.toFixed(4), effects:+o.e.g.eff.toFixed(4), context:+o.e.g.ctx.toFixed(4) },
    arrangement:Object.fromEntries(J.units.filter(u=>u.kind!=='anchor').map(u=>[u.uid,o.assign[u.uid]])) });
  return (J.tasks||[]).map((t,i)=>({ id:t.id, position:i+1, type:t.type, implied_ratio:+t.ratio.toFixed(4), left:t.left,
    chosen:t.chosen==='left'?t.left:t.chosen==='right'?(t.left==='x'?'y':'x'):t.chosen, rt_ms:t.rt_ms, x:opt(t.x), y:opt(t.y) }));
}

function jInit(plan, scKey){
  if(JOURNEY && JOURNEY.scKey===scKey) return JOURNEY;
  const units=jUnits(plan), sessions=jSessions(plan);
  const base=Object.fromEntries(units.map(u=>[u.uid,u.sid]));
  const J={ W:Object.assign({},J_W,plan.weights||{}), scKey, plan, units, sessions, base, cur:Object.assign({},base), pairs:jPairs(plan,units), allowed:jAllowed(plan),
    chosen:null, reasons:[], note:'', saving:false, saved:false, error:'', dirtySinceSave:false };
  J.defaultGap=plan.default_gap_h!=null&&Number(plan.default_gap_h)>=0?Number(plan.default_gap_h):J.W.gap_h;
  J.diag=jDiagnose(J);
  J.baseEval=jEvaluate(J,base);
  J.options=jOptions(J);
  J.options.forEach(o=>{ o.eval=jEvaluate(J,o.assign); });
  J.tasks=jBuildTasks(J);
  JOURNEY=J; return J;
}
function jFmt(x){ return (Math.round(x*100)/100).toFixed(2); }

/* ---------- rendering ---------- */
function jPairRows(J, list){
  return list.map(p=>`<details class="pair-row ${p.sign==='+'?'pos':'neg'}">
    <summary><span class="pair-sign" aria-hidden="true">${p.sign==='+'?'+':'−'}</span>
      <span class="pair-names">${escapeHtml(jName(J.units,p.a))} <span class="pair-joint">${p.sign==='+'?'with':'apart from'}</span> ${escapeHtml(jName(J.units,p.b))}</span>
      ${jEffectTag(J,p)}${p.hard?'<span class="pair-tag hard">Must follow</span>':''}${p.sign==='-'&&p.gap!==J.defaultGap?`<span class="pair-tag">${p.gap?p.gap+' h apart':'not together'}</span>`:''}</summary>
    <div class="pair-why">${jEffectText(J,p)?`<b>${escapeHtml(jEffectText(J,p).replace(/^./,c=>c.toUpperCase()))}.</b> `:''}${escapeHtml(p.text||(p.sign==='+'?'These work better when taken together.':'These work against each other when taken together.'))}</div>
  </details>`).join('');
}
function jNetworkSvg(J){
  const keys=[...new Set(J.units.map(u=>u.key))];
  if(keys.length<2 || !J.pairs.length) return '';
  const W=420,H=250,cx=W/2,cy=H/2+4,R=Math.min(120,80+keys.length*3);
  const pos={}; keys.forEach((k,i)=>{ const a=-Math.PI/2+i*2*Math.PI/keys.length; pos[k]=[cx+R*Math.cos(a)*1.05,cy+R*0.72*Math.sin(a)]; });
  const tangledSet=new Set(J.diag.tangled.map(t=>[t.pair.a,t.pair.b].sort().join('|')));
  const lines=J.pairs.map(p=>{ const [x1,y1]=pos[p.a],[x2,y2]=pos[p.b]; const t=tangledSet.has([p.a,p.b].sort().join('|'));
    return `<line class="net-edge ${p.sign==='+'?'pos':'neg'} ${t?'tangled':''}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${(1.2+p.weight*0.9).toFixed(1)}"><title>${escapeHtml(jName(J.units,p.a)+(p.sign==='+'?' with ':' apart from ')+jName(J.units,p.b)+(jEffectText(J,p)?' ('+jEffectText(J,p)+')':'')+(p.text?': '+p.text:''))}</title></line>`; }).join('');
  const nodes=keys.map(k=>{ const [x,y]=pos[k]; const nm=jName(J.units,k); const short=nm.length>16?nm.slice(0,15)+'…':nm;
    const side=Math.abs(x-cx)>W*0.3, anchor=side?(x<cx?'end':'start'):'middle';
    const tx=side?x+(x<cx?-10:10):x, ty=side?y+4:y+(y<cy?-11:19);
    return `<g class="net-node"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"></circle><text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}">${escapeHtml(short)}</text><title>${escapeHtml(nm)}</title></g>`; }).join('');
  return `<figure class="net-figure"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="How the products in this stack interact">${lines}${nodes}</svg>
    <figcaption><span class="lg pos"></span>Work better together <span class="lg neg"></span>Keep apart</figcaption></figure>`;
}
/* Display-only view for the Stack check: the doses of one item (key, key~2, …) are shown as one
   item, with one row per pair of items. Scheduling still works on the separate doses. */
function jBaseKey(k){ return String(k).replace(/~\d+$/,''); }
function jCheckView(J){
  if(J._check) return J._check;
  const units=[], seen=new Set();
  J.units.forEach(u=>{ const k=jBaseKey(u.key); if(seen.has(k)) return; seen.add(k);
    units.push(Object.assign({},u,{ key:k, uid:k+'#view', name:String(u.name).replace(/ \(dose \d+ of \d+\)$/,'') })); });
  const groups=new Map();
  J.pairs.forEach(p=>{ const a=jBaseKey(p.a), b=jBaseKey(p.b); if(a===b) return;
    const g=[a,b].sort().join('|')+'|'+p.sign+'|'+(p.hard?1:0);
    if(!groups.has(g)) groups.set(g,Object.assign({},p,{ a, b, effect:p.effect?Object.assign({},p.effect,{ on:jBaseKey(p.effect.on) }):null })); });
  const V=Object.assign({},J,{ units, pairs:[...groups.values()] });
  V.diag=jDiagnose(V);
  J._check=V; return V;
}
function jVerdict(J){
  const d=J.diag;
  if(d.note) return `<div class="verdict">${escapeHtml(d.note)}</div>`;
  if(!d.nNeg) return `<div class="verdict ok"><b>Nothing needs to be kept apart.</b> None of your items interfere with each other, so you could take everything at once if that suits you.</div>`;
  if(d.clusterable) return `<div class="verdict ok"><b>Your stack fits together cleanly.</b> ${d.groups<=1?'Every pair that works better together can share one time.':`With ${d.groups} times a day, items that interfere are kept apart and every pair that works better together stays together.`}</div>`;
  const t=d.tangled.slice(0,3).map(x=>{ const mids=x.path.slice(1,-1).map(k=>escapeHtml(jName(J.units,k)));
    return `<li><b>${escapeHtml(jName(J.units,x.pair.a))}</b> and <b>${escapeHtml(jName(J.units,x.pair.b))}</b> should be kept apart, but both work better with ${mids.length?mids.join(' and '):'each other'}.</li>`; }).join('');
  return `<div class="verdict choose"><b>One trade-off can't be avoided.</b> Some items that should be kept apart are each linked to an item they work well with. No schedule can satisfy every rule, even with more times a day, so you choose which one gives (step 3).<ul>${t}</ul></div>`;
}
function jStatTiles(J){
  const d=J.diag, e=J.baseEval;
  return `<div class="stat-tiles">
    <div class="stat-tile pos"><b>${d.nPos}</b><span>pair${d.nPos===1?'':'s'} that work${d.nPos===1?'s':''} better together</span></div>
    <div class="stat-tile neg"><b>${d.nNeg}</b><span>pair${d.nNeg===1?'':'s'} to keep apart</span></div>
    <div class="stat-tile"><b>${e.friction}</b><span>time${e.friction===1?'':'s'} a day in your schedule</span></div>
    ${d.nFixed?`<div class="stat-tile hard"><b>${d.nFixed}</b><span>kept at a fixed time</span></div>`:''}
  </div>`;
}
function jBoard(J){
  const ev=jEvaluate(J,J.cur);
  const bad=new Set(ev.placeErr.map(u=>u.uid)), miss=new Set(ev.ctxMiss.map(u=>u.uid));
  const cols=J.sessions.map(s=>{
    const chips=J.units.filter(u=>J.cur[u.uid]===s.id).map(u=>{
      const moved=J.cur[u.uid]!==J.base[u.uid];
      const ctx=u.ctx?`<em class="ctx-tag ${miss.has(u.uid)?'off':''}" title="${miss.has(u.uid)?'Not met here':'Met here'}">${escapeHtml(J_CTX[u.ctx][1])}</em>`:'';
      if(u.fixed) return `<div class="move-chip fixed ${u.kind==='anchor'?'anchor':''}" data-unit="${escapeHtml(u.uid)}" title="Fixed in place">
        <span class="move-grip" aria-hidden="true">🔒</span><span class="move-name">${escapeHtml(u.name)}<small>${escapeHtml(u.kind==='anchor'?(u.dose||'Fixed habit'):[u.dose,'fixed'].filter(Boolean).join(' · '))}</small>${ctx}</span></div>`;
      return `<div class="move-chip ${moved?'moved':''} ${bad.has(u.uid)?'bad':''}" draggable="true" data-unit="${escapeHtml(u.uid)}">
        <span class="move-grip" aria-hidden="true">⋮⋮</span>
        <span class="move-name">${escapeHtml(u.name)}${u.dose?`<small>${escapeHtml(u.dose)}</small>`:''}${ctx}</span>
        <select class="move-select" data-move-unit="${escapeHtml(u.uid)}" aria-label="Move ${escapeHtml(u.name)} to">
          ${J.sessions.map(o=>`<option value="${escapeHtml(o.id)}" ${o.id===s.id?'selected':''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>
      </div>`; }).join('');
    return `<div class="move-col" data-drop-session="${escapeHtml(s.id)}">
      <div class="move-col-head"><span>${escapeHtml(s.time?formatClockFriendly(s.time):'')}</span><b>${escapeHtml(s.label)}</b></div>
      <div class="move-col-body">${chips||'<div class="move-empty">Not used. Drop an item here.</div>'}</div>
    </div>`;
  }).join('');
  return `<div class="move-board" style="--cols:${J.sessions.length}">${cols}</div>`;
}
/* Per-dimension totals are shown; a combined total is not. Within a dimension the rule
   strengths (|log r|) are known inputs; how people trade one dimension against another
   (λ, p) is what the choice data estimate. */
/* Effect size of a pair in natural units (the rule's own fold change, not a model weight). */
function jEffectName(J,key){ return jName(J.units,key).replace(/ \(dose \d+ of \d+\)$/,''); }
function jEffectText(J,p,noEst){
  const e=p.effect; if(!e||!e.on) return '';
  const n=jEffectName(J,e.on), r=e.r;
  const t=r<1?`lowers ${n} absorption by about ${Math.round((1-r)*100)}%`:r<2?`raises ${n} absorption by about ${Math.round((r-1)*100)}%`:`raises ${n} absorption about ${r.toFixed(1)}×`;
  return t+(e.estimated&&!noEst?' (estimated)':'')+(p.nRules>1?` · ${p.nRules-1} more rule${p.nRules>2?'s':''}`:'');
}
function jEffectTag(J,p){
  const e=p.effect; if(!e||!e.on) return '';
  const pct=Math.round(Math.abs(e.r-1)*100), v=e.r>=2?`×${e.r.toFixed(1)}`:`${e.r<1?'−':'+'}${pct}%`;
  return `<span class="pair-tag size ${e.estimated?'est':''}" title="${escapeHtml(jEffectText(J,p))}">${escapeHtml(jEffectName(J,e.on))} ${v}${e.estimated?' est.':''}</span>`;
}
function jPts(x){ return (Math.round(x*10)/10).toFixed(1); }
/* Counts by level for each dimension. Weighted sums stay internal (saved in the payload). */
function jLevels(J,e){
  const lv=p=>({strong:'strong',moderate:'moderate',mild:'mild'})[jStrength(J,p)]||'moderate';
  const up={strong:0,moderate:0,mild:0}, down={strong:0,moderate:0,mild:0}; let must=0;
  J.pairs.forEach((p,i)=>{ if(p.sign==='+'){ if(e.met[i]) up[lv(p)]++; } else if(!e.met[i]){ if(p.hard) must++; else down[lv(p)]++; } });
  return { up, down, must, timing:e.ctxMet, boosts:e.posMet+e.ctxMet, clashes:down.strong+down.moderate+down.mild+must };
}
function jDimStrip(J,e,b){
  const L=jLevels(J,e), Lb=b?jLevels(J,b):null;
  const ch=(now,was,goodUp)=>{ if(!Lb||now===was) return ''; return `<small class="${(now>was)===goodUp?'up':'down'}">was ${was}</small>`; };
  const parts=(o,extra)=>[['strong',o.strong],['moderate',o.moderate],['mild',o.mild]].filter(x=>x[1]).map(([k,v])=>`${v} ${k}`).concat(extra||[]).join(' · ')||'none';
  return `<div class="dim-strip">
    <div class="dim gain"><span>Absorption boosts</span><b>${L.boosts}</b>${ch(L.boosts,Lb&&Lb.boosts,true)}<em>${parts(L.up,L.timing?[`${L.timing} timing`]:[])}</em></div>
    <div class="dim loss"><span>Interaction clashes</span><b>${L.clashes}</b>${ch(L.clashes,Lb&&Lb.clashes,false)}<em>${parts(L.down,L.must?[`${L.must} must-follow`]:[])}</em></div>
    <div class="dim times"><span>Times a day</span><b>${e.friction}</b>${ch(e.friction,b&&b.friction,false)}</div>
  </div>`;
}
function jCountsHtml(J,e,b){
  // Concrete counts only; no weighted score is shown (see the choice-experiment note).
  const row=(label,now,was,ofAll,moreIsBetter)=>{
    const txt=v=>ofAll!=null?`${v} of ${ofAll}`:`${v}`;
    const ch=now===was?'':`<small class="${(now>was)===moreIsBetter?'up':'down'}">was ${txt(was)}</small>`;
    return `<div><span>${label}</span><b>${txt(now)}</b>${ch}</div>`; };
  return `<div class="impact-meters">
    ${e.posAll?row('Helpful pairs taken together',e.posMet,b.posMet,e.posAll,true):''}
    ${e.negAll?row('Pairs kept apart',e.negMet,b.negMet,e.negAll,true):''}
    ${e.ctxAll?row('Items at a time that suits them',e.ctxMet,b.ctxMet,e.ctxAll,true):''}
  </div>`;
}
function jImpact(J){
  const ev=jEvaluate(J,J.cur), b=J.baseEval;
  const changed=J.pairs.map((p,i)=>({p,was:b.met[i],now:ev.met[i]})).filter(x=>x.was!==x.now);
  const moved=J.units.filter(u=>J.cur[u.uid]!==J.base[u.uid]);
  const sess=Object.fromEntries(J.sessions.map(s=>[s.id,s.label]));
  const w=p=>`<span class="w">${escapeHtml(jStrength(J,p))}</span>${jEffectText(J,p)?` <span class="fx">${escapeHtml(jEffectText(J,p))}</span>`:''}`;
  const line=x=>{ const a=escapeHtml(jName(J.units,x.p.a)), bb=escapeHtml(jName(J.units,x.p.b)), why=x.p.text?`<small>${escapeHtml(x.p.text)}</small>`:'';
    if(x.p.sign==='-') return x.now?`<li class="gain">✓ ${a} and ${bb} are now kept apart ${w(x.p)}${why}</li>`:`<li class="loss">✗ ${a} and ${bb} are now ${J.units.some(u=>u.key===x.p.a&&J.units.some(v=>v.key===x.p.b&&J.cur[v.uid]===J.cur[u.uid]))||!x.p.gap?'taken together':`less than ${x.p.gap} h apart`} ${x.p.hard?'— <b>must-follow rule</b>':w(x.p)}${why}</li>`;
    return x.now?`<li class="gain">✓ ${a} is now taken with ${bb} ${w(x.p)}${why}</li>`:`<li class="loss">✗ ${a} is no longer taken with ${bb} ${w(x.p)}${why}</li>`; };
  const ctxChanged=J.units.filter(u=>u.ctx && (ev.ctxMiss.includes(u)!==b.ctxMiss.includes(u)))
    .map(u=>ev.ctxMiss.includes(u)?`<li class="loss">✗ ${escapeHtml(u.name)} is no longer ${escapeHtml(J_CTX[u.ctx][1].toLowerCase())}</li>`:`<li class="gain">✓ ${escapeHtml(u.name)} is now ${escapeHtml(J_CTX[u.ctx][1].toLowerCase())}</li>`);
  let headline;
  if(!moved.length) headline=`<div class="impact-head same">This is the suggested schedule.</div>`;
  else if(ev.hard) headline=`<div class="impact-head worse">This breaks a must-follow rule. Please check with your pharmacist or doctor before taking things this way.</div>`;
  else headline=`<div class="impact-head same">Here's what changes compared with the suggested schedule.</div>`;
  if(J.bAsked && ev.friction<J.bAsked) headline+=`<div class="impact-note">Taking things ${J.bAsked} times a day wouldn't help here; ${ev.friction} ${ev.friction===1?'time is':'times are'} enough.</div>`;
  else if(J.bAsked && ev.friction>J.bAsked) headline+=`<div class="impact-note">The items you've fixed in place need at least ${ev.friction} times a day.</div>`;
  return `${headline}${jDimStrip(J,ev,b)}
    ${moved.length?`<div class="impact-moves">You moved ${moved.map(u=>`<b>${escapeHtml(u.name)}</b> to ${escapeHtml(sess[J.cur[u.uid]]||'')}`).join(', ')}.</div>`:''}
    ${changed.length||ctxChanged.length?`<ul class="impact-list">${changed.map(line).join('')}${ctxChanged.join('')}</ul>`:(moved.length?'<p class="impact-none">This move does not change any interaction.</p>':'')}
    ${ev.placeErr.length?`<ul class="impact-list">${ev.placeErr.map(u=>`<li class="loss">✗ ${escapeHtml(u.name)}: ${escapeHtml(J.allowed[u.key].why||'this item must be taken at a set time')}</li>`).join('')}</ul>`:''}
    <details class="glf-help"><summary>What do these counts mean?</summary><p><b>Absorption boosts</b> counts each pair of items that help each other and share a time, plus each item taken when it suits it best (with a meal, on an empty stomach or at bedtime). <b>Interaction clashes</b> counts each pair that interferes and is taken together or less than ${J.defaultGap} hours apart. Strong, moderate and mild say how much the interaction changes absorption in the studies we use; where a study measured it, each pair also shows the size (for example “lowers iron absorption by about 55%”), and “estimated” means the size is the typical value for rules of that strength. We don't add these up into one score: how many boosts are worth a clash, or one more time a day, is your call. Must-follow rules, such as keeping certain items away from a prescription medicine, are always kept in our suggestions.</p></details>`;
}
const J_REASONS=[['fits_day','Fits my day better'],['forget','I\'d forget it at that time'],['food','Food or stomach reasons'],['fewer_times','I want fewer times a day'],['other','Something else']];
function jSaveBlock(J){
  const moved=J.units.some(u=>J.cur[u.uid]!==J.base[u.uid]);
  if(!moved && !J.chosen) return `<p class="q-help">Move anything that doesn't fit your day. Nothing is saved until you press “Save my version”.</p>`;
  return `<div class="save-block">
    ${moved?`<div class="panel-label">Why did you move things? <span class="hint">(pick any)</span></div>
    <div class="chip-grid">${J_REASONS.map(([id,l])=>`<button type="button" class="chip small ${J.reasons.includes(id)?'selected':''}" data-j-reason="${id}" aria-pressed="${J.reasons.includes(id)}">${l}</button>`).join('')}</div>`:''}
    ${J.error?`<div class="micro-guidance warning">${escapeHtml(J.error)}</div>`:''}
    ${J.saved&&!J.dirtySinceSave?`<div class="sync-line">${ICONS.check}<span>${J.plan.demo?'Example only — nothing was saved.':'Saved. Thank you, this helps us learn what works in everyday life.'}</span></div>`:''}
    <div class="code-actions" style="justify-content:flex-start;">
      <button type="button" class="btn btn-primary btn-sm" data-j-save ${J.saving?'disabled':''}>${J.saving?'Saving…':'Save my version'}</button>
      ${moved?'<button type="button" class="btn btn-ghost btn-sm" data-j-reset>Back to the suggested schedule</button>':''}
    </div>
  </div>`;
}
function jBControl(J){
  const maxB=J.sessions.length, minB=Math.max(1,new Set(J.units.filter(u=>u.fixed&&u.kind!=='anchor').map(u=>J.base[u.uid])).size);
  const cur=jEvaluate(J,J.cur).friction;
  const bs=[]; for(let b=minB;b<=maxB;b++) bs.push(b);
  return `<div class="b-control"><span class="b-label">How many times a day suits you?</span>
    <div class="b-chips">${bs.map(b=>`<button type="button" class="chip small ${J.bAsked===b?'selected':''}" data-j-b="${b}" aria-pressed="${J.bAsked===b}">${b}× a day${cur===b?' <span class="hint">· now</span>':''}</button>`).join('')}</div>
    <span class="b-help">Pick a number and we'll rearrange everything to fit it. Then adjust anything you like.</span></div>`;
}
function jLog(J,type,detail){ (J.log=J.log||[]).push(Object.assign({ t:new Date().toISOString(), type },detail||{})); if(J.log.length>200) J.log.shift(); }
function jStepHead(n,title,desc){ return `<div class="j-step-head"><span class="j-step-n">${n}</span><div><h2>${escapeHtml(title)}</h2><p>${escapeHtml(desc)}</p></div></div>`; }

function renderResultJourney(sc, plan, compareHtml, feedbackHtml){
  const sessions=jSessions(plan);
  const scKey=JSON.stringify([LOOKUP.code||'', (plan.sessions||[]).length, plan===sc]);
  const J=sessions.length?jInit(plan,scKey):null;
  const hasPairs=!!(J&&J.pairs.length);
  const steps=[];
  if(hasPairs) steps.push(['j-check','Stack check','What interacts in your stack']);
  steps.push(['j-plan','Suggested schedule','Your stack fitted into your day']);
  if(J&&J.tasks.length) steps.push(['j-choice','Which would you pick?','A few quick comparisons']);
  if(J&&J.units.filter(u=>!u.fixed).length>=1&&sessions.length>1) steps.push(['j-try','Try changes','Move things and see what changes']);
  steps.push(['j-feedback','Feedback','Tell us if it will work for you']);
  const num=id=>steps.findIndex(s=>s[0]===id)+1;
  const toc=`<nav class="journey-toc" aria-label="On this page"><div class="journey-toc-title">On this page</div>${steps.map(([id,t,d],i)=>`<a href="#${id}" data-j-toc="${id}"><span class="j-toc-n">${i+1}</span><span>${t}<small>${d}</small></span></a>`).join('')}</nav>`;

  const V=hasPairs?jCheckView(J):null;
  const check=hasPairs?`<section class="j-section" id="j-check">${jStepHead(num('j-check'),'Stack check','We checked every pair of items in your stack against our interaction rules.')}
    ${jStatTiles(V)}${jVerdict(V)}
    <div class="check-grid">${jNetworkSvg(V)}<div class="pair-list">${jPairRows(V,V.pairs.filter(p=>p.sign==='-'))}${jPairRows(V,V.pairs.filter(p=>p.sign==='+'))}</div></div>
    <p class="q-help">Hover over or tap a pair to see the reason. Two items count as “apart” when they are taken at least ${J.defaultGap} hours apart, unless the rule says otherwise.</p></section>`:'';

  const nTimes=J?J.baseEval.friction:sessions.length;
  const nudge=nTimes?`<div class="soft-nudge">${ICONS.info}<span>We placed everything at ${nTimes===1?'one moment':nTimes+' moments'} you already have in your day${sessions.length?` (${(J?sessions.filter(s=>J.units.some(u=>u.kind!=='anchor'&&J.base[u.uid]===s.id)):sessions).map(s=>escapeHtml(s.label.toLowerCase())).join(', ')})`:''}. Think of it as a starting point${J&&J.units.length>1&&nTimes>1?': you can move things in “Try changes”':''}.</span></div>`:'';
  const planSec=`<section class="j-section" id="j-plan">${jStepHead(num('j-plan'),'Suggested schedule','Built around your meals, your sleep and how often you said you want to take things.')}
    ${compareHtml||''}${nudge}<div class="result-card j-plan-card">${renderSchedulePlan(plan)}</div></section>`;

  const choice=J&&J.tasks.length?`<section class="j-section" id="j-choice">${jStepHead(num('j-choice'),'Which would you pick?','A few quick comparisons built from your own stack. There are no right answers.')}
    <div class="task-wrap" id="j-tasks">${jTasksHtml(J)}</div></section>`:'';

  const tryIt=steps.some(s=>s[0]==='j-try')?`<section class="j-section" id="j-try">${jStepHead(num('j-try'),'Try changes','Drag an item to another time, or use its menu. You see what changes as you go.')}
    ${jBControl(J)}
    <div class="try-grid"><div>${jBoard(J)}</div><aside class="impact-panel" aria-live="polite">${jImpact(J)}</aside></div>
    <div id="j-save-wrap">${jSaveBlock(J)}</div>
    <p class="q-help">What you see here reflects our interaction rules only, not health outcomes. Talk to your doctor or pharmacist before changing how you take a prescription medicine.</p></section>`:'';

  const fb=`<section class="j-section" id="j-feedback">${jStepHead(num('j-feedback'),'Feedback','Two quick questions that help us improve the schedules.')}${plan.demo?'<div class="result-card"><div class="result-card-copy">Feedback is turned off on this example.</div></div>':(feedbackHtml||'')}</section>`;

  return `<div class="journey">${toc}<div class="journey-main">
    ${plan.demo?`<div class="demo-banner">${ICONS.info}<span><b>Example schedule.</b> Sample products and simplified rules, to show what a finished schedule looks like. This is not health advice.</span></div>`:''}
    ${check}${planSec}${choice}${tryIt}${fb}
    <div class="inline-note" style="margin-top:12px;">${ICONS.info}<span>This schedule comes from a research prototype. Talk to your doctor or pharmacist before changing how you take a prescription medicine.</span></div>
  </div></div>`;
}

/* ---------- events ---------- */
function jRefresh(){
  const J=JOURNEY; if(!J) return;
  const try_=document.getElementById('j-try');
  if(try_){
    const board=try_.querySelector('.move-board'); if(board) board.outerHTML=jBoard(J);
    const bc=try_.querySelector('.b-control'); if(bc) bc.outerHTML=jBControl(J);
    const imp=try_.querySelector('.impact-panel'); if(imp) imp.innerHTML=jImpact(J);
    const sw=document.getElementById('j-save-wrap'); if(sw) sw.innerHTML=jSaveBlock(J);
  }
  bindJourneyDynamic();
}
function jMove(uid,sid){
  const J=JOURNEY; if(!J||!J.cur.hasOwnProperty(uid)) return;
  const u=J.units.find(x=>x.uid===uid); if(!u||u.fixed) return;
  jLog(J,'move',{ unit:uid, from:J.cur[uid], to:sid });
  J.cur[uid]=sid; J.dirtySinceSave=true; J.error=''; J.bAsked=null;
  const opt=J.options.find(o=>J.units.every(u=>o.assign[u.uid]===J.cur[u.uid]));
  const matchesBase=J.units.every(u=>J.base[u.uid]===J.cur[u.uid]);
  if(J.chosen && (J.chosen==='keep' ? !matchesBase : (!opt || opt.id!==J.chosen))) J.chosen=null;
  jRefresh(); jSyncOptions();
}
function jTaskAnswer(side){
  const J=JOURNEY; if(!J) return;
  const t=J.tasks.find(x=>!x.chosen); if(!t) return;
  t.chosen=side; t.rt_ms=t.shown_at?Date.now()-t.shown_at:null;
  jLog(J,'task',{ task:t.id, chosen:side });
  const w=document.getElementById('j-tasks'); if(w){ w.innerHTML=jTasksHtml(J); bindTaskEvents(); }
  if(J.tasks.every(x=>x.chosen)){ J.dirtySinceSave=true; jSave(); }
}
function bindTaskEvents(){ document.querySelectorAll('[data-task-pick]').forEach(b=>b.addEventListener('click',()=>jTaskAnswer(b.getAttribute('data-task-pick')))); }
function jSyncOptions(){
  const J=JOURNEY; if(!J) return;
  document.querySelectorAll('[data-j-option]').forEach(b=>{ const on=b.getAttribute('data-j-option')===J.chosen; b.classList.toggle('selected',on); b.setAttribute('aria-pressed',on); const d=b.querySelector('.radio-dot'); if(d) d.classList.toggle('on',on); });
}
async function jSave(){
  const J=JOURNEY; if(!J||J.saving) return;
  const ev=jEvaluate(J,J.cur);
  const payload={ version:1, wording:JOURNEY_WORDING_VERSION, chosen_option:J.chosen, reasons:J.reasons,
    arrangement:Object.fromEntries(J.units.filter(u=>u.kind!=='anchor').map(u=>[u.uid,J.cur[u.uid]])),
    moved:J.units.filter(u=>J.cur[u.uid]!==J.base[u.uid]).map(u=>({ unit:u.uid, from:J.base[u.uid], to:J.cur[u.uid] })),
    metrics:{ gain:+ev.gain.toFixed(3), loss:+ev.loss.toFixed(3), friction:ev.friction, friction_cost:+ev.fcost.toFixed(3), net:+ev.net.toFixed(3), gain_parts:{ mechanisms:+ev.g.mech.toFixed(3), effects:+ev.g.eff.toFixed(3), context:+ev.g.ctx.toFixed(3) },
      suggested:{ gain:+J.baseEval.gain.toFixed(3), loss:+J.baseEval.loss.toFixed(3), friction:J.baseEval.friction, net:+J.baseEval.net.toFixed(3) },
      neg_apart:ev.negMet, neg_total:ev.negAll, pos_together:ev.posMet, pos_total:ev.posAll, firm_rules_broken:ev.hard },
    times_a_day_asked:J.bAsked||null, actions:J.log||[], params_used:Object.assign({ default_gap_h:J.defaultGap },J.W),
    experiment:{ id:EXPERIMENT.id, score_display:EXPERIMENT.score_display, lambda_grid:EXPERIMENT.lambda_grid }, tasks:jTaskPayload(J),
    clusterable:J.diag.clusterable, options_shown:J.options.map(o=>({ id:o.id, absorption:+o.eval.gain.toFixed(3), risk:+o.eval.loss.toFixed(3), friction:o.eval.friction, overall:+o.eval.net.toFixed(3) })),
    saved_at:new Date().toISOString() };
  const code=J.plan.instant?(S.scheduleCode||''):(LOOKUP.code||'');
  payload.source=J.plan.instant?'instant':'schedule_page';
  if(J.plan.instant) payload.rules={ version:J.plan.rules_version, built_at:J.plan.rules_built_at };
  try{ localStorage.setItem('ds_schedule_choice_'+(code||'demo'),JSON.stringify(payload)); }catch(e){}
  if(J.plan.demo){ J.saved=true; J.dirtySinceSave=false; jRefresh(); return; }
  J.saving=true; J.error=''; jRefresh();
  try{
    if(!SB){ await waitForSupabaseLibrary(8000); await createSupabaseClient(); }
    if(!SB) throw new Error(BACKEND_ERROR||'Connection unavailable.');
    const { data, error } = await SB.rpc('save_schedule_choice_by_code',{ p_code:code, p_wording_version:JOURNEY_WORDING_VERSION, p_choice:payload });
    if(error) throw error;
    const res=Array.isArray(data)?data[0]:data;
    if(res && res.status && res.status!=='saved') throw new Error(res.status);
    J.saved=true; J.dirtySinceSave=false;
  }catch(err){
    console.error('Saving the schedule choice failed:',err);
    J.error="We couldn't save this just now. Your version is kept in this browser; please try again later.";
  }finally{ J.saving=false; jRefresh(); }
}
function bindJourneyDynamic(){
  const J=JOURNEY; if(!J) return;
  document.querySelectorAll('[data-move-unit]').forEach(sel=>sel.addEventListener('change',()=>jMove(sel.getAttribute('data-move-unit'),sel.value)));
  document.querySelectorAll('.move-chip[draggable]').forEach(ch=>{
    ch.addEventListener('dragstart',e=>{ e.dataTransfer.setData('text/plain',ch.getAttribute('data-unit')); e.dataTransfer.effectAllowed='move'; ch.classList.add('dragging'); });
    ch.addEventListener('dragend',()=>ch.classList.remove('dragging'));
  });
  document.querySelectorAll('[data-drop-session]').forEach(col=>{
    col.addEventListener('dragover',e=>{ e.preventDefault(); col.classList.add('drop-on'); });
    col.addEventListener('dragleave',()=>col.classList.remove('drop-on'));
    col.addEventListener('drop',e=>{ e.preventDefault(); col.classList.remove('drop-on'); const uid=e.dataTransfer.getData('text/plain'); if(uid) jMove(uid,col.getAttribute('data-drop-session')); });
  });
  document.querySelectorAll('[data-j-reason]').forEach(b=>b.addEventListener('click',()=>{ const id=b.getAttribute('data-j-reason'); J.reasons=J.reasons.includes(id)?J.reasons.filter(x=>x!==id):[...J.reasons,id]; J.dirtySinceSave=true; jRefresh(); }));
  const save=document.querySelector('[data-j-save]'); if(save) save.addEventListener('click',jSave);
  document.querySelectorAll('[data-j-b]').forEach(b=>b.addEventListener('click',()=>{
    const B=Number(b.getAttribute('data-j-b')), r=jBestForB(J,B);
    if(r){ J.cur=Object.assign({},r.assign); }
    J.bAsked=B; J.chosen=null; J.dirtySinceSave=true; jLog(J,'times_a_day',{ b:B, got:r?r.e.friction:null });
    jRefresh(); jSyncOptions();
  }));
  const reset=document.querySelector('[data-j-reset]'); if(reset) reset.addEventListener('click',()=>{ jLog(J,'reset'); J.bAsked=null; J.cur=Object.assign({},J.base); J.chosen=J.options.length?'keep':null; J.dirtySinceSave=true; jRefresh(); jSyncOptions(); });
}
function bindResultJourneyEvents(){
  const stage=document.getElementById('stage');
  const has=!!document.querySelector('.journey');
  if(stage) stage.classList.toggle('journey-wide',has);
  if(!has) return;
  const J=JOURNEY;
  document.querySelectorAll('[data-j-option]').forEach(b=>b.addEventListener('click',()=>{
    if(!J) return;
    const id=b.getAttribute('data-j-option');
    J.chosen=id; J.dirtySinceSave=true;
    const o=J.options.find(x=>x.id===id);
    J.cur=Object.assign({}, o?o.assign:J.base);
    jSyncOptions(); jRefresh();
    jLog(J,'option',{ option:id }); J.bAsked=null;
    const t=document.getElementById('j-try'); if(t && window.matchMedia('(min-width:1024px)').matches===false) t.scrollIntoView({behavior:'smooth',block:'start'});
  }));
  // On-this-page menu: smooth scroll inside the page and highlight the section in view.
  const scroller=document.querySelector('.lookup-shell');
  document.querySelectorAll('[data-j-toc]').forEach(a=>a.addEventListener('click',e=>{ e.preventDefault(); const t=document.getElementById(a.getAttribute('data-j-toc')); if(t) t.scrollIntoView({behavior:'smooth',block:'start'}); }));
  const spy=()=>{ const secs=[...document.querySelectorAll('.j-section')]; let cur=secs[0]&&secs[0].id;
    secs.forEach(s=>{ if(s.getBoundingClientRect().top<160) cur=s.id; });
    document.querySelectorAll('[data-j-toc]').forEach(a=>a.classList.toggle('current',a.getAttribute('data-j-toc')===cur)); };
  if(scroller){ scroller.addEventListener('scroll',spy,{passive:true}); }
  window.addEventListener('scroll',spy,{passive:true});
  spy();
  bindTaskEvents();
  bindJourneyDynamic();
}
function loadDemoSchedule(){
  if(!IS_DEMO_VIEW) return false;
  LOOKUP.code=''; LOOKUP.error=''; LOOKUP.loading=false;
  LOOKUP.result={ status:'ready', schedule:JSON.parse(JSON.stringify(DEMO_SCHEDULE)) };
  return true;
}
function strengthTier(s){ const t=String(s||'').toLowerCase(); if(/strong|high|robust/.test(t)) return 'strong'; if(/moderate|medium/.test(t)) return 'moderate'; if(/limited|low|weak|mixed|preliminary/.test(t)) return 'limited'; return ''; }

/* v21: workout and focused work are often not daily. Ask how often, so the scheduler
   knows to keep a fallback time for the days without them. Saved as anchors[id].days. */
const ANCHOR_DAYS_FOR=['workout','focus'];
const ANCHOR_DAYS=[['daily','Every day'],['most','Most days'],['some','A few days a week']];
function anchorDaysLabel(v){ const x=ANCHOR_DAYS.find(d=>d[0]===v); return x?x[1].toLowerCase():''; }
function anchorDaysHtml(id,cur){
  return `<div class="anchor-days" role="radiogroup" aria-label="How often"><span>How often?</span>${ANCHOR_DAYS.map(([v,l])=>`<button type="button" class="seg ${cur===v?'on':''}" data-anchor-days="${id}:${v}" role="radio" aria-checked="${cur===v}">${l}</button>`).join('')}</div>`;
}
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('[data-anchor-days]'); if(!b) return;
  const [id,v]=b.getAttribute('data-anchor-days').split(':');
  const a=S.routine&&S.routine.anchors&&S.routine.anchors[id]; if(!a) return;
  a.days=a.days===v?null:v;
  render();
});

/* v21: items the person cannot move (for example a prescription taken on waking).
   At most two; saved as routine.fixedItems (product ids) and as items[].fixed in schedulerInput. */
const FIXED_MAX=2;
function fixedItemIds(){ const r=S.routine||{}; const ids=new Set((S.stack||[]).map(p=>p.id)); return (Array.isArray(r.fixedItems)?r.fixedItems:[]).filter(id=>ids.has(id)); }
function fixedItemsHtml(){
  const items=S.stack||[]; if(!items.length) return '';
  const cur=fixedItemIds();
  return `<div class="flow-section">
    <div class="section-head">${ICONS.pill}<h2>Anything That Can't Move?</h2></div>
    <div class="q-item first-q">
      <span class="q-label">Does anything in your stack have to stay at its usual time? <span class="hint">(optional, up to ${FIXED_MAX})</span></span>
      <p class="q-help">For example, a prescription you must take on waking. We'll keep it where it is and plan everything else around it. A fixed drink, like your morning coffee, goes under Drinks above.</p>
      <div class="chip-grid">${items.map(p=>{ const on=cur.includes(p.id), full=!on&&cur.length>=FIXED_MAX;
        return `<button type="button" class="chip small ${on?'selected':''}" data-fixed-item="${escapeHtml(p.id)}" aria-pressed="${on}" ${full?'disabled':''}>${on?'🔒 ':''}${escapeHtml(p.itemLabel||'Item')}${usualTimesLabel(p)?` <span class="hint">· ${escapeHtml(usualTimesLabel(p))}</span>`:''}</button>`; }).join('')}</div>
      ${cur.length>=FIXED_MAX?`<div class="panel-note">You've picked ${FIXED_MAX}. Tap one again to swap it for another.</div>`:''}
    </div>
  </div>`;
}
document.addEventListener('click',e=>{
  const b=e.target.closest&&e.target.closest('[data-fixed-item]'); if(!b||b.disabled) return;
  const id=b.getAttribute('data-fixed-item'), r=S.routine; if(!r) return;
  const cur=fixedItemIds();
  r.fixedItems=cur.includes(id)?cur.filter(x=>x!==id):(cur.length<FIXED_MAX?[...cur,id]:cur);
  render();
});

/* =========================================================================
   Instant schedule (v24): built in the browser right after submit, from the
   static rules file (stack_rules.json, built by tools/build_stack_rules.py from
   the dataset repo) and the person's own answers. No solver and no backend.
   - Intake times = the person's own events: waking, breakfast, lunch, dinner,
     bedtime (defaults), plus workout, focus and any events they added.
   - Drinks they have most days (coffee, tea, milk) are fixed anchors at their time.
   - An item taken k times a day becomes k doses (key, key~2, …) that must be at
     least 6 h apart (a must-follow rule), so every dose can be placed and moved.
   - Times a day B: simple → 1 or 2, balanced → 3–5, max absorption → no limit.
   ========================================================================= */
let STACK_RULES=null, STACK_RULES_P=null;
function loadStackRules(){
  if(STACK_RULES_P) return STACK_RULES_P;
  STACK_RULES_P=fetch('stack_rules.json',{cache:'force-cache'}).then(r=>r.ok?r.json():null)
    .then(d=>{ if(d&&d.rules){ STACK_RULES=d; d.index=jRuleIndex(d); } return STACK_RULES; }).catch(()=>null);
  return STACK_RULES_P;
}
function jRuleIndex(d){ const ix={}; d.rules.forEach(r=>{ (ix[r[0]+'|'+r[1]]=ix[r[0]+'|'+r[1]]||[]).push(r); }); return ix; }
const J_DRINK_INGREDIENTS={ coffee:['ING-1188','ING-108'], tea:['ING-551','ING-631','ING-108'], milk:['ING-1328','ING-030'] };
const J_STRENGTH_FULL={ min:'minor', mod:'moderate', maj:'major' };
const J_DOSE_GAP_H=6;
function jProfile(R,prodIds,extraIngs){
  const ing=new Set(extraIngs||[]), mech=new Set(); let ctx='', req=false;
  (prodIds||[]).forEach(pid=>{ const p=R.products[pid]; if(!p) return; p.i.forEach(i=>ing.add(i)); if(!ctx&&p.c){ ctx=p.c; req=!!p.r; } });
  ing.forEach(i=>(R.mech_of_ingredient[i]||[]).forEach(m=>mech.add(m)));
  return { ing, mech, ctx, req, known:ing.size>0 };
}
/* Every rule between two items, either direction; summed by sign. A must-follow rule makes the
   pair "keep apart" whatever its sign (a harmful exposure increase is a reason to separate too). */
function jPairFromRules(R,WA,WB){
  const A=WA.prof, B=WB.prof, hits=[], onOf=new Map();
  const scan=(kind,xs,ys,target)=>xs.forEach(x=>(R.index[kind+'|'+x]||[]).forEach(r=>{ if(ys.has(r[2])){ hits.push(r); if(!onOf.has(r[7])) onOf.set(r[7],target); } }));
  scan('M',A.mech,B.mech,WB.key); scan('M',B.mech,A.mech,WA.key); scan('E',A.ing,B.ing,WB.key); scan('E',B.ing,A.ing,WA.key);
  // size in natural units: fold change of the affected item's exposure, e^(sign·m); only for mechanism rules
  const size=r=>(r[9]==='L'||r[9]==='S')?{ r:+Math.exp(r[3]*r[4]).toFixed(2), estimated:r[9]==='S', on:onOf.get(r[7]) }:null;
  if(!hits.length) return null;
  const uniq=[...new Map(hits.map(r=>[r[7],r])).values()];
  const hard=uniq.filter(r=>r[4]==='hard'), soft=uniq.filter(r=>r[4]!=='hard');
  const out=[];
  const pick=list=>list.slice().sort((x,y)=>(+y[4]||0)-(+x[4]||0))[0];
  if(hard.length){ const r=hard[0]; out.push({ sign:'-', hard:true, weight:0, strength:'major', gap:null, text:R.texts[r[6]]||'', ev:hard.map(x=>x[7]) }); }
  ['+','-'].forEach(sg=>{ const L=soft.filter(r=>(r[3]>0?'+':'-')===sg); if(!L.length) return; const top=pick(L);
    const gaps=L.map(r=>r[5]).filter(x=>x!=null);
    out.push({ sign:sg, hard:false, weight:+L.reduce((s,r)=>s+(+r[4]),0).toFixed(4), strength:J_STRENGTH_FULL[top[8]]||'', effect:size(top), n_rules:L.length,
      kind:L.every(r=>r[0]==='E')?'effect':'mechanism', gap:gaps.length?Math.max(...gaps):null, text:R.texts[top[6]]||'', ev:L.map(x=>x[7]) }); });
  return out;
}
function jRoutineSlots(){
  const r=S.routine||{}, an=r.anchors||{}, out=[];
  const t=(x,d)=>(/^\d{1,2}:\d{2}/.test(x||'')?x:d);
  out.push({ id:'wake', label:'On waking', time:t(r.wake,'07:00'), context:['fasting'] });
  [['breakfast','Breakfast','08:00'],['lunch','Lunch','12:30'],['dinner','Dinner','18:30']].forEach(([id,label,d])=>{
    const a=an[id]; if(a&&a.on===false) return; out.push({ id, label, time:t(a&&a.time,d), context:['meal'] }); });
  [['workout','Workout'],['focus','Focused work or study']].forEach(([id,label])=>{ const a=an[id]; if(a&&a.on&&a.time) out.push({ id, label, time:a.time, context:[] }); });
  (r.customAnchors||[]).forEach((c,i)=>{ if(c&&c.time) out.push({ id:'c_'+(c.id||i), label:String(c.label||'').trim()||'My own time', time:c.time, context:/snack|meal|smoothie|shake/i.test(c.label||'')?['meal']:[] }); });
  out.push({ id:'bed', label:'Bedtime', time:t(r.bed,'22:30'), context:['bedtime'] });
  (r.extraSlots||[]).forEach(x=>{ if(x&&x.time) out.push({ id:x.id, label:x.label||'Added time', time:x.time, context:[], added:true }); });
  const seen=new Set(); return out.filter(s=>{ if(seen.has(s.id)) return false; seen.add(s.id); return true; })
    .sort((a,b)=>jMinutes(a.time)-jMinutes(b.time));
}
function jNearestSlot(slots,time,maxMin){
  const m=jMinutes(time); if(m==null) return null; let best=null, bd=1e9;
  slots.forEach(s=>{ let d=Math.abs(jMinutes(s.time)-m); d=Math.min(d,1440-d); if(d<bd){ bd=d; best=s; } });
  return bd<=maxMin?best:null;
}
function jUsualSlot(slots,item){
  const map={ wake:'wake', breakfast:'breakfast', morning:'breakfast', lunch:'lunch', afternoon:'lunch', dinner:'dinner', evening:'dinner', bedtime:'bed', workout:'workout', focus:'focus' };
  for(const u of productUsualTimes(item)){ const id=map[u]; if(id&&slots.some(s=>s.id===id)) return id; }
  return null;
}
function jGroupingB(nSlots){
  const p=S.prefs||{};
  if(p.groupingMode==='simple'&&p.simpleTimesPerDay) return Number(p.simpleTimesPerDay);
  if(p.groupingMode==='balanced'&&p.maxSessions) return Number(p.maxSessions);
  return nSlots;
}
function buildInstantPlan(){
  const R=STACK_RULES; if(!R) return null;
  const slots=jRoutineSlots(), ids=slots.map(s=>s.id);
  const fixedIds=fixedItemIds();
  const units=[], unknown=[];
  (S.stack||[]).forEach(x=>{
    const pids=(x.catalogSelection&&x.catalogSelection.canonicalProductIds)||(x.normalization&&x.normalization.canonicalProductIds)||[];
    const prof=jProfile(R,pids); if(!prof.known) unknown.push(x.itemLabel||'an item');
    const k=Math.max(1,Math.min(4,Number(dosesPerDayFromFrequency(x.frequency))||1));
    for(let d=1;d<=k;d++) units.push({ key:k>1&&d>1?x.id+'~'+d:x.id, base:x.id, dose:d, nDoses:k, item:x, prof,
      name:(x.itemLabel||'Item')+(k>1?` (dose ${d} of ${k})`:''), fixed:fixedIds.includes(x.id) });
  });
  const anchors=[];
  ['coffee','tea','milk'].forEach(id=>{ const a=((S.routine||{}).anchors||{})[id]; if(!a||!a.on||!a.time) return;
    let s=jNearestSlot(slots,a.time,30);
    if(!s){ s={ id:'d_'+id, label:({coffee:'Coffee',tea:'Tea',milk:'Milk'})[id], time:a.time, context:[] }; slots.push(s); slots.sort((p,q)=>jMinutes(p.time)-jMinutes(q.time)); }
    anchors.push({ key:'drink_'+id, name:({coffee:'Your coffee',tea:'Your tea',milk:'Your milk or dairy drink'})[id], slot:s.id, note:'Most days', prof:jProfile(R,[],J_DRINK_INGREDIENTS[id]) }); });
  // pairs between every two units of different items, and between items and drinks
  const pairs=[], who=[...units.map(u=>({ key:u.key, base:u.base, prof:u.prof })), ...anchors.map(a=>({ key:a.key, base:a.key, prof:a.prof }))];
  for(let i=0;i<who.length;i++) for(let j=i+1;j<who.length;j++){
    const A=who[i], B=who[j]; if(A.base===B.base) continue;
    (jPairFromRules(R,A,B)||[]).forEach(p=>pairs.push(Object.assign({ a:A.key, b:B.key, min_gap_h:p.gap }, p, { sign:p.sign, evidence_ids:p.ev })));
  }
  // doses of one item: must be at least J_DOSE_GAP_H apart
  units.filter(u=>u.nDoses>1).forEach(u=>units.filter(v=>v.base===u.base&&v.dose>u.dose).forEach(v=>
    pairs.push({ a:u.key, b:v.key, sign:'-', hard:true, strength:'major', min_gap_h:J_DOSE_GAP_H, text:`Doses of the same item go at least ${J_DOSE_GAP_H} hours apart.` })));
  // context: required → only times with that context are allowed
  const items=[];
  units.forEach(u=>{ if(u.prof.req&&u.prof.ctx){ const tag=J_CTX[u.prof.ctx][0]; const ok=slots.filter(s=>s.context.includes(tag)).map(s=>s.id);
    if(ok.length) items.push({ key:u.key, allowed_sessions:ok, allowed_reason:`${u.item.itemLabel||'This item'} should be taken ${J_CTX[u.prof.ctx][1].toLowerCase()}.` }); } });
  // first placement: fixed items at their usual time; others at a meal (spread doses)
  const meal=slots.filter(s=>s.context.includes('meal')).map(s=>s.id);
  const start=u=>{ if(u.fixed){ const s=jUsualSlot(slots,u.item); if(s) return s; }
    const pool=meal.length?meal:ids; return pool[Math.min(pool.length-1,Math.round((u.dose-1)*(pool.length-1)/Math.max(1,u.nDoses-1)))]; };
  const placed=units.map(u=>({ u, sid:start(u) }));
  const sessions=slots.map(s=>({ id:s.id, time:s.time, label:s.label, items:placed.filter(x=>x.sid===s.id).map(({u})=>({
    key:u.key, name:u.name, brand:u.item.brand||'', dose:u.item.dose||'', fixed:u.fixed, context:u.prof.ctx||'' })) }));
  const plan={ instant:true, source:'browser', rules_version:R.version, rules_built_at:R.built_at, default_gap_h:4,
    weights:{ minor:R.weights.minor, moderate:R.weights.moderate, major:R.weights.major, context:R.weights.context },
    slots:slots.map(s=>({ id:s.id, label:s.label, time:s.time, context:s.context })), sessions,
    fixed_anchors:anchors.map(a=>({ key:a.key, name:a.name, slot:a.slot, note:a.note })), pairs, items,
    times_a_day_asked:jGroupingB(slots.length),
    notes:unknown.length?[`We have no interaction rules for ${unknown.join(', ')} yet, so ${unknown.length===1?'it was':'they were'} placed by timing only.`]:[] };
  return plan;
}
/* Place the movable doses for B times a day, then keep only the intake times in use. */
function jSolveInstant(plan){
  const J=jMakeJ(plan);
  const B=plan.times_a_day_asked||J.sessions.length;
  const best=jBestForB(J,B);
  const assign=best?best.assign:J.base;
  const byKey=Object.fromEntries(plan.sessions.flatMap(s=>s.items.map(it=>[it.key,it])));
  plan.sessions=plan.sessions.map(s=>Object.assign({},s,{ items:J.units.filter(u=>u.kind!=='anchor'&&assign[u.uid]===s.id).map(u=>byKey[u.key]) }));
  plan.summary=`Built in your browser from your answers: ${J.units.filter(u=>u.kind!=='anchor').length} doses at ${new Set(J.units.filter(u=>u.kind!=='anchor').map(u=>assign[u.uid])).size} times a day.`;
  return plan;
}
function jMakeJ(plan){
  const units=jUnits(plan), sessions=jSessions(plan);
  const J={ W:Object.assign({},J_W,plan.weights||{}), plan, units, sessions, base:Object.fromEntries(units.map(u=>[u.uid,u.sid])), allowed:jAllowed(plan) };
  J.pairs=jPairs(plan,units); J.defaultGap=plan.default_gap_h; return J;
}
let INSTANT=null; // { plan, status:'loading'|'ready'|'none'|'error' }
function instantKey(){ return JSON.stringify([S.scheduleCode||'', (S.stack||[]).map(x=>[x.id,x.frequency]), S.routine, S.prefs&&[S.prefs.groupingMode,S.prefs.simpleTimesPerDay,S.prefs.maxSessions]]); }
function ensureInstantPlan(){
  const k=instantKey(); if(INSTANT&&INSTANT.key===k&&INSTANT.status!=='loading') return INSTANT;
  if(INSTANT&&INSTANT.key===k) return INSTANT;
  INSTANT={ key:k, status:'loading', plan:null };
  loadStackRules().then(R=>{
    if(!INSTANT||INSTANT.key!==k) return;
    try{
      if(!R){ INSTANT.status='error'; }
      else { const plan=buildInstantPlan(); if(!plan||!plan.sessions.some(s=>s.items.length)) INSTANT.status='none'; else { INSTANT.plan=jSolveInstant(plan); INSTANT.status='ready'; JOURNEY=null; } }
    }catch(e){ console.error('Instant schedule failed:',e); INSTANT.status='error'; }
    if(S.step===STEPS.length && !IS_SCHEDULE_VIEW && !IS_ABOUT_VIEW && !IS_ADMIN) render();
  });
  return INSTANT;
}
function renderInstantBlock(){
  const I=ensureInstantPlan();
  if(I.status==='loading') return `<div class="result-card"><div class="result-card-copy">Checking your stack…</div></div>`;
  if(I.status!=='ready') return '';
  const fb=`<div class="result-card"><div class="result-card-copy">Your full schedule from our study team arrives in 2–3 days at the link above. Feedback questions are on that page.</div></div>`;
  return `<div class="instant-wrap">
    <div class="instant-intro">${ICONS.info}<span><b>A first look, ready now.</b> We checked your stack against our interaction rules and fitted it into your day, right here in your browser. The study team's schedule follows in 2–3 days.</span></div>
    ${renderResultJourney(I.plan, I.plan, jAddTimeHtml(), fb)}</div>`;
}
function jAddTimeHtml(){
  return `<details class="add-time"><summary>+ Add a time of day</summary><div class="add-time-row">
    <input type="text" id="add-time-label" maxlength="40" placeholder="e.g. Mid-morning snack" aria-label="Name of the time">
    <input type="time" id="add-time-clock" value="10:00" aria-label="Time">
    <button type="button" class="btn btn-ghost btn-sm" data-add-time>Add and rebuild</button></div>
    <p class="q-help">Only add times you can really keep. We rebuild the schedule with it as an option.</p></details>`;
}
function bindInstantEvents(){
  const b=document.querySelector('[data-add-time]');
  if(b) b.addEventListener('click',()=>{
    const t=(document.getElementById('add-time-clock')||{}).value, l=((document.getElementById('add-time-label')||{}).value||'').trim();
    if(!/^\d{1,2}:\d{2}$/.test(t||'')) return;
    S.routine=S.routine||{}; S.routine.extraSlots=(S.routine.extraSlots||[]).concat([{ id:'x'+Date.now().toString(36), label:l||'Added time', time:t }]);
    try{ saveDraft&&saveDraft(); }catch(e){}
    INSTANT=null; JOURNEY=null; render();
  });
  bindResultJourneyEvents();
}
