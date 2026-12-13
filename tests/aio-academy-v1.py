"""Read-only Academy navigation, content and access checks."""
import json
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parents[1]
SYSTEMS=["openatv","openpli","egami","openvix","openbh","vti","pure2","dreamos"]
class Page(HTMLParser):
    def __init__(self, path):
        super().__init__();self.ids=[];self.links=[];self.headings=0;self.feed(path.read_text(encoding='utf-8'))
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if 'id' in a:self.ids.append(a['id'])
        if tag=='a' and 'href' in a:self.links.append(a['href'])
        if tag=='h1':self.headings+=1
index=json.loads((ROOT/'data/search-index.json').read_text())
knowledge=json.loads((ROOT/'data/knowledge.json').read_text())
for system in SYSTEMS:
    name='guide-system-'+system+'.html'
    path=ROOT/name; text=path.read_text(); page=Page(path)
    assert page.headings==1,name
    assert len(page.ids)==len(set(page.ids)),name
    assert all(x in page.ids for x in ('spis-tresci','przed-startem','image','siec','pakiety','kanaly-epg','backup','diagnoza','zrodla')),name
    assert 'data-orbit-family="guides"' in text and 'data-orbit-page="'+name[:-5]+'"' in text,name
    assert any(x['url']==name for x in index) and any(x['link']==name for x in knowledge),name
    assert '/guide-system-'+system+'</loc>' in (ROOT/'sitemap.xml').read_text()
    assert ('dpkg -i /tmp/' if system=='dreamos' else 'opkg install /tmp/') in text,name
    assert ('opkg install /tmp/' if system=='dreamos' else 'dpkg -i /tmp/') not in text,name
    for link in page.links:
        u=urlsplit(link)
        if u.scheme or u.netloc:continue
        if not u.path:
            if u.fragment:assert u.fragment in page.ids,(name,link)
            continue
        if u.path.endswith('.html'):
            target=ROOT/u.path.lstrip('/')
            assert target.is_file(),(name,link)
            if u.fragment:assert u.fragment in Page(target).ids,(name,link)
for name in ('index.html','guides.html'):
    p=Page(ROOT/name)
    for system in SYSTEMS:assert 'guide-system-'+system+'.html' in p.links,(name,system)
guide=(ROOT/'guides.html').read_text()
assert 'id="aioGuideSystem"' in guide
assert all('data-guide-system="'+system+'"' in guide for system in SYSTEMS)
print('AIO Academy V1: 8 system guides, navigation, anchors, package managers and search metadata OK')
