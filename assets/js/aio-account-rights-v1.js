(()=>{'use strict';
 const root=document.querySelector('[data-aio-account-rights-v1]');if(!root)return;
 const api='/api/aio-account-rights-v1';let busy=false;
 const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 const status=el('p','Sprawdzam konto…','community-muted');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const content=el('div');root.append(status,content);
 async function request(body){const r=await fetch(api,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json().catch(()=>({}));if(!r.ok||!d.ok)throw Object.assign(new Error(d.error||'Funkcja jest chwilowo niedostępna.'),{status:r.status});return d;}
 function button(text,fn){const b=el('button',text,'button');b.type='button';b.addEventListener('click',()=>act(fn));return b;}
 async function act(fn){if(busy)return;busy=true;const buttons=[...content.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await fn();}catch(e){status.textContent=e.message;}finally{busy=false;buttons.forEach(b=>b.disabled=false);}}
 function link(text,href){const a=el('a',text);a.href=href;return a;}
 async function submit(action,more={}){const d=await request({action,confirm:true,...more});if(d.deleted||action==='logout_all'){content.replaceChildren();status.textContent=d.message;content.append(link('Zaloguj się / strona główna','/community.html'));return;}status.textContent=d.message||'Operacja wykonana.';}
 function group(...nodes){const p=el('p');for(const n of nodes){p.append(n,document.createTextNode(' '));}return p;}
 async function load(){try{const d=await request();render(d);status.textContent='Dane pochodzą z aktualnej sesji AIO.';}catch(e){content.replaceChildren();status.textContent=e.message;content.append(group(link('Zaloguj się na konto','/community.html'),link('Kontakt RODO','/rodo-rights.html#kontakt-rodo')));}}
 function render(d){content.replaceChildren();content.append(el('h3',d.account||'Moje konto'),el('p',d.reason),el('p','Aktywne zwykłe sesje: '+d.sessions+(d.free_remaining===null?'':' · Pozostałe pobrania FREE: '+d.free_remaining)+(d.free_resets_at?' · Odnowienie: '+new Date(d.free_resets_at).toLocaleString('pl-PL'):'')));
  content.append(group(button('Odśwież status',load),button('Zakończ moje sesje',async()=>{if(confirm('Wylogować Twoje konto ze wszystkich urządzeń?'))await submit('logout_all');})));
  content.append(group(button('Wniosek o kopię danych',async()=>{if(confirm('Przekazać wniosek o kopię danych do administratora?'))await submit('request_copy');}),button('Weryfikacja ograniczeń',async()=>{if(confirm('Przekazać wniosek o weryfikację ograniczeń?'))await submit('request_review');}),button('Sprzeciw wobec retencji',async()=>{if(confirm('Przekazać sprzeciw do administratora?'))await submit('request_objection');})));
  if(!d.owner){
   content.append(el('h3','Usunięcie mojego konta'),el('p','Usunięcie konta jest nieodwracalne. Nie oznacza automatycznego resetu limitu ani skasowania danych, których dalsze przechowywanie jest zgodne z prawem. W sprawach złożonych administrator dokończy procedurę. Możesz złożyć wniosek niezależnie od blokady i dostępu do poczty.'));
   if(d.direct_delete){const code=el('input');code.type='text';code.autocomplete='one-time-code';code.maxLength=128;code.setAttribute('aria-label','Kod potwierdzający usunięcie z e-maila');code.placeholder='Kod z wiadomości e-mail';
    const send=button('Wyślij kod usunięcia',async()=>{if(confirm('Wysłać kod potwierdzający usunięcie konta na przypisany adres e-mail?'))await submit('send_delete_code');});
    const finish=button('Potwierdź usunięcie',async()=>{if(!code.value.trim())throw new Error('Wklej kod z e-maila.');if(confirm('Potwierdzasz trwałe usunięcie konta lub przekazanie potwierdzonego wniosku, jeżeli sprawa wymaga obsługi?')){const v=code.value.trim();code.value='';await submit('confirm_delete',{code:v});}});
    content.append(group(send),group(code,finish));
   }
   content.append(group(button('Złóż wniosek o usunięcie konta',async()=>{if(confirm('Złożyć wniosek o usunięcie konta? To nie jest natychmiastowe usunięcie.'))await submit('request_delete');})));
  }else{
   content.append(el('h3','Obsługa praw użytkowników – właściciel'),el('p','Usunięcie rekordu retencji wykonuj wyłącznie po rozpatrzeniu żądania. Nie zmienia ono bieżącego licznika istniejącego konta.'));
   const email=el('input');email.type='email';email.placeholder='E-mail do rozpatrzonego wniosku';email.setAttribute('aria-label','E-mail do usunięcia rekordu Quota Recovery');
   content.append(group(email,button('Usuń zapis Quota Recovery',async()=>{if(!email.reportValidity()||!email.value.trim())throw Error('Podaj e-mail.');if(confirm('Usunąć pomocniczy rekord limitu po rozpatrzeniu żądania?')){const r=await request({action:'forget_quota',confirm:true,email:email.value.trim()});email.value='';status.textContent='Usunięte rekordy pomocnicze: '+r.removed;}})),group(button('Sprawdź pozostałości R2 usuniętych kont',async()=>{if(confirm('Sprawdzić kolejkę i usunąć tylko pliki należące do już skasowanych kont?')){const r=await request({action:'media_cleanup',confirm:true});status.textContent='Sprawdzono: '+r.checked+' · błędy: '+r.errors+'. Kontrola ponowna po 24 h zamyka kolejkę.';}})));
  }
  if(d.items?.length){content.append(el('h3','Moje wnioski'));for(const item of d.items){const p=el('p',item.subject+' · '+(item.status==='replied'?'Odpowiedziano':item.status==='read'?'Odczytano':'Oczekuje')+' · '+new Date(item.created_at).toLocaleString('pl-PL'));if(item.admin_reply)p.append(el('span',' — '+item.admin_reply));content.append(p);}}
  content.append(group(link('Polityka prywatności','/privacy-community.html'),link('Prawa RODO i kontakt','/rodo-rights.html#kontakt-rodo')));
 }
 document.addEventListener('aio-community-auth',()=>{if(!busy)void load();});void load();
})();
