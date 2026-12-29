#!/usr/bin/env python3
"""Actual Chromium layouts, offline fixtures. No production API calls."""
import functools,json,os,threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit
from playwright.sync_api import expect,sync_playwright
ROOT=Path(__file__).resolve().parents[1]
projects=json.loads((ROOT/'data/projects.json').read_text(encoding='utf-8'))
panel_project=next(p for p in projects if p['id']=='aio-panel')
class Handler(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
    def do_GET(self):
        if urlsplit(self.path).path=='/owner-hub':
            html=(ROOT/'functions/_owner_hub_markup.js').read_text().split('String.raw`',1)[1].rsplit('`;',1)[0].encode()
            self.send_response(200);self.send_header('Content-Type','text/html; charset=utf-8');self.send_header('Content-Length',str(len(html)));self.end_headers();self.wfile.write(html);return
        super().do_GET()
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(ROOT)))
threading.Thread(target=server.serve_forever,daemon=True).start()
base=f'http://127.0.0.1:{server.server_port}'
allowed={'aio-orbit.js','aio-orbit-atlas.js','aio-tuner-journey.mjs','aio-tuner-journey-core.mjs','aio-guided-start.mjs','aio-guide-solutions.mjs','aio-list-manifest.mjs','aio-my-updates.mjs','aio-ia-core-v1.mjs','aio-projects-hub-v1.js','aio-command-catalog.mjs','aio-download-groups-v1.js','aio-orbit-compare.mjs','aio-catalog-edition.mjs','owner-hub.js','aio-owner-tools-catalog-v1.js','aio-owner-desk-v3.js','aio-owner-center.js','aio-owner-focus.js','aio-owner-focus-v5.js','aio-owner-layout-v4.js'}
allowed.update({'aio-owner-attention-markers-v1.js','aio-owner-unified-shortcut-v1.js','aio-owner-core-preview-v1.js'})
def route(r,owner=False,fail_downloads=False):
    path=urlsplit(r.request.url).path
    if not r.request.url.startswith(base+'/'):return r.abort()
    if owner and path=='/aio-owner-cleanup-once':
        return r.fulfill(body='<section id="alerty">Fixture</section>',content_type='text/html')
    if path.startswith('/api/'):
        if r.request.method!='GET':raise AssertionError('Unexpected write: '+r.request.url)
        if path=='/api/community-auth':return r.fulfill(json={'ok':True,'authenticated':owner,'email_verified':owner,'user':{'is_owner':owner,'display_name':'Fixture','role':'admin' if owner else 'user'}})
        if owner and path=='/api/community' and 'action=admin&tab=pending' in r.request.url:
            if fail_downloads:return r.fulfill(status=503,json={'ok':False})
            return r.fulfill(json={'ok':True,'stats':{'pending':3,'reports':0,'password_resets':1}})
        if owner and path=='/api/aio-owner-attention':
            if fail_downloads:return r.fulfill(status=503,json={'ok':False})
            return r.fulfill(json={'ok':True,'complete':True,'items':[
                {'id':'message-ack','count':1,'priority':'normal'},
                {'id':'session-alerts','count':2,'priority':'high','href':'https://example.invalid/'},
                {'id':'unknown','count':1,'priority':'high'}],
                'audit_warnings':['Test raportu']})
        if owner and path=='/api/owner-downloads':
            if fail_downloads:return r.fulfill(status=503,json={'ok':False})
            return r.fulfill(json={'ok':True,'totals':{'issued':14,'direct':5,'handoffs':9,'active_grants':2},
                                   'files':[],'users':[],'daily':[],'events':[],'offset':0})
        if owner and path=='/api/aio-owner-audit-v2':
            return r.fulfill(json={'ok':True,'vpn':{'login_mode':'enforce','mode':'enforce','ready':True},
                'note':'Fixture','unavailable':[],'blocks':[],'data':{
                    'delivery':[{'event':'public_download_completed','access':'free_anon','source':'tuner_client',
                                 'status':200,'bytes':100000,'n':2}],
                    'deletion_requests':[{'account_id':'test','account_name':'Fixture','status':'read','email_status':'sent'}],
                    'orphan_ip':[{'ref':'0000000000','user_id':'missing','source':'login',
                                 'recommendation':'Zachowaj • aktywna blokada IP V8','total':1}]
                }})
        if owner:return r.fulfill(json={'ok':True,'items':[],'rows':[],'stats':{},'pending_total':0})
        return r.fulfill(status=401,json={'ok':False})
    if r.request.resource_type=='script' and path.rsplit('/',1)[-1] not in allowed:return r.abort()
    return r.continue_()
