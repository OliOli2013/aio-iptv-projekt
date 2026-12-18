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
versions={p['id']:p['version'] for p in json.loads((root/'data/aio-catalog-v1.json').read_text())['projects']}
assert set(src) <= set(versions)
known=versions['simple-iptv-epg']
assert known and src['simple-iptv-epg']=='SimpleIPTV_EPG'
seen=[]
def fake(repo):
    seen.append(repo)
    return [row(known)] if repo=='SimpleIPTV_EPG' else []
report=m.scan(fake)
assert set(seen)==set(src.values())
assert m.normal('4.0.1 Stable')==m.normal('v4.0.1')
assert m.normal('4.0.1-r1')!=m.normal('4.0.1-r2')
assert report['candidates']==[] and report['errors']==[]
changed=m.scan(lambda repo: [row(known+'-test.9999')] if repo=='SimpleIPTV_EPG' else [])
assert not changed['errors']
assert [(c['project'],c['tag']) for c in changed['candidates']]==[('simple-iptv-epg',known+'-test.9999')]
print('Release discovery: filtering, test channel, no invented digest PASS')
