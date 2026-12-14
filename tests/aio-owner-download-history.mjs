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
  if(specifier==='cloudflare:sockets')return {url:'data:text/javascript,export function connect(){throw Error("Network not allowed in tests");}',shortCircuit:true};
  return next(specifier,ctx);
}});
const {onRequestGet}=await import('../functions/api/owner-downloads.js');
const {ensureOwnerDownloadSchema}=await import('../functions/_aio_owner_downloads.js');
const {servePublicPlugin}=await import('../functions/_aio_free_plugins_v1.js');
const {onRequest: memberDownload}=await import('../functions/api/aio-member-download.js');
const {servePublicPanel}=await import('../functions/api/aio-panel-ipk.js');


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

  const pending=[];
  const request=(path,method='GET',headers={})=>({
    request:new Request('https://fixture.invalid'+path,{method,headers}),
    env,waitUntil:p=>pending.push(p)
  });
  const fixtures=[
    ['/pliki/enigma2-plugin-extensions-aionapisypl_1.0.0_all.ipk',c=>servePublicPlugin(c,new URL(c.request.url).pathname.slice(1))],
    ['/pliki/enigma2-plugin-extensions-e2doctor_3.0.0_all.deb',c=>servePublicPlugin(c,new URL(c.request.url).pathname.slice(1))],
    ['/pliki/enigma2-plugin-extensions-neoradio_3.3.0_all.deb',c=>servePublicPlugin(c,new URL(c.request.url).pathname.slice(1))],
    ['/pliki/E2-Security_1.1.1_all.ipk',c=>servePublicPlugin(c,new URL(c.request.url).pathname.slice(1))],
    ['/api/aio-member-download?id=skin-aiohd-500',memberDownload],
    ['/api/aio-panel-ipk?version=18.0.0',servePublicPanel]
  ];
  for(const [path,route] of fixtures){
    const res=await route(request(path));
    assert.equal(res.status,302);
    assert.ok(res.headers.get('Location'));
    const n=pending.length;
    assert.equal((await route(request(path,'HEAD'))).status,302);
    assert.equal((await route(request(path,'GET',{'Sec-Purpose':'prefetch'}))).status,302);
    assert.equal(pending.length,n,'HEAD and speculative GET do not enter history');
  }
  assert.equal((await memberDownload(request('/api/aio-member-download?id=not-real'))).status,404);
  assert.equal(pending.length,fixtures.length*2,'legacy and independent delivery telemetry per real package handoff');
  await Promise.all(pending);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM aio_delivery_audit_v2 WHERE event='public_download_requested' AND status=302").get().n,fixtures.length);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM aio_delivery_audit_v2 WHERE event='public_download_completed'").get().n,0,'redirect never counts as completed');
  assert.equal((await (await get()).json()).project_views,null,'unavailable statistics must not break downloads');
  db.exec('CREATE TABLE aio_site_page_views(day TEXT,path TEXT,views INTEGER)');
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Warsaw'}).format(new Date());
  const view=db.prepare('INSERT INTO aio_site_page_views VALUES(?,?,?)');
  view.run(today,'/plugin-aio-panel',2);
  view.run(today,'/plugin-aio-panel.html',7);
  view.run(today,'/plugin-aio-panel?private',9);
  view.run(today,'/community-admin',11);
  view.run('2001-01-01','/plugin-aio-panel.html',7);
  const r=await get();
  assert.equal(r.status,200,await r.clone().text());
  const d=await r.json();
  assert.deepEqual(d.project_views.rows,[{name:'AIO Panel',views:9}]);
  assert.equal(d.project_views.until,today);
  assert.equal(d.totals.issued,8);
  assert.equal(d.totals.direct,1);
  assert.equal(d.totals.handoffs,7);
  assert.equal(d.totals.aio_panel_public,2);
  assert.equal(d.events.length,8);
  assert.equal(d.events.filter(x=>x.access_reason==='public_author_handoff').length,5);
  assert.ok(d.events.filter(x=>x.status_code===302).every(x=>x.user_id===null&&x.declared_bytes===null));
  const napisy=await (await get('file=aionapisypl')).json();
  assert.equal(napisy.project_views_enabled,false);
  assert.equal(napisy.project_views,null);
  assert.equal(napisy.totals.issued,1);
  assert.equal(napisy.totals.handoffs,1);
  assert.equal(napisy.files[0].handoffs,1);
  assert.equal(napisy.daily[0].handoffs,1);
  assert.equal(napisy.totals.direct,0);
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
