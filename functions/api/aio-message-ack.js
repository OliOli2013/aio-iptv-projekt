import {getSession,clearSessionCookie} from '../_community.js';
import {logSecurity} from '../_aio_security_journal.js';

const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
const back=(where='/konto',extra={})=>new Response(null,{status:303,headers:{...headers,...extra,Location:where}});
const fail=(status,text)=>new Response(text,{status,headers:{...headers,'Content-Type':'text/plain; charset=utf-8'}});

export async function onRequestPost({request,env}){
  const site=request.headers.get('sec-fetch-site');
  if(request.headers.get('origin')!==new URL(request.url).origin || (site&&site!=='same-origin'))
    return fail(403,'Niedozwolone źródło żądania.');
  if(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded')
    return fail(415,'Użyj formularza potwierdzenia.');
  if(Number(request.headers.get('content-length'))>1024)return fail(413,'Zbyt dużo danych.');
  try{
    const body=await request.text();
    if(body.length>1024)return fail(413,'Zbyt dużo danych.');
    const form=new URLSearchParams(body);
    const s=await getSession(request,env,{touch:false,allowUnverified:true});
    if(!s?.user||s.blocked||s.banned||s.user.is_owner)return back();
    const db=env.COMMUNITY_DB,uid=s.user.id,id=form.get('message_id');
    if(form.get('action')==='logout'){
      await db.prepare('DELETE FROM community_sessions WHERE user_id=? AND token_hash=?').bind(uid,s.tokenHash).run();
      await logSecurity(env,request,'logout',uid);
      return back('/',{'Set-Cookie':clearSessionCookie()});
    }
    if(!id||form.get('action')!=='confirm'||form.get('read')!=='yes'||id!==s.pendingMessageId)return back();
    const time=new Date().toISOString();
    // Only the original recipient with a still-valid session may confirm. A repeat
    // click in another tab cannot move the timestamp or create a second alert.
    await db.batch([
      db.prepare(`UPDATE aio_owner_message_ack_v1 SET confirmed_at=?
        WHERE message_id=? AND user_id=? AND confirmed_at IS NULL AND cancelled_at IS NULL
          AND EXISTS(SELECT 1 FROM aio_owner_messages WHERE id=? AND audience='user'
            AND recipient_user_id=? AND revoked_at IS NULL)
          AND EXISTS(SELECT 1 FROM community_sessions WHERE user_id=? AND token_hash=?
            AND datetime(expires_at)>datetime('now'))`).bind(time,id,uid,id,uid,uid,s.tokenHash),
      db.prepare(`INSERT OR IGNORE INTO aio_owner_message_reads(message_id,user_id,read_at)
        SELECT message_id,user_id,confirmed_at FROM aio_owner_message_ack_v1
        WHERE message_id=? AND user_id=? AND confirmed_at=? AND cancelled_at IS NULL`).bind(id,uid,time)
    ]);
    return back();
  }catch{
    return fail(503,'Nie udało się potwierdzić zapisu. Wróć do zakładki Moje konto i spróbuj ponownie.');
  }
}
