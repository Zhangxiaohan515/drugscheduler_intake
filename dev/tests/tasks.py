import pathlib as _pl, os as _os
ROOT=str(_pl.Path(__file__).resolve().parents[2]); SHOTS=_os.path.join(ROOT,'dev','tests','shots'); _os.makedirs(SHOTS,exist_ok=True)
import pathlib, json, re
from playwright.sync_api import sync_playwright
stub=pathlib.Path(ROOT+'/dev/tests/stub.js').read_text(); errs=[]
def route(r):
    u=r.request.url
    if 'supabase-js' in u: r.fulfill(status=200,content_type='application/javascript',body=stub)
    elif u.startswith('file://'): r.continue_()
    else: r.abort()
S=SHOTS+'/'
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':_os.environ['CHROME']} if _os.environ.get('CHROME') else {}),args=['--no-sandbox'])
    pg=b.new_page(viewport={'width':1440,'height':900}); pg.on('pageerror',lambda e:errs.append(str(e))); pg.route('**/*',route)
    pg.goto('file://'+ROOT+'/index.html?view=schedule'); pg.wait_for_timeout(500)
    pg.evaluate("""()=>{const d=JSON.parse(JSON.stringify(DEMO_SCHEDULE)); delete d.demo; LOOKUP.code='ABCD-2345';LOOKUP.result={status:'ready',schedule:d};JOURNEY=null;renderApp();}""")
    pg.wait_for_timeout(400)
    print('candidates:',pg.evaluate("jCandidates(JOURNEY).map(c=>[+c.e.gain.toFixed(2),+c.e.loss.toFixed(2),c.e.friction])"))
    print('tasks:',pg.evaluate("JOURNEY.tasks.map(t=>({id:t.id,type:t.type,ratio:+t.ratio.toFixed(2),x:[+t.x.e.gain.toFixed(2),+t.x.e.loss.toFixed(2),t.x.e.friction],y:[+t.y.e.gain.toFixed(2),+t.y.e.loss.toFixed(2),t.y.e.friction],left:t.left}))"))
    body=pg.inner_text('.journey')
    print('numbers shown?', [w for w in ['Overall','overall score','Interaction risk'] if w in body])
    print('toc:',[t.split('\n')[1] for t in pg.locator('.journey-toc a').all_inner_texts()])
    pg.locator('#j-choice').screenshot(path=S+'t-task1.png')
    print('task1 text:',pg.inner_text('#j-tasks').replace('\n',' | ')[:700])
    n=pg.evaluate("JOURNEY.tasks.length")
    for i in range(n):
        pg.click('[data-task-pick="%s"]'%('left' if i%2==0 else 'none' if i==n-1 else 'right')); pg.wait_for_timeout(250)
    pg.wait_for_timeout(500)
    print('done text:',pg.inner_text('#j-tasks')[:120])
    rpc=[r for r in pg.evaluate("window.__RPC") if r[0]=='save_schedule_choice_by_code']
    c=rpc[-1][1]['p_choice'] if rpc else None
    print('auto-saved:',bool(rpc),'| wording:',rpc[-1][1]['p_wording_version'] if rpc else None)
    print('experiment:',c['experiment'])
    print('task rows:',json.dumps([{k:t[k] for k in ['id','type','implied_ratio','left','chosen']}|{'x':[t['x']['bonus'],t['x']['conflict'],t['x']['friction']],'y':[t['y']['bonus'],t['y']['conflict'],t['y']['friction']],'rt':t['rt_ms'] is not None} for t in c['tasks']]))
    pg.select_option('[data-move-unit="calcium#1"]','T4'); pg.wait_for_timeout(200)
    print('impact panel:',pg.inner_text('.impact-panel').replace('\n',' | ')[:500])
    pg.locator('#j-try').screenshot(path=S+'t-try.png')
    pg2=b.new_page(viewport={'width':390,'height':844}); pg2.route('**/*',route); pg2.on('pageerror',lambda e:errs.append('mob '+str(e)))
    pg2.goto('file://'+ROOT+'/index.html?view=schedule&demo=1'); pg2.wait_for_timeout(600)
    print('mobile overflow:',pg2.evaluate("[...document.querySelectorAll('.journey *')].filter(e=>e.getBoundingClientRect().right>window.innerWidth+1).map(e=>e.className).slice(0,5)"))
    pg2.locator('#j-choice').screenshot(path=S+'t-mobile-task.png')
    print('ERRORS:',errs); b.close()
