#!/usr/bin/env python3
"""Exercise the dashboard SQL from the actual source on isolated SQLite."""
import re, sqlite3
from html.parser import HTMLParser
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
api=(ROOT/'functions/api/aio-owner-messages.js').read_text()
posts=(ROOT/'functions/_aio_post_notifications.js').read_text()
def sql(src,fn):
 return re.search(r'db\.prepare\(`(.*?)`\)',src.split('function '+fn+'(',1)[1],re.S).group(1)
con=sqlite3.connect(':memory:')
con.executescript('''CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name TEXT);
CREATE TABLE community_posts(id TEXT PRIMARY KEY,title TEXT,status TEXT,kind TEXT,author_id TEXT,published_at TEXT,created_at TEXT);
CREATE TABLE aio_post_notify_reads(user_id TEXT,post_id TEXT,read_at TEXT,PRIMARY KEY(user_id,post_id));
CREATE TABLE aio_owner_messages(id TEXT PRIMARY KEY,subject TEXT,created_at TEXT,audience TEXT,recipient_user_id TEXT,sender_user_id TEXT,revoked_at TEXT);
CREATE TABLE aio_owner_message_reads(message_id TEXT,user_id TEXT,read_at TEXT,PRIMARY KEY(message_id,user_id));''')
for u in ('a','b','owner'):con.execute('INSERT INTO community_profiles VALUES(?,?)',(u,u))
for i in range(25):
 pid=f'post{i:02}';date=f'2026-11-{i+1:02}';con.execute('INSERT INTO community_posts VALUES(?,?,?,?,?,?,?)',(pid,pid,'published','official','owner',date,date))
for i in (0,24):con.execute('INSERT INTO aio_post_notify_reads VALUES(?,?,?)',('a',f'post{i:02}','2026-12-01'))
for i,recipient,audience,revoked in [(0,'a','user',None),(1,'b','user',None),(2,None,'all',None),(3,'a','user','2026-12-01')]:
 con.execute('INSERT INTO aio_owner_messages VALUES(?,?,?,?,?,?,?)',(f'mail{i}',f'mail{i}',f'2026-11-{i+1:02}',audience,recipient,'owner',revoked))
con.execute("INSERT INTO aio_owner_message_reads VALUES('mail0','a','2026-12-01')")
cutoff='2026-10-01'
def postrows(uid,offset):return [r[0] for r in con.execute(sql(posts,'postInboxRows'),(uid,uid,cutoff,11,offset))]
def mailrows(uid,offset):return [r[0] for r in con.execute(sql(api,'mailRows'),(uid,uid,cutoff,11,offset))]
assert postrows('a',0)==[f'p_post{i:02}' for i in range(23,12,-1)]
assert postrows('a',10)[0]=='p_post13'
assert postrows('b',0)[0]=='p_post24'
assert con.execute(sql(posts,'unreadPostCount'),('a',cutoff,'a')).fetchone()[0]==23
assert mailrows('a',0)==['mail2','mail0'] and mailrows('b',0)==['mail2','mail1']
assert mailrows('a',1)==['mail0']
assert con.execute(sql(api,'unreadMailCount'),('a','a',cutoff)).fetchone()[0]==1
assert "mail_rows:mail.slice(0,10),post_rows:posts.slice(0,10)" in api
assert "uid=s.user.id" in api
assert "'account_dashboard'" in api
class Layout(HTMLParser):
 def __init__(self):super().__init__();self.ids=[];self.tabs=[];self.panels=[];self.delete_inline=False;self.main=0;self.endmain=0
 def handle_starttag(self,tag,attrs):
  a=dict(attrs)
  if tag=='main':self.main+=1
  if a.get('id'):self.ids.append(a['id'])
  if 'data-a2-tab' in a:self.tabs.append((a['data-a2-tab'],a.get('aria-controls')))
  if 'data-a2-panel' in a:self.panels.append((a['data-a2-panel'],a.get('id')))
  if 'data-account-inline' in a:self.delete_inline=True
 def handle_endtag(self,tag):
  if tag=='main':self.endmain+=1
html=(ROOT/'konto.html').read_text();parser=Layout();parser.feed(html)
assert parser.main==parser.endmain==1
assert len(parser.tabs)==5 and sorted(parser.tabs)==sorted(parser.panels)
assert parser.ids.index('aio-account-inbox-slot')>parser.ids.index('aio-account-contact-slot')
assert len(parser.ids)==len(set(parser.ids)) and parser.delete_inline
assert 'aio-account-dashboard-v2.js' in html and 'aio-owner-messages-account-v1.js' not in html
assert 'rodo-rights.html#centrum-praw' not in html
ui=(ROOT/'assets/js/aio-account-dashboard-v2.js').read_text()
assert 'view=account_dashboard&mail_offset=' in ui and 'post_offset=' in ui
assert "row.remove();notify();location.assign('/'+url)" in ui
assert 'pageshow' in ui
rights=(ROOT/'assets/js/aio-account-rights-v1.js').read_text()
assert "root.hasAttribute('data-account-inline')" in rights and 'confirm_delete' in rights
assert 'request_delete' in rights and 'send_delete_code' in rights
post=(ROOT/'assets/js/community-post.js').read_text()
load=post.split('async function load(',1)[1].split('function renderPost()',1)[0]
assert re.search(r'if\s*\(postKey!==loadedPost\)\s*\{\s*renderPost\(\);',load)
assert re.search(r'if\s*\(commentsKey!==loadedComments\)\s*\{\s*renderComments\(\);',load)
assert re.search(r'renderForm\(\);\s*\};',load)
assert re.search(r'if\(loadedPost\)keepReadingPlace\(update,preferComposer\);else update\(\);\s*markSeen\(post\);',load)
assert 'seq!==requestSeq||current!==viewer()' in load
# Actual read-notice dispatch, stable DOM and comment focus are checked in Chromium.
print('AIO DASHBOARD V2: PASS —  separate pages, read state, account isolation, tab structure and inline deletion hooks')
