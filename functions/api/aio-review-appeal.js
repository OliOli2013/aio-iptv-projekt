/* Odwołania AIO: konto uwierzytelnione, odpowiedź opisuje tylko to, co potwierdzono.
   Formularz nie odblokowuje konta, nie zmienia uprawnień i nie wybiera decyzji. */
import {json,getSession,cleanText,isoNow,errorResponse} from '../_community.js';
import {ensureListInbox,sendListNoticeEmail} from '../_aio_list_notice.js';
import {strictGlobalHold} from '../_aio_strict_ip_v4.js';
import {emailIsBlocked} from '../_aio_email_blocks.js';
import {emailVerificationStatus} from '../_aio_email_verification.js';
import {readAppealSession} from '../_aio_appeal_session_v2.js';

const SUBJECT='[ODWOŁANIE AIO] Prośba o weryfikację blokady';
const LEGACY_SUBJECT='[ODWOŁANIE AIO] Weryfikacja powiązanych kont';
const FOLLOWUP_SUBJECT='[ODWOŁANIE AIO] Uzupełnienie odwołania';
const REGISTRATION_HELP='Jeśli rejestracja nie zakończyła się utworzeniem konta, nie można wysłać odwołania z konta. Skorzystaj z kontaktu dla problemów z rejestracją.';
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function sameOrigin(req){
  const origin=req.headers.get('Origin');
  return (!origin || origin===new URL(req.url).origin) && req.headers.get('Sec-Fetch-Site')!=='cross-site';
}
async function readBody(request){
  const maxBytes=16384;
  if(Number(request.headers.get('Content-Length')||0)>maxBytes)return {tooLarge:true};
  if(!request.body)return {};
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,text='';
  try{
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.byteLength;
      if(size>maxBytes){
        await reader.cancel().catch(()=>{});
        return {tooLarge:true};
      }
      text+=decoder.decode(value,{stream:true});
    }
    return {body:JSON.parse(text+decoder.decode())};
  }catch{return {};}
  finally{reader.releaseLock();}
}
async function reviewSession(req,env){
  const limited=await readAppealSession(req,env);
  if(limited)return {...limited,canStart:true};
  if(!req.headers.get('Cookie')?.includes('aio_community_session='))return null;
  const session=await getSession(req,env,{touch:false,allowUnverified:true});
  if(!session?.user)return null;
  const p=session.user,canStart=Boolean(session.banned||session.blocked);
  if(!canStart && (await emailVerificationStatus(env,p.id)).required)return null;
  return {id:p.id,name:String(p.display_name||'Użytkownik').slice(0,60),canStart};
}
async function ensureAppealDialog(env){
  await ensureListInbox(env);
  // No global request-bound D1 promise. A failed initialization doesn't grant access.
  const db=env.COMMUNITY_DB;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_appeal_dialog_v1 (
      notice_id TEXT PRIMARY KEY,
      parent_id TEXT UNIQUE,
      checked_state TEXT NOT NULL CHECK(checked_state IN ('active','not_confirmed','unknown','followup')),
      FOREIGN KEY(notice_id) REFERENCES aio_list_inbox(id) ON DELETE CASCADE,
      FOREIGN KEY(parent_id) REFERENCES aio_list_inbox(id) ON DELETE CASCADE
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_appeal_receipt_context_v1 (
      notice_id TEXT PRIMARY KEY,
      category TEXT NOT NULL CHECK(category IN ('account','connection')),
      FOREIGN KEY(notice_id) REFERENCES aio_appeal_dialog_v1(notice_id) ON DELETE CASCADE
    )`)
  ]);
}
async function checkOwnRestriction(env,id){
  try{
    const profile=await env.COMMUNITY_DB.prepare(`SELECT p.banned_until,a.email
      FROM community_profiles p LEFT JOIN community_auth a ON a.user_id=p.id
      WHERE p.id=? LIMIT 1`).bind(id).first();
    if(!profile)return 'unknown';
    if(profile.banned_until && Date.parse(profile.banned_until)>Date.now())return 'active';
    if(await strictGlobalHold(env,id))return 'active';
    if(profile.email && await emailIsBlocked(env,profile.email))return 'active';
    return 'not_confirmed';
  }catch{return 'unknown';}
}
function receipt(state,loginCategory){
  const status=state==='active'
    ? 'W chwili przyjęcia zgłoszenia potwierdziliśmy aktywne ograniczenie przypisane do konta.'
    : state==='not_confirmed'
      ? 'W chwili przyjęcia zgłoszenia nie potwierdziliśmy aktywnej blokady przypisanej do samego konta. To nie oznacza, że dostęp działa lub że inne ograniczenia nie obowiązują.'
      : 'W chwili przyjęcia zgłoszenia nie udało się potwierdzić statusu ograniczenia.';
  const context=loginCategory==='connection'
    ? ' Podczas logowania wystąpiło ograniczenie dotyczące połączenia. Jeśli problem się powtarza, w uzupełnieniu podaj przybliżony czas i etap, na którym pojawił się komunikat. Nie podawaj adresu IP, hasła ani kodów.'
    : loginCategory==='account'
      ? ' Podczas logowania wystąpiło ograniczenie przypisane do konta. W uzupełnieniu możesz wskazać datę komunikatu i okoliczności, które właściciel powinien sprawdzić. Nie podawaj hasła ani kodów.'
      : '';
  return 'Odwołanie zapisano w prywatnej skrzynce właściciela AIO. '+status+context+
    ' To automatyczne potwierdzenie, nie decyzja. Wysłanie odwołania nie odblokowuje konta. Odpowiedź właściciela pojawi się w historii odwołań.';
}

export async function onRequestGet({request,env}){
  try{
    const u=await reviewSession(request,env);
    if(!u)return json({ok:true,eligible:false,authenticated:false,message:'Aby wysłać odwołanie, zaloguj się na zablokowane konto.',registration_help:REGISTRATION_HELP});
    await ensureAppealDialog(env);
    const rows=await env.COMMUNITY_DB.prepare(`SELECT n.id,n.created_at,n.status,n.admin_reply,n.replied_at,
      d.checked_state,c.category AS login_category,f.created_at AS followup_at,f.admin_reply AS followup_admin_reply
      FROM aio_list_inbox n
      LEFT JOIN aio_appeal_dialog_v1 d ON d.notice_id=n.id AND d.parent_id IS NULL
      LEFT JOIN aio_appeal_receipt_context_v1 c ON c.notice_id=d.notice_id
      LEFT JOIN aio_appeal_dialog_v1 x ON x.parent_id=n.id
      LEFT JOIN aio_list_inbox f ON f.id=x.notice_id AND f.sender_id=n.sender_id AND f.kind='contact'
      WHERE n.sender_id=? AND n.kind='contact' AND n.subject IN (?,?)
      ORDER BY n.created_at DESC LIMIT 20`).bind(u.id,SUBJECT,LEGACY_SUBJECT).all();
    const items=(rows.results||[]).map(({checked_state,login_category,...row})=>({...row,
      automatic_reply:checked_state?receipt(checked_state,login_category):null,
      can_follow_up:Boolean(checked_state && !row.followup_at)
    }));
    return json({ok:true,eligible:u.canStart,authenticated:true,account_name:u.name,items,
      message:u.canStart?'Możesz wysłać odwołanie.':'Ta sesja nie pozwala rozpocząć nowego odwołania. Poniżej znajdziesz historię wcześniejszych spraw.',
      registration_help:REGISTRATION_HELP});
  }catch(e){return errorResponse(e);}
}
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json({ok:false,error:'Niedozwolone źródło żądania.'},403);
  if(String(request.headers.get('Content-Type')||'').split(';',1)[0].trim().toLowerCase()!=='application/json')
    return json({ok:false,error:'Wymagany format JSON.'},415);
  try{
    const u=await reviewSession(request,env);
    if(!u)return json({ok:false,error:'Brak ważnej sesji odwołania. Zaloguj się ponownie.'},401);
    const {body,tooLarge}=await readBody(request);
    if(tooLarge)return json({ok:false,error:'Wiadomość jest za duża.'},413);
    if(!body || !['send','follow_up'].includes(body.action))return json({ok:false,error:'Nieprawidłowa operacja.'},400);
    const following=body.action==='follow_up';
    if(!following && !u.canStart)return json({ok:false,error:'Ta sesja nie pozwala rozpocząć nowego odwołania.'},403);
    const parent=following && typeof body.appeal_id==='string' && UUID.test(body.appeal_id)?body.appeal_id:null;
    if(following&&!parent)return json({ok:false,error:'Nie można uzupełnić tego odwołania.'},404);
    const message=typeof body.message==='string'?cleanText(body.message,2000):'';
    if(message.length<20)return json({ok:false,error:'Opisz sprawę w co najmniej 20 znakach.'},400);
    await ensureAppealDialog(env);
    const now=isoNow(),since=new Date(Date.now()-24*3600000).toISOString(),short=new Date(Date.now()-5*60000).toISOString();
    const id=crypto.randomUUID(),db=env.COMMUNITY_DB;
    if(following){
      const own=await db.prepare(`SELECT 1 AS own FROM aio_list_inbox n JOIN aio_appeal_dialog_v1 d ON d.notice_id=n.id
        WHERE n.id=? AND n.sender_id=? AND n.kind='contact' AND n.subject=? AND d.parent_id IS NULL`).bind(parent,u.id,SUBJECT).first();
      if(!own)return json({ok:false,error:'Nie można uzupełnić tego odwołania.'},404);
    }
    const subject=following?FOLLOWUP_SUBJECT:SUBJECT;
    const fullBody=(following?'Uzupełnienie odwołania: '+parent:'Odwołanie dotyczące blokady konta AIO TunerHub.')+
      '\nID konta: '+u.id+'\nNazwa: '+u.name+'\n\n'+message;
    const state=following?'followup':await checkOwnRestriction(env,u.id);
    const loginCategory=!following && (u.loginCategory==='account' || u.loginCategory==='connection')?u.loginCategory:null;
    // Both rows are committed together; the shared 24h and 5-minute caps
    // and the ownership/duplicate check also apply to simultaneous POSTs.
    const extra=following?` AND EXISTS (SELECT 1 FROM aio_list_inbox n JOIN aio_appeal_dialog_v1 d ON d.notice_id=n.id
      WHERE n.id=? AND n.sender_id=? AND n.subject=? AND n.kind='contact' AND d.parent_id IS NULL)
      AND NOT EXISTS (SELECT 1 FROM aio_appeal_dialog_v1 WHERE parent_id=?)`:'';
    const args=[id,u.id,subject,fullBody,now,u.id,since,u.id,short];
    if(following)args.push(parent,u.id,SUBJECT,parent);
    const writes=[
      db.prepare(`INSERT INTO aio_list_inbox (id,sender_id,kind,subject,body,status,created_at,email_status)
        SELECT ?,?,'contact',?,?,'new',?,'disabled'
        WHERE (SELECT COUNT(*) FROM aio_list_inbox WHERE sender_id=? AND kind='contact' AND created_at>=?)<3
          AND NOT EXISTS (SELECT 1 FROM aio_list_inbox WHERE sender_id=? AND kind='contact' AND created_at>=?)${extra}`).bind(...args),
      db.prepare(`INSERT INTO aio_appeal_dialog_v1 (notice_id,parent_id,checked_state)
        SELECT id,?,? FROM aio_list_inbox WHERE id=? AND sender_id=?`).bind(parent,state,id,u.id)
    ];
    // Only the server-issued limited session contributes a login category.
    // Append it in the same transaction, and only for an accepted initial appeal.
    if(loginCategory)writes.push(db.prepare(`INSERT INTO aio_appeal_receipt_context_v1 (notice_id,category)
      SELECT d.notice_id,? FROM aio_appeal_dialog_v1 d JOIN aio_list_inbox n ON n.id=d.notice_id
      WHERE d.notice_id=? AND n.sender_id=?`).bind(loginCategory,id,u.id));
    const [inserted]=await db.batch(writes);
    if(!Number(inserted.meta?.changes||0)){
      if(following && await db.prepare(`SELECT 1 FROM aio_appeal_dialog_v1 d JOIN aio_list_inbox n ON n.id=d.notice_id
        WHERE d.parent_id=? AND n.sender_id=?`).bind(parent,u.id).first())
        return json({ok:false,error:'To odwołanie ma już zapisane uzupełnienie.'},409);
      return json({ok:false,error:'Limit wiadomości: 3 na dobę i co najmniej 5 minut przerwy.'},429);
    }
    if(following)return json({ok:true,message:'Uzupełnienie zapisano w prywatnej skrzynce właściciela AIO. Nie zmienia to statusu sprawy ani konta.'});
    // Preserve the portal's existing optional owner alert for new appeals only.
    // The automatic reply and the supplement never send e-mail.
    const emailStatus=await sendListNoticeEmail(env,{id,kind:'contact',subject,body:fullBody}).catch(()=> 'error');
    await db.prepare('UPDATE aio_list_inbox SET email_status=? WHERE id=?')
      .bind(String(emailStatus).slice(0,40),id).run().catch(()=>{});
    return json({ok:true,message:receipt(state,loginCategory)});
  }catch(e){return errorResponse(e);}
}
