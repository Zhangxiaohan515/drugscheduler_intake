import pathlib as _pl, os as _os
ROOT=str(_pl.Path(__file__).resolve().parents[2]); SHOTS=_os.path.join(ROOT,'dev','tests','shots'); _os.makedirs(SHOTS,exist_ok=True)
import pathlib, json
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
    ctx=b.new_context(viewport={'width':1440,'height':900}); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('desk '+str(e))); pg.route('**/*',route)
    pg.goto('file://'+ROOT+'/index.html?view=schedule&demo=1'); pg.wait_for_timeout(700)
    print('base:',pg.evaluate("JSON.stringify((({gain,loss,net,friction,hard})=>({gain,loss,net,friction,hard}))(JOURNEY.baseEval))"))
    print('options:',pg.evaluate("JSON.stringify(JOURNEY.options.map(o=>({id:o.id,g:+o.eval.gain.toFixed(2),l:+o.eval.loss.toFixed(2),net:+o.eval.net.toFixed(2),f:o.eval.friction,h:o.eval.hard,a:o.assign})))"))
    print('tiles:',pg.locator('.stat-tile').all_inner_texts())
    print('verdict:',pg.inner_text('.verdict').replace('\n',' | ')[:300])
    print('toc:',[t.split('\n')[1] for t in pg.locator('.journey-toc a').all_inner_texts()])
    pg.screenshot(path=S+'j2-top.png')
    for sec in ['j-check','j-plan','j-choice','j-try']:
        if pg.locator('#'+sec).count(): pg.locator('#'+sec).screenshot(path=S+f'j2-{sec}.png')
    print('fixed chips movable?:',pg.locator('.move-chip.fixed select').count(), pg.get_attribute('.move-chip.fixed >> nth=0','draggable'))
    pg.select_option('[data-move-unit="calcium#1"]','T2'); pg.wait_for_timeout(200)
    print('calcium->breakfast:',pg.inner_text('.impact-panel').replace('\n',' | ')[:500])
    pg.click('[data-j-reset]'); pg.wait_for_timeout(150)
    pg.drag_and_drop('.move-chip[data-unit="magnesium#1"]','[data-drop-session="T2"]'); pg.wait_for_timeout(200)
    print('mg->breakfast:',pg.inner_text('.impact-panel').replace('\n',' | ')[:500])
    pg.locator('#j-try').screenshot(path=S+'j2-try-moved.png')
    ctx.close()
    ctx=b.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True); pg=ctx.new_page()
    pg.on('pageerror',lambda e:errs.append('mob '+str(e))); pg.route('**/*',route)
    pg.goto('file://'+ROOT+'/index.html?view=schedule&demo=1'); pg.wait_for_timeout(700)
    print('mobile overflow:',pg.evaluate("[...document.querySelectorAll('.journey *')].filter(e=>e.getBoundingClientRect().right>window.innerWidth+1).map(e=>e.className).slice(0,5)"))
    pg.locator('#j-try').screenshot(path=S+'j2-mobile-try.png'); ctx.close()
    print('ERRORS:',errs); b.close()
