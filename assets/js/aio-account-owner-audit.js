/* Owner audit UI: no raw addresses in the DOM, safe rendering for account names. */
(()=>{
  'use strict';
  const api='/api/aio-account-owner-audit';
  const $=id=>document.getElementById(id);
  const start=$('aio-audit-start'),stop=$('aio-audit-stop'),status=$('aio-audit-status'),list=$('aio-audit-results');
  if(!start||!stop||!status||!list)return;
  let controller=null,cursor='',scanned=0,candidates=0,done=false;
  const make=(tag,txt,cls='')=>{
    const node=document.createElement(tag);node.textContent=txt;
    if(cls)node.className=cls;
    return node;
  };
  async function load(url,opts){
    const res=await fetch(url,{cache:'no-store',credentials:'same-origin',...opts});
    const result=await res.json().catch(()=>({}));
    if(!res.ok||!result.ok)throw new Error(result.error||'Nie można odczytać wyniku audytu.');
    return result;
  }
  function card(row){
    const a=make('article','','finding');
    a.append(make('strong',(row.name||'Konto')+' → '+(row.peer_name||'wcześniejsze konto')));
    const evidence=make('ul','','signals');
    for(const fact of row.evidence)evidence.append(make('li',fact));
    a.append(evidence);
    if(row.peer_owner_blocked)a.append(make('small','Wcześniejsze konto ma aktywną blokadę właściciela.'));
    if(row.protected)a.append(make('p','Konto chronione: ręczna decyzja, dostęp lub zgłoszenie rozliczeniowe.','muted'));
    else if(row.already_blocked)a.append(make('p','Konto jest już zablokowane.','muted'));
    else if(!row.can_block)a.append(make('p','Do ręcznej weryfikacji. Wynik nie przesądza o tożsamości.','muted'));
    if(row.can_block){
      const b=make('button','Przygotuj blokadę konta '+(row.name||row.id),'reject');
      b.type='button';
      const msg=make('small','');msg.setAttribute('role','status');
      const action=make('div','','row');action.append(b,msg);a.append(action);
      b.addEventListener('click',()=>{
        b.hidden=true;
        const form=make('form','','row');
        const label=make('label','Uzasadnienie blokady konta '+(row.name||row.id)+' ');
        const reason=document.createElement('textarea');
        reason.name='reason';reason.required=true;reason.minLength=12;reason.maxLength=300;
        label.append(reason);
        const confirm=make('button','Potwierdź blokadę na 30 dni','reject');
        confirm.type='submit';
        const cancel=make('button','Anuluj');cancel.type='button';
        cancel.addEventListener('click',()=>{form.remove();b.hidden=false;b.focus();});
        form.append(label,confirm,cancel);
        action.insertBefore(form,msg);reason.focus();
        form.addEventListener('submit',async event=>{
          event.preventDefault();
          const explanation=reason.value.trim();
          if(explanation.length<12||explanation.length>300){msg.textContent='Wpisz uzasadnienie (12–300 znaków).';return;}
          confirm.disabled=true;cancel.disabled=true;
          msg.textContent='Ponowna weryfikacja uprawnień i przesłanek…';
          try{
            const answer=await load(api,{method:'POST',headers:{'content-type':'application/json'},
              body:JSON.stringify({id:row.id,peer_id:row.peer_id,reason:explanation,confirm:'ZABLOKUJ'})});
            msg.textContent=answer.message;form.remove();b.remove();
          }catch(e){msg.textContent=e.message;confirm.disabled=false;cancel.disabled=false;}
        });
      });
    }
    return a;
  }
  stop.addEventListener('click',()=>controller?.abort());
  start.addEventListener('click',async()=>{
    if(controller)return;
    if(done){list.replaceChildren();scanned=0;candidates=0;cursor='';done=false;}
    controller=new AbortController();start.disabled=true;stop.hidden=false;
    try{
      do{
        status.textContent='Skanowanie… sprawdzono '+scanned+' kont.';
        const result=await load(api+'?cursor='+encodeURIComponent(cursor),{signal:controller.signal});
        if(result.next_cursor===cursor)throw new Error('Nie można bezpiecznie przejść do następnej strony.');
        for(const row of result.candidates)list.append(card(row));
        scanned+=result.scanned;candidates+=result.candidates.length;cursor=result.next_cursor||'';
      }while(cursor);
      done=true;
      status.textContent='Audyt zakończony: '+scanned+' kont, '+candidates+' nowszych kont do sprawdzenia. Skan nie zmienił żadnego konta.';
    }catch(e){
      status.textContent=(e.name==='AbortError'?'Audyt wstrzymany.':'Audyt nieukończony: '+e.message)+' Sprawdzono '+scanned+' kont.';
    }finally{
      start.disabled=false;start.textContent=done?'Powtórz audyt':scanned?'Wznów audyt':'Rozpocznij audyt kont';
      stop.hidden=true;controller=null;
    }
  });
})();
