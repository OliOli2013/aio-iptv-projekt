/* AIO List V1.4 — only owner can see inbox data. No credentials in browser JS. */
(()=>{'use strict';
 const $=id=>document.getElementById(id);
 const paragraph=(node,txt,cls)=>{const el=document.createElement('p');el.textContent=txt;el.className=cls||'';node.append(el);return el;};
 let loading=false;
 async function call(url,opts={}){const r=await fetch(url,{credentials:'include',cache:'no-store',...opts});const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw Error(d.error||('HTTP '+r.status));return d;}
 async function post(action,id,reply=''){return call('/api/list-inbox',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,id,reply})});}
 async function refresh(){const pane=$('aio-list-inbox');if(!pane||loading)return;loading=true;
   try{const owner=await call('/api/community-auth');if(!owner.authenticated||!owner.user?.is_owner){pane.hidden=true;return;}
      const data=await call('/api/list-inbox?scope=admin');pane.hidden=false;
      $('aioListInboxBadge').textContent=data.unread+' nowych';
      $('aioListEmailStatus').textContent=(data.email_configured?'Powiadomienia ogólne są skonfigurowane. ':'Powiadomienia ogólne są nieaktywne. ')+
        (data.deletion_email_configured?'Powiadomienia o wnioskach o usunięcie konta są skonfigurowane.':'Powiadomienia o usunięciu konta wymagają konfiguracji. Sprawdzaj wnioski w tej skrzynce.');
      const root=$('aioListInboxItems');root.replaceChildren();
      if(!data.items.length){paragraph(root,'Brak wiadomości i zgłoszeń.');return;}
      for(const m of data.items){const item=document.createElement('article');item.className='aio-list-inbox-record';
        const head=document.createElement('div');head.className='aio-list-inbox-head';const strong=document.createElement('strong');strong.textContent=m.subject;
        const flag=document.createElement('span');flag.textContent=m.status==='new'?'Nowa':m.status==='replied'?'Odpowiedziano':'Przeczytana';head.append(strong,flag);item.append(head);
        paragraph(item,(m.sender_name||'Użytkownik')+' · '+String(m.created_at).slice(0,16)+' · '+m.kind,'aio-list-inbox-small');
        paragraph(item,m.body);
        if(m.subject==='[RODO AIO] Wniosek o usunięcie konta'){
          const acknowledged=m.email_status==='sent';
          const state=acknowledged?'Serwer pocztowy przyjął powiadomienie.':
            m.email_status==='pending'?'Trwa oczekiwanie na wynik wysyłki.':
            m.email_status==='disabled'?'Brak potwierdzenia wysyłki dla starszego wpisu.':
            ['paused','not_configured','invalid_config'].includes(m.email_status)?'Powiadomienie wyłączone lub nieskonfigurowane.':'Nie udało się potwierdzić wysyłki.';
          paragraph(item,state,acknowledged?'aio-list-inbox-small':'aio-list-inbox-warning');
        }else if(m.email_status==='failed')paragraph(item,'Nie udało się wysłać e-maila. Wiadomość została zapisana w skrzynce.','aio-list-inbox-warning');
        if(m.admin_reply)paragraph(item,'Twoja odpowiedź: '+m.admin_reply,'aio-list-inbox-reply');
        const controls=document.createElement('div');controls.className='aio-list-inbox-buttons';
        if(m.list_id){const a=document.createElement('a');a.href='aio-list-upload.html#aluAdmin';a.textContent='Przejdź do moderacji';a.className='button';controls.append(a);}
        if(m.status==='new'){const b=document.createElement('button');b.type='button';b.textContent='Oznacz jako przeczytane';b.className='button';b.onclick=async()=>{try{await post('read',m.id);await refresh();}catch(e){alert(e.message);}};controls.append(b);}
        if(m.kind==='contact'&&m.subject==='[RODO AIO] Wniosek o usunięcie konta'&&['new','read'].includes(m.status)){
          const del=document.createElement('button');del.type='button';del.textContent='Usuń konto';del.className='button';del.style.borderColor='#ef8b8b';del.style.color='#ffd0d0';
          del.onclick=async()=>{
            const name=String(m.sender_name||'');
            if(!confirm('Usunąć konto '+name+' na prośbę użytkownika?\n\nPotwierdź tożsamość i adres e-mail wnioskodawcy oraz sprawdź publikacje i rozliczenia. Operacja jest nieodwracalna.'))return;
            del.disabled=true;
            try{
              const result=await call('/api/aio-account-rights-v1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'approve_delete_request',request_id:m.id,expected_name:name,verified_identity:true,confirm:true})});
              alert(result.message+(result.confirmation_email?'\nWyślij potwierdzenie ręcznie na: '+result.confirmation_email:''));
              await refresh();
            }catch(e){alert(e.message);}finally{del.disabled=false;}
          };controls.append(del);
        }

        const reply=document.createElement('button');reply.type='button';reply.textContent='Odpowiedz';reply.className='button';reply.onclick=async()=>{const t=prompt('Odpowiedź dla autora:',m.admin_reply||'');if(t===null)return;if(t.trim().length<2)return alert('Wpisz treść odpowiedzi.');try{await post('reply',m.id,t.trim());await refresh();}catch(e){alert(e.message);}};controls.append(reply);item.append(controls);root.append(item);
      }
   }catch(e){const label=$('aioListInboxBadge');if(label)label.textContent='Błąd połączenia';console.warn('AIO inbox:',e.message);}
   finally{loading=false;}
 }
 document.addEventListener('DOMContentLoaded',()=>{if(!$('aio-list-inbox'))return;$('aioListInboxRefresh').addEventListener('click',refresh);refresh();setInterval(()=>{if(!document.hidden)refresh();},60000);document.addEventListener('aio-community-auth',refresh);document.addEventListener('aio-community-ready',refresh);});
})();
