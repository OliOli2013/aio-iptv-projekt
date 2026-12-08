/* AIO Moje konto V1. Konta, weryfikacja i limity są obsługiwane WYŁĄCZNIE przez istniejące API. */
(()=>{
  'use strict';
  const q=selector=>document.querySelector(selector);
  const status=q('[data-aio-account-status]');
  if(!status)return;
  const h=q('[data-aio-account-title]'),detail=q('[data-aio-account-text]'),extra=q('[data-aio-account-extra]');
  const login=q('[data-account-login]'),resend=q('[data-account-resend]'),downloads=q('[data-account-downloads]');
  const profile=q('[data-account-profile]'),notice=q('[data-account-message]');
  let busy=false, pending=false;
  function metrics(plan='—',quota='—',date='—',label='Odnowienie limitu'){
    const values={'[data-v2-plan]':plan,'[data-v2-quota]':quota,'[data-v2-expiry]':date,'[data-v2-date-label]':label};
    for(const [selector,value] of Object.entries(values)){const node=q(selector);if(node)node.textContent=value;}
  }
  function message(s,isError=false){notice.textContent=s||'';notice.className='aio-account-notice'+(s?(isError?' is-error':' is-success'):'');}
  function show({title,description,more='',icon='○',state=''}){
    h.textContent=title;detail.textContent=description;extra.textContent=more;
    q('.aio-account-status-icon').textContent=icon;
    status.className='aio-account-status a2-status'+(state?' is-'+state:'');status.setAttribute('aria-busy','false');
  }
  function formatDate(value){const date=new Date(value);return Number.isNaN(date.getTime())?'':new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short'}).format(date);}
  async function json(url,options={}){
    const response=await fetch(url,{credentials:'include',cache:'no-store',...options});
    const data=await response.json().catch(()=>({ok:false,error:'Nie można odczytać odpowiedzi serwera.'}));
    if(!response.ok||!data||data.ok===false)throw new Error(data.error||('Błąd HTTP '+response.status));
    return data;
  }
  async function refresh(){
    if(busy){pending=true;return;}
    busy=true;
    try{
      metrics();
      const session=await json('/api/community-auth');
      const authorized=!!session.authenticated;
      // Owner-only presentation. API permissions are verified independently on the server.
      const ownerView=authorized&&session.user?.is_owner===true&&session.email_verified===true&&!session.email_verification_required;
      document.body.classList.toggle('aio-owner-clean',ownerView);
      document.body.classList.toggle('aio-account-authenticated',authorized);
      document.body.classList.add('aio-account-auth-checked');
      login.hidden=authorized;resend.hidden=true;downloads.hidden=true;profile.hidden=true;
      if(!authorized){
        show({title:'Nie jesteś zalogowany',description:'Bez logowania możesz odzyskać hasło, napisać do administratora lub złożyć wniosek o usunięcie własnego konta.',icon:'👤'});
        return;
      }
      const name=session.user?.display_name||'Użytkowniku';
      if(session.email_verification_required||!session.email_verified){
        show({title:'Potwierdź swój adres e-mail',description:name+' — dostęp po potwierdzeniu adresu e-mail.',more:'Sprawdź pocztę, także folder Spam.',icon:'✉',state:'pending'});
        resend.hidden=false;return;
      }
      profile.href='profile.html?id='+encodeURIComponent(String(session.user?.id||''));
      profile.hidden=!session.user?.id;
      downloads.hidden=false;
      let access;
      try{access=await json('/api/aio-account-access');}
      catch(error){show({title:'Konto zweryfikowane',description:'Witaj, '+name+'. Twoja sesja działa i adres e-mail jest potwierdzony.',more:'Nie udało się odczytać limitu pobierania. Możesz go sprawdzić później.',icon:'✓',state:'verified'});return;}
      const ends=access.expires_at?formatDate(access.expires_at):'';
      if(access.restricted===true||access.review_pending===true)metrics('Ograniczone','Wstrzymane','—');
      else if(access.owner===true&&access.active===true)metrics('Właściciel','Bez limitu','Bezterminowo','Ważność dostępu');
      else if(access.active===true)metrics(access.vip?'VIP':'7D','Bez limitu',ends||'—','Ważność dostępu');
      else if(Number.isFinite(access.free_remaining))metrics('FREE',Math.max(0,access.free_remaining)+' / '+(Number.isFinite(access.free_limit)?access.free_limit:3),access.free_resets_at?formatDate(access.free_resets_at):'Po 3. pobraniu');

      let description='';let more='';
      if(access.restricted===true||access.review_pending===true){description='Pobieranie jest obecnie ograniczone.';more='Jeśli uważasz to za pomyłkę, skontaktuj się z nami w zakładce Kontakt.';}
      else if(access.owner===true&&access.unlimited===true&&access.active===true){description='Konto właściciela.';more='';}
      else if(access.vip&&access.active){description='Aktywny dostęp VIP.';more='';}
      else if(access.active){description='Aktywny dostęp 7D.';more='';}
      else{description='Dostęp FREE — każde pobranie zużywa limit.';more='';}
      show({title:'Witaj, '+name+' — e-mail potwierdzony',description,more,icon:'✓',state:'verified'});
    }catch(error){document.body.classList.remove('aio-owner-clean','aio-account-authenticated');document.body.classList.add('aio-account-auth-checked');show({title:'Nie udało się sprawdzić konta',description:'Sprawdź połączenie ze stroną i spróbuj ponownie.',more:'Spróbuj ponownie później.',icon:'!'});}
    finally{busy=false;document.dispatchEvent(new Event('aio-account-v2-state'));if(pending){pending=false;refresh();}}
  }
  resend.addEventListener('click',async()=>{
    resend.disabled=true;message('Wysyłamy link na e-mail przypisany do konta…');
    try{
      const r=await json('/api/community-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'resend_verification'})});
      message(r.message||'Wysłaliśmy wiadomość. Sprawdź e-mail oraz folder Spam.');
    }catch(e){message('Nie udało się wysłać wiadomości. Spróbuj ponownie później.',true);}
    finally{resend.disabled=false;}
  });
  q('[data-account-refresh]').addEventListener('click',()=>{message('');refresh();});
  q('[data-account-reset]').addEventListener('click',()=>{
    if(window.AIOCommunity?.openPasswordReset)window.AIOCommunity.openPasswordReset();
    else location.href='community.html';
  });
  q('[data-account-reset-code]').addEventListener('click',()=>{
    if(window.AIOCommunity?.openPasswordResetConfirm)window.AIOCommunity.openPasswordResetConfirm();
    else location.href='community.html';
  });
  document.addEventListener('aio-community-ready',refresh);
  document.addEventListener('aio-community-auth',()=>{message('');refresh();});
  // Formularz rejestracji pozostaje otwarty przy niezweryfikowanym koncie;
  // po jego zamknięciu odśwież status, nie ujawniając żadnego tokenu w URL.
  const observer=new MutationObserver(()=>{
    const dialog=q('[data-aio-auth-dialog]');
    if(!dialog||dialog.dataset.aioAccountObserved)return;
    dialog.dataset.aioAccountObserved='1';dialog.addEventListener('close',()=>refresh());
  });
  observer.observe(document.body,{childList:true,subtree:true});
  function revealAnchor(){const id=location.hash.slice(1);const target=id&&document.getElementById(id);if(!target)return;const fold=target.closest('details');if(fold){fold.open=true;requestAnimationFrame(()=>target.scrollIntoView({block:'start'}));}}
  window.addEventListener('hashchange',revealAnchor);
  document.addEventListener('DOMContentLoaded',()=>{refresh();revealAnchor();},{once:true});
  if(document.readyState!=='loading')refresh();
})();
