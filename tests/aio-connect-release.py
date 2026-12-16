#!/usr/bin/env python3
import importlib.util
from pathlib import Path
p=Path(__file__).resolve().parents[1]/'scripts/aio_release_discovery.py'
spec=importlib.util.spec_from_file_location('release',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def row(tag,**extra):return dict(tag_name=tag,published_at='2026-12-13T00:00:00Z',draft=False,prerelease=False,assets=[{'name':'plugin.ipk','state':'uploaded','size':10}],**extra)
r=m.candidate_rows('aio-panel','PanelAIO-Plugin',[row('v18.2.3'),row('v18.2.4-rc1'),{**row('draft'),'draft':True},{**row('fake'),'assets':[{'name':'bad.exe','state':'uploaded'}]}],{'18.2.3'})
assert len(r)==1 and r[0]['channel']=='test',r
assert r[0]['assets'][0]['github_digest'] is None
import json,re
root=p.parents[1]
src=json.loads((root/'data/aio-release-sources-v1.json').read_text())
worker=(root/'functions/api/aio-connect-v1.js').read_text()
assert json.loads(re.search(r'const RELEASE_SOURCES=Object.freeze\((.*?)\);',worker).group(1))==src
assert set(src) <= {p['id'] for p in json.loads((root/'data/aio-catalog-v1.json').read_text())['projects']}
seen=[]
def fake(repo):
    seen.append(repo)
    return [row('4.0.3')] if repo=='SimpleIPTV_EPG' else []
report=m.scan(fake)
assert set(seen)==set(src.values())
assert m.normal('4.0.1 Stable')==m.normal('v4.0.1')
assert m.normal('4.0.1-r1')!=m.normal('4.0.1-r2')
assert report['candidates']==[] and report['errors']==[]
print('Release discovery: filtering, test channel, no invented digest PASS')

# Verify the deployment checker against the current HTML, stale tags and corrupted bytes offline.
spec=importlib.util.spec_from_file_location('public_check',root/'scripts/aio_connect_deployment_check.py')
check=importlib.util.module_from_spec(spec);spec.loader.exec_module(check)
files={name:(root/name).read_bytes() for name in ['connect.html',*check.FILES]}
check.get=files.__getitem__
check.main()
for path,src,bad in [('connect.html',b'aio-connect-v1.mjs?',b'aio-connect-v1.mjs?old&'),
                    ('connect.html',b'aio-connect-v1.css?',b'disabled.css?'),
                    (check.FILES[1],b'',b'corrupt')]:
    original=files[path]
    files[path]=original.replace(src,bad,1)
    assert files[path]!=original
    try: check.main()
    except SystemExit: pass
    else: raise AssertionError('Expected deployment mismatch for '+path)
    finally: files[path]=original
