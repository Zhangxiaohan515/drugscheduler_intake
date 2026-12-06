import pathlib as _pl, os as _os
ROOT=str(_pl.Path(__file__).resolve().parents[2]); SHOTS=_os.path.join(ROOT,'dev','tests','shots'); _os.makedirs(SHOTS,exist_ok=True)
import pathlib
from playwright.sync_api import sync_playwright
stub=pathlib.Path(ROOT+'/dev/tests/stub.js').read_text(); errs=[]
def route(r):
    u=r.request.url
    if 'supabase-js' in u: r.fulfill(status=200,content_type='application/javascript',body=stub)
    elif u.startswith('file://'): r.continue_()
    else: r.abort()
with sync_playwright() as p:
    b=p.chromium.launch(**({'executable_path':_os.environ['CHROME']} if _os.environ.get('CHROME') else {}),args=['--no-sandbox'])
    for name,vp,touch in [('mobile',{'width':390,'height':800},True),('laptop',{'width':1280,'height':720},False),('mid',{'width':1100,'height':800},False)]:
        ctx=b.new_context(viewport=vp,has_touch=touch,is_mobile=touch); pg=ctx.new_page()
        pg.on('pageerror',lambda e:errs.append(name+' '+str(e))); pg.route('**/*',route)
        pg.goto('file://'+ROOT+'/index.html'); pg.wait_for_timeout(500)
        pg.click('[data-welcome-continue]'); pg.wait_for_timeout(600)
        pg.fill('#stack-search','vitamin'); pg.wait_for_timeout(500)
        pg.locator('[data-inline-supp].catalog-row').first.click(); pg.wait_for_timeout(300)
        bx=pg.evaluate("(()=>{const b=document.querySelector('.modal-body');return [b.scrollHeight,b.clientHeight]})()")
        pg.screenshot(path=f'{SHOTS}/{name}-refine.png')
        pg.click('[data-frequency="Once daily"]'); pg.click('[data-usual-time="breakfast"]'); pg.click('[data-purpose="essential"]'); pg.click('[data-confirm-add]'); pg.wait_for_timeout(300)
        ov=pg.evaluate("document.documentElement.scrollWidth>window.innerWidth")
        print(name,'| side:',pg.is_visible('.app-side'),'| rail:',pg.is_visible('.app-rail'),'| modal scroll/client:',bx,'| stack:',pg.evaluate('S.stack.length'),'| h-overflow:',ov)
        pg.screenshot(path=f'{SHOTS}/{name}-stack.png'); ctx.close()
    print('ERRORS:',errs); b.close()
