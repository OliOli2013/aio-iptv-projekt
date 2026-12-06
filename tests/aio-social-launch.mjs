import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
registerHooks({resolve(specifier,context,next){
  if(specifier==='cloudflare:sockets')return {url:'data:text/javascript,export%20const%20connect%3D()%3D%3E%7Bthrow%20new%20Error(%22SMTP%20unavailable%22)%7D',shortCircuit:true};
  return next(specifier,context);
}});
const {socialConfig,socialSetupStatus,getSocialStatus,startSocial,verifyGoogleIdToken,redirectSocial}=await import('../functions/_aio_social_v1.js');
const req=new Request('https://aio-iptv-projekt.pages.dev/api/aio-social');
const env={AIO_GOOGLE_CLIENT_ID:'test-app',AIO_GOOGLE_CLIENT_SECRET:'never-return-g-secret',
  AIO_FACEBOOK_APP_ID:'other-app',AIO_FACEBOOK_APP_SECRET:'never-return-f-secret'};

test('production toggles are off by default; an incomplete provider never appears',()=>{
  assert.equal(socialConfig(env,req).enabled,false);
  const c=socialConfig({...env,AIO_SOCIAL_LOGIN_ENABLED:'1',AIO_FACEBOOK_APP_SECRET:''},req);
  assert.deepEqual(c,{ok:true,enabled:true,registration:false,providers:{google:true,facebook:false}});
  assert.equal(socialConfig({...env,AIO_SOCIAL_LOGIN_ENABLED:'1'},new Request('https://preview.example/api/aio-social')).enabled,false);
});
test('setup reports only readiness; anonymous status never returns setup',async()=>{
  const setup=socialSetupStatus(env,req);
  assert.deepEqual(setup,{switch_on:false,google_configured:true,facebook_configured:true,
    callback:'https://aio-iptv-projekt.pages.dev/api/aio-social-callback',matching_origin:true,signup_on:false});
  assert.doesNotMatch(JSON.stringify(setup),/never-return|test-app|other-app/);
  assert.equal((await getSocialStatus(req,env)).owner_setup,undefined);
});
test('linking and signing in do not implicitly enable new account creation',async()=>{
  const live={...env,AIO_SOCIAL_LOGIN_ENABLED:'1'};
  await assert.rejects(startSocial(req,live,{provider:'google',mode:'register'}),e=>e.status===403);
  const source=readFileSync(new URL('../functions/_aio_social_v1.js',import.meta.url),'utf8');
  assert.match(source,/mode==='link'[\s\S]*?rateLimitedLinkPassword/);
  assert.match(source,/PRIMARY KEY\(provider,subject\),UNIQUE\(provider,user_id\)/);
  assert.match(source,/flow\.mode==='register'[\s\S]*?if\(!registrationEnabled\(env\)\)throw/);
});
test('Google authoritativeness: Gmail and matching Workspace can verify; external mail must confirm in AIO',async()=>{
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const jwk={...(await crypto.subtle.exportKey('jwk',keys.publicKey)),kid:'test'};
  const e=new TextEncoder(),b=x=>Buffer.from(x).toString('base64url'),now=Math.floor(Date.now()/1000);
  async function claims(email,hd){
    const header=b(JSON.stringify({alg:'RS256',kid:'test'}));
    const payload=b(JSON.stringify({iss:'https://accounts.google.com',aud:'test-app',nonce:'test-nonce',
      sub:'test-user-1',email,email_verified:true,hd,exp:now+60,iat:now}));
    const signed=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,e.encode(header+'.'+payload));
    return verifyGoogleIdToken(header+'.'+payload+'.'+b(signed),'test-app','test-nonce',async()=>({keys:[jwk]}));
  }
  assert.equal((await claims('normal@gmail.com')).verifiedEmail,true);
  assert.equal((await claims('staff@example.com','example.com')).verifiedEmail,true);
  assert.equal((await claims('elsewhere@example.org','example.com')).verifiedEmail,false);
  assert.equal((await claims('external@example.org')).verifiedEmail,false);
});

test('a restricted linked login redirects to appeals with a short-lived appeal cookie and expiration of any member cookie',()=>{
  const result=redirectSocial('appeal','unneeded','aio_appeal_session=value; Secure; HttpOnly');
  assert.equal(result.headers.get('Location'),'/appeal.html');
  assert.ok(result.headers.getSetCookie().some(c=>c.startsWith('aio_appeal_session=')));
  const memberCookies=result.headers.getSetCookie().filter(c=>c.startsWith('aio_community_session='));
  assert.equal(memberCookies.length,1);
  assert.match(memberCookies[0],/^aio_community_session=;.*Max-Age=0/);
});
