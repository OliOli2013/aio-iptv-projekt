#!/usr/bin/env python3
"""Read-only active-site audit: links, downloads, hashes, and sitemap.

The preserved archiwum/ folder contains a historical snapshot with obsolete,
relative paths and is intentionally excluded from release validation.
To inspect that snapshot explicitly, use --include-archive.
"""
import argparse,hashlib,html.parser,json,sys,xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlsplit,unquote
from aio_private_manifest import DEB,inventory,path_for
from aio_sync_downloads import verified_release_mirror
ROOT=Path(__file__).resolve().parents[1]
class Parser(html.parser.HTMLParser):
 def __init__(self):super().__init__();self.refs=[]
 def handle_starttag(self,tag,attrs):
  attrs=dict(attrs)
  for key in ['src','href','poster']:
   if attrs.get(key):self.refs.append((key,attrs[key]))
  if attrs.get('srcset'):
   for x in attrs['srcset'].split(','):
    if x.strip():self.refs.append(('srcset',x.strip().split()[0]))

# AIO STABILNOSC V2: Cloudflare Pages Functions are URLs, not static files.
# Accept only exact, explicitly included routes backed by a matching handler.
def declared_function_route(path):
 if not path.startswith('/') or path.endswith('/') or Path(path).suffix:return False
 rules_file=ROOT/'_routes.json'
 if not rules_file.is_file():return False
 try:
  rules=json.loads(rules_file.read_text(encoding='utf-8'))
  includes=rules.get('include',[])
 except (ValueError,OSError,TypeError):return False
 if not isinstance(includes,list) or not (path in includes or '/*' in includes):return False
 # Check actual Pages exclusions before accepting a dynamic function route.
 for excluded in rules.get('exclude',[]):
  if excluded==path or (excluded.endswith('/*') and path.startswith(excluded[:-1])):return False
 rel=Path(path.lstrip('/'))
 if '..' in rel.parts:return False
 handler=ROOT/'functions'/rel.with_suffix('.js')
 return handler.is_file()



