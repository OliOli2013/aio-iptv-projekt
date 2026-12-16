import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHash,randomBytes,webcrypto} from 'node:crypto';
import {createContext,runInContext} from 'node:vm';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('guest mailbox confirmation creates one manual-review request for the exact account only',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec(`CREATE TABLE community_profiles(id TEXT PRIMARY KEY, display_name TEXT, role TEXT);
  CREATE TABLE community_auth(user_id TEXT, email TEXT);
  CREATE TABLE aio_list_inbox(id TEXT PRIMARY KEY,sender_id TEXT,kind TEXT,subject TEXT,body TEXT,status TEXT,created_at TEXT,email_status TEXT);
  INSERT INTO community_profiles VALUES ('A','Account A','user'),('B','Account B','user'),('O','Owner','admin');
  INSERT INTO community_auth VALUES ('A','one@example.test'),('B','two@example.test'),('O','owner@example.test');`);
 const prepare=sqlstr=>{
  const statement=sql.prepare(sqlstr);
  const a=params=>({
   run:async()=>({meta:{changes:Number(statement.run(...params).changes)}}),
   all:async()=>({results:statement.all(...params)})
  });
  return {bind:(...params)=>a(params),...a([])};
 };
 const db={prepare,batch:async stmts=>{
  sql.exec('BEGIN');try{const results=[];for(const stmt of stmts)results.push(await stmt.run());sql.exec('COMMIT');return results;}
  catch(e){sql.exec('ROLLBACK');throw e;}
 }};
 const mail=[],notifications=[];
 const v=createContext({Response,Request,URL,crypto:webcrypto,Date,Math,JSON,ensureSchema:async()=>{},getOwnerId:async()=>'O',
  sha256:async v=>createHash('sha256').update(v).digest('base64'),
  randomToken:n=>randomBytes(n).toString('base64'),cleanEmail:v=>v.trim().toLowerCase(),
  ensureListInbox:async()=>{},mailConfigured:()=>true,sendListNoticeEmail:async(_,msg)=>{notifications.push(msg);return 'sent';},
  wpSmtpReady:()=>true,sendWpSmtp:async (_,msg)=>{mail.push(msg);return {accepted:true};}
 });
 runInContext(source('functions/_aio_guest_delete_proof.js').replace(/^import .*$/gm,'').replace(/export /g,''),v);
 runInContext(source('functions/_aio_delete_notice.js').replace(/^import .*$/gm,'').replace(/export /g,''),v);
 runInContext(source('functions/api/aio-guest-delete-request.js').replace(/^import .*$/gm,'').replace(/export /g,''),v);
 async function request(body,headers={}){
  const res=await v.onRequestPost({env:{COMMUNITY_DB:db,AIO_NOTIFY_TO:'admin@example.invalid'},request:new Request('https://aio.test/api/aio-guest-delete-request',{method:'POST',
   headers:{Origin:'https://aio.test','Content-Type':'application/json','CF-Connecting-IP':'192.0.2.10',...headers},body:JSON.stringify(body)})});
  return [res.status,await res.json()];
 }
 const [status,response]=await request({action:'send_code',email:'one@example.test'});
 assert.equal(status,200);assert.equal(mail.length,1);assert.equal(mail[0].to,'one@example.test');
 assert.deepEqual(await request({action:'send_code',email:'unknown@example.test'}),[200,response]);
 assert.deepEqual(await request({action:'send_code',email:'owner@example.test'}),[200,response]);
 assert.equal(mail.length,1);
 const code=mail[0].text.split('\n\n').at(-1);
 assert.equal((await request({action:'submit_request',email:'one@example.test',code},{Cookie:'aio_community_session=test'}))[0],409);
 assert.equal((await request({action:'submit_request',email:'two@example.test',code}))[0],400);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM aio_list_inbox').get().n,0);
 assert.equal((await request({action:'submit_request',email:'one@example.test',code}))[0],200);
 assert.equal((await request({action:'submit_request',email:'one@example.test',code}))[0],400);
 assert.equal(sql.prepare('SELECT sender_id FROM aio_list_inbox').get().sender_id,'A');
 assert.equal(notifications.length,1);
 assert.ok(!JSON.stringify(notifications).includes(code));
 assert.doesNotMatch(JSON.stringify(notifications),/one@example|Account A/);
 assert.equal(sql.prepare('SELECT email_status FROM aio_list_inbox').get().email_status,'sent');
 const id=notifications[0].id;
 const env={COMMUNITY_DB:db,COMMUNITY_OWNER_EMAIL:'owner@example.test'};
 v.mailConfigured=()=>false;
 assert.equal(await v.notifyDeleteRequest(env,id),'sent');
 assert.equal(mail[1].to,env.COMMUNITY_OWNER_EMAIL);
 assert.ok(!mail[1].text.includes(code));
 assert.equal(await v.notifyDeleteRequest({...env,AIO_DISABLE_OUTBOUND_EMAIL:'1'},id),'paused');
 assert.equal(await v.notifyDeleteRequest({...env,AIO_NOTIFY_TO:'bad'},id),'invalid_config');
 assert.equal(await v.notifyDeleteRequest({COMMUNITY_DB:db},id),'not_configured');
 v.mailConfigured=()=>true;
 v.sendListNoticeEmail=async()=>{throw Error('uncertain');};
 assert.equal(await v.notifyDeleteRequest(env,id),'failed');
 assert.equal(mail.length,2);
 assert.equal(sql.prepare('SELECT email_status FROM aio_list_inbox').get().email_status,'failed');
 assert.equal(sql.prepare('SELECT user_id FROM aio_guest_delete_proofs_v1').get().user_id,'A');
 assert.equal(sql.prepare('SELECT count(*) AS n FROM community_profiles').get().n,3);
});
test('existing approval remains owner checked and binds verified mailbox to original profile',()=>{
 const api=source('functions/api/aio-account-rights-v1.js');
 assert.match(api,/await requireAdmin\(request,env,true\);\s+return out\(await approveDeleteRequest/);
 assert.match(api,/row.proof_user!==row.id\|\|row.mailbox_hash!==await guestMailboxProof\(row.id,row.email\)/);
 assert.match(api,/const u=await principal\(request,env\);/);
 const publicAPI=source('functions/api/aio-guest-delete-request.js');
 assert.doesNotMatch(publicAPI,/deleteAccountSafely|Set-Cookie/);
 assert.match(source('assets/js/aio-account-contact-v1.js'),/mailto:aio-iptv@wp\.pl/);
});
