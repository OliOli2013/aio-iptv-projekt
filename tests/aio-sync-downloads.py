"""Offline publication tests on an isolated subset of the website."""
import hashlib
import json
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

SRC = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SRC / 'scripts'))
from aio_sync_downloads import (MANIFEST, SOURCES, PACKAGES, apply_downloads, load_manifest,
                                package_name, verified_release_mirror)


def example(root, project, version):
    repo = json.loads((root / SOURCES).read_text())[project]
    tag = 'v' + version.split('-r')[0]
    assets = {}
    kinds = ('ipk',) if project == 'aiohd-next' else ('ipk', 'deb')
    for kind in kinds:
        name = package_name(project, version, kind)
        if project == 'neoradio':
            name = f'enigma2-plugin-extensions-neoradio_all.{kind}'
        url = f'https://github.com/OliOli2013/{repo}/releases/download/{tag}/{name}'
        assets[kind] = dict(name=name, url=url, size=96424 if kind == 'deb' else 8256000,
                            sha256=hashlib.sha256(url.encode()).hexdigest())
    return dict(id=project, repo=repo, version=version, tag=tag, date='01.01.2030',
                published_at='2029-12-31T23:40:00Z', assets=assets)


class TestDownloads(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name)
        for directory in ('assets/releases', 'pliki'):
            (self.root / directory).mkdir(parents=True)
        for path in (SOURCES, MANIFEST, 'data/downloads.json', 'data/status-targets.json',
                     'functions/_aio_free_plugins_v1.js', 'downloads.html', 'one-liner.html',
                     'assets/js/aio-panel-public-v1.js', 'integrity/aio-protected-downloads-v1.json',
                     'integrity/aio_private_r2_inventory.json'):
            (self.root / path).parent.mkdir(exist_ok=True, parents=True)
            shutil.copyfile(SRC / path, self.root / path)

    def test_upgrades_and_repeated_runs(self):
        before = load_manifest(self.root)
        for project in PACKAGES:
            revision = {'simple-iptv-epg': '-r1', 'aiohd-next': '-r0'}.get(project, '')
            for version in ('88.1.0', '88.2.0'):
                release = example(self.root, project, version + revision)
                rows = apply_downloads(self.root, release)
                self.assertEqual(rows, apply_downloads(self.root, release))
                manifest = load_manifest(self.root)
                html = (self.root / 'downloads.html').read_text()
                entries = json.loads((self.root / 'data/downloads.json').read_text())
                for entry in entries:
                    if entry['sourcePage'] == rows[0]['sourcePage'] and entry['status'] == 'Aktualna':
                        self.assertEqual(entry['version'], release['version'])
                        self.assertEqual(entry['date'], release['date'])
                        if entry['kind'] == 'LINK' and project == 'opencamview':
                            self.assertTrue(entry['href'].endswith('/' + release['tag']))
                if project == 'neoradio':
                    self.assertIn('Aktualna wersja ' + release['version'] + '</a>', html)
                for row in rows:
                    self.assertEqual(row['access'], 'publiczny')
                    kind = row['kind'].lower()
                    asset = release['assets'][kind]
                    self.assertEqual(row['sha256'], asset['sha256'])
                    for field in ('href', 'size', 'version', 'date', 'title', 'sha256'):
                        self.assertIn(row[field], html)
                    if project == 'aio-panel':
                        sums = (self.root / f'assets/releases/SHA256SUMS-{version}.txt').read_text()
                        self.assertIn(asset['sha256'] + '  ' + asset['name'], sums)
                        self.assertEqual(manifest['stablePanel'], version)
                    else:
                        href = row['href']
                        self.assertIn(version, href)
                        self.assertEqual(manifest['mirrors'][href], asset['url'])
                        self.assertTrue(verified_release_mirror(self.root, href))
                        self.assertEqual((self.root / (href + '.sha256')).read_text(),
                                         asset['sha256'] + '  ' + Path(href).name + '\n')
                for group in ('mirrors', 'panel'):
                    self.assertEqual(before[group], {k: manifest[group][k] for k in before[group]})
                before = manifest
                if project == 'pp-channel-sync':
                    command = (self.root / 'one-liner.html').read_text()
                    self.assertEqual(command.count(release['assets']['ipk']['url']), 2)
                    self.assertEqual(command.count(release['assets']['ipk']['sha256']), 2)
                if project == 'iptv-dream':
                    self.assertIn(release['assets']['ipk']['url'], (self.root / 'data/status-targets.json').read_text())

    def test_conflicts_leave_all_downloads_untouched(self):
        release = example(self.root, 'iptv-dream', '88.2.0')
        entry = self.root / 'integrity/aio_private_r2_inventory.json'
        data = json.loads(entry.read_text())
        data['objects'].append({'key': 'pliki/' + release['assets']['deb']['name']})
        entry.write_text(json.dumps(data))
        def snapshot():
            return {p: p.read_bytes() for p in self.root.rglob('*') if p.is_file()}
        before = snapshot()
        with self.assertRaises(ValueError):
            apply_downloads(self.root, release)
        for field, value in (('url', 'https://example.invalid/file.deb'), ('sha256', 'not-a-digest'),
                             ('name', '../secret.deb'), ('size', -1)):
            bad = example(self.root, 'e2-doctor', '88.2.0')
            bad['assets']['deb'][field] = value
            with self.assertRaises(ValueError):
                apply_downloads(self.root, bad)
        with self.assertRaises(ValueError):
            apply_downloads(self.root, example(self.root, 'aio-panel', '1.0.0'))
        self.assertEqual(snapshot(), before)


if __name__ == '__main__':
    unittest.main()