# Exact backed routes for public packages hosted in the author's repositories.
_SIMPLE_EPG_IPK='pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.0-r1_all.ipk'
_PUBLIC_MIRRORS={
 'pliki/enigma2-plugin-extensions-piconupdater_2.1.0_all.deb':'https://github.com/OliOli2013/PiconUpdater/releases/download/v2.1.0/enigma2-plugin-extensions-piconupdater_2.1.0_all.deb',
 'pliki/enigma2-plugin-extensions-piconupdater_2.1.0_all.ipk':'https://github.com/OliOli2013/PiconUpdater/releases/download/v2.1.0/enigma2-plugin-extensions-piconupdater_2.1.0_all.ipk',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.deb':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.1.0/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.deb',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.ipk':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.1.0/enigma2-plugin-extensions-simpleiptvepg_4.1.0-r1_all.ipk',
 'pliki/enigma2-plugin-extensions-iptvdream_9.1.0_all.deb':'https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.1.0/enigma2-plugin-extensions-iptvdream_9.1.0_all.deb',
 'pliki/enigma2-plugin-extensions-iptvdream_9.1.0_all.ipk':'https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.1.0/enigma2-plugin-extensions-iptvdream_9.1.0_all.ipk',
 'pliki/enigma2-plugin-extensions-myupdater_5.4_all.deb':'https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.4/enigma2-plugin-extensions-myupdater_5.4_all.deb',
 'pliki/enigma2-plugin-extensions-myupdater_5.4_all.ipk':'https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.4/enigma2-plugin-extensions-myupdater_5.4_all.ipk',
 'pliki/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.deb':'https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.2.0/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.deb',
 'pliki/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.ipk':'https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.2.0/enigma2-plugin-extensions-ppchannelsync_2.2.0_all.ipk',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.deb':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.4/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.deb',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.ipk':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.4/enigma2-plugin-extensions-simpleiptvepg_4.0.4-r1_all.ipk',
 'pliki/enigma2-plugin-extensions-iptvdream_9.0.1_all.deb':'https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.0.1/enigma2-plugin-extensions-iptvdream_9.0.1_all.deb',
 'pliki/enigma2-plugin-extensions-iptvdream_9.0.1_all.ipk':'https://github.com/OliOli2013/IPTV-Dream-Plugin/releases/download/9.0.1/enigma2-plugin-extensions-iptvdream_9.0.1_all.ipk',
 'pliki/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.deb':'https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.3/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.deb',
 'pliki/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.ipk':'https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.3/enigma2-plugin-extensions-ppchannelsync_2.1.3_all.ipk',
 'pliki/enigma2-plugin-extensions-e2doctor_3.1.1_all.ipk':'https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.1/enigma2-plugin-extensions-e2doctor_3.1.1_all.ipk',
 'pliki/enigma2-plugin-extensions-e2doctor_3.1.0_all.ipk':'https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.0/enigma2-plugin-extensions-e2doctor_3.1.0_all.ipk',
 'pliki/enigma2-plugin-extensions-e2doctor_3.1.1_all.deb':'https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.1/enigma2-plugin-extensions-e2doctor_3.1.1_all.deb',
 'pliki/enigma2-plugin-extensions-e2doctor_3.1.0_all.deb':'https://github.com/OliOli2013/E2-Doctor-Plugin/releases/download/3.1.0/enigma2-plugin-extensions-e2doctor_3.1.0_all.deb',
 'pliki/enigma2-plugin-extensions-myupdater_5.3_all.ipk':'https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.3/enigma2-plugin-extensions-myupdater_5.3_all.ipk',
 'pliki/enigma2-plugin-extensions-myupdater_5.3_all.deb':'https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.3/enigma2-plugin-extensions-myupdater_5.3_all.deb',
 'pliki/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.ipk':'https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.2/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.ipk',
 'pliki/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.deb':'https://github.com/OliOli2013/PPChannelSync-Plugin/releases/download/2.1.2/enigma2-plugin-extensions-ppchannelsync_2.1.2_all.deb',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.deb':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.3/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.deb',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.deb':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.1/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.deb',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.ipk':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.3/enigma2-plugin-extensions-simpleiptvepg_4.0.3-r1_all.ipk',
 'pliki/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.ipk':'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.1/enigma2-plugin-extensions-simpleiptvepg_4.0.1-r1_all.ipk',
 'pliki/enigma2-plugin-extensions-myupdater_5.2_all.deb':'https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.2/enigma2-plugin-extensions-myupdater_5.2_all.deb',
 'pliki/enigma2-plugin-extensions-myupdater_5.2_all.ipk':'https://github.com/OliOli2013/MyUpdater-Plugin/releases/download/v5.2/enigma2-plugin-extensions-myupdater_5.2_all.ipk',
 'pliki/enigma2-plugin-extensions-piconupdater_2.0.2_all.deb':'https://github.com/OliOli2013/PiconUpdater/releases/download/v2.0.2/enigma2-plugin-extensions-piconupdater_2.0.2_all.deb',
 'pliki/enigma2-plugin-extensions-piconupdater_2.0.2_all.ipk':'https://github.com/OliOli2013/PiconUpdater/releases/download/v2.0.2/enigma2-plugin-extensions-piconupdater_2.0.2_all.ipk',
 'pliki/enigma2-plugin-extensions-opencamview_2.0.3_all.deb':'https://github.com/OliOli2013/OpenCamView-Plugin/releases/download/v2.0.3/enigma2-plugin-extensions-opencamview_2.0.3_all.deb',
 'pliki/enigma2-plugin-extensions-opencamview_2.0.3_all.ipk':'https://github.com/OliOli2013/OpenCamView-Plugin/releases/download/v2.0.3/enigma2-plugin-extensions-opencamview_2.0.3_all.ipk',
 'pliki/enigma2-plugin-skins-aiohd-next_5.1.0-r0_all.ipk':'https://github.com/OliOli2013/AIOHD-NEXT-Skin/releases/download/5.1.0-r0/enigma2-plugin-skins-aiohd-next_5.1.0-r0_all.ipk',
 _SIMPLE_EPG_IPK:'https://github.com/OliOli2013/SimpleIPTV_EPG/releases/download/4.0.0/'+Path(_SIMPLE_EPG_IPK).name,
 'pliki/enigma2-plugin-extensions-aionapisypl_2.0.0_all.deb':'https://github.com/OliOli2013/AIO-Napisy-PL/releases/download/v2.0.0/enigma2-plugin-extensions-aionapisypl_2.0.0_all.deb',
 'pliki/enigma2-plugin-extensions-aionapisypl_1.0.0_all.deb':'https://raw.githubusercontent.com/OliOli2013/AIO-Napisy-PL/e59ea7290102c47a8960cc710a8e96a815005829/packages/enigma2-plugin-extensions-aionapisypl_1.0.0_all.deb',
 'pliki/enigma2-plugin-extensions-aionapisypl_2.0.0_all.ipk':'https://github.com/OliOli2013/AIO-Napisy-PL/releases/download/v2.0.0/enigma2-plugin-extensions-aionapisypl_2.0.0_all.ipk',
 'pliki/enigma2-plugin-extensions-aionapisypl_1.0.0_all.ipk':'https://raw.githubusercontent.com/OliOli2013/AIO-Napisy-PL/e59ea7290102c47a8960cc710a8e96a815005829/packages/enigma2-plugin-extensions-aionapisypl_1.0.0_all.ipk',
 'pliki/enigma2-plugin-extensions-neoradio_3.3.1_all.ipk':'https://raw.githubusercontent.com/OliOli2013/NeoRadio/dd6de78247ee1c0eaa7ad965fabafef9babcebf4/releases/enigma2-plugin-extensions-neoradio_3.3.1_all.ipk',
 'pliki/enigma2-plugin-extensions-neoradio_3.3.0_all.ipk':'https://raw.githubusercontent.com/OliOli2013/NeoRadio/7998b61d4d74fc073edaca255fad99cb35f7e816/releases/enigma2-plugin-extensions-neoradio_3.3.0_all.ipk',
 'pliki/enigma2-plugin-extensions-neoradio_3.3.1_all.deb':'https://raw.githubusercontent.com/OliOli2013/NeoRadio/dd6de78247ee1c0eaa7ad965fabafef9babcebf4/releases/enigma2-plugin-extensions-neoradio_3.3.1_all.deb',
 'pliki/enigma2-plugin-extensions-neoradio_3.3.0_all.deb':'https://raw.githubusercontent.com/OliOli2013/NeoRadio/7998b61d4d74fc073edaca255fad99cb35f7e816/releases/enigma2-plugin-extensions-neoradio_3.3.0_all.deb',
 'pliki/enigma2-plugin-extensions-e2doctor_3.0.0_all.ipk':'https://raw.githubusercontent.com/OliOli2013/E2-Doctor-Plugin/50897841f5fb78364a11cf6933ff3ddbb3cd3b4f/releases/enigma2-plugin-extensions-e2doctor_3.0.0_all.ipk',
 'pliki/enigma2-plugin-extensions-e2doctor_3.0.0_all.deb':'https://raw.githubusercontent.com/OliOli2013/E2-Doctor-Plugin/50897841f5fb78364a11cf6933ff3ddbb3cd3b4f/releases/enigma2-plugin-extensions-e2doctor_3.0.0_all.deb',
}

