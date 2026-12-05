import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {DatabaseSync} from 'node:sqlite';

// Real read endpoint and SQLite queries; no production data, sessions or requests.
const auth='data:text/javascript,'+encodeURIComponent(`
export const json=(value,status,headers)=>Response.json(value,{status,headers});
export const requireAdmin=async(_request,env,ownerOnly)=>{
  if(ownerOnly!==true)throw new Error('Owner-only check is required');
  if(env.role!=='owner')throw Object.assign(new Error(),{status:env.role?403:401});
};`);
registerHooks({resolve(specifier,ctx,next){
  if(ctx.parentURL?.endsWith('/functions/api/owner-downloads.js') && specifier==='../_community.js')
    return {url:auth,shortCircuit:true};
  return next(specifier,ctx);
}});
const {onRequestGet}=await import('../functions/api/owner-downloads.js');
const {ensureOwnerDownloadSchema}=await import('../functions/_aio_owner_downloads.js');

test('owner can read saved history and the public Panel counter without exposing it',async()=>{
  const db=new DatabaseSync(':memory:');
  db.exec('CREATE TABLE community_profiles(id TEXT PRIMARY KEY,display_name TEXT); CREATE TABLE aio_access_account_grants(expires_at TEXT)');
  const adapter={
    async batch(statements){return Promise.all(statements.map(s=>s.run()));},
    prepare(sql){
      const stmt=()=>db.prepare(sql);
      const wrap=(params=[])=>({
        bind(...p){return wrap(p);},
        async all(){return {results:stmt().all(...params)};},
        async first(){return stmt().get(...params)||null;},
        async run(){return {meta:{changes:Number(stmt().run(...params).changes)}};}
      });
      return wrap();
    }
  };
  const env={COMMUNITY_DB:adapter,role:'owner'};
  const get=(query='',role='owner')=>onRequestGet({
    request:new Request('https://fixture.invalid/api/owner-downloads?'+query),
    env:{...env,role}
  });
  await ensureOwnerDownloadSchema(env);
  const ts=new Date().toISOString();
  db.exec("INSERT INTO community_profiles VALUES('user1','Fixture Account')");
  const insert=db.prepare('INSERT INTO aio_owner_downloads(id,user_id,audience,file_name,file_path,status_code,created_at,access_reason) VALUES(?,?,?,?,?,?,?,?)');
  insert.run('one',null,'guest','AIO Panel IPK','/api/aio-panel-ipk',302,ts,'aio_panel_public');
  insert.run('two','user1','account_free','Fixture.zip','/pliki/Fixture.zip',200,ts,'free');
  const r=await get();
  assert.equal(r.status,200,await r.clone().text());
  const d=await r.json();
  assert.equal(d.totals.issued,2);
  assert.equal(d.totals.aio_panel_public,1);
  assert.equal(d.events.length,2);
  const f=await (await get('user=Fixture')).json();
  assert.equal(f.totals.issued,1);
  assert.equal(f.events[0].file_name,'Fixture.zip');
  const e=await (await get('file=no-such-file.zip')).json();
  assert.equal(e.totals.issued,0);
  assert.deepEqual(e.events,[]);
  for(const [role,status] of [['',401],['moderator',403]]){
    const denied=await get('',role);
    assert.equal(denied.status,status);
    assert.equal(Object.hasOwn(await denied.json(),'events'),false);
  }
  db.close();
});
