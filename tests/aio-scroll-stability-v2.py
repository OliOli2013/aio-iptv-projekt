"""Chromium regression for owner modules and account deep links, synthetic data only."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = "http://aio-scroll.test"
owner = """<!doctype html><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/assets/css/aio-owner-desk-v3.css">
<div style="height:300px">Header</div>
<div id="oh-app" class="oh-app"><aside class="oh-sidebar"><div class="oh-sidebottom"></div></aside>
<div class="oh-content"></div></div><div style="height:1800px">Footer margin</div>
<script src="/assets/js/aio-owner-desk-v3.js"></script>"""
child = """<!doctype html><main id="main-content"><input id="edit" value="test">
<div id="body" style="height:1600px">Data</div></main>"""
account = """<!doctype html><div style="height:500px"></div><main class="a2-main">
<button data-a2-tab="account">Konto</button><button data-a2-tab="mail">Mail</button>
<section data-a2-panel="account">Konto</section><section id="aio-messages" data-a2-panel="mail">
<div data-a2-mail-list></div><div data-a2-post-list></div><p data-a2-mail-status></p><p data-a2-post-status></p>
<button data-a2-more></button><span data-a2-mail-count></span><span data-a2-post-count></span>
<div data-a2-mail-nav></div></section></main><div style="height:1800px"></div>
<script src="/assets/js/aio-account-dashboard-v2.js"></script>"""

def route(r):
    path=r.request.url.split(ORIGIN,1)[-1].split('?',1)[0].split('#',1)[0]
    if path == '/owner': return r.fulfill(body=owner,content_type='text/html')
    if path == '/community-admin.html': return r.fulfill(body=child,content_type='text/html')
    if path == '/account': return r.fulfill(body=account,content_type='text/html')
    if path == '/api/community-auth': return r.fulfill(json={'authenticated':True,'user':{'is_owner':True},'email_verified':True})
    if path.startswith('/api/'): return r.fulfill(json={'ok':True})
    if path.startswith('/assets/'):
        f=ROOT/path.lstrip('/')
        if f.is_file():return r.fulfill(body=f.read_bytes(),content_type='text/css' if f.suffix=='.css' else 'application/javascript')
    return r.fulfill(status=404,body='')

with sync_playwright() as pw:
    executable=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(executable_path=executable, args=['--no-sandbox'])
    for width,height in [(1280,800),(390,844)]:
        page=browser.new_page(viewport={'width':width,'height':height})
        page.route(ORIGIN+'/**',route)
        page.goto(ORIGIN+'/owner#panel=users')
        page.locator('.aop-frame').wait_for()
        frame=page.frame_locator('.aop-frame')
        frame.locator('#edit').wait_for()
        page.evaluate('window.scrollTo(0, 250)')
        before=page.evaluate('window.scrollY')
        original=page.locator('.aop-frame').bounding_box()['height']
        for n in (2600, 400, 1800):
            frame.locator('#body').evaluate('(el,n)=>el.style.height=n+"px"',n)
            page.wait_for_timeout(650)
            assert page.locator('.aop-frame').bounding_box()['height']==original
            assert abs(page.evaluate('window.scrollY')-before)<=1
        page.goto(ORIGIN+'/account#aio-messages')
        page.locator('[data-a2-panel="mail"]').wait_for()
        page.evaluate('window.scrollTo(0, 900)')
        before=page.evaluate('window.scrollY')
        for _ in range(3):
            page.evaluate("document.dispatchEvent(new Event('aio-account-v2-state'))")
            page.wait_for_timeout(70)
        assert abs(page.evaluate('window.scrollY')-before)<=1
        page.locator('[data-a2-tab="account"]').click()
        assert page.locator('[data-a2-panel="account"]').is_visible()
        page.close()
    browser.close()
print('AIO SCROLL STABILITY V2: PASS (desktop/mobile, background changes, account events)')
