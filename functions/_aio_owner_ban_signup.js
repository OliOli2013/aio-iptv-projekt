/* Registration only: compare with active bans applied by the site owner.
 * Do not change any profile, entitlement, session or network block here. */
import {gmailMailbox,normalizeLogin,safeEmailLocal} from './_aio_network_prefix_v1.js';

const RECENT_IP_DAYS=90;
function handle(value){
  const key=normalizeLogin(value);
  return /^[a-z0-9]{6,55}$/.test(key)&&/[a-z]/.test(key)&&safeEmailLocal(key+'@example.invalid')?key:null;
}

export async function activeOwnerBanSignupConflict(db,{ownerId,ip,email,displayName,now=Date.now()}){
  if(!ownerId)return null;
  const end=new Date(now).toISOString();
  const gmail=gmailMailbox(email);
  if(gmail){
    // Gmail's aliases are evidence only if the existing mailbox was verified.
    const peer=await db.prepare(`SELECT p.id AS peer_user_id
      FROM community_profiles p JOIN community_auth a ON a.user_id=p.id
      JOIN aio_email_verifications v ON v.user_id=p.id AND v.verified_at IS NOT NULL
      WHERE p.role='user' AND p.id<>? AND p.banned_by=? AND datetime(p.banned_until)>datetime(?)
        AND lower(substr(a.email,instr(a.email,'@')+1)) IN ('gmail.com','googlemail.com')
        AND replace(lower(substr(substr(a.email,1,instr(a.email,'@')-1)||'+',
          1,instr(substr(a.email,1,instr(a.email,'@')-1)||'+','+')-1)),'.','')=?
      ORDER BY p.id LIMIT 1`).bind(ownerId,ownerId,end,gmail).first();
    if(peer)return {...peer,event:'verified_mailbox'};
  }
  const local=safeEmailLocal(email);
  const localHandle=local&&handle(local);
  const nameHandle=handle(displayName);
  if(!ip||(!localHandle&&!nameHandle))return null;
  const start=new Date(now-RECENT_IP_DAYS*86400000).toISOString();
  const rows=await db.prepare(`SELECT p.id AS peer_user_id,p.display_name,a.email
    FROM community_user_ips ui JOIN community_profiles p ON p.id=ui.user_id
    JOIN community_auth a ON a.user_id=p.id
    WHERE ui.ip_address=? AND ui.last_seen_at>=? AND ui.last_seen_at<=?
      AND p.role='user' AND p.id<>? AND p.banned_by=? AND datetime(p.banned_until)>datetime(?)
    ORDER BY ui.last_seen_at DESC,p.id`).bind(ip,start,end,ownerId,ownerId,end).all();
  // Exact, recent address from account history plus a distinctive matching handle.
  // Never deny on a shared prefix, a similar name, or a historical address alone.
  for(const row of rows.results||[]){
    const priorLocal=safeEmailLocal(row.email);
    if((localHandle&&priorLocal&&localHandle===handle(priorLocal))||
       (nameHandle&&nameHandle===handle(row.display_name))){
      return {peer_user_id:row.peer_user_id,event:'account_history'};
    }
  }
  return null;
}
