// This document is served only after the existing account and network checks.
const privateHeaders={'Cache-Control':'private, no-store','Vary':'Cookie','Referrer-Policy':'same-origin',
  'X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY'};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export async function acknowledgementGate(request,db,session,documentRequest){
  if(!documentRequest){
    return new Response(request.method==='HEAD'?null:JSON.stringify({ok:false,code:'AIO_ACK_REQUIRED',
      error:'Przed dalszym korzystaniem z konta potwierdź zapoznanie się z wiadomością w zakładce Moje konto.'}),
      {status:428,headers:{...privateHeaders,'Content-Type':'application/json; charset=utf-8'}});
  }
  const msg=await db.prepare(`SELECT m.id,m.subject,m.body FROM aio_owner_messages m
    JOIN aio_owner_message_ack_v1 a ON a.message_id=m.id AND a.user_id=m.recipient_user_id
    WHERE m.id=? AND m.recipient_user_id=? AND m.audience='user' AND m.revoked_at IS NULL
      AND a.confirmed_at IS NULL AND a.cancelled_at IS NULL`).bind(session.pendingMessageId,session.user.id).first();
  // Another tab may just have confirmed, or the owner may have withdrawn the message.
  if(!msg)return new Response(null,{status:303,headers:{...privateHeaders,Location:'/konto'}});
  const headers={...privateHeaders,'Content-Type':'text/html; charset=utf-8',
    'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
  return new Response(request.method==='HEAD'?null:`<!doctype html>
<html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ważna wiadomość • AIO TunerHub</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:16px;min-height:100vh;background:#13111e;color:#f8f6fb;font:16px/1.55 system-ui,sans-serif}
dialog{color:inherit;width:min(620px,calc(100% - 28px));max-width:none;max-height:calc(100dvh - 32px);overflow:auto;
  border:1px solid #73564d;border-top:4px solid #ffb078;border-radius:18px;padding:clamp(18px,4vw,32px);background:#242031;box-shadow:0 12px 64px #0007}
dialog[open]:not(:modal){position:relative;margin:3vh auto}dialog::backdrop{background:radial-gradient(ellipse at 30% 5%,#26273e,#100e19)}
header{font-weight:750;letter-spacing:.09em;font-size:.78rem;color:#ffc49c}
h1{font-size:clamp(1.35rem,4vw,1.8rem);line-height:1.2;margin:.5em 0;overflow-wrap:anywhere}
article{white-space:pre-wrap;overflow-wrap:anywhere;margin:1.25em 0;color:#e8e4f2}
label{display:flex;align-items:flex-start;gap:.65em;border:1px solid #605874;border-radius:10px;padding:13px;cursor:pointer}
input{accent-color:#ffc095;width:21px;height:21px;flex:none;margin:2px 0}
footer{display:flex;gap:12px;flex-wrap:wrap;margin-top:18px}button{font:inherit;font-weight:700;cursor:pointer;border:1px solid #827894;border-radius:9px;padding:10px 15px;background:transparent;color:inherit}
button[value=confirm]{background:#ffbc8f;color:#281d27;border-color:transparent;flex:auto}
:focus-visible{outline:3px solid #6be7dc;outline-offset:3px}a{color:#8ce5dc;font-size:.9rem;display:inline-block;margin-top:15px}
@media(max-width:450px){button{width:100%}}
</style><script defer src="/assets/js/aio-message-ack-v1.js?v=1"></script></head>
<body><dialog open aria-labelledby="message-title" aria-describedby="message-text">
<header>AIO TUNERHUB · WIADOMOŚĆ OD ADMINISTRACJI</header>
<h1 id="message-title" tabindex="-1">${esc(msg.subject)}</h1>
<article id="message-text">${esc(msg.body)}</article>
<form method="post" action="/api/aio-message-ack" autocomplete="off">
<input type="hidden" name="message_id" value="${esc(msg.id)}">
<label><input required type="checkbox" name="read" value="yes"><span>Potwierdzam, że zapoznałem się z treścią ostrzeżenia.</span></label>
<footer><button name="action" value="confirm">Potwierdzam i przechodzę do konta</button>
<button name="action" value="logout" formnovalidate>Wyloguj się</button></footer>
</form><a href="/contact">Kontakt z administracją</a>
</dialog></body></html>`,{headers});
}
