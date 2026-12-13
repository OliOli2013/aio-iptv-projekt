#!/usr/bin/env python3
"""Render actual pages offline. No production traffic or authentication."""
import functools,os,threading,json
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import expect,sync_playwright
ROOT=Path(__file__).resolve().parents[1]
BRANDS=json.loads((ROOT/'data/academy-system-branding.json').read_text())
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
allowed={'aio-academy-branding-v1.js','aio-orbit.js','aio-orbit-atlas.js','aio-guides-v2.js','aio-orbit-reader.js'}
def route(r):
    path=urlsplit(r.request.url).path
    if not r.request.url.startswith(base+'/'):return r.abort()
    if path.startswith('/api/'):return r.fulfill(status=401,json={'ok':False,'authenticated':False})
    if r.request.resource_type=='script' and path.rsplit('/',1)[-1] not in allowed:return r.abort()
    return r.continue_()
def box(e):
    b=e.bounding_box();assert b and b['width']>0 and b['height']>0;return b
def within(e,outer):
    b=box(e);a=box(outer);assert b['x']>=a['x']-2 and b['x']+b['width']<=a['x']+a['width']+2,(b,a)
def image_ok(page,frame,brand):
    img=frame.locator('img')
    if brand['local']:
        expect(img).to_be_visible()
        expect(img).to_have_js_property('complete',True)
        assert img.evaluate('e=>e.naturalWidth>0'),img.get_attribute('src')
        assert img.evaluate('e=>getComputedStyle(e).objectFit')=='contain'
    else:
        expect(img).to_be_hidden()
        expect(frame.locator('.aio-system-art-fallback')).to_be_visible()
with sync_playwright() as pw:
    executable=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}),args=['--no-sandbox'])
    for width in [320,390,768,1024,1366,1920]:
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',reduced_motion='reduce')
        ctx.route('**/*',route);page=ctx.new_page()
        for id,brand in BRANDS.items():
            page.goto(base+f'/guide-system-{id}.html',wait_until='domcontentloaded')
            hero=page.locator('.aio-system-branded-hero')
            expect(hero.locator('h1')).to_contain_text(brand['name'])
            frame=hero.locator('.aio-system-art-hero')
            try:
                image_ok(page,frame,brand);within(frame,hero);within(hero.locator('h1'),hero)
            except Exception:
                print('Brand layout diagnostics',id,width,page.evaluate("""()=>Object.fromEntries(['.aio-system-branded-hero','.aio-system-brand-figure','.aio-system-art-hero','.aio-system-art-hero img'].map(s=>{let e=document.querySelector(s),c=getComputedStyle(e),b=e.getBoundingClientRect();return [s,{display:c.display,visibility:c.visibility,width:b.width,height:b.height,hidden:e.hidden,naturalWidth:e.naturalWidth}]}))"""),flush=True)
                raise
            assert 'orbit-bands' not in hero.evaluate('e=>getComputedStyle(e).backgroundImage'),(id,width)
            b=box(hero);assert b['x']>=-2 and b['x']+b['width']<=width+2,(id,width,b)
            fig=box(hero.locator('figure'));copy=box(hero.locator('h1'))
            if width>1050:assert fig['x']>copy['x']+copy['width']-3,(id,width,fig,copy)
            else:assert fig['y']>copy['y']+copy['height']-3,(id,width,fig,copy)
            expect(hero.get_by_role('link',name='Źródło grafiki ↗')).to_be_visible()
        for name in ['index.html','guides.html']:
            page.goto(base+'/'+name,wait_until='domcontentloaded')
            frames=page.locator('.aio-system-art-mini')
            expect(frames).to_have_count(8)
            for id,brand in BRANDS.items():
                frame=page.locator(f'.aio-system-art-mini[data-system-art="{id}"]')
                frame.scroll_into_view_if_needed();image_ok(page,frame,brand)
                within(frame,frame.locator('..'))
            if name=='guides.html':
                page.locator('#aioGuideSystem').select_option('openvix')
                expect(page.locator('#systemy-enigma2 .choice-card:not([hidden])')).to_have_count(1)
                expect(page.locator('#systemy-enigma2 .choice-card:not([hidden])')).to_have_attribute('data-guide-system','openvix')
        ctx.close();print(f'Academy branding {width}px: 8 heroes + 2 pickers, artwork, geometry and filter PASS',flush=True)
    # Force one real local asset to fail; preserve the name and navigation.
    ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
    ctx.route('**/*',route);ctx.route('**/assets/img/academy/systems/openpli-bootlogo.webp',lambda r:r.abort())
    page=ctx.new_page();page.goto(base+'/guide-system-openpli.html',wait_until='domcontentloaded')
    expect(page.locator('.aio-system-art-hero img')).to_be_hidden()
    expect(page.locator('.aio-system-art-hero .aio-system-art-fallback')).to_have_text('OpenPLi')
    expect(page.locator('.aio-system-art-hero .aio-system-art-fallback')).to_be_visible()
    ctx.close();browser.close()
server.shutdown()