def verified_public_mirror(key):
 destination=_PUBLIC_MIRRORS.get(key)
 try:
  if destination is None:
   if not key.startswith('pliki/enigma2-plugin-') or not verified_release_mirror(ROOT,key):return False
   if key in _R2_INVENTORY or key in _VERIFIED_PRIVATE:return False
  routes=json.loads((ROOT/'_routes.json').read_text('utf-8'))
  handler=(ROOT/'functions/pliki/[[path]].js').read_text('utf-8')
  mirrors=(ROOT/'functions/_aio_free_plugins_v1.js').read_text('utf-8')
 except (ValueError,OSError):return False
 url='/'+key
 if url not in routes.get('include',[]) and '/*' not in routes.get('include',[]):return False
 if any(url==x or (x.endswith('/*') and url.startswith(x[:-1])) for x in routes.get('exclude',[])):return False
 if 'servePublicPlugin(context,publicKey)' not in handler:return False
 if destination is None:
  return ("from './_aio_release_packages_v1.js'" in mirrors
          and 'Object.entries(RELEASE_PACKAGES.mirrors)' in mirrors
          and 'PUBLIC.add(key)' in mirrors and 'MIRRORS.set(key,url)' in mirrors)
 return f'  "{key}"' in mirrors and f'MIRRORS.set("{key}","{destination}")' in mirrors


