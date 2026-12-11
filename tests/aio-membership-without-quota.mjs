import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const modules={
 '_community.js':`export const ensureSchema=async()=>{},getSession=async()=>null,sha256=async()=>null,isOwnerId=async(_e,id)=>id==='owner';`,
 '_aio_list_notice.js':`export const createListNotice=async()=>{};`,
 '_aio_vip.js':`export const getVipStatus=async(e)=>e.vip||{active:false};`,
 '_aio_email_verification.js':`export const emailVerificationStatus=async(e)=>({required:e.unverified===true});`,
 '_aio_multikonta_guard_v2.js':`export const pendingMultikontaReview=async(e)=>e.review||null;`
};
registerHooks({resolve(spec,ctx,next){const name=spec.slice(2);if(ctx.parentURL?.endsWith('/functions/_aio_account_access.js')&&spec.startsWith('./')&&Object.hasOwn(modules,name))return {url:'data:text/javascript,'+encodeURIComponent(modules[name]),shortCircuit:true};return next(spec,ctx);}});
const {getStatus}=await import('../functions/_aio_account_access.js');
const sevenEnd=new Date(Date.now()+86400000).toISOString();
const vipEnd=new Date(Date.now()+10*86400000).toISOString();
function env(over={}){
 const q=[];return {q,...over,COMMUNITY_DB:{batch:async()=>[],prepare(sql){
  q.push(sql);assert.doesNotMatch(sql,/quota|monthly|weekly|file_retries|guest_trials/);
  const x={bind(id){return {...x,id}},async first(){
   if(sql.includes('SELECT role'))return {role:this.id==='owner'?'admin':'user'};
   if(sql.includes('SELECT expires_at,source'))return over.grant||null;
   if(sql.includes('SELECT email'))return null;
   throw Error('Unexpected SQL '+sql);
  }};return x;
 }}};
}
test('real account status: VIP and trusted 7D dates remain intact, no quota metadata or DB reads',async()=>{
 for(const [name,input,id,active,expires_at] of [
  ['basic',{},'basic',false,null],
  ['unverified',{unverified:true},'basic',false,null],
  ['VIP',{vip:{active:true,expires_at:vipEnd}},'paid',true,vipEnd],
  ['7D',{grant:{source:'owner_manual_grant',expires_at:sevenEnd}},'paid',true,sevenEnd],
  ['expired 7D',{grant:{source:'owner_manual_grant',expires_at:'2000-01-01T00:00:00Z'}},'paid',false,null],
  ['invalid grant',{grant:{source:'untrusted',expires_at:sevenEnd}},'paid',false,null],
  ['owner',{},'owner',true,null]
 ]){
  const e=env(input),result=await getStatus(e,id);
  assert.equal(result.active,active,name);assert.equal(result.expires_at,expires_at,name);
  assert.ok(!Object.keys(result).some(k=>k.startsWith('free_')||k.includes('quota')),name);
 }
});
