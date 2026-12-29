"""Generate accessible, searchable HTML from the same releases as the live catalogue."""
import json
import re
from datetime import datetime
from html import escape

TOPICS = {
    'aio-tvp-live': 'IPTV i EPG',
    'aio-panel': 'Narzędzia', 'e2-doctor': 'Narzędzia', 'e2-security': 'Narzędzia',
    'dreamosatx': 'Narzędzia', 'aio-napisy-pl': 'Multimedia', 'neoradio': 'Multimedia',
    'recordings': 'Multimedia', 'opencamview': 'Multimedia', 'simple-iptv-epg': 'IPTV i EPG',
    'iptv-dream': 'IPTV i EPG', 'myupdater': 'Listy kanałów', 'pp-channel-sync': 'Listy kanałów',
    'picon-updater': 'Wygląd', 'aiohd-next': 'Wygląd',
}

def date_of(p):
    for fmt in ('%d.%m.%Y', '%Y-%m-%d'):
        try:
            return datetime.strptime(p.get('updated',''),fmt).date()
        except ValueError:
            pass
    raise ValueError('Brak prawidłowej daty projektu '+p['id'])

def stamp(p):
    date = date_of(p)
    label = 'Publikacja w repozytorium' if p.get('dateSource') else 'Aktualizacja'
    return (f'<span class="aio-stamp" data-release-id="{escape(p["id"])}">'
            f'<b>Wersja {escape(p["version"])}</b>'
            f'<time datetime="{date}" title="{label}">{date:%d.%m.%Y}</time></span>')

def generate(root,catalog,check):
    rows = {p['id']:p for p in catalog['projects']}
    js=(root/'assets/js/aio-command-catalog.mjs').read_text('utf-8')
    previews=json.loads(js.split('const previews=Object.freeze(',1)[1].split(');',1)[0])
    cards=[]
    for p in sorted(rows.values(),key=lambda x:(-date_of(x).toordinal(),x['name'].casefold())):
        key=p['id']
        if not p.get('version') or not re.fullmatch(r'[a-z0-9-]+\.html',p['page']):
            raise ValueError('Sprawdź wersję i adres projektu '+key)
        if p['page'] not in previews:
            raise ValueError('Dodaj grafikę w aio-command-catalog.mjs dla '+key)
        img,alt=previews[p['page']]
        if not re.fullmatch(r'(?:assets/img|pliki)/[a-zA-Z0-9/_.+-]+',img) or '..' in img:
            raise ValueError('Sprawdź grafikę '+key)
        shown = p.get("coverVersion", p["version"])
        if "coverVersion" in p:
            from aio_sync_downloads import version_order
            if version_order(shown) >= version_order(p["version"]) or shown not in alt:
                raise ValueError('Niespójna wersja zrzutu ekranu dla '+key)
        if not (root / img).is_file():
            raise ValueError('Brak grafiki dla '+key)
        if img.startswith('assets/img/releases/') and (img!=f'assets/img/releases/{key}-{shown}.webp' or p['updated'] not in alt):
            raise ValueError('Okładka wymaga aktualizacji dla '+key)
        if p['category'] not in ('Wtyczka Enigma2','Skin Enigma2'):
            continue
        topic=TOPICS.get(key,'Narzędzia')
        card=(f'<a class="aio-plugin-tile" href="{p["page"]}" data-plugin-card data-topic="{topic}">'
              f'<img src="/{img}" width="640" height="360" loading="lazy" decoding="async" alt="">'
              f'<span class="aio-tile-copy"><small>{topic}</small><strong>{escape(p["name"])}</strong>'
              f'{stamp(p)}<span class="aio-tile-summary">{escape(p["summary"])}</span>'
              '<span class="aio-tile-action">Opis i pobieranie <span aria-hidden="true">→</span></span></span></a>')
        cards.append(card)
    for name in ('plugins','projects-aio','android-apps','windows-apps','index','ecosystem','compatibility'):
        path=root/(name+'.html')
        current=previous=path.read_text('utf-8')
        if name=='plugins':
            start,end='<!-- aio-tiles -->','<!-- /aio-tiles -->'
            if current.count(start)!=1 or current.count(end)!=1:
                raise ValueError('Brak znaczników katalogu w plugins.html')
            current=current.split(start)[0]+start+'\n'+'\n'.join(cards)+'\n'+end+current.split(end)[1]
        current=re.sub(r'<span class="aio-stamp" data-release-id="([\w-]+)">.*?</span>',
                       lambda m:stamp(rows[m[1]]),current)
        current=re.sub(r'<time data-release-date="([\w-]+)"[^>]*>[^<]*</time>',
                       lambda m:f'<time data-release-date="{m[1]}" datetime="{date_of(rows[m[1]])}">{date_of(rows[m[1]]):%d.%m.%Y}</time>',current)
        if current!=previous:
            if check:
                raise ValueError('Odśwież karty w '+path.name+' poleceniem python3 scripts/aio_catalog_v1.py build')
            path.write_text(current,encoding='utf-8')
