#!/usr/bin/env python3
"""Import original publisher boot artwork; verify upstream Git blob hashes."""
from pathlib import Path
import base64, hashlib, html, io, json, subprocess, tempfile, urllib.request, urllib.parse
from PIL import Image
ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'assets/img/academy/systems'
MANIFEST = ROOT / 'data/academy-system-branding.json'
def gitsha(data):
    return hashlib.sha1(f'blob {len(data)}\0'.encode() + data).hexdigest()
def get(url):
    req = urllib.request.Request(url, headers={'User-Agent':'AIO-TunerHub/bootlogo-import'})
    with urllib.request.urlopen(req,timeout=45) as res:
        data=res.read(12*1024*1024+1)
    if len(data)>12*1024*1024: raise ValueError('Asset exceeds size limit')
    return data
def github_blob(repo,sha):
    obj=json.loads(get(f'https://api.github.com/repos/{repo}/git/blobs/{sha}'))
    data=base64.b64decode(obj['content'])
    if gitsha(data)!=sha: raise ValueError(f'Upstream checksum mismatch: {repo}')
    return data
def dhash(img):
    pixels=list(img.convert('L').resize((9,8)).getdata())
    return ''.join('1' if pixels[y*9+x]>pixels[y*9+x+1] else '0' for y in range(8) for x in range(8))
def wiki_openpli():
    # Match the user-provided 800x450 release artwork, not arbitrary wiki graphics.
    expected='0000011100000111000100010000000100001001000000110000011100011111'
    for host in ['https://mediawiki.openpli.org','https://wiki.openpli.org']:
        for endpoint in ['/api.php','/w/api.php']:
            try:
                query=urllib.parse.urlencode({'action':'query','titles':'File:OpenPLi_9.2.jpg','prop':'imageinfo','iiprop':'url','iiurlwidth':'800','format':'json'})
                pages=json.loads(get(host+endpoint+'?'+query))['query']['pages']
                info=next(iter(pages.values()))['imageinfo'][0]
                url=info.get('thumburl',info['url'])
                if urllib.parse.urlparse(url).hostname not in {'wiki.openpli.org','mediawiki.openpli.org','openpli.org'}: continue
                data=get(url); img=Image.open(io.BytesIO(data))
                if abs(img.width/img.height-16/9)>0.05: continue
                if sum(a!=b for a,b in zip(dhash(img),expected))<=4:
                    return data,info.get('descriptionurl',host+'/File:OpenPLi_9.2.jpg')
            except Exception as exc:
                print(f'Wiki source not verified: {exc}',flush=True)
    return None
sources={
 'openpli':('OpenPLi/openpli-oe-core','e6ef5e7bec72468f0ebe1a083ad0a9663ab25e43','release-9.2/meta-openpli/recipes-openpli/bootlogo/openpli-bootlogo/bootlogo.mvi','Bootlogo OpenPLi z oficjalnego pakietu 9.2'),
 'openvix':('oe-alliance/oe-alliance-core','acc9fe888a139deb2b2cd82a2f829cf028ce3ada','6.0/meta-oe/recipes-distros/openvix/image/openvix-bootlogo/bootlogo.mvi','Bootlogo OpenViX z OE-Alliance'),
 'openbh':('oe-alliance/oe-alliance-core','9ac84e4084b8a7bfac5a1052ed4df75bae34f7f3','6.0/meta-oe/recipes-distros/openbh/bootlogo/files/bootlogo.mvi','Bootlogo OpenBH z OE-Alliance'),
 'dreamos':('opendreambox/bootlogo','20b8e8d5868beed7d7141116a6da8b5434d1e119','master/bootlogo.bmp','Oryginalne bootlogo Dreambox z repozytorium OpenDreambox'),
}
brands=json.loads(MANIFEST.read_text())
for id,(repo,digest,path,kind) in sources.items():
    source=f'https://github.com/{repo}/blob/{path}'
    wiki=wiki_openpli() if id=='openpli' else None
    if wiki:
        data,source=wiki
        kind='Bootlogo OpenPLi 9.2 z Wiki'
        extension='.jpg'
    else:
        data=github_blob(repo,digest)
        extension=Path(path).suffix
    with tempfile.TemporaryDirectory() as temp:
        original=Path(temp)/('source'+extension)
        original.write_bytes(data)
        frame=Path(temp)/'frame.png'
        if extension == '.mvi':
            if data.startswith(b'\x00\x00\x01\xb3'):
                fmt='mpegvideo'
            elif data.startswith((b'\x00\x00\x00\x01',b'\x00\x00\x01')):
                fmt='h264'
            else:
                raise ValueError(f'Unsupported MVI signature: {id}: {data[:16].hex()}')
            print(f'{id}: decoding explicit {fmt}',flush=True)
            subprocess.run(['ffmpeg','-nostdin','-v','error','-y','-f',fmt,'-i',str(original),'-frames:v','1',str(frame)],check=True)
            im=Image.open(frame).convert('RGB')
        else:
            im=Image.open(original).convert('RGB')
        im.thumbnail((1280,720),Image.Resampling.LANCZOS)
        if im.width<300 or im.height<160: raise ValueError(f'Invalid dimensions: {id}')
        target=ASSETS/f'{id}-bootlogo.webp'
        im.save(target,'WEBP',quality=90,method=6)
    old=brands[id].copy()
    newpath='/'+target.relative_to(ROOT).as_posix()
    brands[id].update(hero=newpath,thumbnail=newpath,kind=kind,source=source,git_blob_sha=gitsha(target.read_bytes()),thumbnail_git_blob_sha=gitsha(target.read_bytes()),source_git_blob_sha=gitsha(data),derivation='Original publisher artwork converted to WebP; aspect ratio preserved. No generated artwork.')
    for page in [ROOT/f'guide-system-{id}.html',ROOT/'index.html',ROOT/'guides.html']:
        content=page.read_text()
        for a,b in [(old['hero'],newpath),(old['thumbnail'],newpath),(html.escape(old['kind']),html.escape(kind)),(html.escape(old['source']),html.escape(source))]:
            content=content.replace(a,b)
        page.write_text(content)
    print(id,source,im.size,flush=True)
MANIFEST.write_text(json.dumps(brands,ensure_ascii=False,indent=2)+'\n')
css=ROOT/'assets/css/aio-academy-branding-v1.css'
content=css.read_text()
marker='/* Full boot screens: preserve aspect ratio and use available frame. */'
if marker not in content:
    content+='\n'+marker+'\n'+','.join(f'.aio-system-art[data-system-art="{id}"]' for id in sources)+'{padding:0}\n'
    content+='@layer ao-repair {html[data-orbit-family="guides"] body.aio-orbit-site main .aio-system-branded-hero .aio-system-art-hero[data-system-art="dreamos"] img{width:100%!important;height:100%!important;object-fit:contain!important}}\n'
    css.write_text(content)
test=ROOT/'tests/aio-academy-branding-browser.py'
test.write_text(test.read_text().replace('openpli-logo.png','openpli-bootlogo.webp'))
