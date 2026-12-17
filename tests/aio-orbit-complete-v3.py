#!/usr/bin/env python3
"""Focused regressions, executable on actual checkout; no external service calls."""
from pathlib import Path
import re, os
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
# In the installation package only, use the actual fragment that will be installed.
local=Path(__file__).resolve().parent
if (local/'frame-functions.js').exists():
    frame=(local/'frame-functions.js').read_text();css=(local/'THEME.css').read_text(); desk_css=''
else:
    desk=(root/'assets/js/aio-owner-desk-v3.js').read_text()
    assert 'function fitFrame(' not in desk and 'frameTimer' not in desk
    frame=None
    desk_css=(root/'assets/css/aio-owner-desk-v3.css').read_text()
    css=(root/'assets/css/aio-orbit.css').read_text().split("/* AIO Orbit Theme V2",1)[0]
    guides=(root/'guides.html').read_text()
    assert 'data-hub-filter' not in guides and 'id="aioGuidesV2Search"' in guides
    bell=(root/'assets/js/aio-owner-bell-v1.js').read_text()
    assert "new URLSearchParams(location.search).get('widok')!=='administracja'" in bell
    badge=(root/'assets/js/aio-owner-messages-badge-v1.js').read_text()
    href=re.search(r"link\.href='(.*?)'",badge)
    assert href and href.group(1)=='/konto.html?widok=konto#aio-messages'
legacy='''body.aio-orbit-site{--bg:#061923;--panel:#103342;--text:#fff;margin:0} .vars{background:var(--panel)} .aio-chat-window,.aou-detail,.aio-chat-bubble,.aio-chat-actions button{background:#0b3040!important;color:#c9edf5!important;border:1px solid #315d70} .aio-chat-actions button.danger{background:#791c2f!important} .a2-tab{background:#143f3c!important} .qr-panel{background:white!important} .ai-chat-v2-status[data-state=online]{background:#0d332b} .ai-chat-v2-status[data-state=offline]{background:#35191d} [hidden]{display:none!important} iframe{display:block;width:100%;height:850px;min-height:690px;border:0}'''
tokens='''body.aio-orbit-site{--ot-bg:#15121f;--ot-panel:#211d2e;--ot-raised:#292337;--ot-control:#30283b;--ot-hover:#3c3047;--ot-line:#56495f;--ot-text:#f6f1e9;--ot-muted:#c7bfd1;--ot-accent:#ffb888;--ot-on-accent:#251827;--ot-focus:#a9e3f2}'''
html='''<main><div class="vars">Variables</div><div class="aio-chat-window">Chat</div><div class="aou-detail">Owner</div><div class="aio-chat-bubble">Other</div><div class="aio-chat-message is-mine"><div class="aio-chat-bubble">Me</div></div><div class="aio-chat-actions"><button>Neutral</button><button class="danger">Danger</button></div><button class="a2-tab">Account</button><div class="qr-panel">QR</div><p class="ai-chat-v2-status" data-state="online">OK</p><div id="oh-app" hidden>Private</div><iframe class="aop-frame" id="frame"></iframe></main>'''
checks=0
with sync_playwright() as pw:
    exe=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':exe} if exe else {}),args=['--no-sandbox'])
    for w in [320,390,760,1024,1440,1920]:
        page=browser.new_page(viewport={'width':w,'height':900});page.set_content(f'<html data-orbit-family="owner" data-aop-v3="ready"><head><style>{legacy}</style><style>{tokens}</style><style>{css}</style><style>{desk_css}</style></head><body class="aio-orbit-site">{html}</body></html>')
        for selector,col in {'.vars':'rgb(33, 29, 46)','.aio-chat-window':'rgb(33, 29, 46)','.aou-detail':'rgb(33, 29, 46)','.aio-chat-bubble':'rgb(41, 35, 55)','.is-mine .aio-chat-bubble':'rgb(70, 50, 68)','.aio-chat-actions button:not(.danger)':'rgb(41, 35, 55)','.aio-chat-actions .danger':'rgb(121, 28, 47)','.a2-tab':'rgb(20, 63, 60)','.qr-panel':'rgb(255, 255, 255)','.ai-chat-v2-status':'rgb(13, 51, 43)'}.items():
            value=page.locator(selector).first.evaluate('(e)=>getComputedStyle(e).backgroundColor');assert value==col,(w,selector,value,col);checks+=1
        assert not page.locator('#oh-app').is_visible();checks+=1
        # The production iframe keeps a fixed, viewport-relative height. Changes
        # inside the child must never collapse the parent or shift its scroll.
        if frame is None:
            page.evaluate("""()=>{const f=document.querySelector('#frame');
                f.contentDocument.body.style.margin='0';
                f.contentDocument.body.innerHTML='<div id="content" style="height:1200px"></div>';
                const filler=document.createElement('div');filler.style.height='2000px';
                document.body.append(filler);window.scrollTo(0,200);}""")
            expected=page.locator('#frame').evaluate('(e)=>e.clientHeight')
            before=page.evaluate('window.scrollY')
            assert 320 <= expected <= 850,(w,expected);checks+=1
            for h in (220,2500,12000,700,1200):
                page.evaluate('(h)=>{document.querySelector("#frame").contentDocument.querySelector("#content").style.height=h+"px";}',h)
                page.wait_for_timeout(200)
                assert page.locator('#frame').evaluate('(e)=>e.clientHeight')==expected,(w,h)
                assert abs(page.evaluate('window.scrollY')-before)<=1,(w,h);checks+=2
        else:
            # Actual browser layout, repeated measure, grow, shrink, stale frame, max cap.
            page.evaluate('''()=>{const f=document.querySelector('#frame');f.contentDocument.body.style.margin='0';f.contentDocument.body.innerHTML='<div id="content" style="height:1200px"></div>'; }''')
            page.evaluate('''()=>{ let iframe=document.querySelector('#frame'),frameTimer=null; '''+frame+''' window.measure=()=>fitFrame(iframe);window.measureStale=()=>fitFrame(document.createElement('iframe')); }''')
            for i in range(8):
                page.evaluate('window.measure()');assert page.locator('#frame').evaluate('(e)=>e.clientHeight')==1200,(w,i);checks+=1
            for h,expect in [(220,690),(2500,2500),(12000,8000),(700,700)]:
                page.evaluate('(h)=>{document.querySelector("#frame").contentDocument.querySelector("#content").style.height=h+"px";window.measure();}',h)
                assert page.locator('#frame').evaluate('(e)=>e.clientHeight')==expect,(w,h);checks+=1
            page.evaluate('window.measureStale()');assert page.locator('#frame').evaluate('(e)=>e.clientHeight')==700;checks+=1
        page.close()
    browser.close()
print(f'PASS: {checks} kontroli CSS, stanów, bramki owner i stabilności iframe w Chromium.')

