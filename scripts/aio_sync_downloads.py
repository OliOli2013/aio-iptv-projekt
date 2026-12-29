"""Synchronize previously approved public IPK/DEB entries, keeping old routes pinned."""
from datetime import datetime
import json
from pathlib import Path
import re


MANIFEST = 'functions/_aio_release_packages_v1.js'
PREFIX = 'export const RELEASE_PACKAGES = Object.freeze('
SOURCES = 'data/aio-release-sources-v1.json'
PACKAGES = {
    'aio-panel': 'panelaio', 'aio-napisy-pl': 'aionapisypl', 'e2-doctor': 'e2doctor',
    'iptv-dream': 'iptvdream', 'myupdater': 'myupdater', 'neoradio': 'neoradio',
    'opencamview': 'opencamview', 'picon-updater': 'piconupdater',
    'pp-channel-sync': 'ppchannelsync', 'simple-iptv-epg': 'simpleiptvepg',
    'aiohd-next': 'aiohd-next',
}
VERSION = r'[0-9]+(?:\.[0-9]+){1,3}(?:-r[0-9]+)?'
CARD = re.compile(r'<article class="download-card".*?</article>', re.DOTALL)


def load_manifest(root):
    source = (root / MANIFEST).read_text(encoding='utf-8').strip()
    if not source.startswith(PREFIX) or not source.endswith(');'):
        raise ValueError(f'Niepoprawny format {MANIFEST}')
    return json.loads(source[len(PREFIX):-2])


def package_name(project, version, kind):
    group = 'skins' if project == 'aiohd-next' else 'extensions'
    return f'enigma2-plugin-{group}-{PACKAGES[project]}_{version}_all.{kind}'


def asset_url(project, repo, tag, version, kind, name):
    """Only allow this project's exact upstream package, never arbitrary file URLs."""
    tags = {version}
    if project in ('simple-iptv-epg', 'aiohd-next'):
        tags.add(version.split('-r')[0])
    names = {package_name(project, version, kind)}
    if project == 'neoradio':
        names.add(f'enigma2-plugin-extensions-neoradio_all.{kind}')
    if (not re.fullmatch(r'[A-Za-z0-9_.-]+', repo) or not re.fullmatch(VERSION, version)
            or tag.removeprefix('v') not in tags or name not in names):
        raise ValueError(f'Nieprawidłowy pakiet wydania {project} {version}')
    return f'https://github.com/OliOli2013/{repo}/releases/download/{tag}/{name}'


def verified_release_mirror(root, key):
    """Validate generated routes independently in the offline integrity check."""
    target = load_manifest(root)['mirrors'].get(key)
    if not target:
        return False
    parsed = re.fullmatch(r'pliki/enigma2-plugin-(?:extensions|skins)-([a-z0-9-]+)_(' +
                          VERSION + r')_all\.(ipk|deb)', key)
    if not parsed:
        return False
    stem, version, kind = parsed.groups()
    project = next((p for p, label in PACKAGES.items() if label == stem), None)
    if not project or project == 'aio-panel' or key != 'pliki/' + package_name(project, version, kind):
        return False
    repo = json.loads((root / SOURCES).read_text(encoding='utf-8'))[project]
    _, tag, name = target.rsplit('/', 2)
    return target == asset_url(project, repo, tag, version, kind, name)


def size_label(size):
    if size >= 1024**2:
        return f'{size / 1024**2:.2f} MiB'
    return f'{size / 1024:.1f} KiB'


def version_order(version):
    if not re.fullmatch(VERSION, version):
        raise ValueError(f'Nieznana wersja pakietu {version}')
    base, _, revision = version.partition('-r')
    numbers = tuple(map(int, base.split('.')))
    return numbers + (0,) * (4 - len(numbers)) + (int(revision or 0),)


