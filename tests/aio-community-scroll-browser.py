#!/usr/bin/env python3
"""Real Chromium regression with synthetic AIO account/posts; no production writes."""
import functools
import os
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass
    def do_GET(self):
        if self.path.startswith('/__slow-photo'):
            time.sleep(2)
            payload = b'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="950"><path fill="green" d="M0 0h300v950H0z"/></svg>'
            self.send_response(200)
            self.send_header('Content-Type', 'image/svg+xml')
            self.end_headers()
            try:
                self.wfile.write(payload)
            except (BrokenPipeError, ConnectionResetError):
                pass  # The test may close a tab with lazy images still in flight.
            return
        return super().do_GET()

http = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Handler, directory=str(root)))
threading.Thread(target=http.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{http.server_port}'
fixture = """
const comments=Array.from({length:10},(_,i)=>({id:'c'+i,content:'Odpowiedź '+i,author:{display_name:'Test'}}));
const makePost=(i)=>({
    id:'post-id-'+i, title:'Wpis '+i, content:'Treść testowa. '.repeat(60),
    author:{display_name:'Test'}, author_id:'someone', category:'',
    reactions:{mine:null,helpful:0,works:0,thanks:0},
    attachments:[{url:'/__slow-photo?post='+i}]
});
window.testFeedCalls=[];
window.AIOCommunity={
    ready:true, backendReady:true, user:{id:'test-user'}, config:{postsPerPage:3},
    requireAuth:()=>true,isAdmin:()=>false,isOwner:()=>false,
    apiGet:async(action, p)=>{
        if(action==='post') return {
            post:{...makePost(0),comment_count:comments.length,updated_at:String(comments.length)},
            comments:structuredClone(comments)
        };
        if(action==='feed'){
            window.testFeedCalls.push(p.page);
            if(p.page===1&&window.failPage)throw Error('Chwilowy problem');
            return {rows:[0,1,2].map(i=>makePost(i+3*p.page)),hasMore:p.page<2};
        }
        return {ok:true};
    },
    api:async(action,p)=>{
        if(action==='create_comment'){
            await new Promise(resolve=>setTimeout(resolve,300));
            comments.push({id:'new-comment',content:p.content});
        }
        return {ok:true};
    },
    formatText:x=>String(x||''),escape:x=>String(x||''),escapeAttr:x=>String(x||''),
    roleLabel:()=>'', timeAgo:()=>'',avatarHtml:()=>'', showToast:()=>{},
    postType:()=>({id:'problem',icon:'',label:'Pytanie'}),
    category:()=>({label:'Inne'}),friendlyError:e=>e.message,
    characterLabel:(n,m)=>n+' / '+m
};
"""
def intercept(route):
    req = route.request
    if not req.url.startswith(base+'/'):
        return route.abort()
    if req.url.startswith(base+'/api/community?action=feed'):
        number=int(req.url.split('page=')[1].split('&')[0])
        return route.fulfill(json={'ok':True,'hasMore':number==0,'rows':[
            {'id':f'news-{number}-{i}','title':f'Najnowszy {number}.{i}',
             'attachments':[{'url':f'/__slow-photo?news={number}-{i}'}]} for i in range(3)
        ]})
    if '/api/' in req.url:
        return route.abort()
    if req.resource_type == 'script' and req.url.split('?')[0].rsplit('/', 1)[-1] not in {
        'community-post.js', 'community-feed.js', 'aio-latest-posts-v11.js'
    }:
        return route.abort()
    route.continue_()

def bring_into_view(node):
    node.evaluate("(n)=>n.scrollIntoView({block:'center',behavior:'instant'})")

def check_post(p):
    p.goto(base+'/post.html?id=post-id-0', wait_until='domcontentloaded')
    composer = p.locator('[data-comment-content]')
    expect(composer).to_be_visible()
    img = p.locator('[data-community-post] .community-media-grid img')
    img.evaluate("(n)=>{window.originalPhoto=n; n.loading='eager'}")
    before = img.evaluate("(n)=>n.getBoundingClientRect().height")
    bring_into_view(composer)
    composer.fill('Pierwsza odpowiedź')
    comment_top = composer.evaluate("(n)=>n.getBoundingClientRect().top")
    p.wait_for_function("originalPhoto.complete&&originalPhoto.naturalHeight>0")
    assert img.evaluate("(n)=>n.getBoundingClientRect().height") == before
    assert abs(composer.evaluate("(n)=>n.getBoundingClientRect().top")-comment_top) < 3
    composer.evaluate("(n)=>n.form.requestSubmit()")
    composer.fill('Następny szkic')
    expect(p.locator('#comment-new-comment')).to_contain_text('Pierwsza odpowiedź')
    expect(composer).to_have_value('Następny szkic')
    assert abs(composer.evaluate("(n)=>n.getBoundingClientRect().top")-comment_top) < 3
    assert img.evaluate("(n)=>n===window.originalPhoto")
    assert composer.evaluate("(n)=>n===document.activeElement")

def check_feed(p):
    p.goto(base+'/community.html', wait_until='domcontentloaded')
    first = p.locator('[data-post-id="post-id-0"]')
    expect(first).to_be_visible()
    first.evaluate("(n)=>window.originalCard=n")
    more=p.locator('[data-community-more]')
    p.evaluate("window.failPage=true")
    more.click()
    expect(p.locator('[data-community-page-error]')).to_be_visible()
    assert first.evaluate("(n)=>n===window.originalCard")
    p.evaluate("window.failPage=false")
    more.click()
    second_page=p.locator('[data-post-id="post-id-4"]')
    expect(second_page).to_be_visible()
    assert first.evaluate("(n)=>n===window.originalCard")
    reaction=second_page.locator('[data-reaction="helpful"]')
    reaction.click()
    expect(reaction.locator('span')).to_have_text('1')
    expect(p.locator('[data-community-feed] > [data-post-id]')).to_have_count(6)
    assert p.evaluate("testFeedCalls.join()") == '0,1,1'

def check_latest(p):
    p.goto(base+'/latest-posts.html', wait_until='domcontentloaded')
    cards=p.locator('#latest-grid article')
    expect(cards).to_have_count(3)
    photo=cards.first.locator('img')
    before=photo.evaluate("(n)=>n.closest('.latest-card').getBoundingClientRect().height")
    photo.evaluate("(n)=>{window.firstLatestCard=n.closest('.latest-card'); n.loading='eager'}")
    p.wait_for_function("firstLatestCard.querySelector('img').naturalHeight>0")
    assert photo.evaluate("(n)=>n.closest('.latest-card').getBoundingClientRect().height")==before
    p.locator('#latest-more').click()
    expect(cards).to_have_count(6)
    assert cards.first.evaluate('(n)=>n===window.firstLatestCard')

with sync_playwright() as pw:
    executable = os.environ.get('CHROMIUM_BIN')
    browser = pw.chromium.launch(headless=True, **({'executable_path':executable} if executable else {}),
                                 args=['--no-sandbox'])
    for width,height in [(1366,800),(412,915)]:
        page=browser.new_page(viewport={'width':width,'height':height})
        page.route('**/*', intercept)
        page.add_init_script(fixture)
        check_post(page)
        check_feed(page)
        check_latest(page)
        page.close()
        print(f'{width} × {height}: zdjęcia, szkic i pozycja komentarza, reakcje oraz kolejne posty OK')
    browser.close()
http.shutdown()
