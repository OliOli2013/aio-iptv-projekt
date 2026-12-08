#!/usr/bin/env python3
"""Computed CSS tests, using real local templates and their actual styles, no API/login."""
from pathlib import Path
import functools, threading, os
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
http=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root)))
threading.Thread(target=http.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{http.server_port}'
expected={'panel':'rgb(33, 29, 46)','raised':'rgb(41, 35, 55)','deep':'rgb(21, 18, 31)','accent':'rgb(255, 184, 136)'}
checks=0
def route(r):
    if not r.request.url.startswith(base+'/') or r.request.resource_type=='script': return r.abort()
    return r.continue_()
def color(p,selector,kind):
    global checks
    loc=p.locator(selector).first
    assert loc.count(),selector
    actual=loc.evaluate('(e)=>getComputedStyle(e).backgroundColor')
    assert actual==expected[kind],(selector,actual,expected[kind])
    checks+=1
def catalog_card(p,selector,wash,accent):
    global checks
    loc=p.locator(selector).first
    assert loc.count(),selector
    actual=loc.evaluate('''(e)=>{
        const cs=getComputedStyle(e);
        return [cs.backgroundImage,cs.borderInlineStartColor,cs.borderInlineStartWidth];
    }''')
    wanted=[f'linear-gradient(145deg, {wash}, rgb(26, 25, 39) 75%)',accent,'3px']
    assert actual==wanted,(selector,actual,wanted)
    checks+=1
def fits(p,selector):
    global checks
    loc=p.locator(selector).first
    assert loc.count(),selector
    assert loc.evaluate('(e)=>{const b=e.getBoundingClientRect();return b.width>0&&b.left>=-2&&b.right<=document.documentElement.clientWidth+2}'),selector
    checks+=1
try:
    with sync_playwright() as pw:
        exe=os.environ.get('CHROMIUM_BIN')
        browser=pw.chromium.launch(headless=True,**({'executable_path':exe} if exe else {}),args=['--no-sandbox'])
        for w in [390,760,1440]:
            p=browser.new_page(viewport={'width':w,'height':900});p.route('**/*',route)
            p.goto(base+'/ai-chat.html',wait_until='load')
            for sel,kind in [('.ai-chat-v2-panel','panel'),('.chat-messages','panel'),('.ai-chat-v2-mini','raised'),('.ai-chat-v2-prompt','raised'),('.ai-chat-v2-form textarea','deep'),('.ai-chat-v2-form .button','accent')]: color(p,sel,kind)
            fits(p,'.ai-chat-v2-form textarea')
            p.locator('#aiChatStatus').evaluate('(e)=>e.dataset.state="online"')
            assert p.locator('#aiChatStatus').evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgb(13, 51, 43)';checks+=1
            p.goto(base+'/guides.html',wait_until='load')
            for sel in ('.aio-guides-v2-search','.module'): color(p,sel,'panel')
            catalog_card(p,'.aio-guides-v2-quick a[data-aio-guide-tone="packages"]',
                         'rgb(60, 43, 38)','rgb(255, 193, 132)')
            catalog_card(p,'[data-guides-v2-group] .choice-card[data-guides-v2-topic="start"]',
                         'rgb(32, 49, 68)','rgb(156, 206, 255)')
            fits(p,'.aio-guides-v2-search');fits(p,'.aio-guides-v2-quick a')
            p.close()
        browser.close()
finally:
    http.shutdown()
print(f'PASS: {checks} kontroli rzeczywistych szablonów AI Chat/Poradniki, kolorów i geometrii.')
