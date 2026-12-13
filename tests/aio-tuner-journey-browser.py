#!/usr/bin/env python3
"""Chromium test of the actual local journey UI. No external API or production writes."""
import functools, json, os, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright
ROOT=Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
allowed={'aio-tuner-journey.mjs','aio-tuner-journey-core.mjs','aio-guided-start.mjs','aio-guide-solutions.mjs','aio-list-manifest.mjs','aio-guides-v2.js','aio-orbit.js','aio-orbit-atlas.js'}
def route(r):
    path=urlsplit(r.request.url).path
    if not r.request.url.startswith(base+'/') or path.startswith('/api/'):return r.abort()
    if r.request.resource_type=='script' and path.rsplit('/',1)[-1] not in allowed:return r.abort()
    return r.continue_()
def open_page(page,path):
    page.goto(base+path,wait_until='domcontentloaded')
def scope(page,system,version='8.0.1'):
    page.evaluate("""p=>{localStorage.setItem('aio_tuner_profile_v1',JSON.stringify(p));document.dispatchEvent(new CustomEvent('aio:profile-updated',{detail:p}));}""",{'model':'Fixture tuner','system':system,'systemVersion':version})
with sync_playwright() as pw:
    executable=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}),args=['--no-sandbox'])
    for width,height in [(1366,800),(412,915)]:
        context=browser.new_context(viewport={'width':width,'height':height},service_workers='block')
        context.route('**/*',route)
        page=context.new_page()
        open_page(page,'/start-here.html#plan-tunera')
        plan=page.locator('[data-journey-plan]')
        expect(plan.locator('details[data-stage]')).to_have_count(8)
        expect(plan.locator('[data-journey-task]')).to_have_count(23)
        expect(plan.locator('[data-command-file]')).to_be_disabled()
        scope(page,'OpenATV')
        expect(plan.locator('[data-journey-profile]')).to_contain_text('OpenATV')
        expect(plan.locator('[data-journey-count]')).to_have_text('0 / 23 zadań · 0 / 8 etapów')
        plan.locator('[data-journey-task="model"]').check()
        expect(plan.locator('[data-journey-count]')).to_contain_text('1 / 23')
        expect(plan.locator('[data-journey-task="model"]')).to_be_checked()
        expect(plan.locator('[data-journey-next]')).to_contain_text('Sprawdziłem obsługę głowic')
        # Open another stage and verify manual progress survives a page reload.
        plan.locator('details[data-stage="prepare"] summary').click()
        plan.locator('[data-journey-task="prebackup"]').check()
        expect(plan.locator('[data-journey-count]')).to_contain_text('2 / 23')
        page.reload(wait_until='domcontentloaded')
        expect(plan.locator('[data-journey-count]')).to_contain_text('2 / 23')
        # Verify the profile-aware command generator; no actual device requests are made.
        field=plan.locator('[data-command-file]')
        field.fill('test.ipk')
        expect(plan.locator('[data-command-copy]')).to_be_disabled()
        plan.locator('[data-command-confirm]').check()
        expect(plan.locator('[data-command-output]')).to_have_text('opkg install /tmp/test.ipk')
        field.fill('test;id.ipk')
        expect(plan.locator('[data-command-copy]')).to_be_disabled()
        scope(page,'DreamOS')
        expect(plan.locator('[data-journey-count]')).to_contain_text('0 / 23')
        expect(field).to_have_value('')
        expect(plan.locator('[data-command-confirm]')).not_to_be_checked()
        field.fill('test.deb');plan.locator('[data-command-confirm]').check()
        expect(plan.locator('[data-command-output]')).to_have_text('dpkg -i /tmp/test.deb')
        scope(page,'OpenATV')
        expect(plan.locator('[data-journey-count]')).to_contain_text('2 / 23')
        scope(page,'OpenATV','8.1')
        expect(plan.locator('[data-journey-count]')).to_contain_text('0 / 23')
        scope(page,'OpenATV')
        open_page(page,'/index.html')
        expect(page.locator('[data-journey-summary]')).to_contain_text('2 / 23')
        expect(page.locator('[data-journey-summary] a')).to_have_attribute('href','start-here.html#plan-tunera')
        open_page(page,'/my-tuner.html')
        expect(page.locator('[data-journey-summary]')).to_contain_text('2 / 23')
        open_page(page,'/start-here.html#pomoc-z-tunerem')
        page.locator('#start-symptom').select_option('network')
        expect(page.locator('[data-start-diagnostic-question]')).to_contain_text('adres IP')
        page.locator('#start-diagnostic-answer').select_option('no')
        expect(page.locator('[data-start-diagnostic-copy]')).to_contain_text('DHCP')
        page.locator('#start-diagnostic-answer').select_option('yes')
        expect(page.locator('[data-start-diagnostic-copy]')).to_contain_text('OpenWebif')
        page.locator('#start-symptom').select_option('epg')
        expect(page.locator('[data-start-diagnostic-result]')).to_be_hidden()
        open_page(page,'/guides.html?system=dreamos')
        expect(page.locator('#aioGuideSystem')).to_have_value('dreamos')
        expect(page.locator('.choice-card[href="guide-system-dreamos.html"]')).to_be_visible()
        expect(page.locator('.choice-card[href="guide-system-openatv.html"]')).to_be_hidden()
        expect(page.locator('.choice-card[href="guide-instalacja-pakietow-enigma2.html#instalacja-ipk-terminal"]')).to_be_hidden()
        expect(page.locator('.choice-card[href="guide-instalacja-pakietow-enigma2.html#instalacja-deb"]')).to_be_visible()
        open_page(page,'/start-here.html#plan-tunera')
        box=page.locator('[data-journey-plan]').bounding_box()
        assert box['x']>=-2 and box['x']+box['width']<=width+2,(width,box)
        page.on('dialog',lambda dialog:dialog.accept())
        page.locator('[data-journey-reset]').click()
        expect(page.locator('[data-journey-count]')).to_contain_text('0 / 23')
        context.close()
        print(f'AIO Tuner Journey {width}x{height}: profile isolation, progress, command guards, diagnosis, system filter, reset PASS')
    browser.close()
server.shutdown()