# Private R2 objects verified on 2026-10-25 by the repository owner (object listing
# and local SHA-256 of the downloaded bytes). This offline inventory alone does
# NOT prove that an object remains in R2; see aio_r2_live_verify.py.
_R2_INVENTORY = {}
_VERIFIED_PRIVATE = {}

def load_private_r2_inventory():
 doc=json.loads((ROOT/'integrity/aio_private_r2_inventory.json').read_text(encoding='utf-8'))
 if doc.get('schema_version')!=1 or doc.get('bucket')!='aio-downloads-private':
  raise ValueError('unsupported private R2 inventory schema/bucket')
 objects=doc.get('objects')
 if not isinstance(objects,list) or not objects:
  raise ValueError('empty private R2 inventory')
 result={}
 for obj in objects:
  if not isinstance(obj,dict):raise ValueError('invalid private R2 object entry')
  key=obj.get('key');digest=obj.get('sha256')
  if not isinstance(key,str) or not key.startswith('pliki/') or key.startswith('pliki//') or chr(92) in key or '..' in Path(key).parts or key.endswith('/'):
   raise ValueError('invalid R2 inventory key: '+str(key))
  if not isinstance(digest,str) or len(digest)!=64 or any(ch not in '0123456789abcdef' for ch in digest):
   raise ValueError('invalid R2 inventory sha256 for '+key)
  catalog_status=obj.get('catalog_status','active')
  if catalog_status not in ('active','archived'):
   raise ValueError('invalid R2 catalog status for '+key)
  size=obj.get('size_bytes')
  if size is not None and (type(size) is not int or size<=0):
   raise ValueError('invalid R2 inventory object size for '+key)
  if key in result:raise ValueError('duplicate R2 inventory key: '+key)
  result[key]=obj
 return result

def verification_objects(legacy, protected):
 """Merge trusted inventories only for byte checks. This never changes public access."""
 merged={key:dict(obj) for key,obj in legacy.items()}
 for key,item in protected.items():
  digest,size=item['sha256'],item['size']
  previous=merged.get(key)
  if previous and (previous['sha256']!=digest or previous.get('size_bytes') not in (None,size)):
   raise ValueError('Conflicting R2 metadata for '+key)
  merged[key]={'key':key,'sha256':digest,'size_bytes':size}
 return list(merged.values())

def missing(source,ref):
 ref=ref.strip()
 if not ref or ref.startswith(('#','//','/api/')) or '${' in ref or '{{' in ref:return None
 u=urlsplit(ref)
 if u.scheme or u.netloc or not u.path:return None
 p=unquote(u.path)
 if p.endswith('/'):return None
 dest=((ROOT/p.lstrip('/')) if p.startswith('/') else (source.parent/p)).resolve()
 if not dest.is_relative_to(ROOT.resolve()):return 'Zewnętrzna ścieżka względna: '+p
 if dest.is_file() or (not dest.suffix and dest.with_suffix('.html').is_file()):return None
 if (p.lstrip('/') in _R2_INVENTORY and
     dest == (ROOT/p.lstrip('/')).resolve()):return None
 key=dest.relative_to(ROOT.resolve()).as_posix()
 # A metadata/route check, not a live R2 check. Only accept known private keys.
 if key in _VERIFIED_PRIVATE or verified_public_mirror(key):return None
 if key==DEB and (ROOT/path_for(key)).is_file() and (ROOT/'functions/pliki/[[path]].js').is_file():return None
 if declared_function_route(p):return None
 return p

