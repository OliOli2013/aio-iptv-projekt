#!/usr/bin/env python3
"""Read-only browser regression for AIO language as well as reload behavior. Google is mocked."""
import functools
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

http = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(root)))
threading.Thread(target=http.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{http.server_port}'
translate_requests = []
def routes(route):
    req = route.request
    if req.url.startswith('https://translate.google.com/translate_a/element.js?'):
        translate_requests.append(req.url)
        return route.fulfill(content_type='application/javascript', body=(
            'window.google={translate:{TranslateElement:function(){}}};'
            'window.googleTranslateElementInit();'
        ))
    if not req.url.startswith(base+'/') or '/api/' in req.url:
        return route.abort()
    if req.resource_type == 'script' and req.url.split('?')[0].rsplit('/',1)[-1] not in {
        'auto-language.js', 'user-premium.js'
    }:
        return route.abort()
    return route.continue_()

with sync_playwright() as pw:
    executable = os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}),
                               args=['--no-sandbox'])
    for width in [1366,412]:
        context=browser.new_context(locale='en-US',viewport={'width':width,'height':800})
        context.route('**/*',routes)
        page=context.new_page()
        page.goto(base+'/index.html',wait_until='load')
        original=page.locator('html')
        switch=page.locator('[data-aio-language-switch]')
        expect(switch).to_have_text('English (EN)')
        expect(original).to_have_attribute('lang','pl')
        count=len(translate_requests)
        page.evaluate("""() => {
            localStorage.setItem('aio_lang','en');
            localStorage.setItem('aio_privacy_translate_yes_v1','yes');
            document.cookie='googtrans=/pl/en; path=/';
        }""")
        page.reload(wait_until='load')
        expect(original).to_have_attribute('lang','pl')
        assert len(translate_requests)==count
        assert 'googtrans=' not in page.evaluate('document.cookie')
        # Old English links prompt only once. Decline preserves hash + other parameters.
        url=base+'/community.html?lang=en&category=picony#main-content'
        page.goto(url,wait_until='load')
        consent=page.locator('#aio-translation-dialog')
        expect(consent).to_be_visible()
        consent.get_by_role('button',name='Zostań po polsku').click()
        page.reload(wait_until='load')
        expect(consent).not_to_be_visible()
        expect(original).to_have_attribute('lang','pl')
        assert 'lang=' not in page.url and 'category=picony#main-content' in page.url
        assert len(translate_requests)==count
        # Manual opt-in is the only path to Google, and survives navigation.
        switch.click()
        expect(consent).to_be_visible()
        assert len(translate_requests)==count
        consent.get_by_role('button',name='Translate to English').click()
        expect(original).to_have_attribute('lang','en')
        assert len(translate_requests)==count+1
        page.goto(base+'/index.html',wait_until='load')
        expect(original).to_have_attribute('lang','en')
        # Model the redirection/native translator clearing its EN cookie.
        page.evaluate("document.cookie='googtrans=; path=/; max-age=0'")
        n=len(translate_requests)
        page.reload(wait_until='load')
        expect(original).to_have_attribute('lang','pl')
        assert len(translate_requests)==n
        # Explicit Polish also switches an active opt-in to Polish.
        switch.click()
        consent.get_by_role('button',name='Translate to English').click()
        expect(original).to_have_attribute('lang','en')
        page.goto(base+'/cookies.html?lang=pl',wait_until='load')
        expect(original).to_have_attribute('lang','pl')
        page.reload(wait_until='load')
        expect(original).to_have_attribute('lang','pl')
        assert 'lang=' not in page.url
        context.close()
        print(f'{width}px: PL po odświeżeniu i przy starej zgodzie; EN tylko po wyborze; powrót do PL działa')
    browser.close()
http.shutdown()
