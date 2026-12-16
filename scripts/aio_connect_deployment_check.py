#!/usr/bin/env python3
"""Check public production assets without account, cookies, or D1/API access."""
import hashlib, time, urllib.request
from html.parser import HTMLParser
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
BASE='https://aio-iptv-projekt.pages.dev'
FILES=['assets/js/aio-connect-v1.mjs','assets/js/aio-connect-core.mjs','assets/css/aio-connect-v1.css']

class ConnectAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and attrs.get('type') == 'module':
            field, path = 'src', FILES[0]
        elif tag == 'link' and attrs.get('rel') == 'stylesheet':
            field, path = 'href', FILES[2]
        else:
            return
        url = attrs.get(field) or ''
        if url.partition('?')[0] == '/' + path:
            self.refs.setdefault(path, []).append(url)

def references(page):
    parser = ConnectAssets()
    parser.feed(page.decode('utf-8'))
    parser.close()
    if b'AIO CONNECT V1' not in page or any(len(parser.refs.get(path, [])) != 1 for path in (FILES[0], FILES[2])):
        raise SystemExit('Brak wymaganych elementów AIO Connect lub zduplikowany zasób.')
    return parser.refs

def get(path):
    req=urllib.request.Request(BASE+'/'+path+'?aio_verify='+str(int(time.time())),headers={'Cache-Control':'no-cache','User-Agent':'AIO deployment check'})
    with urllib.request.urlopen(req,timeout=20) as r:return r.read()
def main():
    page=get('connect.html')
    if references(page)!=references((ROOT/'connect.html').read_bytes()):
        raise SystemExit('Odsyłacze do zasobów AIO Connect różnią się od connect.html w repozytorium.')
    for path in FILES:
        expected=hashlib.sha256((ROOT/path).read_bytes()).digest()
        if hashlib.sha256(get(path)).digest()!=expected:raise SystemExit('Niezgodny publiczny zasób: '+path)
        print('PASS '+path)
    print('Publiczny HTML i wszystkie trzy zasoby zgodne z repozytorium.')
if __name__=='__main__':main()
