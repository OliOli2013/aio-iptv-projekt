#!/usr/bin/env python3
"""Chromium smoke: actual checkout HTML/CSS and Orbit JS, synthetic authorized owner.
No external API calls, no production login, no real administrative data.
Other scripts are deliberately blocked to test presentation independently.
"""
import re, sys, os, threading, functools
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import expect, sync_playwright
root=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path.split('?')[0]=='/__fixture_owner':
            raw=(root/'functions/_owner_hub_markup.js').read_text(encoding='utf-8')
            html=raw.split('String.raw`',1)[1].rsplit('`;',1)[0]
            # Simulate the layout AFTER successful owner authorization only in local fixture.
            html=html.replace('id="oh-app" hidden','id="oh-app"',1).replace('id="oh-guard"','id="oh-guard" hidden',1)
            b=html.encode();self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(b)));self.end_headers();self.wfile.write(b);return
        return super().do_GET()
http=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)))
threading.Thread(target=http.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{http.server_port}'
allowed={'aio-orbit.js','aio-orbit-atlas.js','aio-my-updates.mjs','aio-ia-core-v1.mjs'}
def route(r):
    url=r.request.url
    if not url.startswith(base+'/') or (r.request.resource_type=='script' and url.split('?')[0].rsplit('/',1)[-1] not in allowed): return r.abort()
    return r.continue_()
def open_page(p,url):
    p.goto(base+url,wait_until='domcontentloaded',timeout=20000)
    p.wait_for_timeout(120)

def fits(p,sel,tolerance=2):
    return p.locator(sel).first.evaluate('''(e,t)=>{const b=e.getBoundingClientRect();return b.width>0 && b.left>=-t && b.right<=document.documentElement.clientWidth+t;}''',tolerance)

def verify_watched_releases(page, width):
    release = {'id': 'aio-panel', 'name': 'AIO Panel', 'category': 'Wtyczka Enigma2',
               'page': 'plugin-aio-panel.html', 'version': '18.2.1'}
    page.route(base+'/data/aio-catalog-v1.json', lambda intercept: intercept.fulfill(json={'projects': [release]}))
    open_page(page, '/index.html')
    banner = page.locator('[data-my-updates-home]')
    banner.get_by_role('link', name='Wybierz wtyczki').click()
    panel = page.locator('#moje-aktualizacje')
    panel.get_by_label('Wtyczka lub skórka').select_option('aio-panel')
    panel.get_by_role('button', name='Obserwuj wydania').click()
    expect(panel.get_by_text('Obserwujesz wydania', exact=True)).to_be_visible()

    release['version'] = '18.3.0'
    open_page(page, '/index.html')
    expect(banner.get_by_text('Projekty do sprawdzenia (1)', exact=True)).to_be_visible()
    assert fits(page, '[data-my-updates-home]'), ('updates home overflow', width)
    banner.get_by_role('link', name='Otwórz listę').click()
    expect(panel.get_by_text('Zmiana wydania w katalogu', exact=True)).to_be_visible()
    panel.get_by_role('button', name='Oznacz wydanie AIO Panel jako sprawdzone').click()
    expect(panel.get_by_text('Obserwujesz wydania', exact=True)).to_be_visible()

    panel.get_by_role('button', name='Zmień zapisaną wersję AIO Panel').click()
    panel.get_by_label('Zainstalowana wersja (opcjonalnie)').fill('18.0.0')
    panel.get_by_role('button', name='Zapisz wersję').click()
    expect(panel.get_by_text('Nowsza wersja w katalogu', exact=True)).to_be_visible()
    assert fits(page, '.aio-updates-card'), ('updates card overflow', width)
    panel.get_by_role('button', name='Usuń AIO Panel z obserwowanych').click()
    page.reload(wait_until='domcontentloaded')
    expect(panel.get_by_text('Brak obserwowanych projektów.', exact=True)).to_be_visible()

checks=0
with sync_playwright() as pw:
    exe=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':exe} if exe else {}),args=['--no-sandbox'])
    for w in [320,390,600,760,1024,1440,1920]:
        p=browser.new_page(viewport={'width':w,'height':900});p.route('**/*',route)
        open_page(p,'/index.html')
        assert p.locator('.ao-launch > .aio-v2-searchbox').count()==1,w
        assert fits(p,'.ao-launch > .aio-v2-searchbox'),('search overflow',w)
        if w<=760:
            launch=p.locator('.ao-launch').bounding_box();search=p.locator('.ao-launch > .aio-v2-searchbox').bounding_box();atlas=p.locator('.ao-launch-atlas').bounding_box()
            assert abs(search['width']-launch['width'])<3,('search width',w,search,launch)
            assert search['y']>=atlas['y']+atlas['height']-1,('stack',w)
            assert p.locator('.ao-launch > .aio-v2-searchbox').evaluate('(e)=>getComputedStyle(e).gridArea')=='auto',w
        checks+=1
        # Atlas opens via the actual JS and remains inside the viewport.
        p.locator('.ao-launch-atlas').click(timeout=5000)
        p.locator('dialog.ao-atlas-dialog[open]').wait_for(timeout=5000)
        assert fits(p,'dialog.ao-atlas-dialog'),('atlas',w)
        p.locator('.ao-atlas-close').click(timeout=5000)
        checks+=1
        open_page(p,'/__fixture_owner')
        p.locator('.oh-main > .ao-routebar').wait_for(timeout=5000)
        assert p.locator('#oh-app > *').count()==2,('owner direct children',w)
        # Simulate the dashboard ready state without loading production admin data.
        p.evaluate('''()=>{document.documentElement.dataset.aopV3='ready';document.documentElement.dataset.aopV4='simple';const content=document.querySelector('.oh-content');const shell=document.createElement('div');shell.id='aop-v3';shell.className='aop-shell';const section=document.createElement('section');section.className='aop5-intro';section.textContent='Pulpit właściciela – fixture';shell.append(section);content.append(shell);}''')
        assert fits(p,'.oh-main'),('owner main overflow',w)
        main=p.locator('.oh-main').bounding_box();side=p.locator('.oh-sidebar').bounding_box();bar=p.locator('.oh-main > .ao-routebar').bounding_box()
        if w>760:
            assert main['x']>=side['x']+side['width']-2 and abs(main['y']-side['y'])<3,('owner grid',w,main,side)
            assert bar['y']<150,('owner route bar displaced',w,bar)
        assert fits(p,'.aop5-intro'),('owner dashboard overflow',w)
        checks+=1;p.close()
    # Audit representative actual templates at mobile/desktop. Report, rather than hide,
    # remaining overflow in third-party content or legacy components not instantiated here.
    candidates=['downloads.html','projects-aio.html','community.html','guides.html','konto.html','ecosystem.html','studio.html','access.html','aio-security-center.html','community-admin.html','aio-hub-radio.html']
    warnings=[]
    for w in [390,1440]:
        p=browser.new_page(viewport={'width':w,'height':900});p.route('**/*',route)
        for name in candidates:
            open_page(p,'/'+name)
            if p.locator('.ao-routebar').count()>1: raise AssertionError(('duplicate routebar',name,w))
            over=p.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
            if over>3: warnings.append(f'{name} {w}px: +{over}px')
            checks+=1
        verify_watched_releases(p,w)
        checks+=1
        p.close()
    browser.close()
http.shutdown()
print(f'PASS: {checks} kontrolowanych scenariuszy Chromium. Pozostałe ostrzeżenia szerokości (jeżeli są):')
for w in warnings: print('WARN:',w)
