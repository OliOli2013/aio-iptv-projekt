/* Private account audit; does not expose email addresses or IPs.
 * Page reads never sanction anyone. POST requires a named account, second
 * explicit confirmation, owner session, audited reason and an atomic recheck. */
import {cookieValue,sha256,getOwnerId} from '../_community.js';
import {auditTables,auditPageSql,auditGuardSql,auditCandidate} from '../_aio_account_audit_owner.js';

const HEAD={'content-type':'application/json; charset=utf-8','cache-control':'private, no-store',
  'x-content-type-options':'nosniff','x-robots-tag':'noindex,nofollow',vary:'Cookie'};
const response=(o,status=200)=>new Response(JSON.stringify(o),{status,headers:HEAD});
const ID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const limit=40;
const fail=(status,message)=>Object.assign(new Error(message),{status});
async function ownerAccess(env,request){
  if(request.headers.get('sec-fetch-site')==='cross-site')throw fail(403,'Niedozwolone źródło żądania.');
  const token=cookieValue(request,'aio_community_session');
  if(!token)throw fail(401,'Zaloguj się na konto właściciela.');
  // Mirror the normal owner/session/email checks, without calling legacy
  // account-review seeding in getSession during what must be a read-only scan.
  const owner=await getOwnerId(env);
  const session=await env.COMMUNITY_DB.prepare(`SELECT p.id,p.role,v.user_id AS verification_id,v.verified_at
    FROM community_sessions s JOIN community_profiles p ON p.id=s.user_id
    LEFT JOIN aio_email_verifications v ON v.user_id=p.id
    WHERE s.token_hash=? AND datetime(s.expires_at)>datetime('now') LIMIT 1`)
    .bind(await sha256(token)).first();
  const mode=String(env.AIO_EMAIL_VERIFICATION_MODE||'').toLowerCase();
  if(!session||(session.verification_id?!session.verified_at:mode==='enforce'))
    throw fail(401,'Zaloguj się na konto właściciela.');
  if(!owner||session.id!==owner||session.role!=='admin')throw fail(403,'Dostęp wyłącznie dla właściciela.');
  return owner;
}
function error(e){
  const status=e?.status;
  return status>=400&&status<500?response({ok:false,error:e.message},status):
    response({ok:false,error:'Nie można potwierdzić kompletności zabezpieczeń. Nie zmieniono kont.'},503);
}
export async function onRequestGet({env,request}){
  try{
    const owner=await ownerAccess(env,request);
    const cursor=new URL(request.url).searchParams.get('cursor')||'';
    // Accept any reasonable stored legacy profile identifier as a keyset marker.
    if(cursor.length>100||!/^[a-z0-9_-]*$/i.test(cursor))throw fail(400,'Nieprawidłowa strona skanu.');
    const db=env.COMMUNITY_DB,tables=await auditTables(db),at=new Date().toISOString();
    const rows=(await db.prepare(auditPageSql(tables)).bind(owner,at,cursor,'',limit+1).all()).results||[];
    const page=rows.slice(0,limit);
    return response({ok:true,checked_at:at,scanned:page.length,
      next_cursor:rows.length>limit?page.at(-1)?.id:null,candidates:page.map(auditCandidate).filter(Boolean)});
  }catch(e){return error(e);}
}
export async function onRequestPost({env,request}){
  try{
    if(request.headers.get('origin')!==new URL(request.url).origin)throw fail(403,'Niedozwolone źródło żądania.');
    if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))throw fail(415,'Wymagany JSON.');
    const owner=await ownerAccess(env,request);
    const raw=await request.text();
    if(raw.length>2500)throw fail(413,'Dane są za długie.');
    let body;
    try{body=JSON.parse(raw);}catch{throw fail(400,'Nieprawidłowy JSON.');}
    const id=body?.id,peer=body?.peer_id;
    const reason=typeof body?.reason==='string'?body.reason.trim():'';
    if(body?.confirm!=='ZABLOKUJ' || !ID.test(id||'') || !ID.test(peer||'') || id===peer ||
      id===owner || peer===owner || reason.length<12 || reason.length>300)
      throw fail(400,'Wybierz konto, podaj uzasadnienie (12–300 znaków) i potwierdź blokadę.');
    const db=env.COMMUNITY_DB,tables=await auditTables(db),now=new Date(),at=now.toISOString();
    const until=new Date(now.getTime()+30*86400000).toISOString();
    const auditId=crypto.randomUUID();
    try{
      await db.batch([
        db.prepare(auditGuardSql(tables)).bind(owner,at,id,peer,1),
        db.prepare(`UPDATE community_profiles SET banned_until=?,ban_reason=?,banned_by=?,banned_at=?,updated_at=?
          WHERE id=? AND role='user'`).bind(until,'Konto ograniczone po indywidualnej weryfikacji. Możesz złożyć odwołanie.',owner,at,at,id),
        db.prepare('DELETE FROM community_sessions WHERE user_id=?').bind(id),
        db.prepare(`INSERT INTO community_moderation_log
          (id,actor_id,target_user_id,target_type,target_id,action,reason,ip_address,metadata,created_at)
          VALUES(?,?,?,'user',?,'owner_account_audit_block_v1',?,NULL,?,?)`)
          .bind(auditId,owner,id,id,reason,JSON.stringify({peer_user_id:peer,rule:'corroborated_gmail_or_owner_confirmed_o2_pair'}),at)
      ]);
    }catch(e){
      if(/malformed JSON/i.test(String(e?.message||'')))throw fail(409,'Sprawa nie spełnia już warunków bezpiecznej blokady. Nic nie zmieniono.');
      throw e;
    }
    return response({ok:true,id,blocked_until:until,message:'Zablokowano tylko wybrane konto na 30 dni. Zapisano decyzję w dzienniku.'});
  }catch(e){return error(e);}
}
