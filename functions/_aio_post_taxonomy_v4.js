/* AIO TOPICS V4 — additive taxonomy, never rewrites legacy community_posts.
   The UI and Pages Functions share the same versioned catalogue.
   The JSON is bundled at deploy time, never read from a request. */
import config from '../data/community_config.json' with {type:'json'};

const {brands,subcategories,listingStatuses}=config.topicHierarchy;
const SUBCATEGORIES=Object.fromEntries(Object.entries(subcategories).map(
  ([category,rows])=>[category,rows.map(row=>row.id)]
));
const MODELS=Object.fromEntries(Object.entries(brands).map(
  ([id,brand])=>[id,brand.models]
));
const STATUSES=listingStatuses.map(row=>row.id);
const fail = message => {throw Object.assign(new Error(message),{status:400});};
export const taxonomyColumns = `,
  COALESCE(t.subcategory,'') AS subcategory,
  COALESCE(t.brand,'') AS device_brand,
  COALESCE(t.model,'') AS device_model,
  COALESCE(t.listing_status,'') AS listing_status`;
let schemaPromise;
export async function ensureTopicsV4(env){
  // D1 CREATE TABLE IF NOT EXISTS is safe across concurrent Workers / Pages requests.
  if(!schemaPromise) schemaPromise=(async()=>{
    await env.COMMUNITY_DB.batch([
      env.COMMUNITY_DB.prepare(`CREATE TABLE IF NOT EXISTS aio_post_taxonomy_v4 (
        post_id TEXT PRIMARY KEY, subcategory TEXT NOT NULL DEFAULT '',
        brand TEXT NOT NULL DEFAULT '', model TEXT NOT NULL DEFAULT '',
        listing_status TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
        FOREIGN KEY(post_id) REFERENCES community_posts(id) ON DELETE CASCADE)`),
      env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_topics_v4_brand_model ON aio_post_taxonomy_v4(brand,model)'),
      env.COMMUNITY_DB.prepare('CREATE INDEX IF NOT EXISTS idx_aio_topics_v4_subcategory ON aio_post_taxonomy_v4(subcategory)')
    ]);
  })().catch(e=>{schemaPromise=null;throw e;});
  await schemaPromise;
}
export function parseTopicV4(category,body={}){
  if(!Object.prototype.hasOwnProperty.call(SUBCATEGORIES,category))fail('Nieprawidłowy dział posta.');
  const subcategory=String(body.subcategory||'').trim();
  if(subcategory&&!SUBCATEGORIES[category].includes(subcategory))fail('Nieprawidłowa podkategoria.');
  let brand=String(body.deviceBrand||'').trim();
  let model=String(body.deviceModel||'').trim();
  if(category!=='backupy'&&category!=='systemy'){brand='';model='';}
  if(brand&&!Object.prototype.hasOwnProperty.call(MODELS,brand))fail('Nieprawidłowa marka tunera.');
  if(model&&(!brand||!MODELS[brand].includes(model)))fail('Nieprawidłowy model tunera.');
  let listing=String(body.listingStatus||'').trim();
  if(category==='gielda'){
    if(!listing)listing='dostepne';
    if(!STATUSES.includes(listing))fail('Nieprawidłowy status ogłoszenia.');
  }else listing='';
  return {subcategory,brand,model,listing};
}
export function topicWriteV4(db,postId,category,body){
  const t=parseTopicV4(category,body);
  return db.prepare(`INSERT INTO aio_post_taxonomy_v4(post_id,subcategory,brand,model,listing_status,updated_at)
    VALUES(?,?,?,?,?,?) ON CONFLICT(post_id) DO UPDATE SET
    subcategory=excluded.subcategory,brand=excluded.brand,model=excluded.model,
    listing_status=excluded.listing_status,updated_at=excluded.updated_at`)
    .bind(postId,t.subcategory,t.brand,t.model,t.listing,new Date().toISOString());
}
export function validTopicFilterV4(category,key,value,brand=''){
  if(!value)return '';
  if(key==='subcategory')return Object.hasOwn(SUBCATEGORIES,category)&&SUBCATEGORIES[category].includes(value)?value:null;
  if(key==='brand')return (category==='backupy'||category==='systemy')&&Object.hasOwn(MODELS,value)?value:null;
  if(key==='model'){
    if(category!=='backupy'&&category!=='systemy')return null;
    if(brand)return Object.hasOwn(MODELS,brand)&&MODELS[brand].includes(value)?value:null;
    return Object.values(MODELS).some(a=>a.includes(value))?value:null;
  }
  if(key==='listingStatus')return category==='gielda'&&STATUSES.includes(value)?value:null;
  return null;
}
