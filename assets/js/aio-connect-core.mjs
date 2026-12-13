/* AIO Connect V1 — data contracts shared by browser and server. No credentials. */
import {normalizeStore} from './aio-tuner-journey-core.mjs';
export const LOCAL='aio:connect:v1',PROFILE='aio_tuner_profile_v1',JOURNEY='aio:tuner-journey:v1',WATCH='aio.my-updates.v1:';
export const PROJECTS=Object.freeze(['aio-napisy-pl','e2-security','aio-panel','aiohd-next','iptv-dream','pp-channel-sync','e2-doctor','aio-remote','cambridge-android','cambridge-windows','myupdater','picon-updater','neoradio','opencamview','recordings','simple-iptv-epg','dreamosatx','channel-lists','aio-channel-editor','aio-hub-radio']);
export const FAVORITES=Object.freeze(['downloads.html','guides.html','projects-aio.html','channel-lists.html','community.html','compatibility.html','start-here.html','my-tuner.html','news.html']);
export const RESULTS=Object.freeze(['works','partial','fails']);
export const UUID=/^[a-z0-9-]{8,64}$/i;
export const text=(x,max=100)=>typeof x==='string'?x.trim().replace(/[\x00-\x1f\x7f]/g,'').slice(0,max):'';
const technical=(x,max=100)=>{const s=text(x,max);return /^[\p{L}\p{N} ._+()/:°,\-]*$/u.test(s)?s:'';};
const version=x=>technical(x,64);
export function profile(raw){const p=raw&&typeof raw==='object'?raw:{};return Object.fromEntries(['model','system','systemVersion','python','satellites','connection'].map(k=>[k,technical(p[k],k==='satellites'?120:100)]));}
export function watch(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return {};
 const out={};for(const id of PROJECTS){const r=raw[id];if(r&&version(r.seen)&&text(r.name,100))out[id]={name:text(r.name,100),seen:version(r.seen),installed:version(r.installed)};}return out;
}
export function snapshot(raw){
 const s=raw&&typeof raw==='object'?raw:{},tuners=[],seen=new Set();
 for(const x of (Array.isArray(s.tuners)?s.tuners:[]).slice(0,8)){
  if(!x||!UUID.test(x.id||'')||seen.has(x.id))continue;seen.add(x.id);
  const p=profile(x.profile);const plan=normalizeStore(x.journey);
  // Only keep scope keys that describe a technical profile, not arbitrary opaque strings.
  const plans=plan.plans.filter(item=>{try{const fields=JSON.parse(item.scope);return Array.isArray(fields)&&fields.length===3&&fields.every(v=>typeof v==='string'&&v===technical(v,100));}catch{return false;}});
  tuners.push({id:x.id,label:technical(x.label,60)||p.model||'Odbiornik',profile:p,journey:{plans},watch:watch(x.watch)});
 }
 const active=tuners.some(t=>t.id===s.active)?s.active:tuners[0]?.id||'';
 const favorites=Array.isArray(s.favorites)?[...new Set(s.favorites.filter(x=>FAVORITES.includes(x)))]:[];
 return {tuners,active,favorites};
}
export function report(raw){
 const project=text(raw?.project,110),model=technical(raw?.model),system=technical(raw?.system),image=version(raw?.image),release=version(raw?.release),result=text(raw?.result,16);
 return PROJECTS.includes(project)&&model&&system&&image&&release&&RESULTS.includes(result)?{project,model,system,image,release,result}:null;
}
export function pollInput(raw){
 const question=text(raw?.question,180),options=Array.isArray(raw?.options)?raw.options.map(x=>text(x,70)).filter(Boolean):[];
 if(!question||options.length<2||options.length>8||new Set(options.map(x=>x.toLowerCase())).size!==options.length)return null;
 return {question,options};
}
