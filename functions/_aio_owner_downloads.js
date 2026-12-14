/* AIO Owner Center V1: minimal server-side file-delivery journal.
 * No IP addresses, no emails, no cookies or external-link URLs are saved here.
 * A successful GET response is not proof the browser finished saving the file.
 */
import {linksInPost} from './_aio_post_links_v5.js';
import {recordDelivery,trackDelivery,deliverySource} from './_aio_delivery_audit_v2.js';
const MAX_HISTORY_DAYS = 90;
let schemaPromise;

export async function ensureOwnerDownloadSchema(env) {
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await env.COMMUNITY_DB.batch([
        env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_owner_downloads (
          id TEXT PRIMARY KEY,
          user_id TEXT,
          audience TEXT NOT NULL CHECK(audience IN ('guest','account_free','account_7d')),
          file_name TEXT NOT NULL,
          file_path TEXT NOT NULL,
          status_code INTEGER NOT NULL,
          declared_bytes INTEGER,
          created_at TEXT NOT NULL
        )`),
        env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_owner_downloads_time ON aio_owner_downloads(created_at DESC)'),
        env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_owner_downloads_user ON aio_owner_downloads(user_id,created_at DESC)')
      ]);
      // Additive migration: preserve prior audit events and their legacy audiences.
      const columns=await env.COMMUNITY_DB.prepare('PRAGMA table_info(aio_owner_downloads)').all();
      if(!(columns.results||[]).some(x=>x.name==='access_reason')){
        try{await env.COMMUNITY_DB.prepare("ALTER TABLE aio_owner_downloads ADD COLUMN access_reason TEXT NOT NULL DEFAULT ''").run();}
        catch(error){if(!/duplicate column name/i.test(String(error?.message||error)))throw error;}
      }
      if(!(columns.results||[]).some(x=>x.name==='source_post_id')){
        try{await env.COMMUNITY_DB.prepare("ALTER TABLE aio_owner_downloads ADD COLUMN source_post_id TEXT NOT NULL DEFAULT ''").run();}
        catch(error){if(!/duplicate column name/i.test(String(error?.message||error)))throw error;}
      }
    })().catch((err) => { schemaPromise = null; throw err; });
  }
  await schemaPromise;
}

function filePathFromRequest(request) {
  const pathname = new URL(request.url).pathname;
  let decoded = pathname;
  try { decoded = decodeURIComponent(pathname); } catch (_) { /* keep original */ }
  return decoded.replace(/[\x00-\x1F\x7F]/g,'').slice(0,500);
}

export async function recordIssuedFile(env, request, userId, audience, response, accessReason='') {
  // Only a served local file, not a click, redirection, 404 or HEAD request.
  if (request.method !== 'GET' || ![200,206].includes(response?.status)) return;
  if (!['guest','account_free','account_7d'].includes(audience)) return;
  const path = filePathFromRequest(request);
  if (!/^\/pliki\//i.test(path)) return;
  const fileName = (path.split('/').pop() || 'plik').slice(0,220);
  const rawLength = Number(response.headers?.get('Content-Length'));
  const bytes = Number.isSafeInteger(rawLength) && rawLength > 0 ? rawLength : null;
  await ensureOwnerDownloadSchema(env);
  let sourcePostId='';
  const requestedUrl=new URL(request.url);
  const suppliedId=requestedUrl.searchParams.get('aio_post')||'';
  const suppliedComment=requestedUrl.searchParams.get('aio_comment')||'';
  const mapHash=requestedUrl.searchParams.get('aio_map')||'';
  const mappedMatch=async content=>{
    if(!/^[a-f0-9]{64}$/.test(mapHash))return false;
    try{
      const entry=await env.COMMUNITY_DB.prepare('SELECT r2_path FROM aio_external_speed_maps_v1 WHERE source_hash=?').bind(mapHash).first();
      if(entry?.r2_path!==path)return false;
      for(const href of linksInPost(content)){
        const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(href))),x=>x.toString(16).padStart(2,'0')).join('');
        if(digest===mapHash)return true;
      }
      return false;
    }catch{return false;}
  };
  if(suppliedId.length>=8 && suppliedId.length<=100){
    const row=await env.COMMUNITY_DB.prepare("SELECT content FROM community_posts WHERE id=? AND status='published' LIMIT 1").bind(suppliedId).first();
    if(row){
      const cleanUrl=new URL(request.url);
      cleanUrl.searchParams.delete('aio_post');
      cleanUrl.searchParams.delete('aio_comment');
      cleanUrl.searchParams.delete('aio_map');
      if(linksInPost(row.content).includes(cleanUrl.href)||await mappedMatch(row.content))sourcePostId=suppliedId;
      else if(suppliedComment.length>=8 && suppliedComment.length<=100){
        // Published comment, same post, exact file URL: no forged attribution.
        const comment=await env.COMMUNITY_DB.prepare("SELECT content FROM community_comments WHERE id=? AND post_id=? AND status='published' LIMIT 1")
          .bind(suppliedComment,suppliedId).first();
        if(comment && (linksInPost(comment.content).includes(cleanUrl.href)||await mappedMatch(comment.content)))sourcePostId=suppliedId;
      }
    }
  }
  const now = new Date();
  await env.COMMUNITY_DB.prepare(`INSERT INTO aio_owner_downloads
    (id,user_id,audience,file_name,file_path,status_code,declared_bytes,created_at,access_reason,source_post_id)
    VALUES(?,?,?,?,?,?,?,?,?,?)`)
    .bind(crypto.randomUUID(),userId || null,audience,fileName,path,response.status,bytes,now.toISOString(),String(accessReason||'').slice(0,25),sourcePostId).run();
  // Bounded retention even when the admin does not visit the dashboard.
  await env.COMMUNITY_DB.prepare('DELETE FROM aio_owner_downloads WHERE created_at < ?')
    .bind(new Date(now.getTime() - MAX_HISTORY_DAYS*86400000).toISOString()).run();
}

export function queueIssuedFileAudit(context, userId, audience, response, accessReason='', rangeChunk=false) {
  if (context.request?.method !== 'GET' || ![200,206].includes(response?.status)) return;
  try {
    const task = (rangeChunk?Promise.resolve():recordIssuedFile(context.env, context.request, userId, audience, response, accessReason))
      .catch(err => console.error('AIO Owner Center: audit unavailable', String(err?.message || err)));
    // Cloudflare waits for this non-critical write without delaying the download.
    if (typeof context.waitUntil === 'function') context.waitUntil(task);
    else void task;
  } catch (_) { /* logging must never prevent serving files */ }
  return trackDelivery(context,response,{file:filePathFromRequest(context.request).split('/').pop(),access:audience==='guest'?'free':accessReason||'protected',rangeChunk});
}

// Called by the exact author-package routes after selecting their fixed destination.
export function queuePublicPackageHandoff(context,response,filename) {
  const request=context.request;
  if(request.method!=='GET'||response.status!==302||!response.headers.get('Location'))return;
  if(/prefetch|prerender/i.test((request.headers.get('Sec-Purpose')||'')+' '+(request.headers.get('Purpose')||'')))return;
  if(!/^[a-z0-9][a-z0-9._+-]{0,218}\.(?:ipk|deb)$/i.test(filename))return;
  const task=(async()=>{
    const env=context.env;
    await ensureOwnerDownloadSchema(env);
    const now=new Date();
    await env.COMMUNITY_DB.prepare(`INSERT INTO aio_owner_downloads
      (id,user_id,audience,file_name,file_path,status_code,declared_bytes,created_at,access_reason,source_post_id)
      VALUES (?,NULL,'guest',?,?,302,NULL,?,'public_author_handoff','')`)
      .bind(crypto.randomUUID(),filename,filePathFromRequest(request),now.toISOString()).run();
    await env.COMMUNITY_DB.prepare('DELETE FROM aio_owner_downloads WHERE created_at < ?')
      .bind(new Date(now.getTime()-MAX_HISTORY_DAYS*86400000).toISOString()).run();
  })().catch(err=>console.error('AIO Owner Center: public package audit unavailable',String(err?.message||err)));
  if(typeof context.waitUntil==='function')context.waitUntil(task);
  const source=deliverySource(request);
  recordDelivery(context,{event:'public_download_requested',file:filename,access:'free',source,status:302});
  if(source==='tuner_client')recordDelivery(context,{event:'plugin_update_download',file:filename,access:'free',source,status:302});
}

/* AIO_PUBLIC_PANEL_V1 — the public IPK counts GitHub handoffs, not completed downloads.
 * Reuses the owner's existing download journal and a non-expiring total counter.
 * Never logs an IP, email, user account, cookie, or individual external URL.
 */
let panelSchemaPromise;
async function ensurePublicPanelSchema(env){
  await ensureOwnerDownloadSchema(env);
  if(!panelSchemaPromise)panelSchemaPromise=env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_public_panel_stats_v1 (
    metric TEXT PRIMARY KEY, handoffs INTEGER NOT NULL DEFAULT 0,
    last_handoff_at TEXT NOT NULL)`).run().catch(e=>{panelSchemaPromise=null;throw e;});
  await panelSchemaPromise;
}
export async function readPublicPanelCount(env){
  await ensurePublicPanelSchema(env);
  const row=await env.COMMUNITY_DB.prepare("SELECT handoffs FROM aio_public_panel_stats_v1 WHERE metric='all' LIMIT 1").first();
  return Math.max(0,Number(row?.handoffs||0));
}
export async function recordPublicPanelHandoff(env,filename,context){
  if(!/^enigma2-plugin-extensions-panelaio_[0-9][0-9A-Za-z.+-]*_all\.(?:ipk|deb)$/.test(String(filename||'')))
    throw new Error('Niedozwolona nazwa wydania AIO Panel.');
  if(context){const source=deliverySource(context.request);recordDelivery(context,{event:'public_download_requested',file:filename,access:'free',source,status:302});if(source==='tuner_client')recordDelivery(context,{event:'plugin_update_download',file:filename,access:'free',source,status:302});}
  await ensurePublicPanelSchema(env);
  const db=env.COMMUNITY_DB,now=new Date();
  await db.batch([
    db.prepare(`INSERT INTO aio_owner_downloads
      (id,user_id,audience,file_name,file_path,status_code,declared_bytes,created_at,access_reason,source_post_id)
      VALUES (?,NULL,'guest',?,?,302,NULL,?,'aio_panel_public','')`)
      .bind(crypto.randomUUID(),filename,filename.endsWith('.deb')?'/api/aio-panel-deb':'/api/aio-panel-ipk',now.toISOString()),
    db.prepare(`INSERT INTO aio_public_panel_stats_v1(metric,handoffs,last_handoff_at)
      VALUES('all',1,?) ON CONFLICT(metric) DO UPDATE SET
      handoffs=aio_public_panel_stats_v1.handoffs+1,last_handoff_at=excluded.last_handoff_at`)
      .bind(now.toISOString())
  ]);
  await db.prepare('DELETE FROM aio_owner_downloads WHERE created_at < ?')
    .bind(new Date(now.getTime()-90*86400000).toISOString()).run();
}
