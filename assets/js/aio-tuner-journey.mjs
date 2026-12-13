/* Journey UI — reads the existing local tuner profile; never touches account/API data. */
import {PROFILE_KEY,JOURNEY_KEY,SYSTEMS,systemId,normalizeProfile,profileLabel,scopeFor,stagesFor,doneFor,setDone,normalizeStore,progressFor,packageCommand} from './aio-tuner-journey-core.mjs?v=20261213-v1';
const read=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
const a=(href,text,cls)=>{const n=el('a',cls,text);n.href=href;return n;};
let profile=normalizeProfile(read(PROFILE_KEY)),store=normalizeStore(read(JOURNEY_KEY)),storageFailed=false;
function persist(done){
 store=setDone(store,profile,done);
 try{localStorage.setItem(JOURNEY_KEY,JSON.stringify(store));storageFailed=false;}catch{storageFailed=true;}
}
function current(){return doneFor(store,profile);}
function meter(p){
 const bar=el('progress','aio-journey-meter');bar.max=p.total;bar.value=p.completed;
 bar.setAttribute('aria-label','Wykonane zadania planu');
 return bar;
}
function renderSummary(){
 const p=progressFor(profile,current());
 for(const node of document.querySelectorAll('[data-journey-summary]')){
  const headline=el('div','aio-command-progress-line');headline.append(el('p','aio-journey-profile',profileLabel(profile)),el('strong','aio-command-percent',p.percent+'%'));
  node.replaceChildren(headline,meter(p),el('p','aio-journey-small',p.completed+' / '+p.total+' zadań · '+p.stageCount+' / 8 etapów'));
  if(p.next){node.append(el('strong','aio-journey-next','Następny krok: '+p.next.title),a('start-here.html#plan-tunera','Kontynuuj plan','aio-journey-link'));}
  else{node.append(el('strong','aio-journey-next','Plan ukończony. Wróć do serwisu przy kolejnych zmianach.'),a('start-here.html#plan-tunera','Otwórz plan','aio-journey-link'));}
 }
}
const root=document.querySelector('[data-journey-plan]');
let lastScope='';
function renderPlan(){
 if(!root)return;
 const list=root.querySelector('[data-journey-stages]'),status=root.querySelector('[data-journey-status]');
 const done=new Set(current()),p=progressFor(profile,[...done]),scope=scopeFor(profile);
 const previousOpen=new Set([...list.querySelectorAll('details[open]')].map(d=>d.dataset.stage));
 const same=lastScope===scope&&list.childElementCount>0;lastScope=scope;
 root.querySelector('[data-journey-profile]').textContent=profileLabel(profile);
 const bar=root.querySelector('progress');bar.max=p.total;bar.value=p.completed;
 root.querySelector('[data-journey-open-next]').disabled=!p.nextStage;
 root.querySelector('[data-journey-count]').textContent=p.completed+' / '+p.total+' zadań · '+p.stageCount+' / 8 etapów';
 const next=root.querySelector('[data-journey-next]');
 next.replaceChildren(el('strong','',p.next?'Następny krok: '+p.next.title:'Plan ukończony. Przy kolejnych zmianach wróć do odpowiedniego etapu.'));
 if(p.next)next.append(a(p.next.href,p.next.label,'aio-journey-link'));
 status.textContent=storageFailed?'Przeglądarka zablokowała zapis. Postęp jest dostępny tylko do zamknięcia tej strony.':'Postęp zapisuje się lokalnie dla modelu, systemu i wersji. Nie potwierdza stanu fizycznego tunera.';
 const activeId=document.activeElement?.dataset?.journeyTask;
 list.replaceChildren();
 for(const [i,stage] of stagesFor(profile).entries()){
  const section=el('details','aio-journey-stage');section.dataset.stage=stage.id;
  section.open=same?previousOpen.has(stage.id):p.nextStage?.id===stage.id;
  const count=stage.tasks.filter(t=>done.has(t.id)).length;
  const summary=el('summary','aio-journey-stage-title');
  summary.append(el('span','aio-journey-number',String(i+1).padStart(2,'0')),el('strong','',stage.title),el('span','aio-journey-stage-count',count+' / '+stage.tasks.length));
  section.append(summary,el('p','aio-journey-stage-desc',stage.desc));
  for(const task of stage.tasks){
   const row=el('div','aio-journey-task'),label=el('label','aio-journey-check');
   const input=el('input');input.type='checkbox';input.checked=done.has(task.id);input.dataset.journeyTask=task.id;
   label.append(input,el('span','',task.title));
   row.append(label,a(task.href,task.label,'aio-journey-task-link'));
   input.addEventListener('change',()=>{const set=new Set(current());if(input.checked)set.add(task.id);else set.delete(task.id);persist([...set]);renderPlan();renderSummary();});
   section.append(row);
  }
  list.append(section);
 }
 if(activeId){const input=[...list.querySelectorAll('[data-journey-task]')].find(x=>x.dataset.journeyTask===activeId);input?.focus({preventScroll:true});}
}
function renderCommand(){
 const box=document.querySelector('[data-journey-command]');if(!box)return;
 const manager=SYSTEMS[systemId(profile.system)]?.manager;
 box.querySelector('[data-command-system]').textContent=profileLabel(profile);
 box.querySelector('[data-command-check]').textContent=manager==='ipk'?'command -v opkg\nopkg print-architecture':manager==='deb'?'command -v dpkg\ndpkg --print-architecture':'Nieznany lub nieobsługiwany image — skorzystaj z dokumentacji i nie zgaduj formatu.';
 const confirm=box.querySelector('[data-command-confirm]'),file=box.querySelector('[data-command-file]'),out=box.querySelector('[data-command-output]'),note=box.querySelector('[data-command-status]'),copy=box.querySelector('[data-command-copy]');
 const supported=Boolean(manager);
 confirm.disabled=!supported;file.disabled=!supported;copy.disabled=true;
 if(box.dataset.scope!==scopeFor(profile)){box.dataset.scope=scopeFor(profile);confirm.checked=false;file.value='';}
 const result=packageCommand(profile,file.value,confirm.checked?manager:'');
 out.textContent=result.ok?result.command:'';
 note.textContent=result.ok?'Polecenie gotowe do skopiowania. Sprawdź zgodność pakietu, jego źródło i kopię zapasową.':result.reason;
 copy.disabled=!result.ok;
}
function refresh(){
 profile=normalizeProfile(read(PROFILE_KEY));
 if(!storageFailed)store=normalizeStore(read(JOURNEY_KEY));
 renderPlan();renderSummary();renderCommand();
}
if(root){
 root.querySelector('[data-journey-reset]').addEventListener('click',()=>{
  if(!window.confirm('Wyczyścić postęp tylko bieżącej konfiguracji tunera?'))return;
  persist([]);renderPlan();renderSummary();
 });
 root.querySelector('[data-journey-open-next]').addEventListener('click',()=>{
  const p=progressFor(profile,current());if(!p.nextStage)return;
  const stage=[...root.querySelectorAll('[data-stage]')].find(x=>x.dataset.stage===p.nextStage.id);
  if(stage){stage.open=true;stage.querySelector('summary').focus();stage.scrollIntoView({block:'start'});}
 });
}
const cmd=document.querySelector('[data-journey-command]');
if(cmd){
 for(const control of cmd.querySelectorAll('input'))control.addEventListener('input',renderCommand);
 cmd.querySelector('[data-command-copy]').addEventListener('click',async()=>{
  const manager=SYSTEMS[systemId(profile.system)]?.manager;
  const result=packageCommand(profile,cmd.querySelector('[data-command-file]').value,cmd.querySelector('[data-command-confirm]').checked?manager:'');
  if(!result.ok)return;
  try{await navigator.clipboard.writeText(result.command);cmd.querySelector('[data-command-status]').textContent='Polecenie skopiowane. Nie zostało wykonane na tunerze.';}catch{cmd.querySelector('[data-command-status]').textContent='Kopiowanie zablokowane. Zaznacz i skopiuj polecenie ręcznie.';}
 });
}
refresh();
document.addEventListener('aio:profile-updated',refresh);
addEventListener('pageshow',refresh);
addEventListener('storage',e=>{if(e.key===null||e.key===PROFILE_KEY||e.key===JOURNEY_KEY)refresh();});
