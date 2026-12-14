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
      VALUES(?,?,?,?,?,?,?,?,?,?)`).bind(crypto.randomUUID(),clean(item.event,50),file,pv.project,pv.version,clean(item.access,30),clean(item.source,30),Number(item.status)||0,Number.isSafeInteger(item.bytes)?item.bytes:null,at).run();
    if(Math.random()<0.02)await db.prepare('DELETE FROM aio_delivery_audit_v2 WHERE created_at<?').bind(new Date(Date.now()-90*86400000).toISOString()).run();
  })().catch(e=>console.error('[AIO delivery audit]',String(e?.message||e).slice(0,120)));
  try{if(typeof context.waitUntil==='function')context.waitUntil(task);}catch{}
  return task;
}
export function trackDelivery(context,response,{file,access,rangeChunk=false}){
  if(context.request.method!=='GET'||![200,206].includes(response.status)||!response.body)return response;
  const source=deliverySource(context.request),isPublic=access==='free',status=response.status;
  const meta={file,access,source,status};
  recordDelivery(context,{...meta,event:rangeChunk?'download_range_requested':isPublic?'public_download_requested':'protected_download_issued'});
  if(isPublic&&source==='tuner_client')recordDelivery(context,{...meta,event:'plugin_update_download'});
  const reader=response.body.getReader();let bytes=0,ended=false;
  const finish=(complete)=>{
    if(ended)return Promise.resolve();ended=true;
    return recordDelivery(context,{...meta,bytes,event:complete?(status===206?'download_range_completed':isPublic?'public_download_completed':'protected_download_completed'):'download_interrupted'});
  };
  const stream=new ReadableStream({
    async pull(controller){try{const {done,value}=await reader.read();if(done){
      const declared=response.headers.get('content-length');
      await finish(declared===null||Number(declared)===bytes);controller.close();
    }else{bytes+=value.byteLength;controller.enqueue(value);}}catch(e){await finish(false);controller.error(e);}},
    async cancel(reason){try{await reader.cancel(reason);}finally{await finish(false);}}
  });
  return new Response(stream,{status:response.status,statusText:response.statusText,headers:response.headers});
}