def open_page(page,path):
    page.goto(base+path,wait_until='domcontentloaded',timeout=20000)
def fits(locator,width):
    box=locator.bounding_box()
    assert box and box['x']>=-2 and box['x']+box['width']<=width+2,(width,box)
with sync_playwright() as pw:
    executable=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}),args=['--no-sandbox'])
    for width in [320,412,1366]:
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block')
        ctx.route('**/*',route);page=ctx.new_page()
        page.add_init_script("""localStorage.setItem('aio_tuner_profile_v1',JSON.stringify({model:'Fixture SF8008',system:'OpenATV',systemVersion:'8.0.1'}));""")
        open_page(page,'/index.html')
        command=page.locator('#centrum-tunera')
        expect(command.locator('[data-journey-summary]')).to_contain_text('Fixture SF8008')
        expect(command.locator('[data-journey-summary]')).to_contain_text('0%')
        expect(command.locator('.aio-command-shortcuts a')).to_have_count(6)
        fits(command,width)
        for icon in command.locator('.aio-command-profile-link svg,.aio-command-shortcuts svg').all():
            size=icon.bounding_box()
            assert size and 18<=size['width']<=26 and 18<=size['height']<=26,(width,size)
        nav=page.locator('.aio-mobile-nav')
        expect(nav.locator('a[aria-current="page"]')).to_have_count(1)
        if width<=760:
            expect(nav).to_be_visible();fits(nav,width)
            page.locator('.ao-launch-atlas').click()
            expect(page.locator('dialog.ao-atlas-dialog[open]')).to_be_visible()
            expect(nav).to_be_hidden()
            page.locator('.ao-atlas-close').click()
            expect(nav).to_be_visible()
        else:expect(nav).to_be_hidden()
        if width<=760:
            open_page(page,'/my-tuner.html#moje-aktualizacje')
            expect(nav).to_be_visible()
            # Focus in a form must not make the fixed overlay appear/disappear mid-click.
            field=page.locator('#aio-updates-version')
            expect(field).to_be_visible()
            field.focus()
            expect(nav).to_be_visible()
        open_page(page,'/projects-aio.html')
        card=page.locator('.aio-ia-project-card').filter(has=page.get_by_role('heading',name='AIO Panel',exact=True))
        expect(card).to_have_count(1)
        expect(card.locator('.aio-command-project-preview')).to_have_attribute('src',f'/assets/img/releases/aio-panel-{panel_project["version"]}.webp')
        expect(card.locator('.aio-command-package-facts')).to_contain_text('Publiczne pakiety')
        expect(card.locator('.aio-command-project-tests')).to_have_count(1)
        fits(card,width)
        open_page(page,'/downloads.html')
        expect(page.locator('#aio-grouped-grid .aio-ia-group-card').first).to_be_visible()
        expect(page.locator('#downloadCatalog')).to_have_count(1)
        expect(page.locator('#aio-grouped-grid .aio-command-access-note').first).to_be_visible()
        ctx.close()
        print(f'Command Center {width}px: profile, real project cards, original catalog, mobile navigation PASS')
    # Reproduce the reported rollout failure: new HTML + cached pre-Command Orbit CSS.
    old_css=(ROOT/'assets/css/aio-orbit.css').read_text().split('/* AIO Orbit UI V5 / Command Center',1)[0]
    for width in [320,390,412,1366]:
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block')
        ctx.route('**/*',route)
        ctx.route(lambda url: '/assets/css/aio-orbit.css?' in url,lambda r:r.fulfill(content_type='text/css',body=old_css))
        page=ctx.new_page()
        open_page(page,'/index.html')
        command=page.locator('#centrum-tunera')
        expect(command.locator('.aio-command-shortcuts a')).to_have_count(6)
        assert command.locator('.aio-command-shortcuts').evaluate('(e)=>getComputedStyle(e).display')=='grid'
        for icon in command.locator('.aio-command-profile-link svg,.aio-command-shortcuts svg').all():
            box=icon.bounding_box()
            assert box and 18<=box['width']<=26 and 18<=box['height']<=26,(width,box)
        first=command.locator('.aio-command-shortcuts a').first
        assert first.bounding_box()['height']<150
        assert first.locator('small').evaluate('(e)=>getComputedStyle(e).display')=='block'
        if width<=760:
            expect(page.locator('.aio-mobile-nav')).to_be_visible()
            for icon in page.locator('.aio-mobile-nav svg').all():
                box=icon.bounding_box()
                assert box and box['width']<=26 and box['height']<=26,(width,box)
        # Even if the independently versioned sheet fails to load, icons cannot inflate.
        ctx.route(lambda url: '/assets/css/aio-command-center-v1.css?' in url,lambda r:r.abort())
        open_page(page,'/index.html')
        for icon in page.locator('#centrum-tunera svg').all():
            box=icon.bounding_box()
            assert box and box['width']<=26 and box['height']<=26,(width,box)
        expect(page.locator('.aio-mobile-nav')).to_be_hidden()
        ctx.close()
        print(f'Cached CSS and unavailable hotfix {width}px: bounded SVG and fail-safe navigation PASS')
    # Real floating widgets, not a synthetic overlay: test actual hit targets.
    allowed.update({'aio-share.js','aio-mascot-widget.js'})
    for width,height in [(320,640),(360,740),(390,844),(412,915),(760,600),(1366,900)]:
        ctx=browser.new_context(viewport={'width':width,'height':height},service_workers='block',reduced_motion='reduce')
        ctx.route('**/*',route);page=ctx.new_page()
        page.add_init_script("Object.defineProperty(navigator,'share',{value:undefined,configurable:true});")
        for path in ['/guides.html','/index.html','/connect.html']:
            open_page(page,path)
            nav=page.locator('.aio-mobile-nav')
            share=page.locator('.aio-share-fab')
            mascot=page.locator('.aio-mascot-avatar')
            expect(share).to_be_visible()
            expect(mascot).to_be_visible()
            if width<=760:
                expect(nav).to_be_visible()
                expect(nav.locator('a')).to_have_count(5)
                try:
                    page.wait_for_function("""()=>{const nav=document.querySelector('.aio-mobile-nav');const share=document.querySelector('.aio-share-fab');const bot=document.querySelector('.aio-mascot-avatar');return nav&&share&&bot&&[share,bot].every(x=>x.getBoundingClientRect().bottom+8<=nav.getBoundingClientRect().top);}""")
                except Exception:
                    print('Dock diagnostics',width,height,path,page.evaluate("""()=>Object.fromEntries(['.aio-mobile-nav','.aio-share-fab','.aio-mascot-widget','.aio-mascot-avatar'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return [s,{top:r.top,bottom:r.bottom,height:r.height,position:c.position,cssBottom:c.bottom,clearance:getComputedStyle(document.body).getPropertyValue('--aio-mobile-dock-clearance')}]}))"""),flush=True)
                    raise
                for target in nav.locator('a').all():
                    target.click(trial=True)
                    assert target.evaluate("""e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}"""),(width,path,target.inner_text())
                share.click(trial=True);mascot.click(trial=True)
            else:expect(nav).to_be_hidden()
            if path=='/index.html':
                mascot.click()
                panel=page.locator('#aio-mascot-panel-v2')
                expect(panel).to_be_visible()
                expect(mascot).to_have_attribute('aria-expanded','true')
                expect(panel.locator('.aio-mascot-x')).to_be_focused()
                question=panel.locator('textarea')
                question.fill('Jak ustawić EPG?')
                question.press('Escape')
                expect(panel).to_be_hidden()
                expect(mascot).to_be_focused()
                mascot.click()
                expect(question).to_have_value('Jak ustawić EPG?')
                panel.locator('.aio-mascot-x').click()
                expect(panel).to_be_hidden()
            if path=='/guides.html':
                share.click()
                expect(page.locator('.aio-share-modal')).to_be_visible()
                page.locator('.aio-share-close').click()
                expect(page.locator('.aio-share-modal')).to_be_hidden()
                if width<=760:
                    nav.get_by_role('link',name='Konto',exact=True).click()
                    page.wait_for_url('**/konto.html')
        ctx.close()
        print(f'Mobile dock {width}x{height}: share, mascot, all five actual hit targets PASS')
    for owner,fail in [(False,False),(True,False),(True,True)]:
        ctx=browser.new_context(viewport={'width':412,'height':915},service_workers='block')
        ctx.route('**/*',lambda r:route(r,owner,fail));page=ctx.new_page()
        calls=[]
        page.on('request',lambda r:calls.append(r.url))
        open_page(page,'/owner-hub')
        if not owner:
            expect(page.locator('#oh-app')).to_be_hidden()
            expect(page.locator('.aio-command-owner-downloads')).to_have_count(0)
        else:
            panel=page.locator('#aop4-dashboard .aio-command-owner-downloads')
            expect(panel).to_be_visible(timeout=12000)
            expect(panel.locator('[data-aop-count="downloads"]')).to_have_text('—' if fail else '14')
            expect(panel.locator('[data-aop-count="downloadDirect"]')).to_have_text('—' if fail else '5')
            expect(panel.locator('[data-aop-count="downloadHandoffs"]')).to_have_text('—' if fail else '9')
            if fail:expect(panel.locator('meter')).to_be_hidden()
            else:
                expect(panel.locator('meter')).to_be_visible()
                expect(panel.locator('meter')).to_have_attribute('max','14')
                expect(panel.locator('meter')).to_have_attribute('value','5')
            fits(panel,412)
            summary=page.locator('[data-aop-summary]')
            notices=page.locator('[data-aop-highlights]')
            expect(page.locator('[data-aop-refresh]')).to_be_enabled()
            if fail:
                expect(summary).to_contain_text('Brak danych z 3 działów')
                expect(notices).to_contain_text('Niepełny odczyt')
                expect(page.locator('.aop5-case [data-aop-count="reports"]')).to_have_text('—')
            else:
                expect(summary).to_contain_text('Zgłoszenia w 2 z 6 działów')
                expect(notices.locator('button')).to_have_count(3)
                expect(notices.locator('button').first).to_have_attribute('data-aop-go','session-alerts')
                expect(notices).to_contain_text('Potwierdzenia ostrzeżeń')
                expect(notices).to_contain_text('Uwagi do raportu')
                assert not any('tab=password-resets' in url or 'tab=reports' in url for url in calls)
                assert sum('/api/owner-downloads?' in url for url in calls)==1
                assert sum('/api/aio-security-core' in url for url in calls)==1
                search=page.locator('#aop5-quick-search')
                for width in [320,390,800,1366,412]:
                    page.set_viewport_size({'width':width,'height':915})
                    fits(search,width)
                    assert search.bounding_box()['y'] < 440
                    assert page.evaluate('document.documentElement.scrollWidth')<=width
                page.locator('.aop5-menu').click()
                expect(page.locator('#aop4-nav')).to_be_visible()
                page.keyboard.press('Escape')
                expect(page.locator('#aop4-nav')).to_be_hidden()
                page.keyboard.press('Control+k')
                expect(search).to_be_focused()
                search.fill('publikator')
                page.keyboard.press('ArrowDown')
                expect(page.locator('#aop5-results [data-aop-go="publisher"]')).to_be_focused()
                page.keyboard.press('Escape')
                expect(search).to_be_focused()
                search.fill('wplaty')
                expect(page.locator('#aop5-results [data-aop-go="approvals"]')).to_be_visible()
                page.keyboard.press('Escape')
                with page.expect_request('**/api/aio-owner-attention'):
                    page.locator('[data-aop-refresh]').click()
                expect(page.locator('[data-aop-refresh]')).to_be_enabled()
                notices.locator('button').first.click()
                expect(page.locator('.aop-frame')).to_have_attribute('src','/aio-owner-cleanup-once#alerty')
                page.locator('#aop-pin').click()
                page.locator('.aop-back').click()
                expect(page.locator('#aop5-favorites-title')).to_have_text('Przypięte narzędzia')
                expect(page.locator('.aop5-favorites [data-aop-go="session-alerts"]')).to_be_visible()
                page.locator('#aop4-switch').click()
                expect(page.locator('.aop-global-search')).to_be_visible()
                page.locator('#aop4-switch').click()
                expect(search).to_be_visible()
        expect(page.locator('.aio-mobile-nav')).to_have_count(0)
        ctx.close()
        print(f'Owner fixture owner={owner}, API failure={fail}: PASS')
    for width in [390,1366]:
        ctx=browser.new_context(viewport={'width':width,'height':920},service_workers='block')
        ctx.route('**/*',lambda r:route(r,True,False))
        page=ctx.new_page()
        open_page(page,'/community-admin.html?aio_section=downloads')
        audit=page.locator('#aoc-v2-audit')
        expect(audit.locator('.aoc-kpis strong').first).to_have_text('2')
        expect(audit.get_by_role('link',name='Przejdź do Skrzynki AIO')).to_be_visible()
        audit.locator('summary').filter(has_text='IP V8 • zalecane').click()
        expect(audit.get_by_text('Zachowaj • aktywna blokada IP V8',exact=True)).to_be_visible()
        fits(audit,width)
        with page.expect_request(lambda r:'/api/aio-owner-audit-v2?days=30' in r.url):
            page.locator('#aoc-days').select_option('30')
        with page.expect_request(lambda r:'/api/aio-owner-audit-v2?' in r.url and 'day=2026-12-14' in r.url):
            page.locator('#aoc-date').fill('2026-12-14')
        ctx.close()
        print(f'Owner audit, pre-read approvals, orphan decisions and date filters {width}: PASS')
    browser.close()
server.shutdown()
