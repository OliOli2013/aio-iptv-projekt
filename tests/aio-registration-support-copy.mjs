import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {SUPPORT_MIN_PLN} from '../functions/_aio_support_minimum.js';
const source=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('signup explains exactly what the existing server accepts',()=>{
  const front=source('assets/js/community-core.js');
  const server=source('functions/api/community-auth.js');
  const valid=vm.runInNewContext('('+server.match(/function validPassword\(p\) \{[^}]+\}/)[0]+')');
  assert.match(front,/aio-auth-password-rules[^\n]+Minimum 10 znaków\.<\/small>/);
  assert.match(front,/passwordRules.hidden=!register/);
  assert.match(front,/passwordInput.maxLength=200/);
  for(const [password,okay] of [['a'.repeat(9),false],['a'.repeat(10),true],['a'.repeat(200),true],['a'.repeat(201),false]]) assert.equal(valid(password),okay);
});

test('support minimum is visible in the choice, payment button and report',async()=>{
  for(const [purpose,minimum] of Object.entries(SUPPORT_MIN_PLN)){
    const dialogs=[];
    const el=tag=>({tag,children:[],dataset:{},classList:{add(){},remove(){}},addEventListener(){},setAttribute(){},append(...children){this.children.push(...children)},replaceChildren(){this.children=[]},showModal(){},remove(){},close(){}});
    const document={querySelector:q=>q.startsWith('link')?{}:null,createElement:el,body:{append:node=>dialogs.push(node)},addEventListener(){},readyState:'loading'};
    const window={};
    const requests=[];
    const fetch=async (url,options)=>{
      requests.push([url,JSON.parse(options.body)]);
      return {ok:true,json:async()=>({ok:true,id:'fixture',reference:'AIO-TEST',minimum_pln:minimum})};
    };
    vm.runInNewContext(source('assets/js/aio-support-purpose-v1.js'),{document,window,fetch});
    window.AIOSupportStartPaid('buycoffee',purpose);
    await new Promise(resolve=>setImmediate(resolve));
    const contents=dialogs[0].children[0].children;
    const minIndex=contents.findIndex(i=>i.textContent?.includes(minimum+' zł'));
    const linkIndex=contents.findIndex(i=>i.href?.startsWith('https://buycoffee.to/'));
    assert.ok(minIndex>=0&&linkIndex>minIndex);
    assert.ok(contents[linkIndex].children.some(c=>c.textContent?.includes('min. '+minimum+' zł')));
    const all=node=>[node,...(node.children||[]).flatMap(all)];
    const amount=all(dialogs[0]).find(node=>node.tag==='input'&&node.type==='number');
    assert.equal(amount.min,String(minimum));
    assert.deepEqual(requests,[['/api/aio-support-intent',{action:'create',purpose,method:'buycoffee'}]]);
  }
  assert.match(source('support.html'),/Dostęp 7 dni · min\. 15 zł/);
  assert.match(source('support.html'),/VIP 30 dni · min\. 30 zł/);
  assert.match(source('assets/js/aio-support-purpose-v1.js'),/top\.append\(el\('b','min\. '\+MINIMUMS\[value\]/);
});

test('both review routes enforce verified minimums before an entitlement is written',()=>{
  assert.deepEqual(SUPPORT_MIN_PLN,{access7:15,vip30:30});
  const modern=source('functions/api/aio-support-intent.js');
  const legacy=source('functions/api/aio-access-approvals.js');
  assert.ok(modern.indexOf('if(minimum&&declared<minimum)')<modern.indexOf("status='reported',reported_at=?"));
  for(const [src,check] of [[modern,'if(minimum&&verified<minimum)'],[legacy,'verified<SUPPORT_MIN_PLN.access7']]){
    assert.ok(src.includes(check));
    assert.ok(src.indexOf(check)<src.lastIndexOf('INSERT INTO aio_access_account_grants'));
  }
});

test('signup starts with rules folded but keeps the original required checkbox visible',()=>{
  const front=source('assets/js/community-core.js');
  const block=front.match(/<div data-aio-registration-rules hidden[^>]*>\s*<details([^>]*)>([\s\S]*?)<\/details>\s*<label>([^\n]*?)<\/label>/);
  assert.ok(block);
  assert.doesNotMatch(block[1],/\bopen\b/);
  assert.match(block[2],/<summary[^>]*><strong>Warunki utworzenia konta<\/strong><\/summary>/);
  assert.match(block[2],/Jedna osoba/);
  assert.match(block[3],/type="checkbox" name="acceptedRules".*data-rules-version="2026-12-03-v1"/);
  assert.match(front,/rulesCheck.required=register/);
  assert.match(front,/acceptedRules:register&&rulesCheck.checked/);
});
