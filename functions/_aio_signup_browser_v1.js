/* First-party registration control. This is not a fingerprint or a login
 * session. Never read hardware, track across sites, or penalize existing
 * accounts for using a shared browser. Store only an opaque token digest. */
import {cookieValue,randomToken,sha256} from './_community.js';
const NAME='__Host-aio_registered_browser';
const TTL_SECONDS=30*24*60*60;
const validToken=t=>/^[A-Za-z0-9_-]{43}$/.test(t||'');
const hashed=t=>sha256('aio-signup-browser-v1:'+t);
let ready=false;
async function ensure(env){
  if(ready)return;
  await env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_signup_browser_v1 (
      token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,expires_at TEXT NOT NULL,
      FOREIGN KEY(user_id) REFERENCES community_profiles(id) ON DELETE CASCADE
    )`),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_signup_browser_expiry_v1 ON aio_signup_browser_v1(expires_at)')
  ]);
  ready=true;
}
function tokenFrom(req){
  try{const t=cookieValue(req,NAME);return validToken(t)?t:null;}catch{return null;}
}
export const BROWSER_CLAIM_SQL=`SELECT r.user_id FROM aio_signup_browser_v1 r
  JOIN community_profiles p ON p.id=r.user_id WHERE r.token_hash=? AND r.expires_at>? AND p.role='user' LIMIT 1`;
export async function signupBrowserConflict(env,req){
  const token=tokenFrom(req);if(!token)return null;
  await ensure(env);
  return env.COMMUNITY_DB.prepare(BROWSER_CLAIM_SQL).bind(await hashed(token),new Date().toISOString()).first();
}
export async function rememberSignupBrowser(env,req,userId,role='user'){
  if(!userId||role!=='user')return null;
  try{
    await ensure(env);
    const db=env.COMMUNITY_DB,now=new Date().toISOString(),token=tokenFrom(req);
    const end=new Date(Date.now()+TTL_SECONDS*1000).toISOString();
    if(token){
      const key=await hashed(token),found=await db.prepare(BROWSER_CLAIM_SQL).bind(key,now).first();
      // A regular login in a shared browser is allowed, but never changes
      // the original claim or makes it extend under another account.
      if(found?.user_id && found.user_id!==userId)return null;
      if(found?.user_id===userId){
        await db.prepare(`UPDATE aio_signup_browser_v1 SET last_seen_at=?,expires_at=?
          WHERE token_hash=? AND user_id=? AND last_seen_at<=?`)
          .bind(now,end,key,userId,new Date(Date.now()-86400*1000).toISOString()).run();
        return header(token);
      }
    }
    const issued=randomToken(32);
    if(!validToken(issued))return null;
    const saved=await db.prepare(`INSERT INTO aio_signup_browser_v1(token_hash,user_id,created_at,last_seen_at,expires_at)
      SELECT ?,p.id,?,?,? FROM community_profiles p WHERE p.id=? AND p.role='user'`)
      .bind(await hashed(issued),now,now,end,userId).run();
    if(Number(saved.meta?.changes)!==1)return null;
    // Keep hygiene bounded per authenticated request.
    await db.prepare(`DELETE FROM aio_signup_browser_v1 WHERE token_hash IN (
      SELECT token_hash FROM aio_signup_browser_v1 WHERE expires_at<=? ORDER BY expires_at LIMIT 50)`)
      .bind(now).run().catch(()=>{});
    return header(issued);
  }catch{console.warn('[AIO Signup Browser] Could not store browser marker');return null;}
}
function header(token){return NAME+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+TTL_SECONDS;}
