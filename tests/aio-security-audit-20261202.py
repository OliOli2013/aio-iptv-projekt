#!/usr/bin/env python3
"""Offline regression smoke checks for the installed security changes."""
from pathlib import Path
import importlib.util,datetime as dt,sqlite3,json,re
root=Path(__file__).resolve().parents[1]
modpath=root/'scripts/aio_security_intelligence.py'
spec=importlib.util.spec_from_file_location('aio_intelligence',modpath); m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
now=dt.datetime(2026,12,2,18,tzinfo=dt.timezone.utc)
u='11111111-1111-4111-8111-111111111111'; v='22222222-2222-4222-8222-222222222222'
profiles=[{'id':i,'role':'user','display_name':i[:8],'created_at':'2026-10-20T00:00:00Z','banned_until':None} for i in [u,v]]
j=[{'user_id':None,'event':'anti_abuse_signup_denied_v2','created_at':'2026-12-02T10:00:00Z','ip_fingerprint':'','detail':u}, {'user_id':u,'event':'login_ok','created_at':'2026-11-25T00:00:00Z','ip_fingerprint':'','detail':''}]
r=m.analyse(profiles,[],j,[],[],{'mobile_collision':[{'user_id':u,'peer_id':v,'at':'2026-12-02T10:00:00Z'}]},now)
assert r['metrics']['activity_windows']['7']['anti_abuse_signup_denied_v2']==1
assert r['metrics']['activity_windows']['14']['login_ok']==1
assert any(c['kind']=='anti_abuse_denials' and c['severity']=='review' for c in r['cases'])
assert any(c['kind']=='mobile_collision' for c in r['cases'])
# Test extracted real SQL with SQLite, not a mocked result.
s=(root/'functions/api/aio-security-exports-v1.js').read_text(); db=sqlite3.connect(':memory:')
db.executescript("CREATE TABLE community_profiles(id TEXT,display_name TEXT,banned_until TEXT);CREATE TABLE aio_security_journal(id TEXT,user_id TEXT,event TEXT,created_at TEXT,ip_fingerprint TEXT,detail TEXT,device TEXT);")
db.execute('INSERT INTO community_profiles VALUES(?,?,?)',(u,'test','9999-12-31T00:00:00Z'))
for i in range(2):db.execute('INSERT INTO aio_security_journal VALUES(?,?,?,?,?,?,?)',(str(i),None,'anti_abuse_signup_denied_v2','2026-12-02T10:00:00Z','net'+str(i),'peer:'+u+';event:login_ok;evidence:x','test'))
q=re.search(r"'anti-abuse-correlation':\{.*?sql:`(.*?)`",s,re.S).group(1)
row=db.execute(q,('2026-11-02T00:00:00Z','2026-12-02T18:00:00Z','2026-12-02T18:00:00Z')).fetchone()
assert row[0]==u and row[2]==2 and row[5]==2 and row[6]==1,row
# Browser/mailbox refusals do not include a separate evidence ID.
for i,detail in enumerate(['peer:'+u+';event:'+kind for kind in ('registered_browser','verified_mailbox','o2_alias_registration','owner_ban_account_history')]+['peer:bad;event:registered_browser','peer:'+u+';event:login_ok']):
    db.execute('INSERT INTO aio_security_journal VALUES(?,?,?,?,?,?,?)',('extra'+str(i),None,'anti_abuse_signup_denied_v2','2026-12-02T10:00:00Z','net0',detail,'test'))
data=db.execute(q,('2026-11-02T00:00:00Z','2026-12-02T18:00:00Z','2026-12-02T18:00:00Z')).fetchall()
assert len(data)==1 and data[0][2]==6 and data[0][5]==2,data
db.execute("DELETE FROM aio_security_journal WHERE id LIKE 'extra%'")
center=(root/'functions/api/aio-security-center.js').read_text()
net_sql=re.search(r'network_denials:\{sql:`(.*?)`',center,re.S).group(1)
for i,(kind,detail) in enumerate([('login_vpn_restricted','social network:proxy'),('login_vpn_restricted','network:proxy'),('session_vpn_restricted','network:tor'),('login_vpn_restricted','legacy'),('login_ok','network:clean')]):
    db.execute('INSERT INTO aio_security_journal VALUES(?,?,?,?,?,?,?)',('n'+str(i),u,kind,'2026-12-02T10:00:00Z','net0',detail,'test'))
assert sorted(db.execute(net_sql,('2026-11-25','2026-12-03')).fetchall())==[('login_vpn_restricted','proxy',2),('login_vpn_restricted','unknown',1),('session_vpn_restricted','tor',1)]
db.execute("DELETE FROM aio_security_journal WHERE id LIKE 'n%'")
q=re.search(r"'activity-comparison':\{.*?sql:`(.*?)`",s,re.S).group(1)
row=db.execute(q,('2026-11-25T18:00:00Z','2026-11-18T18:00:00Z','2026-11-25T18:00:00Z','2026-11-18T18:00:00Z','2026-11-02T18:00:00Z','2026-12-02T18:00:00Z')).fetchone()
assert row[1:]==(2,0,2,2),row
for name in ['assets/js/community-core.js','assets/js/aio-social-registration-v1.js']:
    text=(root/name).read_text(); assert 'jeden użytkownik — jedno konto' in text and 'window.alert(' in text,name
print('PASS: korelacja Anti-Abuse, CGNAT review, okna aktywności, SQL eksportów i komunikaty logowania')
