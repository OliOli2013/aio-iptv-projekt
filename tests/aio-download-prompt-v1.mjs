import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../assets/js/user-premium.js',import.meta.url),'utf8');
const code=src.slice(src.indexOf(' async function accountDownload(item,kind){'),src.indexOf('  // Do not synthesize a click'));
function fixture(info,ok=info.ok){
 const actions=[];
 const ctx=vm.createContext({URL,location:{href:'https://fixture.invalid/downloads'},
   fetch:async()=>({ok,status:ok?200:403,json:async()=>info}),
   openSupportModal:(_item,mode)=>actions.push(mode),guestDownloadDialog:()=>actions.push('login'),
   openDownloadTarget:i=>actions.push(i.href),trackAccessActivity(){},updateAccessIndicator(){},alert:()=>actions.push('error'),
   console:{error(){}}});
 vm.runInContext(code,ctx);
 return ctx.accountDownload({href:'/pliki/test.zip'},'local').then(()=>actions);
}
test('basic account sees support, guest sees login, authorized file opens without a quota prompt',async()=>{
 assert.deepEqual(await fixture({ok:false,paid_required:true,free_remaining:3}),['paid']);
 assert.deepEqual(await fixture({ok:false,login_required:true}),['login']);
 assert.deepEqual(await fixture({ok:true,href:'/pliki/test.zip',kind:'local'}),['/pliki/test.zip']);
 assert.doesNotMatch(src,/confirmLocalFreeDownload|registerFreeDownload|free_remaining|free_resets_at|aio_dl_usage_v21/);
});
