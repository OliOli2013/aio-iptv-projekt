import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';

const codes={
  '../_community.js':'',
  './_community.js':`export const getSession=async(req,env)=>env.session,requireAdmin=async()=>{throw Error('Owner-only route');};`,
  './_aio_appeal_session_v2.js':`export const readAppealSession=async(req,env)=>env.limited;`,
  './_aio_session_network_v1.js':`export const checkProtectedSessionNetwork=async(env)=>env.verdict||{allowed:true};`,
  './_aio_public_notices_v1.js':`export const ACCOUNT_RESTRICTED='Ograniczenie konta';`,
  './_aio_free_plugins_v1.js':`export const publicPluginKey=p=>p==='/pliki/public-author.ipk'?p.slice(1):null;`,
  './_aio_panel_public_v1.js':`export const PUBLIC_IPK_PATH='/public-panel.ipk',PUBLIC_DEB_PATH='/public-panel.deb',isAioPanelIpkAlias=()=>false;`,
};
const hooks=registerHooks({
  resolve(spec,ctx,next){
    if(ctx.parentURL?.endsWith('/functions/_middleware.js')&&Object.hasOwn(codes,spec)){
      return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(codes[spec])};
    }
    return next(spec,ctx);
  }
});
const {onRequest}=await import('../functions/_middleware.js');
hooks.deregister();
const limited={id:'limited-test-account'};
const blocked={banned:true,user:{id:'test-blocked-account'}};
const normal={banned:false,user:{id:'test-member-account'}};
const vpn={session:normal,verdict:{allowed:false,status:403,code:'AIO_VPN_CONNECTION',error:'Ograniczenie VPN'}};
const origins='https://portal.example';

async function run(path,{method='GET',env={},cookie=null,extra={}}={}){
  const headers=new Headers({Authorization:'Bearer testing-user-secret',...extra});
  if(cookie)headers.set('Cookie',cookie);
  const request=new Request(origins+path,{method,headers});
  const requests=[];
  const response=await onRequest({request,env,next:async (forwarded=request)=>{
    requests.push(forwarded);
    return new Response('route',{headers:{'Set-Cookie':'unrelated=value; Secure'}});
  }});
  return {response,requests};
}
const AUTH='aio_community_session=test';
const LIMITED='aio_appeal_session=test';
for(const [env,cookie] of [[{session:blocked},AUTH],[{limited},LIMITED],[vpn,AUTH]]){
  for(const path of ['/news','/latest-posts.html','/post?id=test','/api/community?action=latest','/api/community?action=feed',
    '/api/community?action=topic_counts','/api/community?action=post&id=test','/api/community-media?key=public',
    '/community.html?appeal=1']){
    const {response,requests}=await run(path,{env,cookie});
    assert.equal(response.status,200,path);
    assert.equal(requests.length,1,path);
    assert.equal(requests[0].headers.get('Cookie'),null,path);
    assert.equal(requests[0].headers.get('Authorization'),null,path);
    assert.equal(response.headers.get('Set-Cookie'),null,path);
    assert.match(response.headers.get('Cache-Control'),/no-store/);
  }
}
for(const [env,cookie] of [[{session:blocked},AUTH],[vpn,AUTH]]){
  for(const [path,method] of [['/api/community?action=notifications','GET'],['/api/community?action=feed&action=profile','GET'],
    ['/api/community?action=feed','POST'],['/api/community-media?key=public','POST'],['/api/owner-unified-access','GET'],
    ['/api/downloads','GET'],['/pliki/private.ipk','GET'],['/community.html','GET']]){
    const {response,requests}=await run(path,{env,cookie,method});
    assert.equal(response.status,403,path);
    assert.equal(requests.length,0,path);
  }
}
for(const [env,cookie] of [[{session:blocked},AUTH],[vpn,AUTH]]){
  const guestPackage=await run('/pliki/public-author.ipk',{env,cookie});
  assert.equal(guestPackage.response.status,200);
  assert.equal((await run('/pliki/public-author.ipk.zip',{env,cookie})).response.status,403);
}
for(const [env,cookie] of [[{session:blocked},AUTH],[{limited},LIMITED]]){
  const portal=await run('/konto.html',{env,cookie});
  assert.equal(portal.response.status,303);
  assert.equal(portal.response.headers.get('Location'),'/appeal.html');
  for(const [path,method] of [['/appeal','GET'],['/rodo-rights.html','GET'],['/api/aio-account-rights-v1','GET'],
    ['/api/aio-account-rights-v1','POST'],['/api/aio-review-appeal','POST']]){
    const {response,requests}=await run(path,{env,cookie,method});
    assert.equal(response.status,200,path);
    assert.equal(requests[0].headers.get('Cookie'),cookie,path);
  }
}
assert.equal((await run('/api/aio-account-rights-v1',{
  method:'POST',env:{session:blocked},cookie:AUTH,extra:{Origin:'https://other.invalid'}
})).response.status,403);
const guestOnly=await run('/latest-posts.html',{env:{session:normal,verdict:{allowed:false,status:503,code:'AIO_NETWORK_RETRY'}},cookie:AUTH});
assert.equal(guestOnly.response.status,503);
const stillNormal=await run('/api/community?action=feed',{env:{session:normal},cookie:AUTH});
assert.equal(stillNormal.requests[0].headers.get('Cookie'),AUTH);
const auth=readFileSync(new URL('../functions/api/community-auth.js',import.meta.url),'utf8');
assert.match(auth,/blockedAppealResponse[\s\S]+response\.headers\.append\('Set-Cookie',clearSessionCookie\(\)\)/);
assert.match(auth,/onRequestGet[\s\S]+checkProtectedSessionNetwork\(env,request,session\);\s+if\(!network.allowed\)return json\(\{ok:true,authenticated:false,code:network.code,error:network.error\},200,[\s\S]*?await session.touch/);
const social=readFileSync(new URL('../functions/_aio_social_v1.js',import.meta.url),'utf8');
assert.match(social,/redirectSocial[\s\S]+headers\.append\('Set-Cookie',appealCookie\);\s+headers\.append\('Set-Cookie',clearSessionCookie\(\)\)/);
const portal=readFileSync(new URL('../appeal.html',import.meta.url),'utf8');
for(const link of ['/news.html','/latest-posts.html','/rodo-rights.html#centrum-praw'])
  assert.ok(portal.includes(link),link);
console.log('OK: restricted account page and rights; exact anonymous guests with no cookie, token, or private routes; paid/profile/POST remain guarded');
