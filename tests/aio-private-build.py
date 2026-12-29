"""Synthetic, offline tests. Never read credentials or connect to Cloudflare."""
import contextlib
from datetime import datetime
from zoneinfo import ZoneInfo
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

SRC=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(SRC/'scripts'))
import aio_pages_public_build_v1 as build
import aio_pages_public_verify_v1 as verify
import aio_r2_repair_catalog_v1 as r2
import aio_private_manifest as manifest
import aio_public_payload_guard as guard
import aio_catalog_v1 as catalog
import aio_integrity_audit as integrity
from aio_sync_downloads import load_manifest, size_label

class Tests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup);self.root=Path(self.tmp.name)
        for name in ['functions/_middleware.js','functions/pliki/[[path]].js','functions/api/community-auth.js',
                     'index.html','community.html','community-admin.html','konto.html','downloads.html',
                     '_headers','_redirects','assets/js/demo.js','.well-known/security.txt','pliki/logo.png',
                     'assets/releases/SHA256SUMS-18.2.1.txt','assets/releases/notes.txt','pliki/old/archive.zip',
                     'pliki/enigma2-plugin-extensions-panelaio_18.2.1_all.ipk',manifest.path_for(manifest.DEB)]:
            self.put(name,b'test-content')
        self.put('_routes.json',json.dumps({'include':['/*'],'exclude':['/assets/*']}).encode())
        self.digest=hashlib.sha256(b'test-content').hexdigest()
        self.put('data/downloads.json',json.dumps([{'href':manifest.DEB,'sha256':self.digest}]).encode())
    def put(self,path,body):
        p=self.root/path;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(body)
    def run_check(self,args,result='OK'):
        with patch.object(r2,'ROOT',self.root),patch.object(r2,'wrangler_command',return_value=['fixture']), \
             patch.object(r2,'check_one',return_value=result) as check,patch.object(r2,'run_wrangler',side_effect=AssertionError('No remote write')), \
             patch.object(sys,'argv',['fixture','--check','--all-private','--bucket','preview-fixture',*args]), \
             contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
            return r2.main(),[call.args[1] for call in check.call_args_list]
    def test_build_filters_private_bytes_and_keeps_images_and_checksums(self):
        # Test exact allowlisted paths using synthetic bytes and their own digests.
        # The real build/verify job still checks the production manifest and actual packages.
        fixtures={key:('fixture:'+key).encode() for key in manifest.PUBLIC_PANEL_ASSETS}
        self.assertEqual(len(fixtures),2)
        for key,body in fixtures.items():
            self.put(key,body)
        digests={key:hashlib.sha256(body).hexdigest() for key,body in fixtures.items()}
        with patch.dict(manifest.PUBLIC_PANEL_ASSETS,digests,clear=True), \
             patch.object(build,'ROOT',self.root),patch.object(build,'DEST',self.root/'dist'),patch.object(verify,'PUBLIC',self.root/'dist'):
            build.build();verify.check()
            for key,body in fixtures.items():
                self.assertEqual((self.root/'dist'/key).read_bytes(),body)
            key=next(iter(fixtures))
            (self.root/'dist'/key).unlink()
            with self.assertRaises(RuntimeError):verify.check()
            self.put('dist/'+key,b'tampered')
            with self.assertRaises(RuntimeError):verify.check()
            self.put('dist/'+key,fixtures[key])
            verify.check()
            self.put(key,b'tampered-source')
            with self.assertRaises(RuntimeError):build.build()
            self.put(key,fixtures[key])
            for path in ('pliki/logo.png','assets/releases/SHA256SUMS-18.2.1.txt'):
                self.assertTrue((self.root/'dist'/path).is_file())
            for path in ('pliki/old/archive.zip',manifest.path_for(manifest.DEB),'assets/releases/notes.txt'):
                self.assertFalse((self.root/'dist'/path).exists())
            self.put('dist/assets/releases/unexpected.zip',b'fixture')
            with self.assertRaises(RuntimeError):verify.check()
    def test_routes_are_required(self):
        self.put('_routes.json',b'{"include":["/*"],"exclude":["/pliki/*"]}')
        with patch.object(build,'ROOT',self.root),self.assertRaises(RuntimeError):build.validate_routes()
    def test_integrity_audit_resolves_protected_deb_without_a_static_copy(self):
        with patch.object(integrity,'ROOT',self.root),patch.object(integrity,'_VERIFIED_PRIVATE',{}):
            self.assertIsNone(integrity.missing(self.root/'index.html','/'+manifest.DEB))
            self.assertIsNotNone(integrity.missing(self.root/'index.html','/pliki/unknown.deb'))
    def test_missing_or_inconsistent_files_stop_cutover(self):
        status,keys=self.run_check(['--save-inventory'],'MISSING')
        self.assertNotEqual(status,0);self.assertCountEqual(keys,[manifest.DEB,'pliki/old/archive.zip'])
        self.assertFalse((self.root/manifest.NAME).exists())
        self.put('data/downloads.json',json.dumps([{'href':manifest.DEB,'sha256':'a'*64}]).encode())
        status,keys=self.run_check(['--save-inventory'])
        self.assertNotEqual(status,0);self.assertNotIn(manifest.DEB,keys)
    def test_verified_manifest_survives_clean_clone(self):
        status,keys=self.run_check(['--save-inventory']);self.assertEqual(status,0)
        records=manifest.inventory(self.root);self.assertEqual(set(records),set(keys))
        (self.root/manifest.path_for(manifest.DEB)).unlink()
        (self.root/'pliki/old/archive.zip').unlink()
        self.assertEqual(self.run_check([])[0],0)
        with patch.object(catalog,'ROOT',self.root):
            self.assertEqual(catalog.valid_url(manifest.DEB,True,records),manifest.DEB)
            with self.assertRaises(ValueError):catalog.valid_url('pliki/nonexistent.zip',True,records)
    def test_portal_release_metadata_is_consistent(self):
        raw=json.loads((SRC/'data/downloads.json').read_text());gen=json.loads((SRC/'data/aio-catalog-v1.json').read_text())
        records=[r for r in raw if r.get('sourcePage')=='plugin-aio-panel.html' and r.get('kind') in ('IPK','DEB')]
        delivery=load_manifest(SRC)
        newest=delivery['stablePanel']
        self.assertEqual(len(records),4)
        self.assertEqual({(r['version'],r['kind']) for r in records},{(v,k) for v in ('18.2.3',newest) for k in ('IPK','DEB')})
        current=[r for r in records if r['status']=='Aktualna']
        self.assertEqual(len(current),2)
        self.assertEqual({r['version'] for r in current},{newest})
        self.assertEqual({r['kind'] for r in current},{'IPK','DEB'})
        # The 18.2.3 archive is intentionally served from the verified local allowlist.
        # 18.3.0 is served via the author's public GitHub release, not copied into dist.
        # Digests verified against GitHub release/tag/18.3.0 assets on 2026-12-29.
        github_digests={
            'deb':'28d22e9f2ebbb459e0c75642441460bba98df47795f4060a4ca557fa395a6396',
            'ipk':'6248efe255b568a83caf3d0f3edbe4ac3b22b468f8982dbd87675349f2e36168',
        }
        for ext, digest in github_digests.items():
            filename=f'enigma2-plugin-extensions-panelaio_18.3.0_all.{ext}'
            self.assertIn(f'{digest}  {filename}',(SRC/'assets/releases/SHA256SUMS-18.3.0.txt').read_text().splitlines())
        assets=delivery['panel'][newest]
        checksums=(SRC/f'assets/releases/SHA256SUMS-{newest}.txt').read_text().splitlines()
        self.assertEqual(len(checksums),2)
        self.assertEqual(set(assets),{'ipk','deb'})
        for r in records:
            key=r['href'];matches=[x for x in gen['files'] if x['href']==key]
            self.assertEqual(len(matches),1);entry=matches[0]
            version=r['version'];kind=r['kind'].lower()
            self.assertEqual(key,f'/api/aio-panel-{kind}?version={version}')
            self.assertEqual(entry['release_id'],'legacy-'+hashlib.sha256(key.encode()).hexdigest()[:16])
            self.assertEqual((r['access'],entry['access']),('publiczny','publiczny'))
            self.assertEqual(entry['sha256'],r['sha256'])
            if version=='18.2.3':
                self.assertEqual(r['status'],'Archiwalna')
                public_keys=[p for p in manifest.PUBLIC_PANEL_ASSETS if p.endswith(f'/enigma2-plugin-extensions-panelaio_{version}_all.{kind}')]
                self.assertEqual(len(public_keys),1)
                self.assertEqual(r['sha256'],manifest.PUBLIC_PANEL_ASSETS[public_keys[0]])
            else:
                asset=assets[kind]
                filename=f'enigma2-plugin-extensions-panelaio_{version}_all.{kind}'
                self.assertEqual(asset['version'],version)
                self.assertGreater(asset['size'],0)
                self.assertEqual(size_label(asset['size']),r['size'])
                published=datetime.fromisoformat(asset['published_at'].replace('Z','+00:00'))
                self.assertEqual(r['date'],published.astimezone(ZoneInfo('Europe/Warsaw')).strftime('%d.%m.%Y'))
                self.assertEqual(asset['filename'],filename)
                self.assertIn(asset['url'],[f'https://github.com/OliOli2013/PanelAIO-Plugin/releases/download/{tag}/{filename}'
                                            for tag in (version,'v'+version)])
                self.assertIn(f'{r["sha256"]}  {filename}',checksums)
                self.assertRegex(r['sha256'],r'^[a-f0-9]{64}$')
                self.assertFalse(any(p.endswith('/'+filename) for p in manifest.PUBLIC_PANEL_ASSETS))
    def test_guard_keeps_public_standard_ipk_only(self):
        self.assertTrue(guard.allowed('assets/releases/enigma2-plugin-extensions-panelaio_18.2.1_all.ipk'))
        self.assertFalse(guard.allowed(manifest.DEB));self.assertFalse(guard.allowed('pliki/new-source.zip'))
        self.assertFalse(manifest.private_key('pliki/../file.deb'))
        self.assertFalse(manifest.private_key('pliki/enigma2-plugin-extensions-panelaio_18.2.1_all.ipk'))
        for key in manifest.PUBLIC_PANEL_ASSETS:
            self.assertTrue(guard.allowed(key))
            self.assertFalse(guard.allowed(key+'.zip'))

if __name__=='__main__':unittest.main()
