#!/usr/bin/env python3
import importlib.util
from pathlib import Path
p=Path(__file__).resolve().parents[1]/'scripts/aio_release_discovery.py'
spec=importlib.util.spec_from_file_location('release',p);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def row(tag,**extra):return dict(tag_name=tag,published_at='2026-12-13T00:00:00Z',draft=False,prerelease=False,assets=[{'name':'plugin.ipk','state':'uploaded','size':10}],**extra)
r=m.candidate_rows('aio-panel','PanelAIO-Plugin',[row('v18.2.3'),row('v18.2.4-rc1'),{**row('draft'),'draft':True},{**row('fake'),'assets':[{'name':'bad.exe','state':'uploaded'}]}],{'18.2.3'})
assert len(r)==1 and r[0]['channel']=='test',r
assert r[0]['assets'][0]['github_digest'] is None
report=m.scan(lambda repo: [])
assert report['candidates']==[] and report['errors']==[]
print('Release discovery: filtering, test channel, no invented digest PASS')
