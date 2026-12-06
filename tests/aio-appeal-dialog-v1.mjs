import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';

const SQL=new DatabaseSync(':memory:');
SQL.exec(`
  PRAGMA foreign_keys=ON;
  CREATE TABLE community_profiles(id TEXT PRIMARY KEY, banned_until TEXT, vip INTEGER, display_name TEXT DEFAULT 'test');
  CREATE TABLE community_auth(user_id TEXT PRIMARY KEY, email TEXT);
  CREATE TABLE aio_list_inbox(
    id TEXT PRIMARY KEY, sender_id TEXT NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL,
    body TEXT NOT NULL,status TEXT NOT NULL,created_at TEXT NOT NULL,email_status TEXT NOT NULL,
    admin_reply TEXT,replied_at TEXT
  );
  INSERT INTO community_profiles (id,banned_until,vip) VALUES ('alice','2999-01-01',1),('bob',NULL,0),('charlie',NULL,1),('dana',NULL,0),('erin',NULL,0);
  INSERT INTO community_auth VALUES ('charlie','charlie@sample.invalid');
`);
const db={
  prepare(text){
    const query=(args=[])=>({
      bind:(...values)=>query(values),
      async first(){return SQL.prepare(text).get(...args)||null;},
      async run(){return {meta:SQL.prepare(text).run(...args)};},
      async all(){return {results:SQL.prepare(text).all(...args)};},
    });
    return query();
  },
  async batch(statements){
    SQL.exec('BEGIN IMMEDIATE');
    try{
      const out=[];
      for(const s of statements)out.push(await s.run());
      SQL.exec('COMMIT');
      return out;
    }catch(error){SQL.exec('ROLLBACK');throw error;}
  }
};
const ownerAlerts=[];
globalThis.appealStubs={
  community:`
    export const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
    export async function getSession(req){
      const id=req.headers.get('x-session');
      return id?{user:{id,display_name:id},blocked:req.headers.get('x-session-blocked')==='1'}:null;
    }
    export const cleanText=(str,cap)=>String(str).trim().slice(0,cap);
    export const isoNow=()=>new Date().toISOString();
    export function errorResponse(error){throw error;}`,
  notices:`
    export const ensureListInbox=async()=>{};
    export const sendListNoticeEmail=async(_env,row)=>{globalThis.appealOwnerAlerts.push(row);return 'sent';};`,
  hard:`export const strictGlobalHold=async(_env,id)=>{if(id==='erin')throw new Error('test unavailable');return id==='dana';};`,
  email:`export const emailIsBlocked=async(_env,email)=>email==='charlie@sample.invalid';`,
  verified:`export const emailVerificationStatus=async(_env,id)=>({required:id==='unverified'});`,
  limited:`export async function readAppealSession(req){
    const id=req.headers.get('x-limited');
    const loginCategory=id==='bob'?'connection':id==='alice'?'account':null;
    return id?{id,name:id,loginCategory}:null;
  }`,
  crypto:`
    export const randomToken=()=>crypto.randomUUID();
    export async function sha256(token){
      const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
      return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
    }`,
};
globalThis.appealOwnerAlerts=ownerAlerts;
const bySpec={
  '../_community.js':'community',
  '../_aio_list_notice.js':'notices',
  '../_aio_strict_ip_v4.js':'hard',
  '../_aio_email_blocks.js':'email',
  '../_aio_email_verification.js':'verified',
  '../_aio_appeal_session_v2.js':'limited'
};
const hooks=registerHooks({
  resolve(spec,context,next){
    const key=(context.parentURL?.endsWith('/functions/api/aio-review-appeal.js')&&bySpec[spec])
      || (context.parentURL?.endsWith('/functions/_aio_appeal_session_v2.js')&&spec==='./_community.js'?'crypto':null);
    if(key)return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(globalThis.appealStubs[key])};
    return next(spec,context);
  }
});
const api=await import('../functions/api/aio-review-appeal.js');
const sessions=await import('../functions/_aio_appeal_session_v2.js');
hooks.deregister();
const env={COMMUNITY_DB:db};
const root='https://portal.example/api/aio-review-appeal';
for(const [id,category] of [['bob','connection'],['alice','account'],['charlie',null],['dana','ignored']]){
  const cookie=await sessions.issueAppealSession(env,id,category);
  assert.match(cookie,/^aio_appeal_session=[^;]+; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=1800$/);
  assert.doesNotMatch(cookie,/connection|account|ignored/);
  const principal=await sessions.readAppealSession(new Request(root,{headers:{Cookie:cookie.split(';')[0]}}),env);
  assert.equal(principal.id,id);
  assert.equal(principal.loginCategory,category==='ignored'?null:category);
}
SQL.exec("UPDATE aio_appeal_sessions_v2 SET expires_at='2001-01-01' WHERE user_id='bob'");
const [oldToken]=SQL.prepare("SELECT token_hash FROM aio_appeal_sessions_v2 WHERE user_id='bob'").all();
await sessions.issueAppealSession(env,'bob','connection');
assert.equal(SQL.prepare("SELECT 1 FROM aio_appeal_login_context_v1 WHERE token_hash=?").get(oldToken.token_hash),undefined);

