/* AIO Wiadomosci od Administracji V1 — private D1 inbox + one-row broadcasts.
 * Authorization is always performed on the server, never from user-supplied IDs.
 */
import {requireUser,requireAdmin,moderationLog,getOwnerId} from '../_community.js';
import {getStatus} from '../_aio_account_access.js';
import {ensurePostNotifySchema,unreadPostCount,postInboxRows,openPostNotice} from '../_aio_post_notifications.js'; // AIO_POST_NOTIFY_V1

const HEAD={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const respond=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:HEAD});
const now=()=>new Date().toISOString();
let schemaReady;
async function schema(env){
  if(!env.COMMUNITY_DB)throw Error('Brak COMMUNITY_DB');
  if(!schemaReady)schemaReady=env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_owner_messages (
      id TEXT PRIMARY KEY, sender_user_id TEXT NOT NULL, recipient_user_id TEXT,
      audience TEXT NOT NULL CHECK(audience IN ('user','all')),
      subject TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL,
      revoked_at TEXT, request_id TEXT NOT NULL UNIQUE,
      CHECK((audience='user' AND recipient_user_id IS NOT NULL)
         OR (audience='all' AND recipient_user_id IS NULL)),
      FOREIGN KEY(sender_user_id) REFERENCES community_profiles(id),
      FOREIGN KEY(recipient_user_id) REFERENCES community_profiles(id))`),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_owner_msg_recipient ON aio_owner_messages(recipient_user_id,created_at DESC)'),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_owner_msg_audience ON aio_owner_messages(audience,created_at DESC)'),
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_owner_message_reads (
      message_id TEXT NOT NULL, user_id TEXT NOT NULL, read_at TEXT NOT NULL,
      PRIMARY KEY(message_id,user_id),
      FOREIGN KEY(message_id) REFERENCES aio_owner_messages(id) ON DELETE CASCADE,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE)`),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_owner_msg_reads_user ON aio_owner_message_reads(user_id,read_at DESC)')
  ]).catch(e=>{schemaReady=null;throw e;});
  return schemaReady;
}
const statusError=e=>{
  const code=[400,401,403,404,409,415,429].includes(e?.status)?e.status:500;
  return respond({ok:false,error:code===500?'Moduł wiadomości jest chwilowo niedostępny.':String(e.message||'Nie udało się wykonać operacji.')},code);
};
function fail(code,msg){throw Object.assign(new Error(msg),{status:code});}
function sameOrigin(req){
  const origin=req.headers.get('Origin');
  return (!origin||origin===new URL(req.url).origin) && req.headers.get('Sec-Fetch-Site')!=='cross-site';
}
function clean(value,max){return String(value??'').trim().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').slice(0,max+1);}
function validId(value){return /^[a-z0-9_-]{8,100}$/i.test(String(value||''));}
async function registeredAt(db,userId){
  const p=await db.prepare('SELECT created_at FROM community_profiles WHERE id=? LIMIT 1').bind(userId).first();
  if(!p)fail(401,'Konto nie jest dostępne.');
  return p.created_at;
}
async function unreadMailCount(db,userId,createdAt){
  const q=await db.prepare(`SELECT COUNT(*) n FROM aio_owner_messages m
    LEFT JOIN aio_owner_message_reads r ON r.message_id=m.id AND r.user_id=?
    WHERE m.revoked_at IS NULL AND r.message_id IS NULL
      AND (m.recipient_user_id=? OR (m.audience='all' AND m.created_at>=?))`)
    .bind(userId,userId,createdAt).first();
  return Number(q?.n||0);
}
async function unreadCount(db,userId,createdAt){
  const mailCount=await unreadMailCount(db,userId,createdAt);
  const postCount=await unreadPostCount(db,userId,createdAt).catch(e=>{console.error('[AIO post notify] unread',String(e?.message||e).slice(0,90));return 0;});
  return mailCount+postCount;
}
async function mailRows(db,userId,createdAt,limit,offset=0){
  const q=await db.prepare(`SELECT m.id,m.subject,m.created_at,m.audience,r.read_at,
      COALESCE(p.display_name,'Administracja AIO') sender_name
    FROM aio_owner_messages m
    LEFT JOIN aio_owner_message_reads r ON r.message_id=m.id AND r.user_id=?
    LEFT JOIN community_profiles p ON p.id=m.sender_user_id
    WHERE m.revoked_at IS NULL
      AND (m.recipient_user_id=? OR (m.audience='all' AND m.created_at>=?))
    ORDER BY m.created_at DESC,m.id DESC LIMIT ? OFFSET ?`)
    .bind(userId,userId,createdAt,limit,offset).all();
  return q.results||[];
}
async function inbox(db,userId,createdAt,offset){
  const limit=offset+40;
  const mail=await mailRows(db,userId,createdAt,limit);
  const notices=await postInboxRows(db,userId,createdAt,limit).catch(e=>{console.error('[AIO post notify] inbox',String(e?.message||e).slice(0,90));return [];});
  return [...mail,...notices].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||String(b.id).localeCompare(String(a.id))).slice(offset,offset+40);
}
// This reminder is a normal private mailbox message. It is created lazily while the
// recipient visits AIO during the final 24h. A stable request_id prevents duplicates.
// No unverified payment grants or browser-set VIP flags are used.
async function syncMembershipReminder(env,userId){
  try{
    const db=env.COMMUNITY_DB;
    const status=await getStatus(env,userId);
    const expires=Date.parse(status.expires_at||'');
    const ms=expires-Date.now();
    const kind=status.owner===true||status.email_verified===false||!status.active||!(ms>0&&ms<=86400000)
      ?null:(status.vip===true?'vip':'seven');
    const key=kind?'aio-access-expiry:'+userId+':'+kind+':'+String(expires):'';
    const existing=await db.prepare(`SELECT id,request_id FROM aio_owner_messages
      WHERE recipient_user_id=? AND request_id LIKE 'aio-access-expiry:%' AND revoked_at IS NULL LIMIT 20`)
      .bind(userId).all();
    for(const row of existing.results||[]){
      if(row.request_id!==key){
        await db.prepare('UPDATE aio_owner_messages SET revoked_at=? WHERE id=? AND revoked_at IS NULL')
          .bind(now(),row.id).run();
      }
    }
    if(!key||(existing.results||[]).some(row=>row.request_id===key))return;
    const sender=await getOwnerId(env);
    if(!sender)return;
    const verified=await db.prepare('SELECT id FROM community_profiles WHERE id=? LIMIT 1').bind(sender).first();
    if(!verified)return;
    const label=kind==='vip'?'VIP':'7 dni nielimitowanego pobierania';
    const date=new Intl.DateTimeFormat('pl-PL',{timeZone:'Europe/Warsaw',dateStyle:'long',timeStyle:'short'}).format(new Date(expires));
    const subject=kind==='vip'?'AIO: Twój VIP wkrótce wygaśnie':'AIO: Twój dostęp 7 dni wkrótce wygaśnie';
    const content='Twój dostęp '+label+' wygaśnie '+date+'. Jeśli chcesz nadal korzystać z nielimitowanego pobierania, wesprzyj projekt i zgłoś wpłatę na stronie https://aio-iptv-projekt.pages.dev/support.html. Przedłużenie następuje po weryfikacji wpłaty przez administrację.';
    await db.prepare(`INSERT OR IGNORE INTO aio_owner_messages
      (id,sender_user_id,recipient_user_id,audience,subject,body,created_at,request_id)
      VALUES(?,?,?,'user',?,?,?,?)`)
      .bind(crypto.randomUUID(),sender,userId,subject,content,now(),key).run();
  }catch(error){
    // Temporary access or D1 problems must never break the user's mailbox.
    console.error('AIO access reminder:',String(error?.message||'error').slice(0,130));
  }
}

