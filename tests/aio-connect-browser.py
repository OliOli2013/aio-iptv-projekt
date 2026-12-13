#!/usr/bin/env python3
"""Offline Connect browser fixture: no production API or network."""
import functools,os,threading,json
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
allowed={'aio-connect-v1.mjs','aio-connect-core.mjs','aio-tuner-journey-core.mjs','aio-my-updates.mjs','aio-ia-core-v1.mjs','aio-orbit.js','aio-orbit-atlas.js'}
with sync_playwright() as pw:
    executable=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':executable} if executable else {}),args=['--no-sandbox'])
    for width in [320,390,412,1366]:
        ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',reduced_motion='reduce')
        writes=[];saved={'revision':0,'state':None};poll={'id':'fixture-poll','question':'System?','active':True,'options':[{'label':'OpenATV','count':0},{'label':'OpenPLi','count':0}],'choice':None}
        def route(r):
            url=r.request.url;path=urlsplit(url).path
            if not url.startswith(base+'/'):return r.abort()
            if path=='/api/aio-connect-v1':
                action=parse_qs(urlsplit(url).query).get('action',['state'])[0]
                if r.request.method=='POST':
                    b=r.request.post_data_json;writes.append(b)
                    if b['action']=='save':saved.update(revision=saved['revision']+1,state=b['state']);return r.fulfill(json={'ok':True,'revision':saved['revision']})
                    if b['action']=='vote':poll['choice']=b['choice'];poll['options'][b['choice']]['count']+=1;return r.fulfill(json={'ok':True})
                    return r.fulfill(json={'ok':True})
                if action=='state':return r.fulfill(json={'ok':True,**saved,'account':'fixture','owner':False})
                if action=='community':return r.fulfill(json={'ok':True,'poll':poll,'reports':[],'mine':[]})
            if path=='/api/community':
                if 'notifications' in url:return r.fulfill(json={'ok':True,'rows':[{'message':'Odpowiedź testowa','post_id':'fixture','created_at':'2026-12-13'}]})
                return r.fulfill(json={'ok':True,'rows':[{'id':'gallery','category':'skorki','title':'AIO GALERIA — tuner','attachments':[{'url':'/api/community-media?key=fixture'}]},{'id':'hidden','category':'skorki','title':'AIO GALERIA — prywatny','teaser':True,'attachments':[{'url':'/api/community-media?key=private'}]}]})
            if path=='/api/community-media':return r.fulfill(path=str(ROOT/'assets/img/neoradio-3.3.0/studio-hd.jpg'),content_type='image/jpeg')
            if path.startswith('/api/'):return r.fulfill(status=401,json={'ok':False})
            if r.request.resource_type=='script' and path.rsplit('/',1)[-1] not in allowed:return r.abort()
            return r.continue_()
        ctx.route('**/*',route);page=ctx.new_page()
        page.goto(base+'/connect.html',wait_until='domcontentloaded')
        page.evaluate("""()=>{localStorage.setItem('aio_tuner_profile_v1',JSON.stringify({model:'Fixture SF8008',system:'OpenATV',systemVersion:'8.0.1'}));localStorage.setItem('aio:tuner-journey:v1',JSON.stringify({plans:[{scope:'["fixture sf8008","openatv","8.0.1"]',done:['model']}]}));}""")
        page.reload(wait_until='domcontentloaded')
        expect(page.locator('[data-connect-tuners]')).to_contain_text('Fixture SF8008')
        expect(page.locator('[data-connect-save]')).to_be_enabled()
        expect(page.locator('[data-connect-owner]')).to_be_hidden()
        assert writes==[],writes
        for selector in ['#tunery','#synchronizacja','#powiadomienia','#ankiety','#zgodnosc','#galeria']:
            box=page.locator(selector).bounding_box();assert box and box['x']>=-2 and box['x']+box['width']<=width+2,(width,selector,box)
        page.on('dialog',lambda dialog:dialog.accept())
        page.locator('[data-connect-save]').click()
        expect(page.locator('[data-connect-sync-status]')).to_have_text('Kopia zapisana.')
        assert saved['state']['tuners'][0]['profile']['model']=='Fixture SF8008',saved
        assert saved['state']['tuners'][0]['journey']['plans'][0]['done']==['model']
        expect(page.locator('[data-connect-notices]')).to_contain_text('Odpowiedź testowa')
        page.locator('[data-connect-poll] button').first.click()
        expect(page.locator('[data-connect-poll]')).to_contain_text('Twój głos')
        expect(page.locator('[data-connect-poll] button')).to_have_count(0)
        page.locator('[data-connect-gallery]').scroll_into_view_if_needed()
        expect(page.locator('[data-connect-gallery] img')).to_have_count(1)
        expect(page.locator('[data-connect-gallery]')).not_to_contain_text('prywatny')
        page.locator('[data-connect-add]').click()
        page.wait_for_url('**/my-tuner.html')
        page.evaluate("""()=>localStorage.setItem('aio_tuner_profile_v1',JSON.stringify({model:'Fixture H9',system:'OpenPLi',systemVersion:'9'}))""")
        page.goto(base+'/connect.html',wait_until='domcontentloaded')
        expect(page.locator('[data-connect-tuners] .aio-connect-tuner')).to_have_count(2)
        page.locator('[data-connect-tuners] .aio-connect-tuner').filter(has_text='Fixture SF8008').get_by_role('button',name='Aktywuj').click()
        assert page.evaluate("JSON.parse(localStorage.getItem('aio_tuner_profile_v1')).model")=='Fixture SF8008'
        assert page.evaluate("JSON.parse(localStorage.getItem('aio:tuner-journey:v1')).plans[0].done[0]")=='model'
        ctx.close();print(f'AIO Connect {width}px: receiver isolation, opt-in save, notifications, voting, gallery privacy PASS')
    browser.close()
server.shutdown()
