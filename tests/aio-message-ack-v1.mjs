import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';

// Exercise the real session lookup, middleware, owner actions and acknowledgement
// transaction. Unrelated network providers and policy modules stay offline.
const stubs={
  '_aio_appeal_session_v2.js':'export const readAppealSession=()=>null',
  '_aio_session_network_v1.js':'export const checkProtectedSessionNetwork=async env=>env.net||{allowed:true}',
  '_aio_free_plugins_v1.js':'export const publicPluginKey=()=>false',
  '_aio_panel_public_v1.js':"export const PUBLIC_IPK_PATH='/public.ipk',PUBLIC_DEB_PATH='/public.deb',isAioPanelIpkAlias=()=>false",
  '_aio_paid_transfer_v1.js':'export const observePaidActivity=()=>{}',
  '_aio_related_review_v1.js':'export const ensureRelatedReviewV1=()=>{}',
  '_aio_username_policy_v1.js':'export const usernameRenameReview=()=>null',
  '_aio_email_verification.js':'export const emailVerificationStatus=()=>({required:false})',
  '_aio_ip_one_account_v7.js':'export const activeIpHold=()=>null',
  '_aio_strict_ip_v4.js':'export const strictGlobalHold=()=>null',
  '_aio_account_access.js':'export const getStatus=()=>({active:false})',
  '_aio_security_journal.js':'export const logSecurity=()=>{}',
  '_aio_post_notifications.js':'export const ensurePostNotifySchema=async()=>{},unreadPostCount=async()=>0,postInboxRows=async()=>[],openPostNotice=async()=>null'
};
const hooks=registerHooks({resolve(spec,ctx,next){
  const stub=stubs[spec.split('/').pop()];
  return stub&&ctx.parentURL?.includes('/functions/')?{shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(stub)}:next(spec,ctx);
}});
const core=await import('../functions/_community.js');
const {onRequest}=await import('../functions/_middleware.js');
const mail=await import('../functions/api/aio-owner-messages.js');
const confirm=await import('../functions/api/aio-message-ack.js');
const history=await import('../functions/api/owner-user-activity.js');
hooks.deregister();

const db=new DatabaseSync(':memory:');
db.exec(`PRAGMA foreign_keys=ON;
  CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role,display_name,avatar_url,avatar_key,
    tuner_model,system_name,system_version,python_version,bio,trusted,banned_until,ban_reason,created_at,updated_at);
  CREATE TABLE community_moderation_log(id,actor_id,target_user_id,target_type,target_id,action,reason,ip_address,metadata,created_at);
  CREATE TABLE community_user_ips(user_id,ip_address,first_seen_at,last_seen_at,event_count);
  CREATE TABLE aio_security_journal(user_id,event,created_at,device,ip_fingerprint);`);
