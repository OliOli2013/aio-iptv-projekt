#!/usr/bin/env python3
"""Read-only catalog sanity audit for AIO. Does not touch downloads or D1/R2."""
from pathlib import Path
import hashlib,json,re,sys
from urllib.parse import urlsplit,unquote
from aio_integrity_audit import declared_function_route, load_private_r2_inventory, verified_public_mirror
from aio_private_manifest import DEB, inventory, path_for
ROOT=Path(__file__).resolve().parent.parent
p=ROOT/'data/downloads.json'
items=json.loads(p.read_text('utf-8'))
projects=json.loads((ROOT/'data/projects.json').read_text('utf-8'))
if not isinstance(items,list) or not isinstance(projects,list):sys.exit('BŁĄD: katalogi JSON nie są listami')
errors=[];warnings=[];checked_hashes=0;checked_routes=0;checked_private=0
private=inventory(ROOT); r2=load_private_r2_inventory()
for i,x in enumerate(items,1):
    if not isinstance(x,dict):errors.append(f'Wpis {i}: nieprawidłowy typ');continue
    href=str(x.get('href') or '')
    if not href:errors.append(f'Wpis {i}: brak href');continue
    u=urlsplit(href)
    if u.scheme or u.netloc:continue
    target=(ROOT/unquote(u.path).lstrip('/')).resolve()
    if not target.is_relative_to(ROOT.resolve()):errors.append(f'Niebezpieczna ścieżka: {href}');continue
    if target.relative_to(ROOT).as_posix()==DEB and not target.is_file() and (ROOT/'functions/pliki/[[path]].js').is_file():
        source=(ROOT/path_for(DEB)).resolve()
        if source.is_relative_to(ROOT) and source.is_file():target=source
    digest=str(x.get('sha256') or '').lower()
    if not target.is_file() and not (not target.suffix and target.with_suffix('.html').is_file()):
        key=target.relative_to(ROOT).as_posix()
        if u.path.startswith('/api/') and declared_function_route(unquote(u.path)):
            checked_routes+=1
            continue
        if key in private or key in r2:
            record=r2.get(key) or private[key]
            if record['sha256']!=digest:errors.append(f'Niezgodna suma katalogu z manifestem prywatnym: {href}')
            else:checked_private+=1
            continue
        if verified_public_mirror(key):
            checksum=ROOT/(key+'.sha256')
            if (x.get('access')!='publiczny' or not re.fullmatch(r'[a-f0-9]{64}',digest)
                    or not checksum.is_file() or checksum.read_text('utf-8').strip()!=f'{digest}  {target.name}'):
                errors.append(f'Niezgodna suma albo uprawnienia pakietu publicznego: {href}')
            else:checked_routes+=1
            continue
        errors.append(f'Brak pliku: {href}');continue
    if len(digest)==64 and re.fullmatch(r'[0-9a-f]{64}',digest) and target.is_file():
        h=hashlib.sha256()
        with target.open('rb') as f:
            for chunk in iter(lambda:f.read(1024*1024),b''):h.update(chunk)
        checked_hashes+=1
        if h.hexdigest()!=digest:warnings.append(f'SHA-256 różna od opisu: {href}')
for x in projects:
    if not isinstance(x,dict):continue
    page=x.get('page')
    if page and not (ROOT/str(page)).is_file():errors.append(f'Projekt {x.get("id")}: brak {page}')
print(f'AIO KATALOG: {len(items)} pozycji, {len(projects)} projektów, {checked_hashes} sum SHA-256 sprawdzonych lokalnie, {checked_routes} tras aplikacji, {checked_private} zgodnych wpisów w manifestach prywatnych.')
for err in errors[:50]:print('BŁĄD:',err)
for warning in warnings[:50]:print('UWAGA:',warning)
if errors:sys.exit(1)
print('AIO KATALOG: STRUKTURA OK')