async function audit(env,actorId,targetId,action,detail){
  try{await moderationLog(env,actorId,{targetUserId:targetId||actorId,targetType:'user',targetId:targetId||actorId,action,metadata:detail});}
  catch(e){console.error('AIO owner mail audit',String(e?.message||'error').slice(0,90));}
}
export async function onRequestGet({request,env}){
  try{
    const url=new URL(request.url),view=url.searchParams.get('view')||'unread';
    const owner=['users','sent'].includes(view);
    const s=owner?await requireAdmin(request,env,true):await requireUser(request,env);
    await schema(env);
    const db=env.COMMUNITY_DB;
    if(view==='users'){
      const q=clean(url.searchParams.get('q'),80);
      if(q.length<2||q.length>80)return respond({ok:true,rows:[]});
      const match='%'+q.replace(/[!%_]/g,c=>'!'+c)+'%';
      const rows=await db.prepare(`SELECT p.id,p.display_name,COALESCE(a.email,'') email
        FROM community_profiles p LEFT JOIN community_auth a ON a.user_id=p.id
        WHERE p.display_name LIKE ? ESCAPE '!' COLLATE NOCASE
          OR p.id LIKE ? ESCAPE '!' OR a.email LIKE ? ESCAPE '!' COLLATE NOCASE
        ORDER BY p.display_name COLLATE NOCASE,p.id LIMIT 35`).bind(match,match,match).all();
      return respond({ok:true,rows:rows.results||[]});
    }
    if(view==='sent'){
      const q=await db.prepare(`SELECT m.id,m.created_at,m.audience,m.subject,m.revoked_at,
        m.recipient_user_id,COALESCE(p.display_name,'Konto niedostępne') recipient_name,
        a.required_at,a.confirmed_at,a.cancelled_at,
        (m.sender_user_id=? AND p.role='user' AND m.audience='user') can_require_ack,
        (SELECT COUNT(*) FROM aio_owner_message_reads r WHERE r.message_id=m.id) read_count
        FROM aio_owner_messages m LEFT JOIN community_profiles p ON p.id=m.recipient_user_id
        LEFT JOIN aio_owner_message_ack_v1 a ON a.message_id=m.id AND a.user_id=m.recipient_user_id
        WHERE m.id IN (SELECT id FROM aio_owner_messages WHERE request_id NOT LIKE 'aio-access-expiry:%'
          ORDER BY created_at DESC LIMIT 40) OR a.message_id IS NOT NULL
        ORDER BY (a.required_at IS NOT NULL AND m.revoked_at IS NULL) DESC,
          COALESCE(a.confirmed_at,a.required_at,m.created_at) DESC LIMIT 160`).bind(s.user.id).all();
      return respond({ok:true,rows:q.results||[]});
    }
    if(!['unread','inbox','account_dashboard'].includes(view))fail(400,'Nieznany widok.');
    await ensurePostNotifySchema(env).catch(e=>console.error('[AIO post notify] schema',String(e?.message||e).slice(0,100)));
    await syncMembershipReminder(env,s.user.id);
    const createdAt=await registeredAt(db,s.user.id);
    if(view==='account_dashboard'){
      // Independent, server-authorized pages; no mixed pagination or other account IDs.
      const pageOffset=key=>Math.min(100000,Math.max(0,Number.parseInt(url.searchParams.get(key)||'0',10)||0));
      const mo=pageOffset('mail_offset'),po=pageOffset('post_offset'),uid=s.user.id;
      const [mail,posts,mail_unread,post_unread]=await Promise.all([
        mailRows(db,uid,createdAt,11,mo),postInboxRows(db,uid,createdAt,11,po),
        unreadMailCount(db,uid,createdAt),unreadPostCount(db,uid,createdAt)
      ]);
      return respond({ok:true,mail_rows:mail.slice(0,10),post_rows:posts.slice(0,10),mail_unread,post_unread,
        mail_has_more:mail.length>10&&mo<100000,post_has_more:posts.length>10&&po<100000});
    }
    const unread=await unreadCount(db,s.user.id,createdAt);
    if(view==='unread')return respond({ok:true,unread});
    const offset=Math.min(400,Math.max(0,Number.parseInt(url.searchParams.get('offset')||'0',10)||0));
    return respond({ok:true,unread,rows:await inbox(db,s.user.id,createdAt,offset),offset});
  }catch(e){return statusError(e);}
}
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return respond({ok:false,error:'Niedozwolone źródło żądania.'},403);
  if(!(request.headers.get('content-type')||'').toLowerCase().includes('application/json'))
    return respond({ok:false,error:'Wymagany JSON.'},415);
  try{
    const body=await request.json().catch(()=>null);
    if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'Niepoprawne dane.');
    const action=String(body.action||'');
    const owner=['send','revoke','require_ack'].includes(action);
    if(!owner&&action!=='open')fail(400,'Nieznana operacja.');
    const s=owner?await requireAdmin(request,env,true):await requireUser(request,env);
    await schema(env);
    const db=env.COMMUNITY_DB;
    if(action==='require_ack'){
      const id=String(body.id||''),target=String(body.user_id||'');
      if(request.headers.get('origin')!==new URL(request.url).origin)fail(403,'Nieprawidłowe źródło.');
      if(!validId(id)||!validId(target)||body.confirm!==true)fail(400,'Wybierz wiadomość i jej odbiorcę.');
      const result=await db.prepare(`INSERT OR IGNORE INTO aio_owner_message_ack_v1(message_id,user_id,required_at)
        SELECT m.id,p.id,? FROM aio_owner_messages m JOIN community_profiles p ON p.id=m.recipient_user_id
        WHERE m.id=? AND m.sender_user_id=? AND p.id=? AND p.role='user' AND p.id<>m.sender_user_id
          AND m.audience='user' AND m.revoked_at IS NULL AND m.request_id NOT LIKE 'aio-access-expiry:%'`)
        .bind(now(),id,s.user.id,target).run();
      if(Number(result.meta?.changes)!==1)fail(409,'Sprawdź odbiorcę i aktualny stan wiadomości. Wymóg można ustawić tylko raz.');
      await audit(env,s.user.id,target,'aio_owner_message_ack_required',{id});
      return respond({ok:true});
    }
    if(action==='open'){
      const id=String(body.id||'');if(!validId(id))fail(400,'Nieprawidłowe ID wiadomości.');
      const created=await registeredAt(db,s.user.id);
      if(id.startsWith('p_')){
        await ensurePostNotifySchema(env);
        const post=await openPostNotice(db,s.user.id,created,id);
        return respond({ok:true,message:post,unread:await unreadCount(db,s.user.id,created)});
      }
      const msg=await db.prepare(`SELECT m.id,m.subject,m.body,m.created_at,m.audience,
          COALESCE(p.display_name,'Administracja AIO') sender_name
        FROM aio_owner_messages m LEFT JOIN community_profiles p ON p.id=m.sender_user_id
        WHERE m.id=? AND m.revoked_at IS NULL
          AND (m.recipient_user_id=? OR (m.audience='all' AND m.created_at>=?)) LIMIT 1`)
        .bind(id,s.user.id,created).first();
      if(!msg)fail(404,'Wiadomość nie istnieje lub nie masz do niej dostępu.');
      await db.prepare(`INSERT OR IGNORE INTO aio_owner_message_reads(message_id,user_id,read_at) VALUES(?,?,?)`)
        .bind(msg.id,s.user.id,now()).run();
      return respond({ok:true,message:msg,unread:await unreadCount(db,s.user.id,created)});
    }
    if(action==='send'){
      const audience=String(body.audience||'');
      if(!['user','all'].includes(audience))fail(400,'Wybierz odbiorcę.');
      if(audience==='all'&&body.confirm_all!==true)fail(400,'Potwierdź wysyłkę do wszystkich kont.');
      const subject=clean(body.subject,120),content=clean(body.content,4000);
      if(subject.length<3||subject.length>120||content.length<3||content.length>4000)
        fail(400,'Temat: 3–120 znaków. Treść: 3–4000 znaków.');
      const requestId=String(body.request_id||'');
      if(!/^[a-f0-9-]{36}$/i.test(requestId))fail(400,'Nieprawidłowy identyfikator wysyłki.');
      // Idempotency: re-submitting the same operation must never send another message.
      const existing=await db.prepare('SELECT id,audience FROM aio_owner_messages WHERE request_id=? AND sender_user_id=?')
        .bind(requestId,s.user.id).first();
      if(existing)return respond({ok:true,id:existing.id,duplicate:true,message:'Wiadomość była już wysłana.'});
      let target=null;
      if(audience==='user'){
        target=String(body.user_id||'');if(!validId(target))fail(400,'Wybierz konto z listy wyszukiwania.');
        const user=await db.prepare('SELECT id FROM community_profiles WHERE id=? LIMIT 1').bind(target).first();
        if(!user)fail(404,'Konto odbiorcy już nie istnieje.');
      }
      const cutoff=new Date(Date.now()-86400000).toISOString();
      const cap=audience==='all'?5:120;
      const nr=await db.prepare("SELECT COUNT(*) n FROM aio_owner_messages WHERE sender_user_id=? AND audience=? AND created_at>=? AND request_id NOT LIKE 'aio-access-expiry:%'")
        .bind(s.user.id,audience,cutoff).first();
      if(Number(nr?.n||0)>=cap)fail(429,'Osiągnięto dzienny limit wysyłek dla tego typu wiadomości.');
      const id=crypto.randomUUID(),created=now();
      const write=await db.prepare(`INSERT OR IGNORE INTO aio_owner_messages
        (id,sender_user_id,recipient_user_id,audience,subject,body,created_at,request_id)
        VALUES(?,?,?,?,?,?,?,?)`).bind(id,s.user.id,target,audience,subject,content,created,requestId).run();
      if(Number(write.meta?.changes||0)!==1){
        const duplicate=await db.prepare('SELECT id FROM aio_owner_messages WHERE request_id=? AND sender_user_id=?')
          .bind(requestId,s.user.id).first();
        if(duplicate)return respond({ok:true,id:duplicate.id,duplicate:true,message:'Wiadomość była już wysłana.'});
        fail(409,'Nie udało się zakończyć wysyłki.');
      }
      const c=audience==='all'
        ?await db.prepare('SELECT COUNT(*) n FROM community_profiles WHERE created_at<=?').bind(created).first()
        :{n:1};
      await audit(env,s.user.id,target,'aio_owner_message_sent',{id,audience,count:Number(c?.n||0)});
      return respond({ok:true,id,recipients:Number(c?.n||0),message:'Wiadomość zapisana i dostępna w skrzynce odbiorców.'},201);
    }
    const id=String(body.id||'');if(!validId(id)||body.confirm!==true)fail(400,'Wymagane ID i potwierdzenie cofnięcia.');
    const stamp=now();
    const [result]=await db.batch([
      db.prepare('UPDATE aio_owner_messages SET revoked_at=? WHERE id=? AND revoked_at IS NULL').bind(stamp,id),
      db.prepare('UPDATE aio_owner_message_ack_v1 SET cancelled_at=? WHERE message_id=? AND cancelled_at IS NULL AND confirmed_at IS NULL').bind(stamp,id)
    ]);
    if(Number(result.meta?.changes||0)!==1)fail(409,'Wiadomość jest już cofnięta lub nie istnieje.');
    await audit(env,s.user.id,null,'aio_owner_message_revoked',{id});
    return respond({ok:true,message:'Wiadomość cofnięta. Nie będzie już widoczna u odbiorców.'});
  }catch(e){return statusError(e);}
}
