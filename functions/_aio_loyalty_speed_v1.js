/* AIO Loyalty Speed V1 — FREE policy only; no entitlement or quota writes. */
export const DEFAULT_LOYALTY=Object.freeze({loyalty_enabled:false,young_kbps:15,senior_kbps:50,loyalty_days:30,loyalty_configured:false});
const DAY=86400000;
export const LOYALTY_SCHEMA=`CREATE TABLE IF NOT EXISTS aio_download_loyalty_config_v1 (
 id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL CHECK(enabled IN(0,1)),
 young_kbps INTEGER NOT NULL CHECK(young_kbps BETWEEN 5 AND 10000),
 senior_kbps INTEGER NOT NULL CHECK(senior_kbps BETWEEN young_kbps AND 10000),
 days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 3650),updated_at TEXT NOT NULL)`;
const speed=v=>Number.isInteger(v)&&v>=5&&v<=10000;
export function validLoyalty(p){return !!p&&typeof p.loyalty_enabled==='boolean'&&speed(p.young_kbps)&&speed(p.senior_kbps)&&p.senior_kbps>=p.young_kbps&&Number.isInteger(p.loyalty_days)&&p.loyalty_days>=1&&p.loyalty_days<=3650;}
export async function readLoyalty(db){
 // Older databases have no policy table until the first explicit owner save.
 let row;try{row=await db.prepare('SELECT enabled,young_kbps,senior_kbps,days FROM aio_download_loyalty_config_v1 WHERE id=1').first();}
 catch(e){if(!/no such table:\s*(?:main\.)?aio_download_loyalty_config_v1\b/i.test(String(e?.message||e)))throw e;return {...DEFAULT_LOYALTY};}
 if(!row)return {...DEFAULT_LOYALTY};
 const p={loyalty_enabled:row.enabled===1,young_kbps:Number(row.young_kbps),senior_kbps:Number(row.senior_kbps),loyalty_days:Number(row.days),loyalty_configured:true};
 if(!validLoyalty(p))throw Error('Nieprawidłowa polityka stażu');return p;
}
export function loyaltyForAge(p,createdAt,now=Date.now()){
 // Missing, malformed and future timestamps never confer the senior rate.
 const raw=typeof createdAt==='string'?createdAt:'';
 const utc=/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(raw)?raw.replace(' ','T')+'Z':raw;
 const t=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(utc)?Date.parse(utc):NaN;
 const known=Number.isFinite(t)&&t<=now;
 const age=known?Math.floor((now-t)/DAY):null;
 const senior=known&&age>=p.loyalty_days;
 return {kbps:senior?p.senior_kbps:p.young_kbps,loyalty_tier:senior?'senior':'young',account_age_days:age,upgrade_at:known&&!senior?new Date(t+p.loyalty_days*DAY).toISOString():null};
}
export async function applyLoyalty(db,global,userId,now=Date.now()){
 const p=await readLoyalty(db);const cfg={...global,...p};
 if(!global.enabled||!p.loyalty_enabled||!userId)return cfg;
 const profile=await db.prepare('SELECT created_at FROM community_profiles WHERE id=? LIMIT 1').bind(userId).first();
 return {...cfg,...loyaltyForAge(p,profile?.created_at,now)};
}
export function loyaltyWrite(db,p,stamp){
 if(!validLoyalty(p))throw Error('Nieprawidłowe ustawienia stażu');
 return db.prepare(`INSERT INTO aio_download_loyalty_config_v1(id,enabled,young_kbps,senior_kbps,days,updated_at) VALUES(1,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET enabled=excluded.enabled,young_kbps=excluded.young_kbps,senior_kbps=excluded.senior_kbps,days=excluded.days,updated_at=excluded.updated_at`).bind(+p.loyalty_enabled,p.young_kbps,p.senior_kbps,p.loyalty_days,stamp);
}
