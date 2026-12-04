#!/usr/bin/env python3
"""Verify actual migrated legacy CSS with and without Orbit, not merely a new override."""
from pathlib import Path
import os,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
# In the repo, these are the real legacy styles, after source migration.
legacy='\n'.join((root/'assets/css'/p).read_text(encoding='utf-8') for p in ['one-liner-v2.css','aio-moje-konto-v2.css'])
core=(root/'assets/css/aio-orbit.css').read_text(encoding='utf-8')
m=re.search(r'/\* AIO Orbit Palette V4: shared source-level legacy color tokens\. \*/\s*html\[data-orbit-family\]\s*\{[^}]+\}',core)
assert m,'Orbit root palette missing'
assert '--orbit-p4-' in legacy,'Legacy sources were not migrated'
html='''<!doctype html><html data-orbit-family="guides"><head><meta charset="utf-8"></head><body><div class="one-v2-summary"><div id="summary"><b id="count">5</b><span>instalatorów</span></div></div><button class="one-v2-copy" id="copy">Kopiuj</button><div class="a2-tabs"><button class="a2-tab a2-tab-mail" id="tab">Wiadomości</button></div><div class="v4-warning" id="warning">Uwaga</div><div class="v4-graphic" id="graphic"></div></body></html>'''
checks=0
def check(condition,msg):
    global checks
    assert condition,msg;checks+=1

def value(page,sel,prop='backgroundColor'):
    return page.locator(sel).evaluate('(el,prop)=>getComputedStyle(el)[prop]',prop)
def blue(s):
    nums=list(map(int,re.findall(r'\d+',s)[:3]))
    return len(nums)==3 and nums[2]>=nums[1]>=nums[0]+13 and nums[2]-nums[0]>=24 and nums[2]<160
with sync_playwright() as pw:
    exe=os.environ.get('CHROMIUM_BIN')
    browser=pw.chromium.launch(headless=True,**({'executable_path':exe} if exe else {}),args=['--no-sandbox'])
    for w in [320,390,768,1440]:
        page=browser.new_page(viewport={'width':w,'height':900});page.route('**/*',lambda route:route.abort())
        page.set_content(html)
        page.add_style_tag(content=legacy+'\n'+m[0]+'\n.v4-warning{background:#123450;color:#fff}.v4-graphic{background:linear-gradient(90deg,#ff0000,#0000ff)}')
        page.evaluate("document.documentElement.removeAttribute('data-orbit-family')")
        oldcopy=value(page,'#copy');oldsummary=value(page,'#summary');oldcount=value(page,'#count','color');oldtab=value(page,'#tab');oldwarn=value(page,'#warning');oldgraphic=value(page,'#graphic','backgroundImage')
        check(blue(oldcopy),f'copy original fallback not blue: {oldcopy}')
        check(blue(oldsummary),f'summary original fallback not blue: {oldsummary}')
        check(oldtab=='rgb(23, 54, 84)',f'account original color {oldtab}')
        page.evaluate("document.documentElement.setAttribute('data-orbit-family','guides')")
        check(not blue(value(page,'#copy')),f'legacy copy stayed blue at {w}')
        check(not blue(value(page,'#summary')),f'legacy summary stayed blue at {w}')
        check(value(page,'#copy')!=oldcopy,f'copy not migrated at {w}')
        check(value(page,'#summary')!=oldsummary,f'summary not migrated at {w}')
        check(value(page,'#count','color')!=oldcount,f'legacy accent not migrated at {w}')
        check(value(page,'#tab')==oldtab,f'account color modified at {w}')
        check(value(page,'#warning')==oldwarn,f'semantic example modified at {w}')
        check(value(page,'#graphic','backgroundImage')==oldgraphic,f'graphic modified at {w}')
        page.evaluate("document.documentElement.removeAttribute('data-orbit-family')")
        check(value(page,'#copy')==oldcopy and value(page,'#summary')==oldsummary,'fallback not reversible')
        page.close()
    browser.close()
print(f'PASS: {checks} kontroli migracji źródłowej i fallbacku CSS w Chromium.')
