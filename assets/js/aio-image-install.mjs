import {getHierarchy,receivers,readReceiver,searchKey,reportReceiver} from './aio-receivers.mjs?v=20261218-modele';
import {guideFor,cardLink} from './aio-image-methods.mjs?v=20261218-4';
import {inspectZip,isSourcePage} from './aio-image-builds.mjs?v=20261218-4';
import {mountCompare} from './aio-image-compare.mjs?v=20261218-modele';

const $=id=>document.getElementById('ig-'+id);
const brand=$('brand'),model=$('model'),search=$('search'),results=$('results'),scope=$('scope');
const title=$('title').textContent,intro=$('intro').textContent;
const el=(tag,text,cl)=>{
  const node=document.createElement(tag);
  if(text)node.textContent=text;
  if(cl)node.className=cl;
  return node;
};
const action=(text,fn,cl='ig-action')=>{
  const button=el('button',text,cl);button.type='button';button.onclick=fn;return button;
};
const link=(text,url)=>{
  const a=el('a',text);a.href=url;
  if(url.startsWith('https://')){a.target='_blank';a.rel='noopener noreferrer';}
  // These are rendered, pinned source pages. A .conf/.sh/.py suffix otherwise
  // records a documentation view as a paid file request. No raw or release URLs.
  if(isSourcePage(url))a.dataset.supportBypass='true';
  return a;
};
const notice=text=>{$('notice').textContent=text;$('notice').hidden=!text;};
async function json(path,fallback){
  try{
    const response=await fetch('/data/'+path+'.json?v=20261218-4',{cache:'no-cache'});
    if(response.ok)return await response.json();
  }catch{ /* Each unavailable catalogue is isolated. */ }
  return fallback;
}
let hierarchy,rows=[],visibleRows=[],sources={},usb=[],builds={},packages=[],redraw;
const available=new Map();
function populateScope(){
  const filter=scope.value;
  visibleRows=rows.filter(row=>available.get(row).filters.has(filter));
  const brands=new Map(visibleRows.map(row=>[row.brand,row.label]));
  brand.replaceChildren(new Option('Wybierz markę',''));
  for(const [id,label] of brands)brand.add(new Option(label,id));
  $('stats').textContent=filter==='all'?brands.size+' marek · '+rows.length+' modeli i wariantów':
    'Modele w filtrze: '+visibleRows.length+' z '+rows.length;
  for(const button of $('suggestions').querySelectorAll('button')){
    button.hidden=!visibleRows.some(row=>row.name===button.textContent);
  }
}
function showView(){
  const compare=new URLSearchParams(location.search).get('widok')==='porownanie';
  $('install').hidden=compare;$('compare').hidden=!compare;
  $('title').textContent=compare?'Porównaj systemy Enigma2':title;
  $('intro').textContent=compare?'Porównaj obsługę kopii, narzędzia i wymagania dodatków. Sprawdź, co zmienia się przy przejściu na inny image.':intro;
  for(const [a,selected] of [[$('install-link'),!compare],[$('compare-link'),compare]]){
    if(selected)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  }
  if(compare)redraw?.();
}
for(const [id,compare] of [['install-link',false],['compare-link',true]]){
  $(id).onclick=e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
    e.preventDefault();
    const u=new URL(location.href);
    if(compare)u.searchParams.set('widok','porownanie');else u.searchParams.delete('widok');
    if(u.href!==location.href)history.pushState(null,'',u);
    showView();
  };
}
function saveQuery(method){
  const u=new URL(location.href);
  for(const [key,value] of Object.entries({brand:brand.value,model:model.value,metoda:method,profil:''})){
    if(value)u.searchParams.set(key,value);else u.searchParams.delete(key);
  }
  history.replaceState(history.state,'',u);
}
function zipCheck(build){
  const details=el('details','','ig-checkzip'),input=el('input'),status=el('output');
  input.type='file';input.accept='.zip';input.setAttribute('aria-label','Wskaż archiwum OpenATV do sprawdzenia');
  status.setAttribute('aria-live','polite');
  let version=0;
  input.onchange=async()=>{
    const current=++version,file=input.files[0];
    delete status.dataset.match;
    status.textContent=file?'Sprawdzam spis plików…':'';
    if(!file)return;
    const result=await inspectZip(file,build);
    if(version!==current)return;
    status.dataset.match=String(result.match);
    status.textContent=result.text;
  };
  details.append(el('summary','Sprawdź swój ZIP OpenATV · '+build.box),
    el('p','Tylko dla zwykłego ZIP-a z image. Przeglądarka porówna nazwę i spis plików na tym urządzeniu. Plik nie jest wysyłany ani rozpakowywany.','ig-note'),input,status);
  return details;
}
function checklist(row,method){
  const pane=$('steps');
  const check=el('div','','ig-list'),counter=el('span'),bar=el('progress');
  const key='aio:flash:v1:'+JSON.stringify([row.brand,row.model,method.id]);
  let done=[],persistent=true;
  try{
    const value=JSON.parse(localStorage.getItem(key)||'[]');
    if(Array.isArray(value))done=method.steps.filter(step=>value.includes(step));
  }catch{persistent=false;}
  const note=el('small','','ig-note');
  function refresh(write){
    if(write)try{
      if(done.length)localStorage.setItem(key,JSON.stringify(done));else localStorage.removeItem(key);
    }catch{persistent=false;}
    bar.max=method.steps.length;bar.value=done.length;
    counter.textContent=done.length+' z '+method.steps.length+' kroków';
    note.textContent=persistent?'Postęp zapisuje się na tym urządzeniu osobno dla modelu i metody.':'Postęp jest dostępny tylko do zamknięcia tego widoku.';
  }
  const header=el('div','','ig-row'),track=el('div','','ig-progress');
  counter.setAttribute('aria-live','polite');bar.setAttribute('aria-label','Postęp instalacji');
  header.append(el('h3',method.title),link(method.reference+' ↗',method.source));
  const reset=action('Odznacz wszystko',()=>{
    for(const input of check.querySelectorAll('input'))input.checked=false;
    done=[];refresh(true);
  },'ig-link');
  track.append(bar,counter,reset);
  method.steps.forEach((text,i)=>{
    const label=el('label'),input=el('input');input.type='checkbox';input.checked=done.includes(text);
    input.onchange=()=>{done=done.filter(x=>x!==text);if(input.checked)done.push(text);refresh(true);};
    label.append(input,el('b',String(i+1).padStart(2,'0')),el('span',text));check.append(label);
  });
  pane.replaceChildren(header,el('p',method.warning,'ig-notice'),
    el('p','Najpierw wykonaj kopię poza tunerem. Podczas zapisu nie odłączaj zasilania ani nośnika.','ig-note'));
  if(method.modelSource)pane.append(link('Dodatkowe informacje o modelu ↗',method.modelSource));
  if(method.build?.listed)pane.append(zipCheck(method.build));
  pane.append(track,check,note);
  refresh(false);
}
function renderReceiver(row,requested){
  const {methods,build,entry,backup,preset}=available.get(row);
  const links=$('links'),refs=$('sources'),choice=$('choice'),steps=$('steps');
  $('name').textContent=row.name;
  links.replaceChildren();refs.replaceChildren();choice.replaceChildren();steps.replaceChildren();
  const args=new URLSearchParams({brand:row.brand,model:row.model});
  if(entry)links.append(link('Kopia Multi-Click · '+entry.title,cardLink(backup.id)));
  else links.append(el('small',packages?'Brak kopii Multi-Click z jednoznacznym oznaczeniem tego modelu.':'Katalog kopii jest chwilowo niedostępny.'));
  links.append(link('Kopie społeczności','community.html?category=backupy&'+args),link('Wpisy o systemach','community.html?category=systemy&'+args));
  const box=sources.openatv?.[row.brand]?.[row.model],hd=sources.hdsatelit?.[row.name];
  if(box)refs.append(link('Katalog OpenATV · '+box+' ↗','https://images.mynonpublic.com/openatv/index.php?open='+encodeURIComponent(box)+'&v=current'));
  if(build)refs.append(link('Układ paczki OE-Alliance · '+build.box+' ↗',build.source));
  if(hd)refs.append(link('Karta modelu w HD Satelit ↗','https://stb.hdsatelit.com/en/receptoare/'+hd+'/'));
  refs.append(link('Czyste image','systems.html#czyste-systemy'),
    action('Zgłoś brak instrukcji',()=>reportReceiver(row.label,row.model),'ig-link'));
  function choose(method){
    saveQuery(method?.id);
    for(const button of choice.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.method===method?.id));
    if(method)checklist(row,method);
    else if(methods.length){
      steps.replaceChildren(el('h3','Wybierz rodzaj instalacji'),
        el('p',row.brand==='nbox'?'Najpierw ustal, który bootloader jest już zainstalowany. UPDT używa pliku update bez rozszerzenia, a PROG wymaga update.img. Nie zamieniaj tych plików ani nie testuj obu metod po kolei.':methods[0].warning,'ig-notice'),
        el('p','Otwórz przyciskiem wyłącznie instrukcję dla dokładnie rozpoznanego sprzętu i wydania.','ig-note'));
    }else{
      steps.replaceChildren(el('h3','Brak potwierdzonej procedury dla tego wariantu'),
        el('p','Sprawdź dokumentację wydawcy lub zgłoś brak instrukcji. Nie wybieraj paczki innego modelu.','ig-notice'));
    }
  }
  for(const method of methods){
    const button=action(method.title,()=>choose(method));button.dataset.method=method.id;choice.append(button);
  }
  const preferred=['menu','zip'].includes(scope.value)?'openatv':scope.value==='pli'?'openpli-local':scope.value==='copy'?backup?.id:
    scope.value==='hardware'&&['openatv','openpli-local'].includes(requested)?null:requested;
  choose(methods.find(m=>m.id===preferred)||preset);
  if(scope.value==='zip'&&steps.querySelector('.ig-checkzip'))steps.querySelector('.ig-checkzip').open=true;
}
function select(make,variant,method){
  search.value='';results.replaceChildren();notice('');
  const list=visibleRows.filter(x=>x.brand===make);
  brand.value=list.length?make:'';
  model.replaceChildren(new Option(list.length?'Wybierz dokładny model':'Najpierw wybierz markę',''));
  for(const row of list)model.add(new Option(row.model,row.model));
  model.disabled=!list.length;
  const row=list.find(x=>x.model===variant);
  $('receiver').hidden=!row;$('suggestions').hidden=!!make&&list.length>0;
  if(row){model.value=row.model;renderReceiver(row,method);}
  else{
    saveQuery('');
    if(variant||make&&!list.length)notice('Nie znaleziono takiej pary marki i modelu. Wybierz tuner z katalogu.');
  }
}
function useProfile(){
  if(scope.value!=='all'){scope.value='all';populateScope();}
  const row=readReceiver(hierarchy,rows);
  if(row)select(row.brand,row.model);
  else{
    select('','');notice('Brak dokładnego dopasowania w zapisanym profilu. Wybierz model ręcznie lub uzupełnij ');
    $('notice').append(link('Mój tuner','my-tuner.html'),'.');
  }
}
function fromURL(){
  if(!hierarchy)return;
  if(scope.value!=='all'){scope.value='all';populateScope();}
  const q=new URLSearchParams(location.search);
  if(q.get('profil')==='1'&&!q.has('brand'))useProfile();
  else select(q.get('brand')||'',q.get('model')||'',q.get('metoda')||'');
}
function suggest(){
  results.replaceChildren();
  const term=searchKey(search.value);
  $('suggestions').hidden=!!term||!!brand.value;
  if(!term)return;
  const hits=visibleRows.filter(row=>searchKey(row.name).includes(term)||searchKey(available.get(row).build?.box||sources.openatv?.[row.brand]?.[row.model]).includes(term));
  hits.sort((a,b)=>Number(searchKey(b.model)===term)-Number(searchKey(a.model)===term));
  for(const row of hits.slice(0,10))results.append(action(row.name,()=>{select(row.brand,row.model);model.focus({preventScroll:true});}));
  if(!hits.length)results.append(el('small',scope.value==='all'?'Brak wyników. Sprawdź symbol lub zgłoś brakujący model.':'Brak wyników w tym filtrze. Wybierz „Wszystkie modele”.'));
  if(hits.length>10)results.append(el('small','Widoczne 10 z '+hits.length+'. Dopisz kolejny znak, aby zawęzić wyniki.'));
}
showView();
window.addEventListener('popstate',()=>{showView();fromURL();});
redraw=mountCompare(await json('academy-system-branding',{}));
try{
  [hierarchy,sources,usb,packages,builds]=await Promise.all([getHierarchy(),json('receiver-sources',{}),json('receiver-usb',[]),json('downloads',null),json('receiver-builds',{})]);
  rows=receivers(hierarchy);
  if(!Array.isArray(packages))packages=null;
  if(!Array.isArray(usb))usb=[];
  for(const row of rows){
    available.set(row,guideFor(row,{usb,sources,builds,packages}));
  }
  for(const option of scope.options){
    const count=rows.filter(row=>available.get(row).filters.has(option.value)).length;
    option.disabled=!count;
    option.hidden=!count;
    if(option.value!=='all')option.textContent+=' ('+count+')';
  }
  for(const control of [search,scope,brand,$('report'),$('profile')])control.disabled=false;
  scope.onchange=()=>{
    const make=brand.value,variant=model.value,value=search.value;
    populateScope();
    const keep=visibleRows.some(row=>row.brand===make&&row.model===variant);
    select(keep?make:'',keep?variant:'',new URLSearchParams(location.search).get('metoda'));
    search.value=value;suggest();
  };
  $('report').onclick=()=>reportReceiver(hierarchy.brands[brand.value]?.label);
  $('profile').onclick=useProfile;
  brand.onchange=()=>select(brand.value,'');model.onchange=()=>select(brand.value,model.value);
  $('clear').onclick=()=>{select('','');search.focus();};
  search.oninput=()=>{
    if(search.value&&brand.value){const value=search.value;select('','');search.value=value;}
    suggest();
  };
  search.onkeydown=e=>{if(e.key==='Escape'){search.value='';suggest();}else if(e.key==='Enter')results.querySelector('button')?.focus();};
  for(const [id,variant] of [['octagon','SF8008 V3 Supreme Twin'],['zgemma','H9S SE'],['vuplus','Duo 4K'],['gigablue','UHD Quad 4K']]){
    const row=rows.find(x=>x.brand===id&&x.model===variant);
    if(row)$('suggestions').append(action(row.name,()=>select(id,variant)));
  }
  scope.value='all';populateScope();fromURL();
}catch(error){
  $('stats').textContent='Nie udało się otworzyć katalogu.';
  notice('Odśwież stronę lub sprawdź ');
  $('notice').append(link('instrukcje pod kopiami Multi-Click','systems.html#multi-click'),'.');
  console.error(error);
}