def audit(sha,strict,include_archive=False):
 bad=[];warn=[];pages=0;skipped_archive=0
 global _R2_INVENTORY
 global _VERIFIED_PRIVATE
 try:_VERIFIED_PRIVATE=inventory(ROOT)
 except (OSError,ValueError,TypeError) as e:
  bad.append('Manifest prywatny: '+str(e));_VERIFIED_PRIVATE={}
 try:
  _R2_INVENTORY=load_private_r2_inventory()
  verification_objects(_R2_INVENTORY,_VERIFIED_PRIVATE)
 except (OSError,ValueError,TypeError) as e:
  bad.append('R2 inventory: '+str(e));_R2_INVENTORY={}
 for page in ROOT.rglob('*.html'):
  rel=page.relative_to(ROOT)
  if '.git' in rel.parts or (rel.parts and rel.parts[0]=='dist'):continue
  # Historical 2026 legacy site is preserved for reference, not published
  # as a supported section of the current AIO site. Do not treat its old
  # relative paths as faults of the active pages.
  if not include_archive and rel.parts and rel.parts[0]=='archiwum':
   skipped_archive+=1
   continue
  pages+=1;p=Parser()
  try:p.feed(page.read_text('utf-8',errors='replace'))
  except Exception as e:warn.append(f'{page.relative_to(ROOT)} parser: {e}');continue
  for kind,link in p.refs:
   m=missing(page,link)
   if m:bad.append(f'{page.relative_to(ROOT)} {kind}={link}: brak {m}')
 cat=ROOT/'data/downloads.json';items=[]
 if cat.exists():
  try:items=json.loads(cat.read_text('utf-8'))
  except Exception as e:bad.append('data/downloads.json błędny JSON: '+str(e))
  for x in items:
   href=str(x.get('href',''));m=missing(ROOT/'index.html',href)
   if m:bad.append('downloads.json '+href+' → '+m)
   if sha and not m and not urlsplit(href).scheme and len(str(x.get('sha256','')))==64:
    f=ROOT/href.lstrip('/').split('?')[0]
    if href.lstrip('/')==DEB and not f.is_file():f=ROOT/path_for(DEB)
    if verified_public_mirror(href.lstrip('/')):
     sidecar=ROOT/(href.lstrip('/')+'.sha256')
     expected=f"{str(x['sha256']).lower()}  {f.name}"
     if not sidecar.is_file() or sidecar.read_text('utf-8').strip()!=expected:
      bad.append('Publiczny plik: SHA-256 nie zgadza się z katalogiem: '+href)
    if f.is_file():
     h=hashlib.sha256()
     with f.open('rb') as inp:
      for chunk in iter(lambda:inp.read(1024*1024),b''):h.update(chunk)
     if h.hexdigest().lower()!=str(x['sha256']).lower():warn.append('Niezgodna suma SHA (zweryfikuj metadane): '+href)
  # Each private object must be explicitly listed in the download catalogue;
  # the recorded SHA-256 must match the SHA-256 independently verified from R2.
  if not isinstance(items,list):bad.append('downloads.json: expected a list');items=[]
  catalogue={}
  for item in items:
   if not isinstance(item,dict):continue
   key=str(item.get('href','')).split('?',1)[0].lstrip('/')
   if key in _VERIFIED_PRIVATE and item.get('sha256') and str(item['sha256']).lower()!=_VERIFIED_PRIVATE[key]['sha256']:
    bad.append('Manifest prywatny: SHA nie odpowiada katalogowi: '+key)
   if key in _R2_INVENTORY:
    catalogue[key]=item
    actual=str(item.get('sha256','')).lower()
    if actual!=_R2_INVENTORY[key]['sha256']:
     bad.append('R2 inventory SHA mismatch vs downloads.json: '+key)
  # Historical verified R2 objects stay in R2, even when removed from CURRENT catalogue.
  # Every active R2 object is still mandatory in downloads.json.
  for key,obj in _R2_INVENTORY.items():
   if key not in catalogue and obj.get('catalog_status','active')!='archived':
    bad.append('R2 inventory key not in downloads.json: '+key)
 if (ROOT/'sitemap.xml').exists():
  try:ET.parse(ROOT/'sitemap.xml')
  except ET.ParseError as e:bad.append('sitemap.xml XML: '+str(e))
 for line in bad[:100]:print('BŁĄD:',line)
 for line in warn[:100]:print('UWAGA:',line)
 print(f'HTML aktywne: {pages}; archiwum pominięte: {skipped_archive}; katalog: {len(items)}; błędne odwołania: {len(bad)}; ostrzeżenia: {len(warn)}')
 return 1 if strict and bad else 0
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--strict-links',action='store_true');p.add_argument('--sha',action='store_true');p.add_argument('--include-archive',action='store_true',help='Inspect historic archiwum/ links (not included in release checks)');a=p.parse_args();sys.exit(audit(a.sha,a.strict_links,a.include_archive))

