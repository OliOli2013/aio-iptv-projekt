import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
registerHooks({resolve(specifier,context,next){
  if(specifier==='cloudflare:sockets')return {url:'data:text/javascript,export%20const%20connect%3D()%3D%3E%7Bthrow%20new%20Error(%22SMTP%20unavailable%22)%7D',shortCircuit:true};
  return next(specifier,context);
}});
const {rememberSignupBrowser,signupBrowserConflict}=await import('../functions/_aio_signup_browser_v1.js');
test('a successful account creates a temporary opaque marker; new signup reads it without blocking login',async t=>{
  const d=new DatabaseSync(':memory:');t.after(()=>d.close());
  d.exec("CREATE TABLE community_profiles(id TEXT PRIMARY KEY,role TEXT); INSERT INTO community_profiles VALUES('one','user'),('two','user'),('owner','admin');");
  const calls=[];
  const db={prepare:sql=>({bind:(...args)=>({
    first:async()=>{calls.push(sql);return d.prepare(sql).get(...args)||null},
    run:async()=>({meta:{changes:d.prepare(sql).run(...args).changes}})
  }),ddl:sql}),batch:async s=>s.map(x=>d.exec(x.ddl))};
  const env={COMMUNITY_DB:db},req=identifier=>new Request('https://aio.example/api/community-auth',
    {headers:{...(identifier?{Cookie:identifier}:{}),'CF-Connecting-IP':'203.0.113.1'}});
  assert.equal(await signupBrowserConflict(env,req()),null);
  const marker=await rememberSignupBrowser(env,req(),'one');
  assert.match(marker,/^__Host-aio_registered_browser=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000$/);
  const header=marker.split(';')[0],hash=d.prepare('SELECT token_hash FROM aio_signup_browser_v1').get().token_hash;
  assert.ok(!header.includes(hash));
  assert.equal((await signupBrowserConflict(env,req(header))).user_id,'one');
  assert.equal(await rememberSignupBrowser(env,req(header),'two'),null);
  assert.equal((await signupBrowserConflict(env,req(header))).user_id,'one');
  assert.equal(await rememberSignupBrowser(env,req(),'owner','admin'),null);
  d.exec("UPDATE aio_signup_browser_v1 SET expires_at='2001-01-01'");
  assert.equal(await signupBrowserConflict(env,req(header)),null);
  assert.equal(await signupBrowserConflict(env,req('__Host-aio_registered_browser=untrusted')),null);
  assert.ok(!calls.some(q=>/ip_address|user_agent/.test(q)));
});
test('both auth methods use the common gate; positive VPN refusal precedes collision side effects',()=>{
  const read=p=>readFileSync(new URL('../functions/'+p,import.meta.url),'utf8');
  const password=read('api/community-auth.js'),social=read('_aio_social_v1.js'),preflight=read('_aio_multikonta_guard_v2.js');
  assert.match(preflight,/signupBrowserConflict\(env,request\)/);
  assert.match(password,/checkVpnAtLogin[\s\S]*?const multiIpHold=await strictSessionGate/);
  const section=social.split('async function blockLoginByPolicy')[1].split('async function newSocialAccount')[0];
  assert.ok(section.indexOf('await checkVpnAtLogin')<section.indexOf('await strictSessionGate'));
  for(const auth of [password,social])assert.match(auth,/await rememberSignupBrowser/);
});
