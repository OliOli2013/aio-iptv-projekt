import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {SYSTEMS,systemId,normalizeProfile,scopeFor,stagesFor,guideLink,doneFor,setDone,progressFor,packageCommand,diagnosticQuestion,diagnosticAdvice} from '../assets/js/aio-tuner-journey-core.mjs';
const a={model:'Octagon SF8008',system:'OpenATV',systemVersion:'8.0.1'},b={...a,system:'OpenPLi'},c={...a,systemVersion:'8.1'},d={...a,model:'Vu+ Uno 4K SE'};
test('Eight stages, 23 distinct manually marked tasks, known guide destinations',()=>{
 for(const system of [...Object.keys(SYSTEMS),'unknown','HD Satelit','OpenSPA']){
  const profile={...a,system},stages=stagesFor(profile),tasks=stages.flatMap(x=>x.tasks);
  assert.equal(stages.length,8);assert.equal(tasks.length,23);assert.equal(new Set(tasks.map(x=>x.id)).size,23);
  for(const t of tasks){
   const [file,id]=t.href.split('#');assert.ok(existsSync(new URL('../'+file,import.meta.url)),t.href);
   if(id)assert.ok(readFileSync(new URL('../'+file,import.meta.url),'utf8').includes('id="'+id+'"'),t.href);
  }
  assert.equal(progressFor(profile,[]).next.id,'model');
  assert.equal(progressFor(profile,tasks.map(t=>t.id)).percent,100);
  assert.equal(progressFor(profile,tasks.map(t=>t.id)).next,null);
 }
});
test('Profile changes isolate model, image and version; resetting one plan does not erase another',()=>{
 let store=setDone(null,a,['model','model','not-a-task']);
 assert.deepEqual(doneFor(store,a),['model']);
 for(const p of [b,c,d])assert.deepEqual(doneFor(store,p),[]);
 store=setDone(store,b,['network']);store=setDone(store,a,[]);
 assert.deepEqual(doneFor(store,b),['network']);
 assert.deepEqual(doneFor(store,a),[]);
 assert.equal(scopeFor(a),scopeFor({...a,system:' openatv '}));
 assert.equal(scopeFor(a),scopeFor({...a,python:'Python 3'}));
 assert.deepEqual(doneFor({plans:[{scope:scopeFor(a),done:[null,'bad','model']}]},a),['model']);
});
test('System guidance uses allowlisted routes and never guesses other package managers',()=>{
 assert.equal(systemId(' Egami '),'egami');
 assert.equal(systemId('Pure2'),'pure2');
 assert.equal(systemId('HD Satelit'),'');
 assert.equal(guideLink(a,'pakiety'),'guide-system-openatv.html#pakiety');
 assert.equal(guideLink({system:'../../bad'},'pakiety'),'guide-instalacja-pakietow-enigma2.html');
 assert.equal(guideLink(a,'../../bad'),'guides.html');
 assert.equal(normalizeProfile({model:[]}).model,'');
});
test('Generator blocks unknown systems, mismatched extensions, unconfirmed managers and shell metacharacters',()=>{
 const dream={system:'DreamOS'};
 assert.deepEqual(packageCommand(a,'plugin_1.2+test_all.ipk','ipk'),{ok:true,manager:'ipk',command:'opkg install /tmp/plugin_1.2+test_all.ipk'});
 assert.deepEqual(packageCommand(dream,'plugin_1.2_all.deb','deb'),{ok:true,manager:'deb',command:'dpkg -i /tmp/plugin_1.2_all.deb'});
 for(const file of ['../test.ipk','/tmp/test.ipk','x y.ipk','x;ls.ipk','x$(id).ipk','x`id`.ipk','x|cat.ipk','x&ls.ipk','x\n.ipk','-x.ipk','x..ipk','x.deb','xipk','x.ipk.zip'])assert.equal(packageCommand(a,file,'ipk').ok,false,file);
 assert.equal(packageCommand(a,'x.ipk','').ok,false);
 assert.equal(packageCommand(a,'x.deb','deb').ok,false);
 assert.equal(packageCommand(dream,'x.ipk','ipk').ok,false);
 for(const system of ['OpenSPA','HD Satelit','unknown'])assert.equal(packageCommand({system},'x.ipk','ipk').ok,false);
});
test('Diagnostic branching gives concrete distinct advice, no commands or untrusted URLs',()=>{
 for(const symptom of ['package','channels','epg','network','recording','crash','other']){
  assert.ok(diagnosticQuestion(symptom));
  const yes=diagnosticAdvice(symptom,'yes'),no=diagnosticAdvice(symptom,'no'),unknown=diagnosticAdvice(symptom,'unknown');
  assert.notEqual(yes.text,no.text);assert.ok(unknown.text);
  for(const x of [yes,no,unknown]){
   const [file,id]=x.href.split('#');assert.ok(existsSync(new URL('../'+file,import.meta.url)),x.href);
   if(id)assert.ok(readFileSync(new URL('../'+file,import.meta.url),'utf8').includes('id="'+id+'"'),x.href);
  }
 }
 assert.equal(diagnosticAdvice('constructor','yes'),null);
 assert.equal(diagnosticAdvice('network','bad'),null);
});
test('All entry points are wired; no server or account writes in the journey module',()=>{
 for(const file of ['index.html','start-here.html','my-tuner.html','smart-tuner.html']){
  const s=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  assert.ok(s.includes('/assets/js/aio-tuner-journey.mjs'),file);
  assert.ok(s.includes('data-journey-summary')||s.includes('data-journey-plan'),file);
 }
 const ui=readFileSync(new URL('../assets/js/aio-tuner-journey.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(ui,/\bfetch\s*\(|\/api\/|\.setItem\(PROFILE_KEY/);
});
