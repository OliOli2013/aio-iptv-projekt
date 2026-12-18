// Record a digest for each concrete occurrence. Never use a whole category's
// last timestamp as the read state, nor the time the audit was regenerated.
export async function digest(value){
  const bytes=new TextEncoder().encode(JSON.stringify(value));
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
}
const initialized=new WeakSet();
async function ensureReceipts(db){
  if(initialized.has(db))return;
  await db.prepare(`CREATE TABLE IF NOT EXISTS aio_owner_notice_reads_v1(
    owner_id TEXT NOT NULL,marker TEXT NOT NULL,read_at TEXT NOT NULL,
    PRIMARY KEY(owner_id,marker)) WITHOUT ROWID`).run();
  initialized.add(db);
}
export async function labelReceipts(db,owner,entries){
  await ensureReceipts(db);
  for(let i=0;i<entries.length;i+=400){
    const chunk=entries.slice(i,i+400);
    await Promise.all(chunk.map(async entry=>{
      const {group,row}=entry;
      entry.key=await digest([owner,group.id,row.ref,row.version??row.latest??'']);
    }));
    const saved=await db.prepare(`SELECT marker FROM aio_owner_notice_reads_v1
      WHERE owner_id=? AND marker IN (SELECT value FROM json_each(?))`)
      .bind(owner,JSON.stringify(chunk.map(e=>e.key))).all();
    const seen=new Set(saved.results.map(r=>r.marker));
    for(const entry of chunk)entry.seen=seen.has(entry.key);
  }
  return entries;
}

// Never expose internal account ids and signal versions in the owner UI.
export async function sessionNoticeDetails(db,owner,rows){
  const entries=await labelReceipts(db,owner,rows.map(row=>({group:{id:'session-alerts'},row})));
  return entries.map(({row:{ref,version,...details},key,seen})=>({...details,read_key:key,reviewed:seen}));
}
