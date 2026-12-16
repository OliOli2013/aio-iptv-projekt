#!/usr/bin/env python3
"""Verify the public AIO Connect page and the assets it references."""
import hashlib
import re
import time
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://aio-iptv-projekt.pages.dev'
MODULE = 'assets/js/aio-connect-v1.mjs'
CORE = 'assets/js/aio-connect-core.mjs'
STYLE = 'assets/css/aio-connect-v1.css'


class ConnectAssets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = {MODULE: [], STYLE: []}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'script' and attrs.get('type') == 'module':
            path, ref = MODULE, attrs.get('src') or ''
        elif tag == 'link' and 'stylesheet' in (attrs.get('rel') or '').split():
            path, ref = STYLE, attrs.get('href') or ''
        else:
            return
        parts = urlsplit(ref)
        if not parts.scheme and not parts.netloc and parts.path == '/' + path:
            self.refs[path].append(ref)


def references(page):
    parser = ConnectAssets()
    parser.feed(page.decode('utf-8'))
    parser.close()
    if b'AIO CONNECT V1' not in page or any(len(refs) != 1 for refs in parser.refs.values()):
        raise SystemExit('Brak elementów AIO Connect lub zduplikowany odsyłacz do zasobu.')
    return {path: refs[0] for path, refs in parser.refs.items()}


def get(ref):
    path = ref.lstrip('/')
    separator = '&' if '?' in path else '?'
    req = urllib.request.Request(
        BASE + '/' + path + separator + 'aio_verify=' + str(time.time_ns()),
        headers={'Cache-Control': 'no-cache', 'User-Agent': 'AIO deployment check'},
    )
    with urllib.request.urlopen(req, timeout=20) as response:
        return response.read()


def main():
    actual = references(get('/connect.html'))
    expected = references((ROOT / 'connect.html').read_bytes())
    for path in expected:
        if actual[path] != expected[path]:
            raise SystemExit(f'Inny odsyłacz do {path}: {actual[path]} (oczekiwano {expected[path]})')
    imports = re.findall(rb"""\bfrom\s+['"](\./aio-connect-core\.mjs(?:\?[^'"#]+)?)['"]""",
                         (ROOT / MODULE).read_bytes())
    if len(imports) != 1:
        raise SystemExit('Nie można ustalić odsyłacza do modułu podstawowego AIO Connect.')
    actual[CORE] = urljoin(actual[MODULE], imports[0].decode('ascii'))
    for path in (MODULE, CORE, STYLE):
        expected_hash = hashlib.sha256((ROOT / path).read_bytes()).digest()
        if hashlib.sha256(get(actual[path])).digest() != expected_hash:
            raise SystemExit('Niezgodny publiczny zasób: ' + actual[path])
        print('PASS ' + path)
    print('Publiczny HTML i wszystkie trzy zasoby zgodne z repozytorium.')


if __name__ == '__main__':
    main()
