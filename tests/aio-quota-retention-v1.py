#!/usr/bin/env python3
import datetime as dt,importlib.util,sqlite3,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'scripts'))
from aio_quota_retention import purge
class DB:
 def __init__(self):self.c=sqlite3.connect(':memory:');self.c.row_factory=sqlite3.Row
 def query(self,s,args=()):return [dict(x) for x in self.c.execute(s,args).fetchall()]
now=dt.datetime(2026,12,3,0,tzinfo=dt.timezone.utc);ms=int(now.timestamp()*1000);db=DB();db.c.executescript('''CREATE TABLE aio_quota_recovery_v1(expires_ms INT);CREATE TABLE aio_registration_policy_flows_v1(expires_at TEXT);CREATE TABLE aio_self_delete_challenges_v1(code_hash TEXT,expires_ms INT,day_ms INT);CREATE TABLE community_profiles(id TEXT);''')
db.c.executemany('INSERT INTO aio_quota_recovery_v1 VALUES(?)',[(ms-1,),(ms+1,)])
db.c.executemany('INSERT INTO aio_registration_policy_flows_v1 VALUES(?)',[('2026-12-02T00:00:00.000Z',),('2026-12-04T00:00:00.000Z',)])
db.c.executemany('INSERT INTO aio_self_delete_challenges_v1 VALUES(?,?,?)',[('old',ms-1,ms-86400001),('expired',ms-1,ms-1000),('live',ms+1,ms-1000)])
db.c.execute("INSERT INTO community_profiles VALUES('keep')");purge(db,now)
assert db.query('SELECT expires_ms FROM aio_quota_recovery_v1')==[{'expires_ms':ms+1}]
assert len(db.query('SELECT * FROM aio_registration_policy_flows_v1'))==1
assert {r['code_hash'] for r in db.query('SELECT * FROM aio_self_delete_challenges_v1')}=={None,'live'}
assert db.query('SELECT * FROM community_profiles')==[{'id':'keep'}]
purge(DB(),now)
print('PASS: retention only expired records; no profiles touched')
