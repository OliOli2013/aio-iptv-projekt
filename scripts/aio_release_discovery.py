#!/usr/bin/env python3
"""Read-only public release discovery. No automatic catalog/access changes."""
import argparse, json, os, re, urllib.request, urllib.error, urllib.parse
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def normal(v): return str(v or '').strip().lower().lstrip('v').removesuffix(' stable').replace(' ','')
def candidate_rows(project,repo,releases,known):
    result=[]
    if not isinstance(releases,list): raise ValueError('Nieprawidłowa odpowiedź GitHub')
    for r in releases[:12]:
        if not isinstance(r,dict) or r.get('draft') or not r.get('published_at'):continue
        tag=str(r.get('tag_name',''))[:100]
        if not tag or normal(tag) in known:continue
        assets=[]
        for a in r.get('assets',[]):
            name=str(a.get('name',''))
            if a.get('state')!='uploaded' or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9._+~-]{0,180}\.(?:ipk|deb)',name,re.I):continue
            digest=str(a.get('digest') or '')
            assets.append({'name':name,'bytes':a.get('size'),'github_digest':digest if re.fullmatch(r'sha256:[0-9a-f]{64}',digest) else None})
        if not assets:continue
        url='https://github.com/OliOli2013/'+repo+'/releases/tag/'+urllib.parse.quote(tag,safe='')
        result.append({'project':project,'repository':repo,'tag':tag,'published_at':r['published_at'],'channel':'test' if r.get('prerelease') or re.search(r'(?i)rc\d*|beta|alpha|test|hds|preview',tag) else 'review','release_url':url,'assets':assets,'notes':str(r.get('body') or '')[:4000]})
    return result
def scan(fetch):
    sources=json.loads((ROOT/'data/aio-release-sources-v1.json').read_text())
    cat=json.loads((ROOT/'data/aio-catalog-v1.json').read_text())
    rows=[];errors=[]
    for project,repo in sources.items():
        if not re.fullmatch(r'[A-Za-z0-9._-]+',repo):raise ValueError('Nieprawidłowe repozytorium')
        known={normal(r['version']) for r in cat['releases'] if r['project_id']==project}
        known.update(normal(p['version']) for p in cat['projects'] if p['id']==project)
        try:rows.extend(candidate_rows(project,repo,fetch(repo),known))
        except Exception as e:errors.append({'repository':repo,'error':str(e)[:200]})
    return {'candidates':sorted(rows,key=lambda r:r['published_at'],reverse=True),'errors':errors,'note':'Kandydaci do weryfikacji; status review nie oznacza stabilności. Digest GitHub nie jest niezależnie zweryfikowaną sumą. Bez zmian katalogu i uprawnień.'}
def fetch(repo):
    url='https://api.github.com/repos/OliOli2013/'+repo+'/releases?per_page=12'
    headers={'Accept':'application/vnd.github+json','User-Agent':'AIO-release-discovery','X-GitHub-Api-Version':'2022-11-28'}
    # Token optional; never printed or included in artifacts.
    if os.environ.get('GH_TOKEN'):headers['Authorization']='Bearer '+os.environ['GH_TOKEN']
    with urllib.request.urlopen(urllib.request.Request(url,headers=headers),timeout=15) as r:
        return json.load(r)
def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output',default='aio-release-review.json');args=parser.parse_args()
    report=scan(fetch);Path(args.output).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
    print(f"Kandydaci: {len(report['candidates'])}; źródła z błędem: {len(report['errors'])}. Raport nie publikuje pakietów.")
    if report['errors']:raise SystemExit(1)
if __name__=='__main__':main()
