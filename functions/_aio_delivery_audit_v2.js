/* Independent delivery telemetry, never an authorization decision. No IP, email, URL or token. */
const clean=(s,n=180)=>String(s||'').replace(/[\x00-\x1f<>]/g,'').slice(0,n);
export async function ensureDeliveryAudit(env){
  const db=env.COMMUNITY_DB;
  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS aio_delivery_audit_v2 (
      id TEXT PRIMARY KEY, event TEXT NOT NULL, file TEXT NOT NULL, project TEXT NOT NULL,
      version TEXT NOT NULL, access TEXT NOT NULL, source TEXT NOT NULL, status INTEGER NOT NULL,
      bytes INTEGER, created_at TEXT NOT NULL
    )`),
    db.prepare('CREATE INDEX IF NOT EXISTS idx_aio_delivery_v2_time ON aio_delivery_audit_v2(created_at,event)')
  ]);
}
export function deliverySource(request){
  const ua=request.headers.get('user-agent')||'';
  if(/\b(?:enigma2|opkg|aio[-_ ]?panel[-_ ]?updat)/i.test(ua))return 'tuner_client';
  const ref=request.headers.get('referer');
  if(ref){try{if(new URL(ref).origin===new URL(request.url).origin)return 'site';}catch{}}
  return 'unknown';
}
export function projectVersion(file){
  const m=/^(?:enigma2-plugin-(?:extensions-|skins-)?)?([a-z0-9-]+)_([0-9][a-z0-9.+-]*)_(?:all|arm[^.]*|mips[^.]*)\.(?:ipk|deb)$/i.exec(file);
  return m?{project:m[1],version:m[2]}:{project:'',version:''};
}
export function recordDelivery(context,item){
  const task=(async()=>{
    await ensureDeliveryAudit(context.env);
    const db=context.env.COMMUNITY_DB,file=clean(item.file),pv=projectVersion(file),at=new Date().toISOString();
    await db.prepare(`INSERT INTO aio_delivery_audit_v2(id,event,file,project,version,access,source,status,bytes,created_at)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(),clean(item.event,50),file,pv.project||file,pv.version,clean(item.access,30),clean(item.source,30),Number(item.status)||0,Number.isSafeInteger(item.bytes)?item.bytes:null,at).run();
    if(Math.random()<0.02)await db.prepare('DELETE FROM aio_delivery_audit_v2 WHERE created_at<?').bind(new Date(Date.now()-90*86400000).toISOString()).run();
  })().catch(e=>console.error('[AIO delivery audit]',String(e?.message||e).slice(0,120)));
  try{if(typeof context.waitUntil==='function')context.waitUntil(task);}catch{}
  return task;
}
export function trackDelivery(context,response,{file,access,rangeChunk=false,userId=null}){
  if(context.request.method!=='GET'||![200,206].includes(response.status)||!response.body||
    /prefetch|prerender/i.test([context.request.headers.get('sec-purpose'),context.request.headers.get('purpose')].join(' ')))return response;
  const source=deliverySource(context.request),isPublic=access==='free',status=response.status;
  // The public endpoint never resolves an identity or depends on a cookie.
  const anonymous=isPublic&&!/(?:^|;\s*)aio_community_session=.+/.test(context.request.headers.get('cookie')||'');
  const meta={file,access:anonymous?'free_anon':access,source,status};
  rangeChunk=rangeChunk||status===206;
  recordDelivery(context,{...meta,event:rangeChunk?'download_range_requested':isPublic?'public_download_requested':'protected_download_issued'});
  const reader=response.body.getReader();
  let bytes=0,ended=false;
  const finish=async(complete)=>{
    if(ended)return;
    ended=true;
    const event=!complete?'download_interrupted':rangeChunk?'download_range_completed':isPublic?'public_download_completed':'protected_download_completed';
    const writes=[recordDelivery(context,{...meta,bytes,event})];
    // Never pass identity to the analytics table. A 206 is eligible only
    // when this response alone covers the entire object, including byte 0.
    if(complete&&userId&&(access==='vip'||access==='grant')&&Number(response.headers.get('content-length'))===bytes){
      const range=response.headers.get('content-range');
      const whole=status===200?!rangeChunk&&range===null:range===`bytes 0-${bytes-1}/${bytes}`;
      if(whole){
        const completedMs=Date.now();
        const paid=import('./_aio_security_journal.js')
          .then(m=>m.recordPaidCompletion(context.env,context.request,userId,completedMs))
          .catch(()=>console.warn('[AIO] Nie zapisano potwierdzenia płatnego transferu.'));
        writes.push(paid);
        try{context.waitUntil?.(paid);}catch{}
      }
    }
    // Tuner is a subset of completed packages. Do not duplicate its bytes.
    if(complete&&!rangeChunk&&source==='tuner_client'&&projectVersion(file).version)
      writes.push(recordDelivery(context,{...meta,bytes:0,event:'plugin_update_download'}));
    await Promise.all(writes);
  };
  const stream=new ReadableStream({
    async pull(controller){
      try{
        const {done,value}=await reader.read();
        if(ended)return;
        if(!done){controller.enqueue(value);bytes+=value.byteLength;return;}
        const declared=response.headers.get('content-length');
        await finish(bytes>0&&(declared===null||Number(declared)===bytes));
        controller.close();
      }catch(e){await finish(false);controller.error(e);}
    },
    async cancel(reason){await Promise.all([finish(false),reader.cancel(reason)]);}
  },{highWaterMark:0});
  return new Response(stream,{status:response.status,statusText:response.statusText,headers:response.headers});
}
