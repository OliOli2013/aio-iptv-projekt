(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const buttons=[...document.querySelectorAll('button[data-mode]')];
 const labels={vpn:'VPN',proxy:'Proxy',tor:'Tor',relay:'Przekaźnik',mobile:'Operator mobilny',datacenter:'Centrum danych',clean:'Brak sygnału'};
 let plan=null,busy=false;
 const lock=value=>{busy=value;for(const b of buttons)b.disabled=value;$('approval').disabled=value;$('execute').disabled=value||!plan||$('approval').value!==plan.confirm;};
 async function api(data){
   const response=await fetch('/api/aio-owner-cleanup-once',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
   const r=await response.json().catch(()=>({}));
   if(!response.ok||!r.ok)throw Error(r.error||'Nie udało się potwierdzić operacji.');
   return r;
 }
 let signals=null,showReviewed=new URLSearchParams(location.search).get('historia')==='1';
 async function markSignal(row,button){
   const current=signals;
   button.disabled=true;
   try{
     const response=await fetch('/api/aio-owner-attention',{method:'POST',credentials:'same-origin',cache:'no-store',
       headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'acknowledge',keys:[row.read_key]})});
     const result=await response.json();
     if(!response.ok||!result.ok||(!result.saved&&!result.complete))throw Error();
     if(current!==signals)return;
     // Reload a newer signal rather than acknowledging the wrong event.
     if(!result.saved){await refreshSignals();return;}
     row.reviewed=true;displaySignals();
     document.dispatchEvent(new Event('aio-owner-attention-read-v1'));
     try{localStorage.setItem('aio_owner_signal_sync_v1',String(Date.now()));}catch(_){}
   }catch(_){
     if(current!==signals)return;
     button.disabled=false;
     $('signalStatus').textContent='Nie potwierdzono odczytu. Odśwież alerty i spróbuj ponownie.';
   }
 }
 $('signalHistory').addEventListener('click',()=>{showReviewed=!showReviewed;displaySignals();});
 window.addEventListener('storage',e=>{if(e.key==='aio_owner_signal_sync_v1'||e.key?.startsWith('aio_owner_attention_read_v1:'))void refreshSignals();});
 function displaySignals(){
   const list=$('signalRows');list.replaceChildren();
   if(!signals)return;
   const q=$('signalSearch').value.trim().toLocaleLowerCase('pl');
   const {items,rules:r,more}=signals;
   $('signalHistory').setAttribute('aria-pressed',String(showReviewed));
   const reviewed=items.filter(row=>row.reviewed).length;
   $('signalHistory').textContent=showReviewed?'Tylko nowe':'Pokaż też przejrzane ('+reviewed+')';
   const matching=items.filter(row=>(showReviewed||!row.reviewed)&&String(row.name||'').toLocaleLowerCase('pl').includes(q));
   $('signalStatus').textContent=items.length?'Nowe alerty '+(items.length-reviewed)+' • przejrzane '+reviewed+' • wyświetlono '+matching.length+(more?' • Lista ograniczona do 500 wyników.':'.'):'Brak alertów z ostatnich 7 dni.';
   for(const row of matching){
     const li=document.createElement('li'),who=document.createElement('div'),why=document.createElement('div');
     const label=(el,tag,text,cls='')=>{const node=document.createElement(tag);node.textContent=text;node.className=cls;el.append(node);};
     const flags=[];
     if(row.paid_until)flags.push('Płatne pobrania wstrzymane do '+new Date(row.paid_until).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Warsaw'}));
     else if(row.holds||row.legacy_holds)flags.push('Brak aktywnej blokady z tej reguły');
     if(row.holds)flags.push(row.paid_evidence||'Dwa pełne transfery płatnych plików w '+r.minutes+' min z różnych sieci, sesji i systemów');
     if(row.legacy_holds)flags.push('Historia • poprzednia reguła zareagowała na aktywność sesji. Ten wpis nie potwierdza pobrań.');
     if(row.overlaps)flags.push('Ostrzeżenie • aktywność różnych sesji w '+r.minutes+' min');
     if(row.paid)flags.push('Ostrzeżenie • wydanie plików lub linków z różnych IP w '+r.minutes+' min');
     if(row.bursts)flags.push('Co najmniej '+r.burst+' wydań plików lub linków w '+r.burstMinutes+' min • sprawdź powtórzenia');
     if(row.switches)flags.push('Zmiana sieci i systemu lub przeglądarki w '+r.minutes+' min • '+row.switches);
     if(row.challenges)flags.push('Wyczerpane próby wpisania kodu logowania • '+row.challenges);
     if(row.rotations)flags.push('Przekroczenia dawnego limitu sesji • '+row.rotations);
     if(row.live>=r.warn)flags.push('Wiele ważnych sesji');
     if(row.d>=r.day||row.w>=r.week)flags.push('Częste logowania');
     if(!flags.length&&row.warnings)flags.push('Wcześniejsze przekroczenie progu');
     label(who,'strong',row.name||'Nazwa ukryta');
     label(who,'small','Ostatnie zdarzenie • '+new Date(row.latest).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Warsaw'}));
     label(why,'span',flags.join(' · '),'signal');
     label(why,'small','Ważne sesje '+row.live+' • aktywne w '+r.minutes+' min '+row.active+' • różne IP ważnych sesji '+row.ips);
     label(why,'small','Logowania w 24 h '+row.d+' • w 7 dni '+row.w+' • różne IP logowania w 7 dni '+row.login_ips+' • typy systemu i przeglądarki w 7 dni '+row.classes);
     if(row.reviewed)label(who,'small','✓ Przejrzano','reviewed');
     else if(row.read_key){
       const mark=document.createElement('button');mark.type='button';mark.textContent='✓ Przejrzano';
       mark.setAttribute('aria-label','Oznacz jako przejrzane • '+(row.name||'Nazwa ukryta'));
       mark.addEventListener('click',()=>void markSignal(row,mark));
       who.append(mark);
     }
     li.append(who,why);list.append(li);
   }
 }
 async function refreshSignals(){
   const b=$('signalsRefresh');
   if(b.disabled)return;
   b.disabled=true;signals=null;$('signalRows').replaceChildren();$('signalTools').hidden=true;
   $('signalStatus').textContent='Sprawdzam sesje i dziennik logowań…';
   try{
     signals=await api({action:'alerts'});
     const r=signals.rules;
     $('signalRules').textContent='Na koncie użytkownika działa jedna sesja. Każde udane logowanie kończy poprzednią. Przy płatnym dostępie logowanie hasłem w niezapamiętanej przeglądarce wymaga kodu z e-maila. Dzwonek zgłasza wyczerpanie prób kodu, zmianę sieci wraz ze zmianą systemu lub przeglądarki w '+r.minutes+' min, '+r.day+' logowań w 24 godziny, '+r.week+' w 7 dni oraz nietypowe wydania materiałów. Zwykłe zastąpienia sesji znajdziesz w statystykach konta. AIO wstrzyma dalsze płatne pobrania na 24 godziny, jeśli w ciągu '+r.minutes+' minut potwierdzi dwa pełne transfery płatnych plików na jednym koncie. Muszą różnić się sesje, sieci i rozpoznane systemy urządzeń.';
     $('signalTools').hidden=!signals.items.length;
     displaySignals();
   }catch(e){$('signalStatus').textContent='Nie można odczytać alertów. '+e.message;}
   finally{b.disabled=false;}
 }
 $('signalsRefresh').addEventListener('click',refreshSignals);
 $('signalSearch').addEventListener('input',displaySignals);
 window.addEventListener('pageshow',e=>{if(e.persisted)void refreshSignals();});
 window.addEventListener('pagehide',()=>{signals=null;$('signalRows').replaceChildren();$('signalSearch').value='';});
 void refreshSignals();
 const scanText=(counts,extra,remote)=>'Sprawdzenia zdalne '+remote+'. Sesje według oceny adresu logowania • '+
    Object.entries(counts).map(([k,n])=>(labels[k]||'Brak wyniku')+' '+n).join(' · ')+'. VPN, proxy lub Tor poza grupą historyczną • '+extra+'.';
 async function scan({keys,time}){
   const counts={clean:0,mobile:0,datacenter:0,vpn:0,proxy:0,tor:0,relay:0,unknown:0};
   let remote=0,extra=0;
   for(let i=0;i<keys.length;i+=20){
     status('Sprawdzam adresy IP logowania. Gotowe '+i+' z '+keys.length+'.');
     const part=await api({action:'scan',mode:'missing',time,keys:keys.slice(i,i+20),confirm:'SPRAWDZ'});
     for(const k of Object.keys(counts))counts[k]+=part.counts[k];
     remote+=part.remote;extra+=part.extra;
     $('result').textContent=scanText(counts,extra,remote);
     if(!['ok','cache','provider_partial'].includes(part.reason)){
       status(part.reason==='budget_exhausted'?'Osiągnięto dzienny limit skanów.':'Dostawca nie zwrócił pełnej oceny. Sprawdź pozostałe braki.',true);
       return;
     }
   }
   status(counts.unknown?'Część adresów pozostała bez wyniku. Sprawdź pozostałe braki.':'Skan zakończony. Możesz teraz wybrać filtr wylogowania.',!!counts.unknown);
 }
 const status=(msg,err=false)=>{$('status').textContent=msg;$('status').className=err?'failed':'';};
 for(const b of buttons){
   b.addEventListener('click',async()=>{
     if(busy)return;
     const mode=b.dataset.mode,account=['empty','pending'].includes(mode);
     plan=null;lock(true);
     for(const x of buttons)x.setAttribute('aria-pressed',String(x===b));
     $('approval').value='';$('preview').hidden=true;$('items').replaceChildren();$('result').textContent='';
     status('Sprawdzam aktualny stan w D1…');
     try{
       const r=await api({action:'preview',mode});
       $('profileRows').hidden=mode==='missing';
       $('execute').classList.toggle('danger',mode!=='missing');
       if(mode==='missing'){
         status('Ważne sesje '+r.checked+'. Bez oceny '+r.unknown+', w tym z historią '+r.historical+'. Bez prawidłowego adresu '+r.unavailable+'. Unikalne adresy do sprawdzenia '+r.keys.length+'.');
         if(!r.keys.length)return;
         $('title').textContent='Weryfikacja adresów IP logowania';
         $('details').textContent='Do ipapi.is trafią wyłącznie adresy z tego podglądu. Skan nie zmieni dostępu do kont.';
         $('label').textContent='Aby sprawdzić te adresy, wpisz SPRAWDZ';
         $('execute').textContent='Sprawdź w ipapi.is ('+r.keys.length+')';
         plan={mode,confirm:'SPRAWDZ',time:r.time,keys:r.keys};
         $('preview').hidden=false;return;
       }
       const sessions=r.items.reduce((s,x)=>s+Number(x.live),0);
       status((account?'':'Ważne sesje '+r.checked+'. Dostępna aktualna ocena '+r.evaluated+'. Wykryte połączenia '+r.confirmed+'. Sesje kont z historią '+r.historical+'. ')+
        'Wybrane konta '+r.items.length+'. Wybrane sesje '+sessions+'.');
       if(!r.items.length)return;
       const confirm=account?'USUN KONTA':'WYLOGUJ';
       $('title').textContent=b.textContent;
       $('kind').textContent=account?'Data rejestracji (UTC)':'Ocena historyczna';
       $('why').textContent=account?'E-mail':'Sesje z wykryciem';
       $('details').textContent=account?
         'Trwałe usunięcie wszystkich profili z tej listy. Historia usunięć nie pozwala przywrócić konta.':
         (mode==='history'?'Wylogowanie obejmie sesje kont z dawnym oznaczeniem. Historia nie przesądza o używaniu takiej sieci teraz. ':'')+'Użytkownicy mogą zalogować się ponownie. Blokady i dostęp VIP pozostaną bez zmian.';
       for(const item of r.items){
         const tr=document.createElement('tr');
         for(const v of [item.name,item.live,account?item.registered.slice(0,10):labels[item.history]||'Brak oceny',account?item.verified:item.hits]){
           const td=document.createElement('td');td.textContent=v;tr.append(td);
         }
         $('items').append(tr);
       }
       $('execute').textContent=account?'Usuń wskazane konta ('+r.items.length+')':'Zakończ wskazane sesje ('+sessions+')';
       $('label').textContent='Aby potwierdzić tę listę, wpisz '+confirm;
       plan={mode,confirm,account,time:r.time,items:r.items};
       $('preview').hidden=false;
     }catch(e){status(e.message,true);}finally{lock(false);}
   });
 }
 $('approval').addEventListener('input',()=>{if(!busy)lock(false);});
 $('execute').addEventListener('click',async()=>{
   if(!plan||busy||$('approval').value!==plan.confirm)return;
   const selected=plan;
   const {mode,confirm,account,time,items}=plan;
   plan=null;lock(true);let n=0;
   const prefix=account?'Usunięte profile':'Zakończone sesje';
   try{
     if(mode==='missing'){await scan(selected);return;}
     for(const item of items){
       const r=await api({action:'apply',mode,time,confirm,id:item.id,digest:item.digest});
       n+=r.closed;$('result').textContent=prefix+' • '+n;
     }
     if(!account)void refreshSignals();
     status('Operacja zakończona. Otwórz ponownie podgląd, aby sprawdzić wynik.');
   }catch(e){status('Wstrzymano. '+(mode==='missing'?'':prefix+' • '+n+'. ')+e.message,true);}
   finally{$('preview').hidden=true;$('approval').value='';$('items').replaceChildren();lock(false);}
 });
})();
