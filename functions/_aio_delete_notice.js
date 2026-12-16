// Only server-created deletion requests use this path. No code, email address,
// profile data or approval capability is included in the owner's notification.
import {mailConfigured,sendListNoticeEmail} from './_aio_list_notice.js';
import {wpSmtpReady,sendWpSmtp} from './_aio_wp_smtp.js';
import {GUEST_DELETE_SUBJECT} from './_aio_guest_delete_proof.js';

const recipient=env=>String(env.AIO_NOTIFY_TO||env.COMMUNITY_OWNER_EMAIL||'').trim();
const valid=address=>/^[^\s<>,;@]+@[^\s<>,;@]+\.[^\s<>,;@]+$/.test(address);
export function deletionMailChannel(env){
  if(String(env.AIO_DISABLE_OUTBOUND_EMAIL||'')==='1')return 'paused';
  if(!recipient(env))return 'not_configured';
  if(!valid(recipient(env)))return 'invalid_config';
  if(mailConfigured(env))return 'resend';
  return wpSmtpReady(env)?'smtp':'not_configured';
}

export async function notifyDeleteRequest(env,id){
  const channel=deletionMailChannel(env);
  const body='W Skrzynce AIO czeka wniosek o usunięcie konta. Sprawdź dane w panelu właściciela. Sam wniosek nie usuwa konta.';
  let status=channel;
  try{
    // Choose once. Never send a second message after an uncertain delivery.
    if(channel==='resend'){
      status=await sendListNoticeEmail(env,{id,kind:'contact',subject:GUEST_DELETE_SUBJECT,body});
    }else if(channel==='smtp'){
      const result=await sendWpSmtp(env,{to:recipient(env),subject:'[AIO] '+GUEST_DELETE_SUBJECT,
        text:body+'\n\nhttps://aio-iptv-projekt.pages.dev/owner-hub#panel=inbox'});
      status=result?.accepted===true?'sent':'failed';
    }
  }catch{status='failed';}
  // The request is already in the inbox. A delivery or reporting error must
  // never turn that into a failed submission or a second deletion request.
  try{
    await env.COMMUNITY_DB.prepare('UPDATE aio_list_inbox SET email_status=? WHERE id=? AND subject=?')
      .bind(status,id,GUEST_DELETE_SUBJECT).run();
  }catch{console.error('[AIO] Nie zapisano wyniku powiadomienia o wniosku.');}
  return status;
}
