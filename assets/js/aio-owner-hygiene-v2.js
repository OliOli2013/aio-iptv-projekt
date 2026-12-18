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
 const status=(msg,err=false)=>{$('status').textContent=msg;$('status').className=err?'failed':'';};
 for(const b of buttons){
   if(b.dataset.mode==='recent')b.hidden=Date.now()>=Date.parse('2026-12-19T00:00:00Z');
   b.addEventListener('click',async()=>{
     if(busy)return;
     const mode=b.dataset.mode,account=!['network','reauth'].includes(mode);
     plan=null;lock(true);
     for(const x of buttons)x.setAttribute('aria-pressed',String(x===b));
     $('approval').value='';$('preview').hidden=true;$('items').replaceChildren();$('result').textContent='';
     status('Sprawdzam aktualny stan w D1…');
     try{
       const r=await api({action:'preview',mode});
       const sessions=r.items.reduce((s,x)=>s+Number(x.live),0);
       status((account?'':'Ważne sesje '+r.checked+'. Dostępna aktualna ocena '+r.evaluated+'. Wykryte połączenia '+r.confirmed+'. Sesje kont z historią '+r.historical+'. ')+
        'Wybrane konta '+r.items.length+'. Wybrane sesje '+sessions+'.');
       if(!r.items.length)return;
       const confirm=account?'USUN KONTA':'WYLOGUJ';
       $('title').textContent=b.textContent;
       $('kind').textContent=account?'Data rejestracji (UTC)':'Ocena historyczna';
       $('why').textContent=account?'E-mail':'Sesje z wykryciem';
       $('details').textContent=account?(mode==='recent'?'Wyjątek dla niepotwierdzonych rejestracji sprzed 18 grudnia. Termin 7 dni jeszcze nie upłynął. ':'')+
         'Trwałe usunięcie wszystkich profili z tej listy. Historia usunięć nie pozwala przywrócić konta.':
         (mode==='reauth'?'Wylogowanie obejmie również konta z dawnym oznaczeniem. Historia nie przesądza o używaniu takiej sieci teraz. ':'')+'Użytkownicy mogą zalogować się ponownie. Blokady i dostęp VIP pozostaną bez zmian.';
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
   const {mode,confirm,account,time,items}=plan;
   plan=null;lock(true);let n=0;
   const prefix=account?'Usunięte profile':'Zakończone sesje';
   try{
     for(const item of items){
       const r=await api({action:'apply',mode,time,confirm,id:item.id,digest:item.digest});
       n+=r.closed;$('result').textContent=prefix+' • '+n;
     }
     status('Operacja zakończona. Otwórz ponownie podgląd, aby sprawdzić wynik.');
   }catch(e){status('Wstrzymano. '+prefix+' • '+n+'. '+e.message,true);}
   finally{$('preview').hidden=true;$('approval').value='';$('items').replaceChildren();lock(false);}
 });
})();
