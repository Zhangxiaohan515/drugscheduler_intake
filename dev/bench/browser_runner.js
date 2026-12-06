/* Run the page's own scheduling code (taken verbatim from new_js.js) on the consumer stacks.
   node browser_runner.js <new_js.js> <stack_rules.json> <stacks.json> <out.json> [B list, default 1,2,3,5] [seed]
   For every stack and every B it writes the instance (units, slots, pairs, weights) and two results:
     browser   = what the page does (exhaustive when ≤ 300,000 placements, else multi-start)
     heuristic = multi-start local search forced on every instance (to judge the heuristic itself)
   The MILP in milp_check.py reads the same instances, so both sides solve exactly the same problem. */
const fs=require('fs');
const [,, jsPath, rulesPath, stacksPath, outPath, Barg, seedArg]=process.argv;
const src=fs.readFileSync(jsPath,'utf8');
function grabFn(name){ const i=src.indexOf('function '+name+'('); if(i<0) throw new Error('missing '+name);
  let j=src.indexOf('{',i), d=0; for(let k=j;k<src.length;k++){ if(src[k]==='{') d++; else if(src[k]==='}'){ d--; if(d===0) return src.slice(i,k+1); } } }
function grabConst(name){ const m=new RegExp('^const '+name+'=.*$','m').exec(src); if(!m) throw new Error('missing const '+name); return m[0]; }
const consts=['EXPERIMENT','J_PS_CACHE','J_W','J_CTX','J_STRENGTH_FULL','J_DRINK_INGREDIENTS','J_DOSE_GAP_H'].map(grabConst).join('\n');
const fns=['jPsIndex','jSlotCtx','jSessions','jKey','jUnits','jAllowed','jPairs','jMinutes','jName','jPairStatus','jEvaluate','jLess','jBestForB','jMultiStart',
  'jProfile','jPairFromRules','jRuleIndex','jRoutineSlots','jNearestSlot','jUsualSlot','jGroupingB','buildInstantPlan','jMakeJ'].map(grabFn).join('\n');
// seeded PRNG in place of crypto (reproducible runs)
let seed=Number(seedArg||12345)>>>0;
function jRand(){ seed=(seed+0x6D2B79F5)>>>0; let t=seed; t=Math.imul(t^(t>>>15),t|1); t^=t+Math.imul(t^(t>>>7),t|61); return ((t^(t>>>14))>>>0)/4294967296; }
let S={}; const fixedItemIds=()=>[], dosesPerDayFromFrequency=()=>1, productUsualTimes=()=>[];
let STACK_RULES=JSON.parse(fs.readFileSync(rulesPath,'utf8'));
var API; eval(consts+'\n'+fns+'\nAPI={jRuleIndex,buildInstantPlan,jMakeJ,jEvaluate,jBestForB,jMultiStart,jLess};');
STACK_RULES.index=API.jRuleIndex(STACK_RULES);
const stacks=JSON.parse(fs.readFileSync(stacksPath,'utf8').replace(/^﻿/,''));
const Bs=(Barg||'1,2,3,5').split(',').map(Number);
const out=[]; const LIMIT=Number(process.env.LIMIT||0), T0=Date.now(); let nDone=0;
const summary=(J,r,B,ms)=>({ net:+r.e.net.toFixed(6), gain:+r.e.gain.toFixed(6), loss:+r.e.loss.toFixed(6), friction:r.e.friction, hard:r.e.hard, excess:Math.max(0,r.e.friction-B), ms:+ms.toFixed(2),
  assign:Object.fromEntries(J.units.map(u=>[u.uid,r.assign[u.uid]])) });
(LIMIT?stacks.slice(0,LIMIT):stacks).forEach(st=>{ if(++nDone%25===0) console.error('stacks',nDone,'s',((Date.now()-T0)/1000).toFixed(1));
  const prods=[...new Set((st.routine||[]).flatMap(g=>(g.products||[]).map(p=>p.product_id)))];
  S={ stack:prods.map((pid,i)=>({ id:'u'+i, itemLabel:pid, catalogSelection:{ canonicalProductIds:[pid] }, frequency:'Once daily' })), routine:{}, prefs:{} };
  const plan0=API.buildInstantPlan(); if(!plan0) return;
  const J=API.jMakeJ(plan0);
  const mov=J.units.filter(u=>!u.fixed), S_=J.sessions.map(s=>s.id);
  Bs.forEach(B=>{
    let t=process.hrtime.bigint(); const rb=API.jBestForB(J,B); const mb=Number(process.hrtime.bigint()-t)/1e6;
    const key=e=>[e.hard, Math.max(0,e.friction-B), -e.net, e.friction];
    t=process.hrtime.bigint(); const rh=mov.length?API.jMultiStart(J,mov,S_,key):rb; const mh=Number(process.hrtime.bigint()-t)/1e6;
    if(mb+mh>2000) console.error('slow',st.user_id,'n',prods.length,'pairs',J.pairs.length,'B',B,'browser ms',mb.toFixed(0),'heur ms',mh.toFixed(0));
    out.push({ user_id:st.user_id, B, n_products:prods.length, n_units:J.units.length,
      exhaustive:Math.pow(S_.length,mov.length)<=65536,
      instance:{ W:J.W, defaultGap:J.defaultGap,
        sessions:J.sessions.map(s=>({ id:s.id, time:s.time, context:s.context })),
        units:J.units.map(u=>({ uid:u.uid, key:u.key, ctx:u.ctx, fixed:u.fixed, kind:u.kind, sid:u.sid })),
        allowed:Object.fromEntries(Object.entries(J.allowed).map(([k,v])=>[k,v.ids])),
        pairs:J.pairs.map(p=>({ a:p.a, b:p.b, sign:p.sign, weight:p.weight, hard:p.hard, gap:p.gap })) },
      browser:summary(J,rb,B,mb), heuristic:summary(J,rh,B,mh) });
  });
});
fs.writeFileSync(outPath,JSON.stringify(out));
console.log('instances',out.length,'from stacks',stacks.length,'B',Bs.join(','));