const initial={action:'send',message:'Proszę o sprawdzenie ograniczenia. <script>test</script>'};
function request(method,actor,payload,headers={}){
  const limited=actor?.limited,session=actor?.session;
  const auth=limited?{'x-limited':limited}:session?{Cookie:'aio_community_session=dummy','x-session':session,'x-session-blocked':actor.blocked?'1':'0'}:{};
  return new Request(root,{method,headers:{...auth,...(payload?{'Content-Type':'application/json'}:{}),...headers},body:payload?JSON.stringify(payload):undefined});
}
async function call(method,actor,payload,headers){
  const res=await api['onRequest'+(method==='POST'?'Post':'Get')]({request:request(method,actor,payload,headers),env});
  assert.equal(res.headers.get('Cache-Control'),'no-store');
  return [res.status,await res.json()];
}
assert.equal((await call('POST',null,initial))[0],401);
const [getCode,anonymous]=await call('GET',null);
assert.equal(getCode,200);assert.equal(anonymous.eligible,false);assert.equal(anonymous.authenticated,false);
assert.match(anonymous.registration_help,/nie można wysłać odwołania/);
assert.equal((await call('POST',{session:'alice'},initial))[0],403);
assert.equal((await call('POST',{limited:'alice'},initial,{Origin:'https://other.invalid'}))[0],403);
assert.equal((await call('POST',{limited:'alice'},initial,{'Content-Type':'text/application/json'}))[0],415);
assert.equal((await call('POST',{limited:'alice'},{...initial,message:'x'.repeat(17000)}))[0],413);
assert.equal((await call('POST',{limited:'alice'},{...initial,message:{text:'Niepoprawna treść'}}))[0],400);
for(const [id,expected] of [
  ['alice',/potwierdziliśmy aktywne/],['bob',/nie potwierdziliśmy aktywnej blokady/],
  ['charlie',/potwierdziliśmy aktywne/],['dana',/potwierdziliśmy aktywne/],
  ['erin',/nie udało się potwierdzić statusu/]
]){
  const [http,result]=await call('POST',{limited:id},{...initial,loginCategory:'connection',category:'connection'});
  assert.equal(http,200);assert.match(result.message,expected);
  assert.match(result.message,/To automatyczne potwierdzenie, nie decyzja/);
  assert.doesNotMatch(result.message,/@|<script>|test unavailable/);
  if(id==='bob'){
    assert.match(result.message,/Podczas logowania wystąpiło ograniczenie dotyczące połączenia/);
    assert.match(result.message,/podaj przybliżony czas i etap/);
  }else if(id==='alice'){
    assert.match(result.message,/Podczas logowania wystąpiło ograniczenie przypisane do konta/);
  }else assert.doesNotMatch(result.message,/Podczas logowania/);

}
assert.equal(ownerAlerts.length,5,'No new alert for private programmatic replies');
const [,history]=await call('GET',{session:'alice'});
assert.equal(history.eligible,false);
assert.equal(history.authenticated,true);
assert.equal(history.items.length,1);
assert.match(history.items[0].automatic_reply,/potwierdziliśmy aktywne/);
assert.equal(history.items[0].admin_reply,null);
assert.equal(history.items[0].can_follow_up,true);
const first=history.items[0].id;
const followup={action:'follow_up',appeal_id:first,message:'Uzupełniam prośbę o nową ważną informację.'};
assert.equal((await call('POST',{limited:'bob'},followup))[0],404);
assert.equal((await call('POST',null,followup))[0],401);
assert.equal((await call('POST',{limited:'alice'},{...followup,appeal_id:'pierwszy'}))[0],404);
assert.equal((await call('POST',{limited:'alice'},followup))[0],429);
SQL.prepare("UPDATE aio_list_inbox SET created_at='2001-01-01',admin_reply='Odpowiedź ręczna' WHERE id=?").run(first);
assert.equal((await call('POST',{session:'alice'},followup))[0],200);
assert.equal((await call('POST',{limited:'alice'},followup))[0],409);
assert.equal(ownerAlerts.length,5,'No new outbound mail for follow-up');
const supplement=SQL.prepare("SELECT n.id,n.status,n.email_status,n.body FROM aio_appeal_dialog_v1 d JOIN aio_list_inbox n ON n.id=d.notice_id WHERE d.parent_id=?").get(first);
assert.equal(supplement.status,'new');assert.equal(supplement.email_status,'disabled');assert.ok(supplement.body.includes(first));
SQL.prepare("UPDATE aio_list_inbox SET admin_reply='Druga odpowiedź ręczna' WHERE id=?").run(supplement.id);
const [,secondHistory]=await call('GET',{limited:'alice'});
assert.equal(secondHistory.items.length,1);
assert.equal(secondHistory.items[0].admin_reply,'Odpowiedź ręczna');
assert.equal(secondHistory.items[0].followup_admin_reply,'Druga odpowiedź ręczna');
assert.equal(secondHistory.items[0].can_follow_up,false);
const [,bobHistory]=await call('GET',{limited:'bob'});
assert.notEqual(bobHistory.items[0].id,first);
assert.equal(bobHistory.items[0].followup_admin_reply,null);
assert.match(bobHistory.items[0].automatic_reply,/Podczas logowania wystąpiło ograniczenie dotyczące połączenia/);
assert.equal('login_category' in bobHistory.items[0],false);
assert.match(history.items[0].automatic_reply,/Podczas logowania wystąpiło ograniczenie przypisane do konta/);
const authSource=readFileSync(new URL('../functions/api/community-auth.js',import.meta.url),'utf8');
assert.match(authSource,/if\(multiIpHold\)\{\s+return blockedAppealResponse\([^\n]*'account'\);/);
assert.match(authSource,/if\(ipRestriction \|\| activeIpBlock\)\{\s+const loginCategory=ipRestriction\?\.global===true\?'account':'connection';\s+return blockedAppealResponse\([^\n]*loginCategory\);/);

assert.equal(SQL.prepare("SELECT vip FROM community_profiles WHERE id='alice'").get().vip,1);
assert.equal(SQL.prepare("SELECT banned_until FROM community_profiles WHERE id='alice'").get().banned_until,'2999-01-01');
const frontend=readFileSync(new URL('../assets/js/aio-review-appeal-v1.js',import.meta.url),'utf8');
assert.doesNotMatch(frontend,/innerHTML|insertAdjacentHTML/);
for(const name of ['appeal.html','contact.html'])
  assert.match(readFileSync(new URL('../'+name,import.meta.url),'utf8'),/20261206-limited-portal/);
console.log('OK: authenticated appeal receipt, scoped fact classes and history, owner-only manual replies, one rate-limited supplement, no effect on access/VIP and no new outbound e-mail');