def update_card(html, old, new):
    # A single substitution pass also handles upgrades such as 5.4 -> 5.4.1.
    cards = [m for m in CARD.finditer(html) if f'href="{old["href"]}"' in m[0]]
    if len(cards) != 1:
        raise ValueError(f'Brak jednoznacznej karty {old["href"]}')
    match = cards[0]
    fields = ['href', 'sourceTitle', 'version', 'date', 'size', 'sha256']
    tokens = {old[field]: new[field] for field in fields}
    if (not all(value and value in match[0] for value in tokens)
            or 'data-license="FREE"' not in match[0] or 'data-aio-public-plugin="1"' not in match[0]):
        raise ValueError(f'Niezgodna karta publiczna {old["href"]}')
    pattern = '|'.join(map(re.escape, sorted(tokens, key=len, reverse=True)))
    updated = re.sub(pattern, lambda m: tokens[m[0]], match[0])
    return html[:match.start()] + updated + html[match.end():]


def private_keys(root):
    reserved = set()
    for path in ('aio-protected-downloads-v1.json', 'aio_private_r2_inventory.json'):
        inventory = json.loads((root / 'integrity' / path).read_text(encoding='utf-8'))
        reserved.update(entry['key'] for entry in inventory['objects'])
    return reserved


def update_one_liner(page, old, asset, version):
    filename = re.escape(Path(old['href']).name)
    url = r'https://github\.com/OliOli2013/PPChannelSync-Plugin/releases/download/v?[0-9.]+/' + filename
    # Change both the displayed command and the copy button, preserving checksum verification.
    page, count = re.subn(url, asset['url'], page)
    label = 'Instaluje wersję ' + old['version'] + ' po sprawdzeniu'
    if count != 2 or page.count(old['sha256']) != 2 or page.count(label) != 1:
        raise ValueError('Niespójne polecenie instalacji PP Channel Sync')
    return page.replace(old['sha256'], asset['sha256']).replace(label, f'Instaluje wersję {version} po sprawdzeniu')


