/* AIO Distributed Anonymous Wave Monitor V3 — also signals the guest response policy. */
import {sha256} from './_community.js';
import {logSecurity} from './_aio_security_journal.js';
const POLICY=Object.freeze({bucketMs:5000,alertCooldownMs:15*60*1000});
// Both windows are upper bounds, aligned to five-second buckets.
export function selectWave(t){
  const fast={requests:Number(t?.fast_requests||0),networks:Number(t?.fast_networks||0),seconds:15};
  const slow={requests:Number(t?.slow_requests||0),networks:Number(t?.slow_networks||0),seconds:120};
  if(fast.requests>=20&&fast.networks>=3)return fast;
  if(slow.requests>=12&&slow.networks>=8)return slow;
  return null;
}
export const WAVE_SQL=`SELECT
    COALESCE(SUM(CASE WHEN bucket_start>=? THEN hits ELSE 0 END),0) fast_requests,
    COUNT(DISTINCT CASE WHEN bucket_start>=? THEN fingerprint END) fast_networks,
    COALESCE(SUM(hits),0) slow_requests,COUNT(DISTINCT fingerprint) slow_networks
    FROM aio_distributed_file_buckets_v1 WHERE bucket_start>=? AND bucket_start<=?`;
export async function ensureDistributedMonitor(env){
  if(!env.COMMUNITY_DB)throw new Error('Brak bindingu COMMUNITY_DB.');
  // No request-bound D1 promise shared across Cloudflare requests.
  await env.COMMUNITY_DB.batch([
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_distributed_file_buckets_v1 (
      bucket_start INTEGER NOT NULL,fingerprint TEXT NOT NULL,hits INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(bucket_start,fingerprint))`),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_distributed_file_bucket_time ON aio_distributed_file_buckets_v1(bucket_start)'),
    env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_distributed_file_incidents_v1 (
      id TEXT PRIMARY KEY,created_ms INTEGER NOT NULL,created_at TEXT NOT NULL,
      requests INTEGER NOT NULL,networks INTEGER NOT NULL,window_seconds INTEGER NOT NULL,
      reviewed_at TEXT,reviewed_by TEXT)`),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_distributed_file_incidents_time ON aio_distributed_file_incidents_v1(created_ms DESC)'),
    env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_distributed_file_unread ON aio_distributed_file_incidents_v1(reviewed_at,created_at DESC)')
  ]);
}
export async function recordDistributedAnonymousDenied(env,request){
  const ip=request.headers.get('CF-Connecting-IP');
  if(!ip||!['GET','HEAD'].includes(request.method))return;
  const db=env.COMMUNITY_DB,ms=Date.now(),start=Math.floor(ms/POLICY.bucketMs)*POLICY.bucketMs;
  const fingerprint=await sha256('aio-distributed-anon-v1:'+ip);
  // During the 15 minute alert cooldown, avoid a new aggregation on each
  // request. Only the final two minutes can contribute to the next window.
  // Every denial still reaches the security journal at the call site.
  const cutoff=ms-POLICY.alertCooldownMs;
  const tally=()=>db.batch([
    db.prepare(`SELECT created_ms FROM aio_distributed_file_incidents_v1
      WHERE created_ms>? ORDER BY created_ms DESC LIMIT 1`).bind(cutoff),
    db.prepare(`INSERT INTO aio_distributed_file_buckets_v1(bucket_start,fingerprint,hits)
      SELECT ?,?,1 WHERE NOT EXISTS (
        SELECT 1 FROM aio_distributed_file_incidents_v1 WHERE created_ms>?)
      ON CONFLICT(bucket_start,fingerprint) DO UPDATE SET hits=hits+1`)
      .bind(start,fingerprint,cutoff+120000)
  ]);
  let prior;
  try{[prior]=await tally();}catch(e){
    if(!/no such table/i.test(String(e?.message||e)))throw e;
    await ensureDistributedMonitor(env);
    [prior]=await tally();
  }
  const last=prior.results[0]?.created_ms;
  if(last!=null)return {retryAfter:Math.max(1,Math.ceil((last-cutoff)/1000))};
  const totals=await db.prepare(WAVE_SQL).bind(start-10000,start-10000,start-115000,start).first();
  const wave=selectWave(totals);
  if(wave){
    const r=await db.prepare(`INSERT INTO aio_distributed_file_incidents_v1
      (id,created_ms,created_at,requests,networks,window_seconds)
      SELECT ?,?,?,?,?,? WHERE NOT EXISTS (
        SELECT 1 FROM aio_distributed_file_incidents_v1 WHERE created_ms>?)`)
      .bind(crypto.randomUUID(),ms,new Date(ms).toISOString(),wave.requests,wave.networks,wave.seconds,ms-POLICY.alertCooldownMs).run();
    if(Number(r.meta?.changes||0)===1)await logSecurity(env,request,'distributed_anon_wave',null,
      'Zbiorczy sygnał: '+wave.requests+' odmów / maks. '+wave.seconds+' s, '+wave.networks+' skrótów sieci. Bez blokad globalnych.');
  }
  if(wave)return {retryAfter:POLICY.alertCooldownMs/1000};
  if(Math.random()<0.002)await db.prepare('DELETE FROM aio_distributed_file_buckets_v1 WHERE bucket_start<?').bind(ms-2*86400000).run().catch(()=>{});
}
