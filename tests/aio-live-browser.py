#!/usr/bin/env python3
"""Offline home page tests. Production is never contacted."""
import functools,json,os,threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from urllib.parse import urlsplit,parse_qs
from playwright.sync_api import expect,sync_playwright
ROOT=Path(__file__).resolve().parents[1]
projects=json.loads((ROOT/'data/projects.json').read_text(encoding='utf-8'))
radio=next(p for p in projects if p['id']=='neoradio')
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
            if q.get('action')==['feed'] and q.get('mode')==['home']:
                assert q.get('pageSize')==['4'] and q.get('page')==['0']
                return r.fulfill(json={'ok':True,'rows':[{
                    'id':'created-first','title':'Data dodania','kind':'community','teaser':True,
                    'created_at':'2026-12-19T13:00:00Z','published_at':'2026-12-21T13:00:00Z'
                }]})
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
    for width in [320,390,412,768,1024,1366,1920]:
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
        cards=page.locator('.aio-home-releases__card')
        current=page.locator('.aio-home-releases__card[data-current]')
        position=page.locator('[data-live-release-position]')
        total=cards.count()
        assert total>=7,total
        expect(position).to_have_text(f'1 / {total}')
        expect(page.locator('[data-live-release-toggle]')).to_have_text('Wznów')
        for control in page.locator('[data-live-release-controls] button').all():
            box=control.bounding_box()
            assert box and box['x']>=-2 and box['x']+box['width']<=width+2,(width,box)
        expect(current).to_contain_text('AIO TVP Live 1.1.0')
        expect(current).to_contain_text('TYLKO VIP')
        expect(current.locator('a')).to_have_attribute('href','plugin-aio-tvp-live.html')
        for i,name in enumerate(('AIO Napisy PL','NeoRadio'),2):
            page.locator('[data-live-release-next]').click()
            expect(position).to_have_text(f'{i} / {total}')
            expect(current).to_contain_text(name)
        expect(current).to_contain_text(f'NeoRadio {radio["version"]}')
        # A specific choice stays visible until the user resumes autoplay.
        chooser=page.locator('[data-release-picker]')
        select=chooser.locator('select')
        buttons=chooser.locator('button')
        expect(buttons).to_have_count(total)
        expect(select.locator('option')).to_have_count(total)
        start_height=page.locator('#najnowsze-wydania').bounding_box()['height']
        if width<=960:
            expect(select).to_be_visible()
            select.select_option(index=total-1)
        else:
            expect(buttons.last).to_be_visible()
            buttons.last.click()
        expect(current).to_contain_text('AIO Panel')
        expect(buttons.last).to_have_attribute('aria-pressed','true')
        expect(select).to_have_value(str(total-1))
        expect(chooser.locator('[aria-pressed=true]')).to_have_count(1)
        expect(position).to_have_text(f'{total} / {total}')
        expect(page.locator('[data-live-release-toggle]')).to_have_text('Wznów')
        assert abs(start_height-page.locator('#najnowsze-wydania').bounding_box()['height'])<=1
        page.locator('[data-live-release-next]').click()
        expect(current).to_contain_text('AIO TVP Live')
        expect(select).to_have_value('0')
        expect(buttons.first).to_have_attribute('aria-pressed','true')
        feed=page.locator('[data-aio-community-latest]')
        feed.scroll_into_view_if_needed()
        expect(feed.locator('time')).to_have_text('19.12.2026')
        featured=page.locator('.aio-featured-projects')
        for target,copy in [('plugin-aio-tvp-live.html','Tylko VIP'),('plugin-neoradio.html','FREE')]:
            link=featured.locator(f'a[href="{target}"]')
            expect(link).to_be_visible()
            expect(link).to_contain_text(copy)
            box=link.bounding_box()
            assert box and box['x']>=-2 and box['x']+box['width']<=width+2,(target,width,box)
        tip=page.locator('[data-live-tip-title]');before=tip.text_content()
        page.locator('[data-live-tip-next]').click()
        assert tip.text_content()!=before
        expect(page.locator('[data-live-projects]')).to_contain_text('AIO Napisy PL')
        expect(page.locator('[data-live-lab]')).to_contain_text('AIO Napisy PL')
        # Reproduce reported desktop geometry, not just absence of overflow.
        main=page.locator('main.aio-v2-main').bounding_box()
        for selector in ['#centrum-tunera','.aio-start-home','#magazyn-aio','.aio-academy-home','#laboratorium-aio','#radiokomunikacja','#spolecznosc-inspiracje']:
            box=page.locator(selector).bounding_box()
            assert box and abs(box['x']-main['x'])<=3 and abs(box['width']-main['width'])<=3,(width,selector,box,main)
        magazine=page.locator('#magazyn-aio .aio-live-story')
        expect(magazine).to_have_count(3)
        expect(magazine.locator('img')).to_have_count(3)
        for img in magazine.locator('img').all():
            img.scroll_into_view_if_needed()
            expect(img).to_have_js_property('complete',True)
            assert img.evaluate('e=>e.naturalWidth>0'),img.get_attribute('src')
        lab=page.locator('[data-live-lab]')
        if lab.locator('.aio-live-story').count()==1:
            card=lab.locator('.aio-live-story').bounding_box()
            grid=lab.bounding_box()
            assert abs(card['width']-grid['width'])<=3,(width,card,grid)
        if width>=1024:
            cards=[e.bounding_box() for e in magazine.all()]
            assert max(x['y'] for x in cards)-min(x['y'] for x in cards)<=2,(width,cards)
            assert max(x['height'] for x in cards)-min(x['height'] for x in cards)<=2,(width,cards)
            journey=page.locator('.aio-command-grid>.aio-journey').bounding_box()
            right=page.locator('.aio-command-grid>.aio-start-home-context').bounding_box()
            assert abs(journey['height']-right['height'])<=3,(width,journey,right)
            # Hidden optional cards must not leave an empty row; test 2, 3 and 4 visible cards.
            page.evaluate("()=>document.querySelector('[data-start-resume]').hidden=false")
            for extra in [False,True]:
                if extra:page.evaluate("()=>document.querySelector('[data-start-list-home]').hidden=false")
                cards=[e.bounding_box() for e in page.locator('.aio-command-grid .aio-start-context-card:not([hidden])').all()]
                right=page.locator('.aio-command-grid>.aio-start-home-context').bounding_box()
                assert abs(max(x['y']+x['height'] for x in cards)-(right['y']+right['height']))<=3,(width,cards,right)
            page.evaluate("()=>{document.querySelector('[data-start-resume]').hidden=true;document.querySelector('[data-start-list-home]').hidden=true;}")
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
        page.goto(base+'/plugin-aio-tvp-live.html',wait_until='load')
        feature=page.locator('#aio-iptv-tvp')
        expect(feature.locator('h1')).to_have_text('AIO TVP Live 1.1.0')
        expect(feature.locator('a[data-aio-public-plugin]')).to_have_count(0)
        expect(feature.locator('a[data-vip-only]')).to_have_count(2)
        assert feature.locator('img').evaluate('e=>e.naturalWidth>0')
        for ext in ['ipk','deb']:
            button=feature.locator('a[data-vip-only][href$=".'+ext+'"]')
            expect(button).to_be_visible()
            expect(button).to_contain_text('VIP')
            box=button.bounding_box()
            assert box and box['x']>=-2 and box['x']+box['width']<=width+2,(width,box)
        expect(page.locator('#instalacja')).to_contain_text('ServiceApp')
        ctx.close()
        print(f'AIO LIVE {width}px: layout, bounded SVGs, editorial carousel, tip, catalog, gallery privacy and survey draft PASS')
    # Check unattended rotation in addition to the reduced-motion layout suite.
    ctx=browser.new_context(viewport={'width':1366,'height':850},service_workers='block',reduced_motion='no-preference')
    ctx.route('**/*',route)
    page=ctx.new_page()
    page.goto(base+'/index.html',wait_until='domcontentloaded')
    section=page.locator('#najnowsze-wydania')
    section.scroll_into_view_if_needed()
    current=section.locator('.aio-home-releases__card[data-current]')
    total=section.locator('.aio-home-releases__card').count()
    toggle=section.locator('[data-live-release-toggle]')
    expect(toggle).to_have_text('Pauza')
    first_image=current.locator('img').get_attribute('src')
    first_height=section.bounding_box()['height']
    expect(current).to_contain_text('AIO Napisy PL',timeout=9500)
    toggle.click()
    expect(toggle).to_have_text('Wznów')
    assert first_image!=current.locator('img').get_attribute('src')
    assert abs(first_height-section.bounding_box()['height'])<=1
    expect(section.locator('.aio-featured-projects')).to_contain_text('AIO TVP Live 1.1.0')
    page.wait_for_timeout(5300)
    expect(current).to_contain_text('AIO Napisy PL')
    toggle.click()
    expect(current).to_contain_text('NeoRadio',timeout=9500)
    expect(section.locator('[data-live-release-position]')).to_have_text(f'3 / {total}')
    ctx.close()
    print('AIO LIVE: rotation, pause, resume, permanent highlight and stable card height PASS')
    # Render the actual server dialog offline. Never use a real account or send a receipt.
    import json,subprocess
    gate=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
      import {acknowledgementGate} from './functions/_aio_message_ack_v1.js';
      const fixture={id:'fixture-message',subject:'Ważne ostrzeżenie',body:'Wiadomość testowa <b>tekst</b> '.repeat(24)};
      const db={prepare:()=>({bind:()=>({first:async()=>fixture})})};
      const r=await acknowledgementGate(new Request('https://example.invalid/konto'),db,
          {pendingMessageId:fixture.id,user:{id:'fixture-account'}},true);
      console.log(JSON.stringify({headers:Object.fromEntries(r.headers),body:await r.text()}));
    """],cwd=ROOT,text=True))
    for width in [320,1366]:
        posts=[]
        attempts=[]
        def private_route(r):
            path=urlsplit(r.request.url).path
            if not r.request.url.startswith(base+'/'):return r.abort()
            if path=='/fixture-login':
                return r.fulfill(content_type='text/html; charset=utf-8',body='<!doctype html><meta charset="utf-8"><button data-community-login>Login</button><script src="/assets/js/community-core.js"></script>')
            if path in ['/assets/js/community-core.js','/assets/js/aio-message-ack-v1.js']:return r.continue_()
            if path=='/api/community-auth' and r.request.method=='POST':
                data=r.request.post_data_json
                attempts.append(data.get('sendLoginCode',False))
                if data.get('sendLoginCode'):
                    return r.fulfill(status=409,json={'ok':False,'code':'AIO_LOGIN_CODE_SENT','error':'Sprawdź pocztę'})
                if data.get('loginCode')!='01234567':
                    return r.fulfill(status=409,json={'ok':False,'code':'AIO_LOGIN_CODE_REQUIRED','error':'Kod logowania'})
                assert data.get('rememberLogin') is True
                return r.fulfill(json={'ok':True,'authenticated':True,'message_ack_required':True})
            if path=='/konto':return r.fulfill(**gate)
            if path=='/api/aio-message-ack':
                posts.append((r.request.headers.get('origin'),parse_qs(r.request.post_data)))
                return r.fulfill(content_type='text/html',body='<h1>Done</h1>')
            if path.startswith('/api/'):return r.fulfill(json={'ok':True,'authenticated':False})
            return r.abort()
        ctx=browser.new_context(viewport={'width':width,'height':650},service_workers='block')
        ctx.route('**/*',private_route)
        page=ctx.new_page()
        page.goto(base+'/fixture-login')
        page.wait_for_function('window.AIOCommunity?.ready')
        page.locator('[data-community-login]').click()
        page.locator('[data-aio-auth-form] [name=email]').fill('user@example.invalid')
        page.locator('[data-aio-auth-form] [name=password]').fill('offline-fixture')
        page.locator('[data-login-submit]').click()
        expect(page.locator('[data-login-submit]')).to_have_text('Wyślij kod na e-mail')
        assert attempts==[False]
        page.locator('[data-login-submit]').click()
        page.locator('#aio-login-code').fill('01234567')
        page.locator('[data-signin-remember]').check()
        page.locator('[data-login-submit]').click()
        expect(page.locator('dialog:modal')).to_be_visible()
        expect(page.locator('#message-text')).to_contain_text('<b>tekst</b>')
        assert attempts==[False,True,False]
        page.keyboard.press('Escape')
        expect(page.locator('dialog:modal')).to_be_visible()
        assert page.locator('dialog').evaluate('el=>el.scrollWidth<=el.clientWidth+1')
        page.locator('button[value=confirm]').click()
        assert not posts
        page.locator('input[name=read]').check()
        page.locator('button[value=confirm]').click()
        expect(page.locator('h1')).to_have_text('Done')
        assert posts==[(base,{'message_id':['fixture-message'],'read':['yes'],'action':['confirm']})],posts
        ctx.close()
        print(f'AIO {width}px: login, required dialog, Escape, checkbox and same-origin receipt PASS')
    # Verify the published command and screenshot without calling the installer or download endpoint.
    for width in (320, 1366):
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',
                                permissions=['clipboard-read','clipboard-write'])
        ctx.route('**/*',route)
        page=ctx.new_page()
        page.route('**/assets/js/user-premium.js?*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/news.html#aio-panel-18-2-6',wait_until='load')
        article=page.locator('#aio-panel-18-2-6')
        expect(article.locator('ol > li')).to_have_count(3)
        expect(article.locator('a[data-aio-public-plugin]')).to_have_attribute('href','/api/aio-panel-ipk?version=18.2.6')
        photo=article.locator('img')
        photo.scroll_into_view_if_needed()
        expect(photo).to_have_js_property('naturalWidth',804)
        cmd='wget -q -O - https://raw.githubusercontent.com/OliOli2013/PanelAIO-Plugin/main/installer.sh | /bin/sh'
        expect(article.locator('pre code')).to_have_text(cmd)
        assert article.locator('pre').evaluate('el=>el.scrollWidth<=el.clientWidth+1'),width
        assert article.evaluate('el=>el.scrollWidth<=el.clientWidth+1'),width
        article.get_by_role('button',name='Kopiuj polecenie').click()
        expect(article.get_by_role('button',name='Skopiowano ✓')).to_be_visible()
        assert page.evaluate('navigator.clipboard.readText()')==cmd
        ctx.close()
        print(f'AIO {width}px: release article, image, package link and command clipboard PASS')
    # Seasonal sky uses the existing hero controls, including without WebGL.
    for width in (320, 768, 1440):
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',reduced_motion='no-preference')
        ctx.route('**/*',route)
        page=ctx.new_page()
        page.route('**/assets/js/aio-hero-dish.js?*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("""Date.now=()=>Date.parse('2026-12-31T23:15:00+01:00');
          const get=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(kind,...args){
            return kind==='webgl'?null:get.call(this,kind,...args);
          };""")
        page.goto(base+'/index.html',wait_until='load')
        sky=page.locator('[data-aio-hero-dish]')
        expect(page.locator('#nowy-rok, [data-aio-ny-display], script[src*="aio-new-year.js"]')).to_have_count(0)
        sky.scroll_into_view_if_needed()
        layer=sky.locator('.ao-new-year-sky')
        expect(layer).to_be_visible()
        assert layer.evaluate("""e=>{
          const a=e.getBoundingClientRect(), b=e.parentElement.getBoundingClientRect();
          return getComputedStyle(e).pointerEvents==='none' && a.left>=b.left-1 && a.right<=b.right+1 && a.bottom<=b.bottom+1;
        }""")
        first=layer.evaluate('e=>e.toDataURL()')
        page.wait_for_function("s=>document.querySelector('.ao-new-year-sky').toDataURL()!==s",arg=first,timeout=4000)
        toggle=page.locator('[data-aio-hero-motion-toggle]')
        toggle.press('Enter')
        expect(toggle).to_have_accessible_name('Wznów animację grafiki')
        expect(sky).to_have_attribute('data-aio-sky-playing','false')
        toggle.press('Enter')
        expect(toggle).to_have_accessible_name('Wstrzymaj animację grafiki')
        expect(sky).to_have_attribute('data-aio-sky-playing','true')
        page.emulate_media(reduced_motion='reduce')
        expect(layer).to_have_count(0)
        ctx.close()
        print(f'AIO {width}px: seasonal sky, motion, pause and reduced motion PASS')
    # Browser install prompt simulated locally: no installation or external traffic.
    mobile={'ios':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',
            'android':'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36'}
    for mode in ('ios','android','desktop','standalone'):
        width=320 if mode in mobile else 1366
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',reduced_motion='reduce',
                                **({'user_agent':mobile[mode]} if mode in mobile else {}))
        ctx.route('**/*',route)
        page=ctx.new_page()
        page.route('**/assets/js/aio-header-v2.js*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        if mode=='standalone':
            page.add_init_script("Object.defineProperty(navigator,'standalone',{value:true})")
        if mode=='ios':
            page.add_init_script("Object.defineProperty(window,'localStorage',{get(){throw new DOMException('disabled','SecurityError')}})")
        page.goto(base+'/index.html',wait_until='load')
        bar=page.locator('.aio-install-bar')
        primary=bar.locator('.aio-install-primary')
        guide=page.locator('dialog.aio-install-guide')
        if mode=='standalone':
            expect(bar).to_be_hidden()
        elif mode=='android':
            assert page.evaluate("""()=>{
                window.promptCalls=0;
                const event=new Event('beforeinstallprompt',{cancelable:true});
                event.prompt=async()=>{window.promptCalls++};
                event.userChoice=Promise.resolve({outcome:'dismissed'});
                window.dispatchEvent(event);
                return event.defaultPrevented && window.promptCalls===0;
            }""")
            primary.click()
            expect(bar).to_be_hidden()
            assert page.evaluate("window.promptCalls===1")
        else:
            expect(primary).to_be_visible()
            assert bar.evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            primary.click()
            expect(guide).to_be_visible()
            if mode=='ios':
                assert any(t in guide.inner_text().lower() for t in ('ekranu początkowego','ekranu głównego'))
            guide.locator('.aio-install-close').click()
            expect(guide).to_be_hidden()
            if mode=='ios':
                page.evaluate("""() => {
                    const event=new Event('beforeinstallprompt',{cancelable:true});
                    event.prompt=()=>Promise.reject(new Error('unavailable'));
                    window.dispatchEvent(event);
                }""")
                primary.click()
                expect(guide).to_be_visible()
                guide.locator('.aio-install-close').click()
                page.evaluate("window.dispatchEvent(new Event('appinstalled'))")
                expect(bar).to_be_hidden()
                expect(page.locator('.aio-install-done')).to_contain_text('Zainstalowano AIO TunerHub')
                page.emulate_media(media='print')
                expect(page.locator('.aio-install-done')).to_be_hidden()
                page.emulate_media(media='screen')
                page.locator('.aio-install-done button').click()
                expect(page.locator('.aio-install-done')).to_have_count(0)
            else:
                bar.locator('.aio-install-dismiss').click()
                expect(bar).to_be_hidden()
                page.reload(wait_until='load')
                expect(bar).to_be_hidden()
                page.locator('.site-header .nav-more > summary').click()
                page.locator('.nav-more-menu .aio-install-menu').click()
                expect(guide).to_be_visible()
        ctx.close()
        print(f'AIO install {mode} at {width}px: PASS')
    browser.close()
server.shutdown()
