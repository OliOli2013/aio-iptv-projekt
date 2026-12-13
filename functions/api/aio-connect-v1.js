/* AIO Connect: authenticated, explicit writes; no grants, IP, email or download changes. */
import {requireUser,requireAdmin} from '../_community.js';
import {snapshot,report,pollInput,UUID} from '../../assets/js/aio-connect-core.mjs';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const out=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
const error=e=>out({ok:false,error:[400,401,403,404,409,413,415,429].includes(e?.status)?e.message:'AIO Connect chwilowo niedostępne.'},[400,401,403,404,409,413,415,429].includes(e?.status)?e.status:503);
const sql=[
 'CREATE TABLE IF NOT EXISTS aio_connect_state_v1 (user_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT, updated_at TEXT NOT NULL, FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)',
 'CREATE TABLE IF NOT EXISTS aio_connect_polls_v1 (id TEXT PRIMARY KEY, question TEXT NOT NULL, options_json TEXT NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)), created_at TEXT NOT NULL)',
 'CREATE UNIQUE INDEX IF NOT EXISTS aio_connect_one_poll_v1 ON aio_connect_polls_v1(active) WHERE active=1',
 'CREATE TABLE IF NOT EXISTS aio_connect_votes_v1 (poll_id TEXT NOT NULL,user_id TEXT NOT NULL,choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 7),PRIMARY KEY(poll_id,user_id),FOREIGN KEY(poll_id) REFERENCES aio_connect_polls_v1(id) ON DELETE CASCADE,FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)',
 'CREATE TABLE IF NOT EXISTS aio_connect_reports_v1 (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,project TEXT NOT NULL,model TEXT NOT NULL,system TEXT NOT NULL,image TEXT NOT NULL,release TEXT NOT NULL,result TEXT NOT NULL CHECK(result IN (\'works\',\'partial\',\'fails\')),status TEXT NOT NULL DEFAULT \'pending\' CHECK(status IN (\'pending\',\'approved\',\'rejected\')),created_at TEXT NOT NULL,UNIQUE(user_id,project,model,system,image,release),FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)',
 'CREATE INDEX IF NOT EXISTS aio_connect_reports_status_v1 ON aio_connect_reports_v1(status,created_at)',
 `INSERT INTO aio_connect_polls_v1(id,question,options_json,active,created_at) SELECT 'aio-image-start-20261213','Jakiego image używasz na co dzień?','["OpenATV","OpenPLi","EGAMI","Inny image"]',1,'2026-12-13T00:00:00Z' WHERE NOT EXISTS(SELECT 1 FROM aio_connect_polls_v1) ON CONFLICT DO NOTHING`
];
const RELEASE_SOURCES=Object.freeze({"aio-napisy-pl":"AIO-Napisy-PL","aio-panel":"PanelAIO-Plugin","aiohd-next":"AIOHD-NEXT-Skin","e2-doctor":"E2-Doctor-Plugin","iptv-dream":"IPTV-Dream-Plugin","myupdater":"MyUpdater-Plugin","neoradio":"NeoRadio","opencamview":"OpenCamView-Plugin","picon-updater":"PiconUpdater","pp-channel-sync":"PPChannelSync-Plugin","simple-iptv-epg":"SimpleIPTV_EPG"});
const initialized=new WeakMap();
async function schema(db){let promise=initialized.get(db);if(!promise){promise=db.batch(sql.map(s=>db.prepare(s))).catch(e=>{initialized.delete(db);throw e;});initialized.set(db,promise);}await promise;}
async function owner(req,env){const s=await requireAdmin(req,env,true);if(s.user?.is_owner!==true)fail(403,'Tylko właściciel.');return s;}
const changes=r=>Number(r?.meta?.changes||0);
const all=async(stmt)=>(await stmt.all()).results||[];
const safeParse=(s,fallback)=>{try{return JSON.parse(s);}catch{return fallback;}};
async function poll(db,uid){
 const p=await db.prepare('SELECT id,question,options_json,active,created_at FROM aio_connect_polls_v1 ORDER BY active DESC,created_at DESC,id DESC LIMIT 1').first();
 if(!p)return null;
 const options=safeParse(p.options_json,[]),counts=await all(db.prepare('SELECT choice,COUNT(*) n FROM aio_connect_votes_v1 WHERE poll_id=? GROUP BY choice').bind(p.id)),my=await db.prepare('SELECT choice FROM aio_connect_votes_v1 WHERE poll_id=? AND user_id=?').bind(p.id,uid);
 const mine=await my.first();
 return {id:p.id,question:p.question,active:p.active===1,options:options.map((label,i)=>({label,count:Number(counts.find(x=>x.choice===i)?.n||0)})),choice:mine?.choice??null};
}
export async function onRequestGet({request,env}){try{
 const action=new URL(request.url).searchParams.get('action')||'state';
 if(!['state','community','owner','release_candidates'].includes(action))fail(400,'Nieznana operacja.');
 const s=['owner','release_candidates'].includes(action)?await owner(request,env):await requireUser(request,env),uid=s.user.id,db=env.COMMUNITY_DB;
 if(action==='release_candidates')return out({ok:true,sources:await scanPublicReleases()});
 await schema(db);
 if(action==='state'){const row=await db.prepare('SELECT revision,payload,updated_at FROM aio_connect_state_v1 WHERE user_id=?').bind(uid).first();return out({ok:true,revision:row?.revision||0,state:row?.payload?snapshot(safeParse(row.payload,{})):null,updated_at:row?.updated_at||null,account:uid,owner:s.user.is_owner===true});}
 if(action==='owner'){return out({ok:true,poll:await poll(db,uid),pending:await all(db.prepare("SELECT id,project,model,system,image,release,result,created_at FROM aio_connect_reports_v1 WHERE status='pending' ORDER BY created_at LIMIT 100"))});}
 return out({ok:true,poll:await poll(db,uid),reports:await all(db.prepare("SELECT project,model,system,image,release,result,COUNT(*) n FROM aio_connect_reports_v1 WHERE status='approved' GROUP BY project,model,system,image,release,result ORDER BY project,model,system,image,release,result LIMIT 500")),mine:await all(db.prepare('SELECT id,project,model,system,image,release,result,status FROM aio_connect_reports_v1 WHERE user_id=? ORDER BY created_at DESC LIMIT 50').bind(uid))});
}catch(e){return error(e);}}
export async function onRequestPost({request,env}){try{
 if(request.headers.get('Origin')!==new URL(request.url).origin||request.headers.get('Sec-Fetch-Site')==='cross-site')fail(403,'Nieprawidłowe źródło żądania.');
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))fail(415,'Wymagany JSON.');
 const reader=request.body?.getReader();if(!reader)fail(400,'Brak danych.');
 const chunks=[];let len=0;while(true){const {done,value}=await reader.read();if(done)break;len+=value.byteLength;if(len>65536){await reader.cancel();fail(413,'Zbyt duży zapis.');}chunks.push(value);}
 const bytes=new Uint8Array(len);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 const b=safeParse(new TextDecoder().decode(bytes),null);if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'Nieprawidłowe dane.');
 const action=b.action;if(!['save','clear','vote','report','withdraw','poll_create','poll_close','review'].includes(action))fail(400,'Nieznana operacja.');
 const s=['poll_create','poll_close','review'].includes(action)?await owner(request,env):await requireUser(request,env),uid=s.user.id,db=env.COMMUNITY_DB;await schema(db);
 const now=new Date().toISOString();
 if(action==='save'||action==='clear'){
  if(b.account!==uid)fail(409,'Sesja konta zmieniła się. Sprawdź stan ponownie.');
  const rev=b.revision;if(!Number.isSafeInteger(rev)||rev<0||rev>=Number.MAX_SAFE_INTEGER-1)fail(400,'Nieprawidłowa wersja zapisu.');
  if(action==='save'&&(!b.state||!Array.isArray(b.state.tuners)))fail(400,'Brak profilu.');
  const payload=action==='clear'?null:JSON.stringify(snapshot(b.state));
  if(payload&&new TextEncoder().encode(payload).length>60000)fail(413,'Profil przekracza limit.');
  const row=rev===0?await db.prepare('INSERT INTO aio_connect_state_v1(user_id,revision,payload,updated_at) VALUES(?,1,?,?) ON CONFLICT(user_id) DO NOTHING RETURNING revision').bind(uid,payload,now).first():await db.prepare('UPDATE aio_connect_state_v1 SET revision=revision+1,payload=?,updated_at=? WHERE user_id=? AND revision=? RETURNING revision').bind(payload,now,uid,rev).first();
  if(!row)fail(409,'Zapis zmienił się na innym urządzeniu. Odczytaj aktualną wersję przed ponownym zapisem.');
  return out({ok:true,revision:row.revision});
 }
 if(action==='vote'){
  if(!UUID.test(b.poll||'')||!Number.isInteger(b.choice)||b.choice<0||b.choice>7)fail(400,'Nieprawidłowy głos.');
  const r=await db.prepare('INSERT INTO aio_connect_votes_v1(poll_id,user_id,choice) SELECT id,?,? FROM aio_connect_polls_v1 WHERE id=? AND active=1 AND ?<json_array_length(options_json) ON CONFLICT(poll_id,user_id) DO NOTHING').bind(uid,b.choice,b.poll,b.choice).run();
  if(!changes(r))fail(409,'Ankieta zamknięta lub oddano już głos.');return out({ok:true});
 }
 if(action==='report'){
  const p=report(b.report);if(!p)fail(400,'Uzupełnij projekt, wydanie, model, image i wynik.');
  const r=await db.prepare("INSERT INTO aio_connect_reports_v1(id,user_id,project,model,system,image,release,result,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM aio_connect_reports_v1 WHERE user_id=?)<50 ON CONFLICT(user_id,project,model,system,image,release) DO NOTHING").bind(crypto.randomUUID(),uid,p.project,p.model,p.system,p.image,p.release,p.result,now,uid).run();
  if(!changes(r))fail(409,'Takie zgłoszenie już istnieje lub osiągnięto limit 50. Wycofaj poprzednie przed ponownym zgłoszeniem.');return out({ok:true});
 }
 if(action==='withdraw'){if(!UUID.test(b.id||''))fail(400,'Nieprawidłowy identyfikator.');await db.prepare('DELETE FROM aio_connect_reports_v1 WHERE id=? AND user_id=?').bind(b.id,uid).run();return out({ok:true});}
 if(action==='poll_create'){
  const p=pollInput(b);if(!p)fail(400,'Podaj pytanie i 2–8 różnych odpowiedzi.');
  const r=await db.prepare('INSERT INTO aio_connect_polls_v1(id,question,options_json,active,created_at) SELECT ?,?,?,1,? WHERE NOT EXISTS(SELECT 1 FROM aio_connect_polls_v1 WHERE active=1) ON CONFLICT DO NOTHING').bind(crypto.randomUUID(),p.question,JSON.stringify(p.options),now).run();
  if(!changes(r))fail(409,'Zamknij bieżącą ankietę przed utworzeniem nowej.');return out({ok:true});
 }
 if(action==='poll_close'){if(!UUID.test(b.id||''))fail(400,'Nieprawidłowy identyfikator.');await db.prepare('UPDATE aio_connect_polls_v1 SET active=0 WHERE id=? AND active=1').bind(b.id).run();return out({ok:true});}
 if(action==='review'){
  if(!UUID.test(b.id||'')||!['approved','rejected'].includes(b.status))fail(400,'Nieprawidłowa decyzja.');
  const r=await db.prepare("UPDATE aio_connect_reports_v1 SET status=? WHERE id=? AND status='pending'").bind(b.status,b.id).run();if(!changes(r))fail(409,'Zgłoszenie zostało już rozpatrzone.');return out({ok:true});
 }
}catch(e){return error(e);}}

