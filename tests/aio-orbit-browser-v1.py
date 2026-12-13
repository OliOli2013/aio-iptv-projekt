#!/usr/bin/env python3
"""Chromium smoke: actual checkout HTML/CSS and Orbit JS, synthetic authorized owner.
No external API calls, no production login, no real administrative data.
Other scripts are deliberately blocked to test presentation independently.
"""
import json, re, sys, os, threading, functools
from pathlib import Path
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from urllib.parse import parse_qs, urlsplit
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
guided={'aio-orbit-reader.js','aio-guided-start.mjs','aio-guide-solutions.mjs','aio-list-manifest.mjs','aio-tuner-journey-core.mjs',
        'channel-lists-v2.js','aio-home-v2.js','community-core.js','community-feed.js'}
def route(r):
    url=r.request.url
    if not url.startswith(base+'/') or (r.request.resource_type=='script' and url.split('?')[0].rsplit('/',1)[-1] not in allowed): return r.abort()
    return r.continue_()
def guided_route(r):
    url=r.request.url
    if url.startswith(base+'/assets/js/') and urlsplit(url).path.rsplit('/',1)[-1] in guided:
        return r.continue_()
    return route(r)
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

def verify_guided_start(page, width):
    manifest = [
        {'id': 'polska_13e_aio_panel', 'name': 'Polska 13E AIO Panel', 'author': 'AIO Team',
         'version': '2026-12-05', 'url': 'https://example.test/13e.zip'},
        {'id': 'polska_13e_19e_aio_panel', 'name': 'Polska 13E 19.2E AIO Panel', 'author': 'AIO Team',
         'version': '2026-12-04', 'url': 'https://example.test/dual.zip'},
    ]
    page.route('**/api/aio-website-list-catalog',
               lambda request: request.fulfill(json=manifest, headers={'access-control-allow-origin': '*'}))
    solution = {'id': 'solved-epg', 'title': 'EPG udało się odzyskać', 'category': 'picony',
                'solved': True, 'teaser': True}
    writes = []
    auth = {'authenticated': False}

    def community(request):
        if request.request.method != 'GET':
            writes.append(request.request.method)
            return request.abort()
        params = parse_qs(urlsplit(request.request.url).query)
        rows = [solution] if params.get('mode') == ['solved'] and params.get('search') == ['EPG'] else []
        request.fulfill(json={'ok': True, 'rows': rows})

    page.route(base+'/api/community?**', community)
    page.route(base+'/api/community', community)
    page.route(base+'/api/community-auth', lambda request: request.fulfill(json=auth))
    open_page(page, '/index.html')
    actions = page.locator('.aio-start-home .aio-start-choices')
    assert actions.get_by_role('link').count() == 4
    assert fits(page, '.aio-start-home .aio-start-choices'), ('goal navigation', width)
    actions.get_by_role('link', name='Chcę zainstalować wtyczkę', exact=False).click()
    plugin = page.locator('#instalacja-wtyczki')
    expect(plugin).to_be_visible()
    assert fits(page, '#instalacja-wtyczki'), ('installation path', width)
    plugin.get_by_label('Którą wtyczkę chcesz zainstalować?').select_option('panel')
    system = plugin.get_by_label('Jaki system jest zainstalowany na tunerze?')
    system.select_option('unknown')
    expect(plugin.get_by_text('MENU', exact=True)).to_be_visible()
    expect(plugin.get_by_role('link', name='Pobierz standardowy AIO Panel', exact=True)).to_be_hidden()
    system.select_option('hds')
    expect(plugin.get_by_role('link', name='Pokaż instrukcję dla HD Satelit')).to_have_attribute('href', 'plugin-aio-panel.html#hd-satelit')
    expect(plugin.get_by_role('link', name='Pobierz standardowy AIO Panel', exact=True)).to_be_hidden()
    system.select_option('dreamos')
    # The guide must point to the same current public DEB as the download catalog.
    catalog = json.loads((root/'data/downloads.json').read_text(encoding='utf-8'))
    dreamos_packages = [entry for entry in catalog
                       if entry.get('sourcePage') == 'plugin-aio-panel.html'
                       and entry.get('kind') == 'DEB' and entry.get('status') == 'Aktualna']
    assert len(dreamos_packages) == 1, dreamos_packages
    package = dreamos_packages[0]
    assert re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', package['version'])
    assert package.get('access') == 'publiczny'
    assert package['href'] == '/api/aio-panel-deb?version=' + package['version']
    expect(plugin.get_by_role('link', name=f"Pobierz AIO Panel {package['version']} dla DreamOS",
                              exact=True)).to_have_attribute('href', package['href'])
    system.select_option('openpli')
    expect(plugin.get_by_role('link', name='Instrukcja pakietów dla wybranego image')).to_have_attribute('href', 'guide-system-openpli.html#pakiety')
    system.select_option('egami')
    expect(plugin.get_by_role('link', name='Instrukcja pakietów dla wybranego image')).to_have_attribute('href', 'guide-system-egami.html#pakiety')
    system.select_option('other-ipk')
    expect(plugin.get_by_role('link', name='Instrukcja przesłania i instalacji pakietu przez sieć')).to_have_attribute('href', 'guide-instalacja-pakietow-enigma2.html#instalacja-ipk-terminal')
    system.select_option('openatv')
    expect(plugin.get_by_role('link', name='Pobierz standardowy AIO Panel', exact=True)).to_have_attribute('href', '/api/aio-panel-ipk')
    plugin.get_by_role('link', name='Instrukcja instalacji z pendrive’a').click()
    expect(page.locator('#ipk-z-pendrive')).to_be_visible()
    page.get_by_role('switch', name='Tryb przy tunerze').click()
    open_page(page, '/index.html')
    resume = page.get_by_role('link', name='Kontynuuj poradnik')
    expect(resume).to_have_attribute('href', 'guide-enigma2-pierwsze-kroki.html#ipk-z-pendrive')
    resume.click()
    expect(page.get_by_role('switch', name='Tryb przy tunerze')).to_have_attribute('aria-checked', 'true')

    open_page(page, '/start-here.html#lista-kanalow')
    lists = page.locator('#lista-kanalow')
    lists.get_by_label('Które satelity odbierasz?').select_option('unknown')
    expect(lists.get_by_text('Sprawdź ustawienia anteny w tunerze')).to_be_visible()
    lists.get_by_label('Które satelity odbierasz?').select_option('dual')
    expect(lists.get_by_text('Najnowsze wydanie z 04.12.2026', exact=True)).to_be_visible()
    lists.get_by_role('button', name='Zapamiętaj tę listę').click()
    lists.get_by_label('Jak chcesz wgrać listę?').select_option('zip')
    lists.get_by_role('link', name='Zobacz listę i pobierz ZIP').click()
    chosen = page.locator('#lista-polska_13e_19e_aio_panel')
    expect(chosen.get_by_role('link', name='Pobierz ZIP')).to_have_attribute('href', 'https://example.test/dual.zip')
    expect(chosen).to_be_focused()
    manifest[1]['version'] = '2026-12-06'
    open_page(page, '/index.html')
    expect(page.locator('[data-start-list-home]').get_by_text('Najnowsze wydanie z 06.12.2026', exact=True)).to_be_visible()

    page.get_by_role('button', name='Otwórz wyszukiwarkę AIO TunerHub').click()
    page.locator('[data-aio-search-input]').fill('EPG')
    expect(page.locator('[data-aio-search-results]').get_by_role('link', name=re.compile('EPG udało się odzyskać.*Rozwiązane'))).to_be_visible()
    page.keyboard.press('Escape')
    open_page(page, '/guide-kopie-i-serwis-enigma2.html#epg-picony')
    related = page.locator('#epg-picony .aio-guide-solutions')
    related.locator('summary').click()
    expect(related.get_by_role('link', name=solution['title'])).to_be_visible()

    open_page(page, '/start-here.html#pomoc-z-tunerem')
    help_section = page.locator('#pomoc-z-tunerem')
    help_section.get_by_label('Wybierz objaw').select_option('epg')
    expect(help_section.get_by_role('link', name='Otwórz poradnik')).to_have_attribute('href', 'guide-kopie-i-serwis-enigma2.html#epg-picony')
    help_section.get_by_text('Rozwiązane pytania ze społeczności', exact=True).click()
    expect(help_section.get_by_role('link', name=solution['title'])).to_have_attribute('href', 'post.html?id=solved-epg')
    help_section.get_by_text('Przygotuj pytanie do społeczności', exact=True).click()
    help_section.get_by_label('Model tunera (opcjonalnie)').fill('Octagon SF8008')
    help_section.get_by_label('System i wersja (opcjonalnie)').fill('OpenATV 7.6')
    help_section.get_by_role('link', name='Otwórz szkic w Społeczności AIO').click()
    expect(page.locator('[data-compose-draft-note]')).to_contain_text('Zaloguj się')
    expect(page.locator('[data-compose-form]')).to_be_hidden()
    auth.update(authenticated=True, user={'id': 'fixture-member', 'role': 'user', 'display_name': 'Fixture'})
    page.reload(wait_until='domcontentloaded')
    expect(page.locator('[data-compose-title]')).to_have_value('Brakuje programu TV lub ikon kanałów')
    expect(page.locator('[data-compose-content]')).to_have_value(re.compile(r'Octagon SF8008\nSystem i wersja: OpenATV 7\.6'))
    assert writes == [], ('draft unexpectedly sent a request', writes)

    open_page(page, '/start-here.html#lista-kanalow')
    list_choice = lists.get_by_label('Które satelity odbierasz?')
    expect(lists.get_by_role('button', name='Lista zapamiętana')).to_be_disabled()

    other_tab = page.context.new_page()
    other_tab.route('**/*', guided_route)
    open_page(other_tab, '/start-here.html#lista-kanalow')
    other_tab.locator('#start-list').select_option('13e')
    other_tab.get_by_role('button', name='Zapamiętaj tę listę').click()
    expect(list_choice).to_have_value('dual')
    remember_list = lists.get_by_role('button', name='Zapamiętaj tę listę')
    expect(remember_list).to_be_enabled()
    expect(lists.locator('[data-start-forget-list]')).to_be_hidden()

    remember_list.click()
    expect(other_tab.get_by_role('button', name='Zapamiętaj tę listę')).to_be_enabled()
    other_tab.evaluate('localStorage.clear()')
    expect(remember_list).to_be_enabled()
    other_tab.close()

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
        context = browser.new_context(viewport={'width': w, 'height': 900})
        p = context.new_page()
        p.route('**/*', guided_route)
        verify_guided_start(p,w)
        checks+=1
        context.close()
    browser.close()
http.shutdown()
print(f'PASS: {checks} kontrolowanych scenariuszy Chromium. Pozostałe ostrzeżenia szerokości (jeżeli są):')
for w in warnings: print('WARN:',w)
