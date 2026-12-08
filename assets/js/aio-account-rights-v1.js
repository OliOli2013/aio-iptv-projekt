(()=>{'use strict';
 const root=document.querySelector('[data-aio-account-rights-v1]');if(!root)return;
 const api='/api/aio-account-rights-v1';const inline=root.hasAttribute('data-account-inline');let busy=false,generation=0;
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 const status=el('p','Sprawdzam konto…','community-muted');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const content=el('div');root.append(status,content);
 async function request(body){const r=await fetch(api,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw Object.assign(new Error(d.error||'Funkcja jest chwilowo niedostępna.'),{status:r.status});return d;}
 function button(text,fn){const b=el('button',text,'button');b.type='button';b.addEventListener('click',()=>act(fn));return b;}
 async function act(fn){if(busy)return;busy=true;const buttons=[...content.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;buttons.forEach(b=>b.disabled=false);}}
 function link(text,href){const a=el('a',text);a.href=href;return a;}
 async function submit(action,more={}){const d=await request({action,confirm:true,...more});if(d.deleted||action==='logout_all'){content.replaceChildren();status.textContent=d.message;content.append(link('Powrót do logowania','/community.html'));if(inline){generation++;if(window.AIOCommunity?.signOut)await window.AIOCommunity.signOut();else document.dispatchEvent(new Event('aio-community-auth'));}return;}if(d.queued)await load();status.textContent=d.message||'Operacja wykonana.';}
 function group(...nodes){const p=el('p');for(const n of nodes){p.append(n,document.createTextNode(' '));}return p;}
 async function load(){const gen=++generation;try{const d=await request();if(gen!==generation)return;render(d);status.textContent='';}catch(e){if(gen!==generation)return;content.replaceChildren();if(e.status===401&&window.AIOGuestDeleteRequest){status.textContent='';window.AIOGuestDeleteRequest.render(content);return;}status.textContent=inline?(e.status===401?'Zaloguj się lub skontaktuj się z administracją.':e.message):e.message;if(inline){root.closest('details').hidden=false;content.append(group(link('Kontakt','/contact.html')));}else content.append(group(link('Zaloguj się na konto','/community.html'),link('Kontakt RODO','/rodo-rights.html#kontakt-rodo')));}}
 function render(d){content.replaceChildren();if(inline){root.closest('details').hidden=!!d.owner;if(d.owner)return;}if(!inline)content.append(el('p','Konto: '+(d.account||'Użytkownik')));
  if(d.restricted)content.append(el('p',d.reason));
  if(!d.owner){
   content.append(el('p','Usunięcie jest trwałe. Limit pobierania nie odnawia się automatycznie.'));
   if(d.direct_delete){const code=el('input');code.type='text';code.autocomplete='one-time-code';code.maxLength=128;code.setAttribute('aria-label','Kod potwierdzający usunięcie z e-maila');code.placeholder='Kod z wiadomości e-mail';
    const send=button('Usuń moje konto',async()=>{if(!confirm('Usunąć konto? Wyślemy kod potwierdzający na Twój e-mail.'))return;await submit('send_delete_code');if(inline)code.closest('p').hidden=false;});
    const finish=button('Potwierdź usunięcie',async()=>{if(!code.value.trim())throw new Error('Wklej kod z e-maila.');if(confirm('Potwierdzasz trwałe usunięcie konta lub przekazanie potwierdzonego wniosku, jeżeli sprawa wymaga obsługi?')){const v=code.value.trim();code.value='';await submit('confirm_delete',{code:v});}});
    if(inline){const step=group(code,finish);step.hidden=true;content.append(group(send),step);}else content.append(group(send),group(code,finish));
   }
   content.append(group(button('Zleć usunięcie administratorowi',async()=>{if(confirm('Złożyć wniosek o usunięcie konta? To nie jest natychmiastowe usunięcie.'))await submit('request_delete');})));
  }else{
   content.append(el('h3','Obsługa praw użytkowników – właściciel'),el('p','Usunięcie rekordu retencji wykonuj wyłącznie po rozpatrzeniu żądania. Nie zmienia ono bieżącego licznika istniejącego konta.'));
   const email=el('input');email.type='email';email.placeholder='E-mail do rozpatrzonego wniosku';email.setAttribute('aria-label','E-mail do usunięcia rekordu Quota Recovery');
   content.append(group(email,button('Usuń zapis Quota Recovery',async()=>{if(!email.reportValidity()||!email.value.trim())throw Error('Podaj e-mail.');if(confirm('Usunąć pomocniczy rekord limitu po rozpatrzeniu żądania?')){const r=await request({action:'forget_quota',confirm:true,email:email.value.trim()});email.value='';status.textContent='Usunięte rekordy pomocnicze: '+r.removed;}})),group(button('Sprawdź pozostałości R2 usuniętych kont',async()=>{if(confirm('Sprawdzić kolejkę i usunąć tylko pliki należące do już skasowanych kont?')){const r=await request({action:'media_cleanup',confirm:true});status.textContent='Sprawdzono: '+r.checked+' · błędy: '+r.errors+'. Kontrola ponowna po 24 h zamyka kolejkę.';}})));
  }
  // Existing requests remain visible and answerable; removal of shortcuts is not deletion.
  const requests=(d.items||[]).filter(item=>!inline||item.subject==='[RODO AIO] Wniosek o usunięcie konta');
  if(requests.length){content.append(el('h3','Moje wnioski'));for(const item of requests){const p=el('p',item.subject+' · '+(item.status==='replied'?'Odpowiedziano':item.status==='read'?'Odczytano':'Oczekuje')+' · '+new Date(item.created_at).toLocaleString('pl-PL'));if(item.admin_reply)p.append(el('span',' — '+item.admin_reply));content.append(p);}}
  if(!inline)content.append(group(link('Polityka prywatności','/privacy-community.html'),link('Kontakt w sprawie danych','/rodo-rights.html#kontakt-rodo')));
 }
 document.addEventListener('aio-community-auth',()=>{if(!busy)void load();});void load();
})();
