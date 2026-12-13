#!/usr/bin/env python3
"""Offline regression: execute actual inbox SQL extracted from source on SQLite."""
import re, sqlite3
from pathlib import Path
R=Path(__file__).resolve().parents[1]
source=(R/'functions/_aio_post_notifications.js').read_text()
inbox=source.split('export async function postInboxRows(',1)[1].split('export async function openPostNotice(',1)[0]
query=re.search(r'db\.prepare\(`(.*?)`\)',inbox,re.S).group(1)
assert 'x.post_id IS NULL' in query
con=sqlite3.connect(':memory:')
con.executescript('''CREATE TABLE community_posts(id TEXT PRIMARY KEY,title TEXT,status TEXT,kind TEXT,author_id TEXT,published_at TEXT,created_at TEXT);
CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name TEXT);
CREATE TABLE aio_post_notify_reads(user_id TEXT,post_id TEXT,read_at TEXT,PRIMARY KEY(user_id,post_id));''')
for i in ('a','b','author'):con.execute('INSERT INTO community_profiles VALUES(?,?)',(i,i))
for pid,status,kind,author,date in [('old','published','official','author','2026-10-01'),('read','published','community','author','2026-12-01'),('new','published','official','author','2026-12-02'),('mine','published','community','a','2026-12-02'),('hidden','hidden','official','author','2026-12-02'),('other','published','other','author','2026-12-02')]:
    con.execute('INSERT INTO community_posts VALUES(?,?,?,?,?,?,?)',(pid,pid,status,kind,author,date,date))
con.execute("INSERT INTO aio_post_notify_reads VALUES('a','read','2026-12-02')")
def rows(uid,limit=40):return {r[0] for r in con.execute(query,(uid,uid,'2026-11-01',limit,0))}
assert rows('a')=={'p_new'}, rows('a')
assert rows('b')=={'p_mine','p_read','p_new'},rows('b')
con.execute("INSERT INTO aio_post_notify_reads VALUES('a','new','2026-12-03')")
assert rows('a')==set() and 'p_new' in rows('b')
assert con.execute('SELECT COUNT(*) FROM community_posts').fetchone()[0]==6
# A historical read row must not use a page slot; unopened posts remain visible.
assert rows('a',1)==set()
owner=(R/'functions/api/aio-owner-messages.js').read_text()
assert 'INSERT OR IGNORE INTO aio_owner_message_reads' in owner
assert 'DELETE FROM aio_owner_messages' not in owner
ui=(R/'assets/js/aio-owner-messages-account-v1.js').read_text()
assert ui.index("const data=await req(API,{method:'POST'")<ui.index('item.remove();page=0;notify()')<ui.index("location.assign('/'+url)")
assert "msg.kind!=='post'||!msg.read_at" in ui
assert 'pageshow' in ui
rights=(R/'assets/js/aio-account-rights-v1.js').read_text()
for action in ('request_objection','request_review','request_copy','logout_all'):
    assert f"submit('{action}'" not in rights,action
for action in ('send_delete_code','confirm_delete','request_delete','media_cleanup'):
    assert action in rights,action
assert 'forget_quota' not in rights, 'Retired quota action must not return to the UI'
rights_api=(R/'functions/api/aio-account-rights-v1.js').read_text()
assert 'forget_quota' not in rights_api, 'Retired quota action must not return to the API'
page=(R/'rodo-rights.html').read_text()
assert '<h2>Skarga do organu nadzorczego</h2>' not in page
assert 'privacy-community.html#prawa' in page
from html.parser import HTMLParser

class PrivacyLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        if tag == 'a':
            self.links.append(dict(attrs).get('href'))

links = PrivacyLinks()
links.feed((R/'privacy-community.html').read_text())
assert any(href == 'https://uodo.gov.pl/' for href in links.links)

account=(R/'konto.html').read_text()
for id in ('aio-account-inbox-slot','aio-account-contact-slot','aio-account-settings','aio-my-support-history'):
    assert account.count(f'id="{id}"')==1,id
assert 'aio-moje-konto-v2.css' in account and 'data-account-inline' in account
print('AIO ACCOUNT CLEAN V1: PASS — SQL read isolation, post visibility, admin retention, account layout and rights shortcuts')