async function scanPublicReleases(){
 return Promise.all(Object.entries(RELEASE_SOURCES).map(async([project,repo])=>{
  try{const response=await fetch('https://api.github.com/repos/OliOli2013/'+repo+'/releases?per_page=8',{headers:{Accept:'application/vnd.github+json','User-Agent':'AIO-TunerHub','X-GitHub-Api-Version':'2022-11-28'},redirect:'error',signal:AbortSignal.timeout(8000)});
   if(!response.ok)throw Error('GitHub HTTP '+response.status);const rows=await response.json();if(!Array.isArray(rows))throw Error('Nieprawidłowa odpowiedź');
   return {project,repo,rows:rows.slice(0,8).filter(r=>r&&!r.draft&&r.published_at&&typeof r.tag_name==='string').map(r=>({tag:r.tag_name.slice(0,100),date:String(r.published_at).slice(0,10),test:!!r.prerelease||/rc\d*|beta|alpha|test|hds|preview/i.test(r.tag_name),assets:(Array.isArray(r.assets)?r.assets:[]).filter(a=>a?.state==='uploaded'&&/^[A-Za-z0-9][A-Za-z0-9._+~-]{0,180}\.(ipk|deb)$/i.test(String(a.name||''))).slice(0,10).map(a=>({name:a.name,bytes:a.size})),notes:String(r.body||'').slice(0,2000)})).filter(r=>r.assets.length)};
  }catch{return {project,repo,error:'Nie udało się odczytać publicznych wydań.'};}
 }));
}
