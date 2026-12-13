#!/usr/bin/env python3
"""Check all eight identities, source provenance and unmodified upstream Git blobs."""
import hashlib,json
from pathlib import Path
from html.parser import HTMLParser
ROOT=Path(__file__).resolve().parents[1]
BRANDS=json.loads((ROOT/'data/academy-system-branding.json').read_text())
SYSTEMS=['openatv','openpli','egami','openvix','openbh','vti','pure2','dreamos']
assert list(BRANDS)==SYSTEMS
assert all(b['local'] for b in BRANDS.values()),'All system artwork must be self-hosted'
def sha(data):return hashlib.sha1(f'blob {len(data)}\0'.encode()+data).hexdigest()
for id,b in BRANDS.items():
    page=(ROOT/f'guide-system-{id}.html').read_text()
    assert page.count('class="hero-compact aio-course-hero aio-system-branded-hero"')==1,id
    assert f'data-academy-brand="{id}"' in page,id
    assert f'data-system-art="{id}"' in page,id
    assert 'class="aio-system-brand-figure"' in page and 'Źródło grafiki' in page,id
    assert b['hero'] in page and b['source'].replace('&','&amp;') in page,id
    assert b['package_manager']==('DEB / dpkg' if id=='dreamos' else 'IPK / opkg'),id
    assert 'aio-academy-branding-v1.css?v=20261213-brand1' in page,id
    if b['local']:
        for key,digest in [('hero',b['git_blob_sha']),('thumbnail',b.get('thumbnail_git_blob_sha',b['git_blob_sha']))]:
            path=ROOT/b[key].lstrip('/')
            assert path.is_file(),path
            assert sha(path.read_bytes())==digest,path
    else:
        assert id=='vti' and b['hero'].startswith('https://wiki.vuplus-support.org/images/'),id
for name in ['index.html','guides.html']:
    text=(ROOT/name).read_text()
    for id,b in BRANDS.items():
        assert text.count(f'data-system-art="{id}"')==1,(name,id)
        assert b['thumbnail'] in text,(name,id)
    assert 'aio-academy-branding-v1.js?v=20261213-brand1' in text,name
css=(ROOT/'assets/css/aio-academy-branding-v1.css').read_text()
assert '@layer ao-repair' in css and '--ao-cover:none' in css and 'object-fit:contain' in css
assert BRANDS['vti']['source_image'].startswith('https://wiki.vuplus-support.org/images/')
assert 'wycinek' in BRANDS['vti']['kind']
print('Academy branding: eight guides, two system pickers, provenance, asset integrity, correct package managers PASS')
