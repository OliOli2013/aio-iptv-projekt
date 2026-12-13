#!/usr/bin/env python3
"""Offline home page tests. Production is never contacted."""
import functools,os,threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import expect,sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
allowed={'aio-live-v1.mjs','aio-command-catalog.mjs','aio-home-v2.js','aio-home-releases.js','aio-home-signal.mjs','aio-list-manifest.mjs','aio-orbit.js','aio-orbit-atlas.js','aio-guided-start.mjs','aio-guide-solutions.mjs','aio-tuner-journey-core.mjs','aio-tuner-journey.mjs','aio-my-updates.mjs'}
def route(r):
    url=r.request.url;path=urlsplit(url).path
    if not url.startswith(base+'/'):return r.abort()
    if path.startswith('/api/'):
        assert r.request.method=='GET',r.request.method
        if path=='/api/community':
            q=parse_qs(urlsplit(url).query)
            p={'id':'fixture-gallery','title':'AIO GALERIA — tuner testowy','category':'skorki','attachments':[{'url':'/api/community-media?key=fixture'}],'teaser':False}
            rows=[p,{**p,'id':'private','title':'AIO GALERIA — ukryty','teaser':True}] if q.get('search')==['AIO GALERIA'] else [{'id':'fixture-post','title':'Nowy wpis testowy','content':'Dyskusja','kind':'official','author':{'display_name':'Fixture'}}]
            return r.fulfill(json={'ok':True,'rows':rows})
        if path=='/api/community-media':return r.fulfill(path=str(ROOT/'assets/img/neoradio-3.3.0/studio-hd.jpg'),content_type='image/jpeg')
        return r.fulfill(status=503,json={'ok':False})
    if r.request.resource_type=='script' and path.rsplit('/',1)[-1] not in allowed:return r.abort()
    return r.continue_()
with sync_playwright() as pw:
    executable=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}),args=['--no-sandbox'])
    for width in [320,390,412,1366]:
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',reduced_motion='reduce')
        ctx.route('**/*',route);page=ctx.new_page()
        page.goto(base+'/index.html',wait_until='domcontentloaded')
        hero=page.locator('.ao-home-stage')
        expect(hero.locator('h1')).to_contain_text('Odkrywaj.')
        expect(hero.locator('.aio-live-intents a')).to_have_count(4)
        assert page.locator('#centrum-tunera').bounding_box()['y']>page.locator('.aio-v2-community-section').bounding_box()['y']
        for selector in ['.aio-live-intents','#magazyn-aio','#laboratorium-aio','#spolecznosc-inspiracje','#centrum-tunera']:
            box=page.locator(selector).bounding_box();assert box and box['x']>=-2 and box['x']+box['width']<=width+2,(selector,width,box)
        for icon in page.locator('#centrum-tunera svg,.aio-start-home svg').all():
            box=icon.bounding_box();assert box and box['width']<=26 and box['height']<=26,(width,box)
        expect(page.locator('[data-live-release-position]')).to_have_text('1 / 6')
        page.locator('[data-live-release-next]').click()
        expect(page.locator('[data-live-release-position]')).to_have_text('2 / 6')
        expect(page.locator('.aio-home-releases__card[data-current]')).to_contain_text('NeoRadio')
        tip=page.locator('[data-live-tip-title]');before=tip.text_content()
        page.locator('[data-live-tip-next]').click()
        assert tip.text_content()!=before
        expect(page.locator('[data-live-projects]')).to_contain_text('AIO Napisy PL')
        expect(page.locator('[data-live-lab]')).to_contain_text('AIO Napisy PL')
        page.locator('[data-live-gallery]').scroll_into_view_if_needed()
        expect(page.locator('[data-live-gallery]')).to_contain_text('tuner testowy')
        expect(page.locator('[data-live-gallery]')).not_to_contain_text('ukryty')
        expect(page.locator('[data-live-gallery] img')).to_have_count(1)
        page.locator('[data-live-survey] input[value="OpenPLi"]').check()
        page.locator('[data-live-survey] button').click()
        page.wait_for_url('**/community.html#nowy-wpis')
        draft=page.evaluate("JSON.parse(sessionStorage.getItem('aio:community-problem-draft:v1'))")
        assert draft['category']=='testy' and draft['postType']=='discussion' and 'OpenPLi' in draft['title'],draft
        page.goto(base+'/index.html',wait_until='domcontentloaded')
        page.locator('[data-live-gallery-draft]').click()
        page.wait_for_url('**/community.html#nowy-wpis')
        draft=page.evaluate("JSON.parse(sessionStorage.getItem('aio:community-problem-draft:v1'))")
        assert draft['category']=='skorki' and draft['title'].startswith('AIO GALERIA')
        ctx.close()
        print(f'AIO LIVE {width}px: layout, bounded SVGs, editorial carousel, tip, catalog, gallery privacy and survey draft PASS')
    browser.close()
server.shutdown()
