import pathlib as _pl, os as _os
ROOT=str(_pl.Path(__file__).resolve().parents[2]); SHOTS=_os.path.join(ROOT,'dev','tests','shots'); _os.makedirs(SHOTS,exist_ok=True)
import sys, json, pathlib, subprocess, time
from playwright.sync_api import sync_playwright
stub = pathlib.Path(ROOT+'/dev/tests/stub.js').read_text()
srv = subprocess.Popen([sys.executable,'-m','http.server','8765','--bind','127.0.0.1'],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(0.8)
errs=[]
def route(r):
    u=r.request.url
    if 'supabase-js' in u: r.fulfill(status=200, content_type='application/javascript', body=stub)
    elif u.startswith('http://127.0.0.1:8765'): r.continue_()
    else: r.abort()
item=lambda i,label,pid,freq='Once daily',usual=None:{'id':i,'itemLabel':label,'brand':'Test','productType':'supplement','frequency':freq,'dose':'1 capsule',
    'catalogSelection':{'canonicalProductIds':[pid]},'usualTimes':[usual] if usual else []}
STACK=[item('p1','Iron','PROD-410'),item('p2','Vitamin C','PROD-207'),item('p3','Calcium carbonate','PROD-478','Twice daily'),
       item('p4','Zinc','PROD-223'),item('p5','Magnesium L-threonate','PROD-129'),item('p6','Vitamin D','PROD-209'),item('p7','Fish oil','PROD-066'),
       item('p8','Mystery tea blend','PROD-NOPE')]
try:
  with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':_os.environ['CHROME']} if _os.environ.get('CHROME') else {}),args=['--no-sandbox'])
    for vw,tag in [((1440,900),'desk'),((390,844),'mob')]:
        pg=b.new_page(viewport={'width':vw[0],'height':vw[1]})
        pg.on('console',lambda m: errs.append(m.text) if m.type=='error' and 'net::' not in m.text else None)
        pg.on('pageerror',lambda e: errs.append('PAGEERROR '+str(e)))
        pg.route('**/*',route); pg.goto('http://127.0.0.1:8765/index.html'); pg.wait_for_timeout(500)
        pg.evaluate("""(st)=>{ S.stack=st; S.routine=Object.assign(S.routine||{},{wake:'06:45',bed:'23:00',anchors:{breakfast:{on:true,time:'07:30'},lunch:{on:true,time:'12:30'},dinner:{on:true,time:'19:00'},coffee:{on:true,time:'07:30'}}});
          S.prefs=Object.assign(S.prefs||{},{groupingMode:'balanced',maxSessions:3}); S.scheduleCode='AB12-CD34'; S.confirmed=true; S.onboardingAccepted=true; S.step=STEPS.length; render(); }""",STACK)
        pg.wait_for_timeout(1500)
        info=pg.evaluate("""()=>{ const J=JOURNEY; if(!J) return {status:INSTANT&&INSTANT.status};
           const e=jEvaluate(J,J.base);
           return { status:INSTANT.status, slots:J.sessions.map(s=>s.id+'@'+s.time), units:J.units.length, pairs:J.pairs.map(p=>p.a+(p.sign)+p.b+(p.hard?'!':'')+':'+(+p.weight).toFixed(2)),
             times:e.friction, hard:e.hard, posMet:e.posMet+'/'+e.posAll, negMet:e.negMet+'/'+e.negAll, tasks:J.tasks.map(t=>t.type+':'+t.ratio.toFixed(2)),
             notes:J.plan.notes, plan:J.plan.sessions.filter(s=>s.items.length).map(s=>s.label+': '+s.items.map(i=>i.name).join(', ')) }; }""")
        print(tag, json.dumps(info,indent=1))
        print('numbers shown in strips:', pg.locator('.dim-strip b').all_inner_texts()[:6], '| toc:', pg.locator('.journey-toc a').count(),
              '| overflow:', pg.evaluate("document.documentElement.scrollWidth>innerWidth"))
        pg.screenshot(path=f'{SHOTS}/instant-{tag}.png',full_page=True)
        if tag=='desk':
            pg.click('.add-time summary'); pg.fill('#add-time-label','Mid-morning'); pg.fill('#add-time-clock','10:30'); pg.click('[data-add-time]'); pg.wait_for_timeout(800)
            print('after add-time slots:', pg.evaluate("JOURNEY&&JOURNEY.sessions.map(s=>s.id+'@'+s.time)"))
            # answer tasks then check save payload
            n=pg.locator('[data-task-pick="left"]').count()
            for _ in range(6):
                if not pg.locator('[data-task-pick="left"]').count(): break
                pg.click('[data-task-pick="left"]'); pg.wait_for_timeout(250)
            pg.wait_for_timeout(500)
            print('rpc calls:', pg.evaluate("(window.__RPC||[]).filter(x=>x[0]==='save_schedule_choice_by_code').map(x=>({code:x[1].p_code,src:x[1].p_choice.source,tasks:x[1].p_choice.tasks.map(t=>t.type+':'+t.chosen),exp:x[1].p_choice.experiment,rules:x[1].p_choice.rules,gain:x[1].p_choice.metrics.gain}))"))
    b.close()
finally:
  srv.terminate()
print('ERRORS',errs)
