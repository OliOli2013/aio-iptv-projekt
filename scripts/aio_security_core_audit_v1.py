#!/usr/bin/env python3
"""AIO Security Core V1: read-only local coverage audit, no network/D1/R2.
Raises on uncontrolled newly added debit routes or missing foundational controls.
Cannot prove that public R2 domains or third-party file mirrors are private.
"""
from __future__ import annotations
import json
import re
import sys
from pathlib import Path

root=Path(__file__).resolve().parents[1]
read=lambda p:(root/p).read_text('utf-8')
required={
 'functions/_aio_account_access.js':'coreAdmitDownload(env,request,userId,status)',
 'functions/pliki/[[path]].js':'coreAdmitDownload(env,request,user.id,current)',
 'functions/api/aio-post-link.js':'coreAdmitDownload(env,request,user.id,current)',
 'functions/api/aio-external-download.js':'coreAdmitDownload(env,request,user.id,fresh)',
 'functions/api/aio-link-handoff.js':'coreAdmitDownload(env,request,user.id,fresh)',
 'functions/api/aio-account-access.js':"if(action==='consume')return response({ok:false,paid_required:true",
 'functions/_aio_catalog_downloads_v2.js':'coreAdmitDownload(env,request,user.id,state)',
 'functions/api/aio-member-download.js':'protectedCatalogGate(context)',
 'functions/_aio_monthly_access.js':'used>=0 AND used<3',
 'functions/api/aio-panel-ipk.js':'PUBLIC',
 'functions/_aio_security_core_v1.js':'coreAdmitDownload',
 'functions/api/aio-security-core.js':'requireAdmin',
 'functions/_middleware.js':'isAioInternalRepoPath',
}
failures=[]
for path,marker in required.items():
    try:
        if marker.lower() not in read(path).lower():failures.append('Brak integracji '+path+' ('+marker+')')
    except FileNotFoundError:failures.append('Brak pliku '+path)
def ordered(path,*markers):
    src=read(path)
    offsets=[src.find(m) for m in markers]
    if min(offsets)<0 or offsets!=sorted(set(offsets)):
        failures.append('Brak wymaganej kolejności kontroli: '+path)
ordered('functions/pliki/[[path]].js',
        'publicPluginKey(new URL(request.url).pathname)', 'await sessionUser(request,env)',
        'const state=await getStatus(env,user.id)', '!canOpenPostLink(state)',
        'const admitted=await coreAdmitDownload', 'const asset=await readPrivateFile',
        'const current=await admitFile()', 'await authorizeRange', 'return issued;')
ordered('functions/api/aio-post-link.js','if(!canOpenPostLink(status))','await prepareExternal(env,user,status',
        'if(!canOpenPostLink(current))','await coreAdmitDownload(env,request,user.id,current)')
ordered('functions/api/aio-link-handoff.js','if(!canOpenPostLink(status))','await coreAdmitDownload(env,request,user.id,status)',
        'await prepareExternal(env,user,status','if(!canOpenPostLink(fresh))','await coreAdmitDownload(env,request,user.id,fresh)')
ordered('functions/api/aio-external-download.js','verifyTicketSource(env,t,url.origin)',
        'if(!canOpenPostLink(state))','coreAdmitDownload(env,request,user.id,state)',
        'takeTicket(env,token,user.id)','if(!canOpenPostLink(fresh))',
        'coreAdmitDownload(env,request,user.id,fresh)',"'Location':t.href")
ordered('functions/api/aio-member-download.js','await protectedCatalogGate(context)','if(!gate.user)',
        "request.method==='HEAD'","Location:fixed","Location:selected.item.href")
# Historical quota tools remain in place, but no current delivery route may debit monthly FREE.
allowed=set()
found=[]
for p in sorted((root/'functions').rglob('*.js')):
    path=p.relative_to(root).as_posix()
    if path=='functions/_aio_account_access.js':continue
    if re.search(r'\bconsumeFree\s*\(',p.read_text('utf-8')):
        found.append(path)
        failures.append('Nieuprawniona nowa ścieżka naliczenia: '+path)
# Scan for accidental access to the atomic quota primitive outside current trusted module.
quota=[]
for p in (root/'functions').rglob('*.js'):
    path=p.relative_to(root).as_posix()
    if path=='functions/_aio_monthly_access.js':continue
    src=p.read_text('utf-8')
    if re.search(r'\bconsumeMonthly\s*\(',src):quota.append(path)
for path in quota:
    if path!='functions/_aio_account_access.js':failures.append('Nowa ścieżka bezpośredniego zużywania limitu: '+path)
tracked_backup=False
try:
    import subprocess
    if (root/'.git').exists():
        g=subprocess.run(['git','ls-files','--','.aio-local-backups'],cwd=root,capture_output=True,text=True,check=False)
        tracked_backup=bool(g.stdout.strip())
        if tracked_backup:failures.append('Śledzone lokalne kopie w .aio-local-backups: popraw git rm --cached')
except Exception:pass
report={
 'version':'AIO_SECURITY_CORE_V1_20261114',
 'scope':'read-only static source audit; no live endpoint/Cloudflare validation',
 'authorized_metered_routes':sorted(allowed),
 'discovered_metered_routes':found,
 'monthly_debit_consumers':sorted(quota),
 'r2_external_public_access_checked':False,
 'external_host_file_delivery_controlled':False,
 'tracked_backup_files':tracked_backup,
 'problems':failures,
 'result':'PASS' if not failures else 'FAIL'
}
print(json.dumps(report,ensure_ascii=False,indent=2))
sys.exit(1 if failures else 0)