def apply_downloads(root: Path, release: dict) -> list[dict]:
    """Apply a verified stable release to an existing public project. No network or binary copies."""
    project, version = release['id'], release['version']
    repos = json.loads((root / SOURCES).read_text(encoding='utf-8'))
    skin = project == 'aiohd-next'
    panel = project == 'aio-panel'
    kinds = ('ipk',) if skin else ('ipk', 'deb')
    if (project not in PACKAGES or repos[project] != release['repo'] or set(release['assets']) != set(kinds)
            or release.get('prerelease') or release.get('draft') or release.get('channel', 'stable') != 'stable'):
        raise ValueError(f'Nieobsługiwane wydanie publiczne {project}')
    if panel and not re.fullmatch(r'[0-9]+\.[0-9]+\.[0-9]+', version):
        raise ValueError('AIO Panel wymaga standardowej wersji stabilnej')
    datetime.strptime(release['date'], '%d.%m.%Y')
    datetime.strptime(release['published_at'], '%Y-%m-%dT%H:%M:%SZ')
    for kind in kinds:
        asset = release['assets'][kind]
        if (type(asset['size']) is not int or asset['size'] <= 0
                or not re.fullmatch(r'[a-f0-9]{64}', asset['sha256'])
                or asset['url'] != asset_url(project, repos[project], release['tag'], version, kind, asset['name'])):
            raise ValueError(f'Niepoprawne metadane {project} {kind}')

    page = ('skin-' if skin else 'plugin-') + project + '.html'
    catalog = json.loads((root / 'data/downloads.json').read_text(encoding='utf-8'))
    rows = [r for r in catalog if r.get('sourcePage') == page and r.get('status') == 'Aktualna'
            and r.get('kind') in ('IPK', 'DEB')]
    if (len(rows) != len(kinds) or {r['kind'].lower() for r in rows} != set(kinds)
            or any(r.get('access') != 'publiczny' for r in rows) or len({r['version'] for r in rows}) != 1):
        raise ValueError(f'Niejednoznaczne pobieranie publiczne {project}')
    previous = rows[0]['version']
    if any(r.get('sourcePage') == page and r.get('status') != 'Aktualna'
           and r.get('version') == version for r in catalog):
        raise ValueError(f'Wersja należy do innego kanału {project} {version}')
    if previous == version and all(r['sha256'] == release['assets'][r['kind'].lower()]['sha256'] for r in rows):
        return rows
    if version_order(version) <= version_order(previous):
        raise ValueError(f'Odmowa wycofania lub podmiany {project} {previous}')

    # Assemble and validate the full change before writing any file.
    pending = {}
    manifest = load_manifest(root)
    reserved = private_keys(root)
    legacy = (root / 'functions/_aio_free_plugins_v1.js').read_text(encoding='utf-8')
    html = (root / 'downloads.html').read_text(encoding='utf-8')
    panel_assets = {}
    sums = {}
    for row in rows:
        kind = row['kind'].lower()
        asset = release['assets'][kind]
        filename = package_name(project, version, kind)
        key = 'pliki/' + filename
        if key in reserved or (root / key).exists() or key in manifest['mirrors'] or key in legacy:
            raise ValueError(f'Zajęta ścieżka {key}')
        sums[kind] = f'{asset["sha256"]}  {filename}\n'
        if panel:
            href = f'/api/aio-panel-{kind}?version={version}'
            panel_assets[kind] = dict(version=version, filename=filename, url=asset['url'],
                                      published_at=release['published_at'], size=asset['size'])
        else:
            href = key
            manifest['mirrors'][key] = asset['url']
            pending[key + '.sha256'] = sums[kind]
        if any(r['href'] == href for r in catalog):
            raise ValueError(f'Powtórzony adres {href}')
        if project == 'pp-channel-sync' and kind == 'ipk':
            command = (root / 'one-liner.html').read_text(encoding='utf-8')
            pending['one-liner.html'] = update_one_liner(command, row, asset, version)
        # Keep the existing project name, dropping old skin edition names when the edition changes.
        title = 'AIOHD NEXT' if skin else row['sourceTitle'].rsplit(' ', 1)[0]
        updated = dict(row, href=href, version=version, date=release['date'], size=size_label(asset['size']),
                       sha256=asset['sha256'], sourceTitle=f'{title} {version}',
                       title=f'{title} {version} — {kind.upper()}')
        html = update_card(html, row, updated)
        row.update(updated)

    # These catalogue links have no separate HTML cards. Keep archive links pinned.
    for row in catalog:
        if row.get('sourcePage') != page or row.get('status') != 'Aktualna' or row.get('kind') != 'LINK':
            continue
        if row.get('access') != 'publiczny':
            raise ValueError(f'Niepubliczne łącze w katalogu {project}')
        repo_url = 'https://github.com/OliOli2013/' + repos[project]
        if row['href'].startswith(repo_url + '/releases/tag/'):
            row['href'] = repo_url + '/releases/tag/' + release['tag']
        elif row['href'] != repo_url + '#readme':
            raise ValueError(f'Nieznane łącze w katalogu {project}')
        for field in ('title', 'sourceTitle'):
            row[field] = row[field].replace(row['version'], version)
        row.update(version=version, date=release['date'])
    html = html.replace(f'href="{page}">Aktualna wersja {previous}</a>',
                        f'href="{page}">Aktualna wersja {version}</a>')

    if panel:
        if manifest['stablePanel'] != previous or version in manifest['panel']:
            raise ValueError('Niespójna historia pobrań AIO Panel')
        manifest['stablePanel'] = version
        manifest['panel'][version] = panel_assets
        pending[f'assets/releases/SHA256SUMS-{version}.txt'] = sums['ipk'] + sums['deb']
        client = 'assets/js/aio-panel-public-v1.js'
        original = (root / client).read_text(encoding='utf-8')
        if original.count(previous) != 2:
            raise ValueError('Niespójna wersja AIO Panel w bramce publicznej')
        pending[client] = original.replace(previous, version)
    if project == 'iptv-dream':
        status = 'data/status-targets.json'
        targets = json.loads((root / status).read_text(encoding='utf-8'))
        target, = [entry for entry in targets if entry['id'] == 'iptv-ipk']
        target.update(name=f'IPTV Dream {version} — plik IPK', url=release['assets']['ipk']['url'])
        pending[status] = json.dumps(targets, ensure_ascii=False, indent=2) + '\n'
    for name in pending:
        if name.endswith(('.sha256', '.txt')) and (root / name).exists():
            raise ValueError(f'Suma kontrolna już istnieje {name}')
    pending[MANIFEST] = PREFIX + json.dumps(manifest, indent=2, sort_keys=True) + ');\n'
    pending['downloads.html'] = html
    pending['data/downloads.json'] = json.dumps(catalog, ensure_ascii=False, indent=2) + '\n'
    for path, content in pending.items():
        (root / path).write_text(content, encoding='utf-8')
    return rows
