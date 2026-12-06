import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {activeOwnerBanSignupConflict,verifiedSignupMailboxConflict,o2SignupAlias} from '../functions/_aio_owner_ban_signup.js';

const now=Date.parse('2026-12-06T14:00:00Z');
const day=delta=>new Date(now+delta*86400000).toISOString();
const ip='2001:db8:20:30::1';
const ownerId='owner';
function fixture(t){
  const raw=new DatabaseSync(':memory:');t.after(()=>raw.close());
  raw.exec(`CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name TEXT,role TEXT,banned_by TEXT,banned_until TEXT);
    CREATE TABLE community_auth(user_id TEXT PRIMARY KEY,email TEXT);
    CREATE TABLE aio_email_verifications(user_id TEXT PRIMARY KEY,verified_at TEXT);
    CREATE TABLE community_user_ips(user_id TEXT,ip_address TEXT,last_seen_at TEXT);
    CREATE TABLE entitlements(user_id TEXT,kind TEXT);
    CREATE TABLE community_sessions(user_id TEXT,token TEXT);`);
  const seed=({id='old',by=ownerId,until=day(10),role='user',verified=true,seen=-10,
    name='Sygnał_85',email='sygnal-85@example.net'}={})=>{
    raw.prepare('INSERT INTO community_profiles VALUES(?,?,?,?,?)').run(id,name,role,by,until);
    raw.prepare('INSERT INTO community_auth VALUES(?,?)').run(id,email);
    raw.prepare('INSERT INTO aio_email_verifications VALUES(?,?)').run(id,verified?day(-200):null);
    if(seen!==null)raw.prepare('INSERT INTO community_user_ips VALUES(?,?,?)').run(id,ip,day(seen));
  };
  const db={prepare:sql=>({bind:(...args)=>({
    first:async()=>raw.prepare(sql).get(...args)||null,
    all:async()=>({results:raw.prepare(sql).all(...args)})
  })})};
  const check=(fields={})=>activeOwnerBanSignupConflict(db,{now,ownerId,ip,email:'sygnal85@example.org',displayName:'Odbiorca',...fields});
  return {raw,seed,check,db};
}
test('active owner ban: authenticated account history and matching handle are sufficient',async t=>{
  const {seed,check}=fixture(t);seed();
  assert.deepEqual(await check(),{peer_user_id:'old',event:'account_history'});
  assert.equal((await check({email:'different@example.org',displayName:'sygnal-85'})).peer_user_id,'old');
});
test('shared address, similar name or a shared IPv6 prefix alone do not add a denial',async t=>{
  const {seed,check}=fixture(t);seed();
  assert.equal(await check({email:'different@example.org',displayName:'Sygnal_86'}),null);
  assert.equal(await check({ip:'2001:db8:20:30::2'}),null);
  assert.equal(await check({ownerId:''}),null);
});
test('only active owner bans count; stale account network and administrator excluded',async t=>{
  const {seed,check}=fixture(t);
  seed({id:'elapsed',until:day(-1)});seed({id:'automatic',by:null});seed({id:'stale',seen:-91});
  seed({id:'future',seen:1});seed({id:'admin',role:'admin'});seed({id:ownerId});seed({id:'other',by:'staff'});
  assert.equal(await check(),null);
});
test('verified Gmail and Googlemail aliases work from another network, not unverified mailbox',async t=>{
  const {seed,db}=fixture(t);
  seed({email:'Q.W.e.r.t.y+archive@googlemail.com',seen:null,by:null,until:null});
  seed({id:'unverified',email:'zielony+old@gmail.com',verified:false,seen:null});
  assert.deepEqual(await verifiedSignupMailboxConflict(db,'qw.erty+new@gmail.com'),{peer_user_id:'old',event:'verified_mailbox'});
  assert.equal(await verifiedSignupMailboxConflict(db,'zielony+new@gmail.com'),null);
  assert.equal(await verifiedSignupMailboxConflict(db,'qwerty@example.net'),null);
});
test('owner-released VIP and 7-day profiles, access, and sessions never change',async t=>{
  const {raw,seed,check}=fixture(t);
  seed();seed({id:'vip',by:null,until:null});seed({id:'seven',by:null,until:null});
  raw.exec("INSERT INTO entitlements VALUES('vip','VIP'),('seven','7D'); INSERT INTO community_sessions VALUES('vip','v'),('seven','s')");
  const snapshot=()=>['community_profiles','entitlements','community_sessions'].map(table=>raw.prepare('SELECT * FROM '+table+' ORDER BY 1').all());
  const before=snapshot();assert.equal((await check()).peer_user_id,'old');
  raw.exec("UPDATE community_profiles SET banned_until=NULL,banned_by=NULL WHERE id='old'");
  assert.equal(await check(),null);
  const after=snapshot();assert.deepEqual(after.slice(1),before.slice(1));
  assert.deepEqual(after[0].filter(x=>x.id!=='old'),before[0].filter(x=>x.id!=='old'));
});
test('both account creation paths call the same gate before profile insertion',()=>{
  const read=p=>readFileSync(new URL('../functions/'+p,import.meta.url),'utf8');
  for(const path of ['api/community-auth.js','_aio_social_v1.js']){
    const source=read(path);
    assert.ok(source.includes('await registrationPreflight('));
    assert.ok(source.indexOf('await registrationPreflight(')<source.indexOf('INSERT INTO community_profiles'));
  }
  const gate=read('_aio_multikonta_guard_v2.js');
  assert.match(gate,/await activeOwnerBanSignupConflict[\s\S]*?if\(ownerBan\)[\s\S]*?throw invalid\(409,REGISTRATION_RESTRICTED\)/);
});

test('exact verified O2 alias blocks additional registration even on another IP and without owner ban',async t=>{
  const {seed,db}=fixture(t);
  seed({email:'sygnal-85@o2.pl',by:null,until:null});
  seed({id:'reverse',email:'odbiorca99@go2.pl',by:null,until:null});
  seed({id:'unverified',email:'unverified@o2.pl',verified:false});
  assert.deepEqual(await verifiedSignupMailboxConflict(db,'Sygnal-85@go2.pl'),{peer_user_id:'old',event:'o2_alias_registration'});
  assert.equal((await verifiedSignupMailboxConflict(db,'odbiorca99@o2.pl')).peer_user_id,'reverse');
  for(const email of ['sygnal85@go2.pl','sygnal-85@wp.pl','sygnal-86@go2.pl','unverified@go2.pl']){
    assert.equal(await verifiedSignupMailboxConflict(db,email),null);
  }
  assert.equal(o2SignupAlias('abc@go2.pl.example.net'),null);
});