const env={COMMUNITY_OWNER_USER_ID:'owner-test',COMMUNITY_DB:{
  prepare(sql){
    let args=[];
    const statement=()=>db.prepare(sql);
    return {bind(...values){args=values;return this;},
      async run(){return {meta:statement().run(...args)};},
      async first(){return statement().get(...args);},
      async all(){return {results:statement().all(...args)};}};
  },
  async batch(steps){
    db.exec('BEGIN');
    try{const out=[];for(const x of steps)out.push(await x.run());db.exec('COMMIT');return out;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
}};
const owner='owner-test',user='primary-test',other='other-test',origin='https://test.example';
await core.ensureSchema(env);
for(const id of [owner,user,other]){
  db.prepare("INSERT INTO community_profiles(id,role,display_name,created_at) VALUES(?,?,?,datetime('now','-45 days'))")
    .run(id,id===owner?'admin':'user',id);
  db.prepare("INSERT INTO community_auth(user_id,email,password_hash,password_salt) VALUES(?,?,'','')").run(id,id+'@example.invalid');
  db.prepare("INSERT INTO community_sessions(token_hash,user_id,expires_at) VALUES(?,?,datetime('now','+1 day'))")
    .run(await core.sha256(id),id);
}
function req(id,path,body,source=origin){
  const headers={cookie:'aio_community_session='+id,origin:source,'sec-fetch-site':'same-origin'};
  if(body)headers['content-type']=body instanceof URLSearchParams?'application/x-www-form-urlencoded':'application/json';
  return new Request(origin+path,{headers,...body?{method:'POST',body:body instanceof URLSearchParams?body:JSON.stringify(body)}:{}});
}
const send=(id,data)=>mail.onRequestPost({request:req(id,'/api/aio-owner-messages',data),env});
const sent=async()=> (await (await mail.onRequestGet({request:req(owner,'/api/aio-owner-messages?view=sent'),env})).json()).rows;
const gate=(id,path='/konto')=>onRequest({request:req(id,path),env,next:async()=>new Response('normal')});
const click=(id,msg,read='yes',source=origin,action='confirm')=>confirm.onRequestPost({
  request:req(id,'/api/aio-message-ack',new URLSearchParams({message_id:msg,action,read}),source),env});
const arm=(id)=>({action:'require_ack',id,user_id:user,confirm:true});
async function create(audience='user'){
  const r=await send(owner,{action:'send',subject:'Ważna wiadomość',content:'Ostrzeżenie <test> & "tekst"',
    audience,confirm_all:true,user_id:user,request_id:crypto.randomUUID()});
  assert.equal(r.status,201);
  return (await r.json()).id;
}
test('only the intended user must confirm, once, independently of opening private mail',async()=>{
  const id=await create(),all=await create('all');
  assert.equal((await send(user,arm(id))).status,403);
  assert.equal((await send(owner,arm(all))).status,409);
  assert.equal((await send(owner,{...arm(id),user_id:other})).status,409);
  assert.equal((await send(user,{action:'open',id})).status,200);
  assert.equal((await send(owner,arm(id))).status,200);
  const state=async()=> (await sent()).find(x=>x.id===id);
  assert.equal((await state()).read_count,1);
  assert.equal((await state()).confirmed_at,null);
  for(const name of [owner,other,'guest'])assert.equal(await (await gate(name)).text(),'normal');
  for(const path of ['/konto','/','/community','/post.html?id=1']){
    const page=await gate(user,path);
    assert.match(page.headers.get('cache-control'),/no-store/);
    const html=await page.text();
    assert.match(html,/Ostrzeżenie &lt;test&gt; &amp; &quot;tekst&quot;/);
    assert.match(html,/required type="checkbox"/);
    assert.doesNotMatch(html,/<test>/);
  }
  assert.equal((await gate(user,'/api/community?action=profile')).status,428);
  assert.equal((await gate(user,'/pliki/private.zip')).status,428);
  assert.equal(await (await gate(user,'/api/community-auth')).text(),'normal');
  assert.equal(await (await gate(user,'/contact')).text(),'normal');
  env.net={allowed:false,status:403,code:'AIO_VPN_CONNECTION'};
  assert.equal((await gate(user,'/api/aio-message-ack')).status,403);
  delete env.net;
  await click(other,id);await click(user,all);await click(user,id,'no');
  assert.equal((await click(user,id,'yes','https://other.invalid')).status,403);
  assert.equal((await state()).confirmed_at,null);
  assert.equal((await click(user,id)).status,303);
  const receipt=(await state()).confirmed_at;
  assert.ok(Date.parse(receipt));
  assert.equal((await send(owner,arm(id))).status,409);
  await click(user,id);
  assert.equal((await state()).confirmed_at,receipt);
  assert.equal(await (await gate(user)).text(),'normal');
});
test('revoking a warning releases the gate and a stale page cannot sign for a new message',async()=>{
  const id=await create(),next=await create();
  await send(owner,arm(id));
  await send(owner,{action:'revoke',id,confirm:true});
  assert.equal(await (await gate(user)).text(),'normal');
  await send(owner,arm(next));
  await click(user,id);
  assert.equal((await gate(user,'/api/community')).status,428);
  assert.equal((await click(user,next,'','https://test.example','logout')).headers.get('location'),'/');
  assert.equal((await sent()).find(m=>m.id===next).confirmed_at,null);
  assert.equal(db.prepare('SELECT count(*) n FROM community_sessions WHERE user_id=?').get(user).n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM community_sessions WHERE user_id=?').get(other).n,1);
});
test('owner statistics separate successful sign-ins, browsing, old denials and other accounts',async()=>{
  db.exec(`INSERT INTO community_user_ips VALUES
      ('primary-test','192.0.2.1',datetime('now','-31 days'),datetime('now'),4),
      ('primary-test','2001:db8::1',datetime('now','-12 days'),datetime('now','-12 days'),1);
    INSERT INTO aio_security_journal VALUES
      ('primary-test','login_ok',datetime('now'),'example','one'),
      ('primary-test','login_ok',datetime('now','-4 days'),'example','one'),
      ('primary-test','login_review_blocked',datetime('now'),'another','two'),
      ('other-test','login_ok',datetime('now'),'other','another');`);
  const query=id=>history.onRequestGet({env,request:req(id,'/api/owner-user-activity?user_id='+user)});
  assert.equal((await query(other)).status,403);
  const data=await (await query(owner)).json();
  assert.deepEqual(data.periods.map(p=>[p.days,p.observed,p.new_ips,p.logins,p.login_ips,p.clients]),
     [[1,1,0,1,1,1],[7,1,0,2,1,1],[30,2,1,2,1,1],[0,2,2,2,1,1]]);
  assert.doesNotMatch(JSON.stringify(data.periods),/192\.0|2001:|fingerprint/);
});
test('password login returns only the need for acknowledgement on the matching account',async()=>{
  const src=readFileSync(new URL('../functions/api/community-auth.js',import.meta.url),'utf8');
  const sql=src.match(/SELECT a\.\*, p\.\*, EXISTS[\s\S]+?WHERE a.email=\? LIMIT 1/)[0];
  const row=db.prepare(sql);
  assert.equal(row.get(user+'@example.invalid').needs_ack,1);
  assert.equal(row.get(other+'@example.invalid').needs_ack,0);
  assert.match(src,/message_ack_required:!!auth.needs_ack/);
});
