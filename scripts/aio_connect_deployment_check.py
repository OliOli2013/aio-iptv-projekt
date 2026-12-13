#!/usr/bin/env python3
"""Check public production assets without account, cookies, or D1/API access."""
import hashlib, time, urllib.request
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
BASE='https://aio-iptv-projekt.pages.dev'
FILES=['assets/js/aio-connect-v1.mjs','assets/js/aio-connect-core.mjs','assets/css/aio-connect-v1.css']
def get(path):
    req=urllib.request.Request(BASE+'/'+path+'?aio_verify='+str(int(time.time())),headers={'Cache-Control':'no-cache','User-Agent':'AIO deployment check'})
    with urllib.request.urlopen(req,timeout=20) as r:return r.read()
def main():
    page=get('connect.html')
    if b'AIO CONNECT V1' not in page or b'aio-connect-v1.mjs?v=20261213-connect1' not in page:raise SystemExit('Publiczny HTML nie zawiera aktualnego AIO Connect.')
    for path in FILES:
        expected=hashlib.sha256((ROOT/path).read_bytes()).digest()
        if hashlib.sha256(get(path)).digest()!=expected:raise SystemExit('Niezgodny publiczny zasób: '+path)
        print('PASS '+path)
    print('Publiczny HTML i wszystkie trzy zasoby zgodne z repozytorium.')
if __name__=='__main__':main()
