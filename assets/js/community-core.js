/* Społeczność AIO — Cloudflare D1/R2 backend, 2026-10-08 */
(function(){
  'use strict';
  // Never display detailed server-side security reasons to visitors.
  const AIO_PUBLIC_BLOCK_NOTICE='Dostęp do konta został wstrzymany ze względów bezpieczeństwa. Aby wyjaśnić sprawę, skorzystaj z formularza odwołania lub skontaktuj się z administracją.';

  // Linki publikowane w Społeczności AIO są przechowywane tylko w pamięci JS.
  // W DOM nie ma bezpośredniego adresu URL, dzięki czemu zwykłe
  // "Kopiuj adres linku" nie omija mechanizmu AIO Access.
  const protectedCommunityLinks = new Map();
  let protectedCommunityLinkSeq = 0;

  function storeProtectedCommunityLink(url){
    protectedCommunityLinkSeq += 1;
    let randomPart = '';
    try{
      if(window.crypto && window.crypto.getRandomValues){
        const data = new Uint32Array(1);
        window.crypto.getRandomValues(data);
        randomPart = data[0].toString(36);
      }
    }catch(_){}
    if(!randomPart) randomPart = Math.random().toString(36).slice(2,10);
    const token = 'aio-cl-' + Date.now().toString(36) + '-' +
      protectedCommunityLinkSeq.toString(36) + '-' + randomPart;
    protectedCommunityLinks.set(token,String(url||''));
    return token;
  }

  function maskCommunityLink(url){
    try{
      const parsed = new URL(url,window.location.href);
      const protocol = /^https?:$/.test(parsed.protocol) ? parsed.protocol+'//' : '';
      const host = parsed.host || '';
      const hasTail = (parsed.pathname && parsed.pathname !== '/') || parsed.search || parsed.hash;
      return protocol + host + (hasTail ? '/••••••' : '');
    }catch(_){
      return 'link/••••••';
    }
  }

  function openProtectedCommunityLink(token,anchor){
    const slot=/^post-slot-(\d{1,5})$/.exec(String(token||''));
    const url = protectedCommunityLinks.get(String(token||''));
    if(!url&&!slot) return false;

    const access = window.AIO_ACCESS_V21;
    if(!access || typeof access.openCommunityLink !== 'function') return false;

    const label = anchor
      ? String(anchor.textContent||'').replace(/\s+/g,' ').trim()
      : maskCommunityLink(url);

    const body=anchor?.closest('.community-post-text,.community-comment-body');
    const wrapper=body?.closest('article[data-post-id]');
    const postId=wrapper?.getAttribute('data-post-id')||'';
    const commentId=wrapper?.getAttribute('data-comment-id')||'';
    const chatId=anchor?.closest('[data-chat-message]')?.getAttribute('data-chat-message')||'';
    return access.openCommunityLink({
      postId,commentId,chatId,trigger:anchor,
      href:url,linkIndex:slot?Number(slot[1]):undefined,
      target:(anchor && anchor.getAttribute('target')) || '_blank',
      download:'',
      label:label || 'Link ze Społeczności AIO'
    });
  }

  const AIOCommunity = {
    config:null, user:null, profile:null, emailVerified:false, ready:false, backendReady:false, ipBlocked:false,

    async init(){
      try{
        this.config = await this.loadConfig();
        const health = await this.apiGet('health');
        this.backendReady = Boolean(health && health.ok);
        const session = await this.authSession();
        if(session && session.authenticated){
          this.user = session.user;
          this.profile = session.profile || session.user;
          this.emailVerified=!!session.email_verified;
        }
        this.ready=true;
        this.initGlobalUi();
        this.renderAccountBars();
        if(new URLSearchParams(location.search).has('email_verification') && this.user && !this.emailVerified){
          setTimeout(()=>this.openAuth('Potwierdź e-mail i użyj przycisku wysyłania linku potwierdzającego.'),180);
        }
        document.dispatchEvent(new CustomEvent('aio-community-ready',{detail:this}));
      }catch(error){
        console.error(error);
        this.ready=true; this.backendReady=false;
        this.initGlobalUi(); this.renderAccountBars(error);
        document.dispatchEvent(new CustomEvent('aio-community-ready',{detail:this}));
      }
    },

    async loadConfig(){
      try{
        const r=await fetch('data/community_config.json?v=20261008-cloudflare-clean1',{cache:'no-store'});
        if(r.ok) return await r.json();
      }catch(_){}
      return {
        enabled:true, postsPerPage:12, maxImageSizeMb:5, maxImagesPerPost:12,
        maxPostLength:50000,maxCommentLength:10000,postPreviewLength:1400,officialPreviewLength:3200,
        categories:[
          {id:'pomoc',label:'Pomoc techniczna',icon:'🛠️'},{id:'aio-panel',label:'AIO Panel',icon:'🧩'},
          {id:'iptv',label:'IPTV i listy M3U',icon:'📺'},{id:'kanaly',label:'Listy kanałów',icon:'📡'},
          {id:'picony',label:'Picony i EPG',icon:'🖼️'},{id:'oscam',label:'OSCam i softcam',icon:'🔐'},
          {id:'systemy',label:'Systemy Enigma2',icon:'💿'},{id:'wtyczki',label:'Wtyczki',icon:'🔌'},
          {id:'aplikacje',label:'Aplikacje',icon:'📱'},{id:'testy',label:'Testy i opinie',icon:'✅'},
          {id:'inne',label:'Inne',icon:'💬'}
        ],
        postTypes:[
          {id:'problem',label:'Problem / pytanie',icon:'❓'},{id:'information',label:'Informacja / komunikat',icon:'ℹ️'},
          {id:'update',label:'Aktualizacja / nowość',icon:'📢'},{id:'guide',label:'Poradnik / rozwiązanie',icon:'💡'},
          {id:'discussion',label:'Dyskusja / opinia',icon:'💬'}
        ]
      };
    },

    async apiGet(action, params={}, options={}){
      const u=new URL('/api/community',location.origin);
      u.searchParams.set('action',action);
      Object.entries(params).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,String(v));});
      const r=await fetch(u,{credentials:'include',cache:'no-store',signal:options.signal});
      const d=await r.json().catch(()=>({ok:false,error:'Nieprawidłowa odpowiedź serwera.'}));
      if(!r.ok||d.ok===false) throw new Error(d.error||('HTTP '+r.status));
      return d;
    },
    async api(action,payload={}){
      const r=await fetch('/api/community',{
        method:'POST',credentials:'include',cache:'no-store',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({action,...payload})
      });
      const d=await r.json().catch(()=>({ok:false,error:'Nieprawidłowa odpowiedź serwera.'}));
      if(!r.ok||d.ok===false) throw new Error(d.error||('HTTP '+r.status));
      return d;
    },
    async authSession(){
      const r=await fetch('/api/community-auth',{credentials:'include',cache:'no-store'});
      return r.json();
    },
    async auth(action,payload={}){
      const r=await fetch('/api/community-auth',{
        method:'POST',credentials:'include',cache:'no-store',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({action,...payload})
      });
      const d=await r.json().catch(()=>({ok:false,error:'Nieprawidłowa odpowiedź serwera.'}));
      if(!r.ok||d.ok===false){const e=new Error(d.error||('HTTP '+r.status));e.code=d.code||'';throw e;}
      return d;
    },

    watchSession(){
      if(this.sessionWatcher)return;
      this.sessionWatcher=true;
      let pending=false,checked=0;
      const check=async()=>{
        const current=this.user;
        if(!current||current.is_owner||current.role==='admin'||document.hidden||
            pending||Date.now()-checked<15000)return;
        pending=true;checked=Date.now();
        try{
          const r=await fetch('/api/community-auth?session=presence',{credentials:'include',cache:'no-store'});
          const d=r.ok?await r.json():null;
          if(d?.ok===true&&d.present===false&&this.user===current){
            // Never POST logout from a stale tab. A newer cookie might have
            // arrived while the check was in flight.
            this.user=null;this.profile=null;this.emailVerified=false;
            this.renderAccountBars();
            document.dispatchEvent(new CustomEvent('aio-community-auth',{detail:{user:null,profile:null}}));
            this.showToast('Sesja zakończona. Mogła wygasnąć lub zostać zastąpiona nowym logowaniem.','warning');
          }
        }catch{/* No change of identity on transport errors. */}
        finally{pending=false;}
      };
      document.addEventListener('visibilitychange',check);
      window.addEventListener('pageshow',check);
      window.addEventListener('focus',check);
      window.setInterval(check,60000);
    },

    initGlobalUi(){
      this.watchSession();
      if(new URLSearchParams(location.search).get('appeal')==='1'&&!this.user){
        setTimeout(()=>this.openAuth('Zaloguj się na zablokowane konto, aby wysłać odwołanie.'),0);
      }
      document.addEventListener('click',e=>{
        const login=e.target.closest('[data-community-login]');
        if(login){e.preventDefault();this.openAuth();}
        const logout=e.target.closest('[data-community-logout]');
        if(logout){e.preventDefault();this.signOut();}
        const image=e.target.closest('[data-community-image]');
        if(image){e.preventDefault();this.openImage(image.getAttribute('src'),image.getAttribute('alt'));}

        const protectedLink=e.target.closest('[data-community-link-token]');
        if(protectedLink){
          e.preventDefault();
          e.stopPropagation();
          if(!openProtectedCommunityLink(
            protectedLink.getAttribute('data-community-link-token'),
            protectedLink
          )){
            this.showToast('Nie udało się otworzyć chronionego linku. Odśwież stronę i spróbuj ponownie.','warning');
          }
        }
      });
    },

    async signOut(){
      try{await this.auth('logout');}catch(_){}
      this.user=null;this.profile=null;this.renderAccountBars();
      document.dispatchEvent(new CustomEvent('aio-community-auth',{detail:{user:null,profile:null}}));
      this.showToast('Wylogowano ze Społeczności AIO.','success');
    },

    openAuth(message){
      let dialog=document.querySelector('[data-aio-auth-dialog]');
      if(!dialog){
        dialog=document.createElement('dialog');
        dialog.setAttribute('data-aio-auth-dialog','');
        dialog.className='community-dialog';
        dialog.innerHTML=`
          <form class="community-dialog-card" data-aio-auth-form>
            <button class="community-dialog-close" type="button" aria-label="Zamknij">✕</button>
            <p class="eyebrow">Społeczność AIO</p>
            <h2>Zaloguj się lub utwórz konto</h2>
            <div data-aio-auth-error role="alert" aria-live="assertive" hidden style="background:#53272d;color:#fff0f0;border:2px solid #ff9191;border-radius:10px;padding:15px;margin:14px 0;font-size:15px;line-height:1.5;white-space:pre-wrap;font-weight:600;"></div>
            <p data-aio-auth-message class="community-side-note">Zaloguj się lub utwórz bezpłatne konto.</p>
            <div class="community-field"><label>E-mail</label><input type="email" name="email" required autocomplete="email"></div>
            <div class="community-field"><label for="aio-auth-password">Hasło</label><input id="aio-auth-password" type="password" name="password" required minlength="10" autocomplete="current-password"><small id="aio-auth-password-rules" class="community-muted" hidden>Minimum 10 znaków.</small></div>
            <div data-signin-proof hidden style="padding:14px;border:1px solid currentColor;border-radius:12px;margin:12px 0">
              <strong>Potwierdź przeglądarkę</strong>
              <p role="status" data-signin-info class="community-side-note"></p>
              <div class="community-field" data-signin-fields hidden>
                <label for="aio-login-code">Jednorazowy kod z e-maila</label>
                <input id="aio-login-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" pattern="[0-9]{8}" placeholder="8 cyfr" disabled>
                <label style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-signin-remember style="width:auto"> Zapamiętaj tę przeglądarkę na 30 dni</label>
                <small>Wybierz tylko na prywatnym urządzeniu. Zapamiętana może być jedna przeglądarka.</small>
                <button type="button" class="community-auth-forgot" data-signin-resend>Wyślij nowy kod</button>
              </div>
            </div>
            <div class="community-auth-recovery-actions">
              <button class="community-auth-forgot" type="button" data-forgot-password>Nie pamiętam hasła</button>
              <button class="community-auth-forgot" type="button" data-have-reset-code>Mam kod resetu</button>
              <button class="community-auth-forgot" type="button" data-resend-verification hidden>Wyślij ponownie link potwierdzający e-mail</button>
            </div>
            <div class="community-field" data-register-name hidden><label>Nazwa wyświetlana</label><input type="text" name="displayName" minlength="2" maxlength="60"></div>
            <div data-aio-registration-rules hidden class="community-side-note">
              <details data-aio-registration-details>
                <summary style="cursor:pointer;padding:12px 0"><strong>Warunki utworzenia konta</strong></summary>
                <p>Jedna osoba — jedno konto. Nie obchodź zasad dostępu ani blokad, nie udostępniaj konta i nie korzystaj z VPN, proxy lub Tor w celu uzyskania dostępu wbrew zasadom. Pliki oznaczone FREE pobierzesz bez konta. AIO TVP Live i AIO Napisy PL Offline RC3 wymagają aktywnego VIP. Inne chronione pliki są dostępne z VIP lub dostępem 7 dni.</p>
                <p>Naruszenia zasad, potwierdzone multikonta, współdzielenie, obchodzenie zasad dostępu, spam, nadużycia techniczne lub publikowanie zabronionych treści mogą skutkować ograniczeniem lub blokadą. Wykrycie VPN może skutkować odmową połączenia, a wspólna sieć może wymagać weryfikacji. Możesz otrzymać uzasadnienie i wnieść odwołanie.</p>
                <p>Masz prawo do dostępu do danych, sprostowania, usunięcia i sprzeciwu na zasadach RODO. Szczegóły: <a href="/community-rules.html" target="_blank" rel="noopener noreferrer">regulamin</a>, <a href="/privacy-community.html" target="_blank" rel="noopener noreferrer">prywatność</a>, <a href="/rodo-rights.html" target="_blank" rel="noopener noreferrer">Twoje prawa</a>.</p>
              </details>
              <label><input type="checkbox" name="acceptedRules" data-aio-accept-rules data-rules-version="2026-12-03-v1"> Akceptuję regulamin i potwierdzam zapoznanie się z informacją o przetwarzaniu danych (nie jest to zgoda na statystyki ani zrzeczenie się praw RODO).</label>
            </div>
            <div data-aio-turnstile-wrap hidden><div data-aio-turnstile-widget></div><small>Ochrona rejestracji przed automatyzacją.</small></div>
            <div class="community-form-actions">
              <button class="button primary" type="submit" data-login-submit>Zaloguj</button>
              <button class="button" type="button" data-register-toggle>Utwórz konto</button>
            </div>
            <p class="community-muted" data-aio-privacy-registration>Informacja o danych konta: <a href="privacy-community.html" target="_blank" rel="noopener noreferrer">polityka prywatności</a> i <a href="community-rules.html" target="_blank" rel="noopener noreferrer">regulamin</a>. Utworzenie konta wymaga podania e-maila i hasła, nie wymaga zgody na statystyki.</p>
            <small class="community-muted">Korzystałeś z wcześniejszej wersji Społeczności? Jeśli nie możesz się zalogować, skontaktuj się z nami.</small>
          </form>
          <section data-aio-ip-refused hidden style="display:none;width:min(580px,94vw);max-height:85vh;overflow-y:auto;box-sizing:border-box;background:#0b2d40;color:#f0faff;padding:clamp(22px,4vw,36px);border:2px solid #d98282;border-radius:16px;box-shadow:0 18px 70px #0008;line-height:1.65;">
            <h2 data-aio-ip-refused-title tabindex="-1" style="margin:0 0 15px;font-size:clamp(1.25rem,3vw,1.8rem);">⛔ Dostęp do konta wstrzymany</h2>
            <p data-aio-ip-refused-reason style="font-weight:600;white-space:pre-wrap;overflow-wrap:anywhere;"></p>
            <p>Dostęp do konta został wstrzymany. Skontaktuj się z administracją, aby wyjaśnić sytuację.</p>
            <p><a href="/contact.html?topic=account-security" style="color:#b1efff;text-decoration:underline;font-weight:700;">✉ Skontaktuj się z nami</a></p>
            <p style="font-size:.9em;opacity:.85;">Nie przesyłaj nam swojego hasła.</p>
            <button type="button" data-aio-ip-refused-close style="border:1px solid #93dcea;border-radius:8px;padding:10px 20px;background:#16546b;color:#fff;cursor:pointer;">Zamknij</button>
          </section>`;
        document.body.appendChild(dialog);
        const form=dialog.querySelector('[data-aio-auth-form]');
        dialog.querySelector('[data-aio-ip-refused-close]').addEventListener('click',()=>dialog.close());
        const regWrap=dialog.querySelector('[data-register-name]');
        const rulesWrap=dialog.querySelector('[data-aio-registration-rules]'),rulesCheck=dialog.querySelector('[data-aio-accept-rules]');
        // AIO_MULTIKONTA_V2 — Turnstile tylko dla formularza rejestracji.
        const turnstileWrap=dialog.querySelector('[data-aio-turnstile-wrap]');
        let turnstileWidgetId=null,turnstileInit=null;
        const setupTurnstile=()=>{
          if(turnstileInit)return turnstileInit;
          turnstileInit=(async()=>{
            const resp=await fetch('/api/aio-multikonta-public-v2',{credentials:'include',cache:'no-store'});
            const cfg=await resp.json();
            if(!resp.ok||!cfg.ok)throw new Error('Nie można sprawdzić Turnstile.');
            if(!cfg.turnstile_enabled){turnstileWrap.hidden=true;return;}
            turnstileWrap.hidden=false;
            if(!window.turnstile){await new Promise((resolve,reject)=>{
              const script=document.createElement('script');
              script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
              script.async=true;script.onload=resolve;script.onerror=()=>reject(new Error('Brak połączenia z Turnstile.'));
              document.head.appendChild(script);
            });}
            turnstileWidgetId=window.turnstile.render(turnstileWrap.querySelector('[data-aio-turnstile-widget]'),{sitekey:cfg.site_key,theme:'auto'});
          })().catch(err=>{turnstileInit=null;turnstileWrap.hidden=false;
            turnstileWrap.querySelector('small').textContent='Nie udało się uruchomić ochrony formularza: '+err.message;
          });
          return turnstileInit;
        };

        const toggle=dialog.querySelector('[data-register-toggle]');
        const submit=dialog.querySelector('[data-login-submit]');
        const resend=dialog.querySelector('[data-resend-verification]');
        resend.hidden=!(this.user&&!this.emailVerified);
        resend.addEventListener('click',async()=>{
          resend.disabled=true;
          try{
            const d=await this.auth('resend_verification');
            dialog.querySelector('[data-aio-auth-message]').textContent=d.message||'Sprawdź skrzynkę e-mail.';
          }catch(e){this.showToast(this.friendlyError(e),'error');}
          finally{resend.disabled=false;}
        });
        let register=false;
        const passwordInput=form.elements.namedItem('password');
        const proof=form.querySelector('[data-signin-proof]'),codeInput=form.querySelector('#aio-login-code');
        const remember=form.querySelector('[data-signin-remember]'),sendAgain=form.querySelector('[data-signin-resend]');
        let stage='';
        const showStep=(next,message='')=>{
          stage=next;
          proof.hidden=!stage;
          proof.querySelector('[data-signin-info]').textContent=message;
          proof.querySelector('[data-signin-fields]').hidden=stage!=='verify';
          codeInput.disabled=stage!=='verify';codeInput.required=!codeInput.disabled;
          codeInput.value='';
          if(!stage){remember.checked=false;delete remember.dataset.sent;}
          submit.textContent=stage==='send'?'Wyślij kod na e-mail':stage==='verify'?'Potwierdź i zaloguj':register?'Utwórz konto':'Zaloguj';
          if(stage==='verify')codeInput.focus();
          else if(stage)proof.scrollIntoView({block:'nearest'});
        };
        sendAgain.addEventListener('click',()=>{
          if(submit.disabled)return;
          showStep('send','Prośba o nowy kod…');form.requestSubmit(submit);
        });
        const clearStep=()=>{if(stage)showStep('');};
        form.email.addEventListener('input',clearStep);
        passwordInput.addEventListener('input',clearStep);
        dialog.addEventListener('close',clearStep);
        form.addEventListener('reset',clearStep);
        const passwordRules=dialog.querySelector('#aio-auth-password-rules');
        passwordInput.addEventListener('input',()=>passwordInput.setCustomValidity(''));
        passwordInput.addEventListener('invalid',()=>{
          if(register && passwordInput.value.length>0 && passwordInput.value.length<10){
            passwordInput.setCustomValidity('Hasło jest za krótkie. Wpisz co najmniej 10 znaków.');
          }
        });
        toggle.addEventListener('click',()=>{
          clearStep();register=!register;regWrap.hidden=!register;rulesWrap.hidden=!register;rulesCheck.required=register;if(!register)rulesCheck.checked=false;
          if(!register)rulesWrap.querySelector('details').open=false;
          submit.textContent=register?'Utwórz konto':'Zaloguj';
          toggle.textContent=register?'Mam już konto':'Utwórz konto';
          passwordRules.hidden=!register;
          passwordInput.autocomplete=register?'new-password':'current-password';
          passwordInput.setCustomValidity('');
          if(register){
            passwordInput.maxLength=200;
            passwordInput.setAttribute('aria-describedby',passwordRules.id);
          }else{
            passwordInput.removeAttribute('maxlength');
            passwordInput.removeAttribute('aria-describedby');
          }
          form.querySelector('[name="displayName"]').required=register;
          if(register)void setupTurnstile();else turnstileWrap.hidden=true;
        });
        dialog.querySelector('.community-dialog-close').addEventListener('click',()=>dialog.close());
        dialog.querySelector('[data-forgot-password]').addEventListener('click',()=>{const email=form.email.value.trim();dialog.close();this.openPasswordReset(email);});
        dialog.querySelector('[data-have-reset-code]').addEventListener('click',()=>{
          dialog.close();
          this.openPasswordResetConfirm();
        });
        form.addEventListener('submit',async e=>{
          e.preventDefault();
          const button=submit;if(button.disabled)return;button.disabled=true;toggle.disabled=true;
          const errorBox=dialog.querySelector('[data-aio-auth-error]');
          errorBox.hidden=true;errorBox.textContent='';
          try{
            const email=form.email.value.trim(), password=form.password.value;
            if(register && (password.length<10 || password.length>200)){
              passwordInput.setCustomValidity(password.length<10?'Hasło musi mieć co najmniej 10 znaków.':'Hasło jest za długie. Wybierz krótsze.');
              passwordInput.reportValidity();
              return;
            }
            const d=await this.auth(register?'register':'login',{
              ...(!register&&stage==='send'?{sendLoginCode:true}:{}),
              ...(!register&&stage==='verify'?{loginCode:codeInput.value,rememberLogin:remember.checked}:{}),
              email,password,displayName:form.displayName.value.trim(),acceptedRules:register&&rulesCheck.checked,rulesVersion:register?rulesCheck.dataset.rulesVersion:'',turnstileToken:(register&&turnstileWidgetId!==null&&window.turnstile)?window.turnstile.getResponse(turnstileWidgetId):''
            });
            if(d.message_ack_required===true){
              form.reset();
              dialog.close();
              // Render the private, server-protected dialog before publishing login events.
              location.replace('/konto');
              return;
            }
            this.user=d.user;this.profile=d.user;
            this.emailVerified=!d.email_verification_required;
            this.renderAccountBars();
            // AIO_SECURITY_AUDIT_20261202: show once per explicit successful authentication, not per page visit.
            window.alert("AIO TunerHub — zasady bezpieczeństwa\n\nObowiązuje zasada: jeden użytkownik — jedno konto. Na koncie użytkownika działa jedna sesja. Kolejne udane logowanie kończy poprzednią sesję. Obchodzenie zabezpieczeń i limitów, tworzenie lub używanie dodatkowych kont oraz korzystanie z VPN, proxy lub Tor w celu uzyskania dostępu do serwisu jest niedozwolone. W przypadku potwierdzonego naruszenia dostęp do konta zostanie zablokowany do czasu usunięcia naruszenia i wyjaśnienia sprawy z administracją.\n\nJeżeli połączenie zostało błędnie rozpoznane albo potrzebujesz pomocy, skorzystaj z formularza kontaktowego lub odwołania. Nie zakładaj kolejnego konta."+(d.security_warning?"\n\nInformacja o dostępie: "+d.security_warning:""));
            // AIO_USERNAME_PROTECTION_V1_2_20261118: od razu po zalogowaniu pokaż obowiązkową zmianę nazwy.
            if(d.username_rename_required===true){
              try{dialog.close();}catch(_){/* kolejny modal otworzy skrypt nazw */}
              form.reset();
              document.dispatchEvent(new CustomEvent('aio-username-rename-login',{detail:{required:true}}));
              if(window.AIOUsernamePolicyV12?.check)void window.AIOUsernamePolicyV12.check();
              return;
            }
            if(d.email_verification_required){
              dialog.querySelector('[data-aio-auth-message]').textContent=d.verification_mail_sent===false
                ?'Konto utworzone, lecz wiadomość nie została wysłana. Skontaktuj się z administratorem lub spróbuj ponownie za kilka minut.'
                :'Aby korzystać z konta i pobierać pliki, potwierdź link wysłany na e-mail. Jeśli wiadomość nie dotarła, użyj przycisku poniżej.';
              resend.hidden=false;
              form.reset();
              this.showToast('Sprawdź skrzynkę e-mail i potwierdź adres.','success');
              return;
            }
            dialog.close();form.reset();
            document.dispatchEvent(new CustomEvent('aio-community-auth',{detail:{user:this.user,profile:this.profile}}));
            this.showToast(d.user?.is_owner?'Zalogowano jako właściciel / administrator AIO.':'Zalogowano.','success');
          }catch(err){
            if(register&&turnstileWidgetId!==null&&window.turnstile)window.turnstile.reset(turnstileWidgetId);
            if(!register&&err?.code?.startsWith('AIO_LOGIN_CODE_')){
              const retry=err.code==='AIO_LOGIN_CODE_RETRY'||err.code==='AIO_LOGIN_CODE_SENT';
              const retain=(err.code==='AIO_LOGIN_CODE_LIMIT'||err.code==='AIO_LOGIN_CODE_UNAVAILABLE')&&remember.dataset.sent==='yes';
              if(err.code==='AIO_LOGIN_CODE_SENT')remember.dataset.sent='yes';
              if(err.code==='AIO_LOGIN_CODE_REQUIRED')delete remember.dataset.sent;
              showStep(retry||retain?'verify':'send',err.code==='AIO_LOGIN_CODE_REQUIRED'
                ?(err.message.includes('wygasł')?err.message:'Aby chronić płatny dostęp, potwierdź logowanie kodem z e-maila. Poprzednia sesja zakończy się dopiero po udanym logowaniu.')
                :err.message);
              return;
            }
            if(err?.code==='AIO_REVIEW_BLOCK'){
              form.reset();form.hidden=true;form.style.display='none';
              const notice=dialog.querySelector('[data-aio-ip-refused]');
              notice.querySelector('[data-aio-ip-refused-title]').textContent='Dostęp wstrzymany do weryfikacji';
              notice.querySelector('[data-aio-ip-refused-reason]').textContent=
                AIO_PUBLIC_BLOCK_NOTICE;
              const appeal=notice.querySelector('a[href^="/contact.html"]');
              if(appeal){appeal.href='/appeal.html#porzadkowanie-kont';appeal.textContent='Sprawdź powód blokady i dostępne działania';}
              notice.hidden=false;notice.style.display='block';
              notice.querySelector('[data-aio-ip-refused-title]').focus();
            }else if(err?.code==='AIO_VPN_CONNECTION'||err?.code==='AIO_NETWORK_RETRY'){
              errorBox.textContent=err.message+' ';
              const contact=document.createElement('a');
              contact.href='/contact.html?topic=account-security';
              contact.textContent='Kontakt z administracją';errorBox.append(contact);
              errorBox.setAttribute('role','alert');errorBox.hidden=false;
            }else if((err?.code==='AIO_ACCESS_RESTRICTED'||err?.code==='AIO_IP_POLICY')){
              // No session was created by the server. Replace the entire login form
              // with a readable refusal notice inside the active modal top layer.
              form.reset();form.hidden=true;form.style.display='none';
              const notice=dialog.querySelector('[data-aio-ip-refused]');
              notice.querySelector('[data-aio-ip-refused-reason]').textContent=
                (register?'Nie można obecnie zakończyć rejestracji. Jeśli potrzebujesz wyjaśnień, skontaktuj się z administracją.':AIO_PUBLIC_BLOCK_NOTICE);
              notice.hidden=false;notice.style.display='block';
              notice.querySelector('[data-aio-ip-refused-title]').focus();
            }else{
              errorBox.textContent=this.friendlyError(err);
               if (/konto.{0,60}zablokowan|dostęp.{0,60}(wstrzyman|ograniczon)/i.test(errorBox.textContent)) {
                 const contact=document.createElement('a');
                 contact.href='/contact.html?topic=account-security';
                 contact.textContent='Skontaktuj się z nami';
                 contact.style.cssText='display:block;margin-top:10px;color:#d3f7ff;text-decoration:underline;font-weight:700;';
                 errorBox.appendChild(contact);
               }
               errorBox.hidden=false;errorBox.scrollIntoView({block:'nearest',behavior:'auto'});
            }
          }
          finally{button.disabled=false;toggle.disabled=false;}
        });
      }
      const refused=dialog.querySelector('[data-aio-ip-refused]');
      if(refused){refused.hidden=true;refused.style.display='none';}
      const authForm=dialog.querySelector('[data-aio-auth-form]');
      if(authForm){authForm.hidden=false;authForm.style.display='';}
      const errBox=dialog.querySelector('[data-aio-auth-error]');
      if(errBox){errBox.hidden=true;errBox.textContent='';}
      const msg=dialog.querySelector('[data-aio-auth-message]');
      if(msg&&message)msg.textContent=message;
      if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
    },

    openPasswordReset(prefill=''){
      let dialog=document.querySelector('[data-aio-reset-request-dialog]');
      if(!dialog){
        dialog=document.createElement('dialog');
        dialog.setAttribute('data-aio-reset-request-dialog','');
        dialog.className='community-dialog';
        dialog.innerHTML=`
          <form class="community-dialog-card" data-aio-reset-request-form>
            <button class="community-dialog-close" type="button" aria-label="Zamknij">✕</button>
            <p class="eyebrow">Społeczność AIO</p>
            <h2>Nie pamiętam hasła</h2>
            <p class="community-side-note">
              Podaj e-mail użyty przy rejestracji. Jeśli konto istnieje, a adres został potwierdzony,
              otrzymasz jednorazowy kod e-mailem. W wyjątkowych przypadkach sprawa trafi do administracji.
            </p>
            <div class="community-field">
              <label>E-mail</label>
              <input type="email" name="email" required autocomplete="email">
            </div>
            <div data-aio-reset-turnstile-wrap hidden>
              <div data-aio-reset-turnstile-widget></div>
              <small>Potwierdź formularz przed wysłaniem prośby.</small>
            </div>
            <div class="community-form-actions">
              <button class="button" type="button" data-reset-have-code>Mam już kod</button>
              <button class="button primary" type="submit">Wyślij prośbę</button>
            </div>
          </form>`;
        document.body.appendChild(dialog);
        const form=dialog.querySelector('[data-aio-reset-request-form]');
        dialog.querySelector('.community-dialog-close').onclick=()=>dialog.close();
        dialog.querySelector('[data-reset-have-code]').onclick=()=>{
          dialog.close();
          this.openPasswordResetConfirm();
        };
        // AIO_AUTO_RESET_WP_V1: Turnstile on password reset requests, same site key as signup.
        const resetTurnstileWrap=dialog.querySelector('[data-aio-reset-turnstile-wrap]');
        let resetWidgetId=null,resetInitPromise=null;
        const initResetTurnstile=()=>{
          if(resetInitPromise)return resetInitPromise;
          resetInitPromise=(async()=>{
            const response=await fetch('/api/aio-multikonta-public-v2',{credentials:'include',cache:'no-store'});
            const cfg=await response.json();
            if(!response.ok||!cfg.ok)throw new Error('Weryfikacja formularza jest niedostępna.');
            if(!cfg.turnstile_enabled){resetTurnstileWrap.hidden=true;return;}
            resetTurnstileWrap.hidden=false;
            if(!window.turnstile){await new Promise((resolve,reject)=>{
              const script=document.createElement('script');
              script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
              script.async=true;script.onload=resolve;
              script.onerror=()=>reject(new Error('Nie udało się uruchomić zabezpieczenia formularza.'));
              document.head.appendChild(script);
            });}
            resetWidgetId=window.turnstile.render(
              resetTurnstileWrap.querySelector('[data-aio-reset-turnstile-widget]'),
              {sitekey:cfg.site_key,theme:'auto'});
          })().catch(e=>{resetInitPromise=null;resetTurnstileWrap.hidden=false;
            resetTurnstileWrap.querySelector('small').textContent=e.message;
            throw e;
          });
          return resetInitPromise;
        };
        void initResetTurnstile().catch(()=>{});
        form.addEventListener('submit',async e=>{
          e.preventDefault();
          const button=form.querySelector('[type="submit"]');
          button.disabled=true;
          button.textContent='Wysyłam…';
          try{
            await initResetTurnstile();
            const proof=resetWidgetId!==null?String(window.turnstile?.getResponse(resetWidgetId)||''):'';
            if(resetWidgetId!==null&&!proof)throw new Error('Potwierdź zabezpieczenie formularza.');
            await this.auth('request_reset',{email:form.email.value.trim(),turnstileToken:proof});
            dialog.close();
            this.showToast('Jeżeli konto istnieje i adres jest zweryfikowany, sprawdź e-mail. W wyjątkowych przypadkach skontaktuje się z Tobą administrator.','success');
          }catch(err){
            this.showToast(this.friendlyError(err),'error');
          }finally{
            button.disabled=false;
            button.textContent='Wyślij prośbę';
            if(resetWidgetId!==null && window.turnstile){
              try{window.turnstile.reset(resetWidgetId);}catch(_){}
            }
          }
        });
      }
      const input=dialog.querySelector('input[name="email"]');
      input.value=prefill||'';
      if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
      setTimeout(()=>input.focus(),0);
    },

    openPasswordResetConfirm(){
      let dialog=document.querySelector('[data-aio-reset-confirm-dialog]');
      if(!dialog){
        dialog=document.createElement('dialog');
        dialog.setAttribute('data-aio-reset-confirm-dialog','');
        dialog.className='community-dialog';
        dialog.innerHTML=`
          <form class="community-dialog-card" data-aio-reset-confirm-form>
            <button class="community-dialog-close" type="button" aria-label="Zamknij">✕</button>
            <p class="eyebrow">Społeczność AIO</p>
            <h2>Ustaw nowe hasło</h2>
            <p class="community-side-note">
              Wpisz jednorazowy kod otrzymany e-mailem lub od administratora. Kod jest jednorazowy; sprawdź czas ważności w wiadomości.
            </p>
            <div class="community-field">
              <label>Kod resetu</label>
              <input type="text" name="code" required minlength="8" maxlength="80" autocomplete="one-time-code" autocapitalize="none" spellcheck="false">
            </div>
            <div class="community-field">
              <label>Nowe hasło</label>
              <input type="password" name="password" required minlength="10" autocomplete="new-password">
            </div>
            <div class="community-field">
              <label>Powtórz nowe hasło</label>
              <input type="password" name="password2" required minlength="10" autocomplete="new-password">
            </div>
            <div class="community-form-actions">
              <button class="button primary" type="submit">Zmień hasło</button>
            </div>
          </form>`;
        document.body.appendChild(dialog);
        dialog.querySelector('.community-dialog-close').onclick=()=>dialog.close();
        const form=dialog.querySelector('[data-aio-reset-confirm-form]');
        form.addEventListener('submit',async e=>{
          e.preventDefault();
          if(form.password.value!==form.password2.value){
            this.showToast('Podane hasła nie są identyczne.','error');
            return;
          }
          const button=form.querySelector('[type="submit"]');
          button.disabled=true;
          button.textContent='Zmieniam…';
          try{
            await this.auth('reset_password',{
              code:form.code.value.trim(),
              password:form.password.value
            });
            dialog.close();
            form.reset();
            this.showToast('Hasło zostało zmienione. Zaloguj się nowym hasłem.','success');
            this.openAuth('Hasło zostało zmienione. Możesz się teraz zalogować.');
          }catch(err){
            this.showToast(this.friendlyError(err),'error');
          }finally{
            button.disabled=false;
            button.textContent='Zmień hasło';
          }
        });
      }
      if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
      setTimeout(()=>dialog.querySelector('input[name="code"]').focus(),0);
    },

    renderAccountBars(error){
      document.querySelectorAll('[data-community-account]').forEach(bar=>{
        bar.classList.toggle('is-guest',!this.user);
        const main=bar.querySelector('[data-community-account-main]');
        const actions=bar.querySelector('[data-community-account-actions]');
        if(!main||!actions)return;
        if(this.user){
          main.innerHTML=this.avatarHtml(this.profile,this.profile?.display_name,false)+
            `<div class="community-account-copy"><strong>${this.escape(this.profile?.display_name||'Użytkownik')}</strong><small>${this.escape(this.roleLabel(this.profile?.role||'user'))}</small></div>`;
          actions.innerHTML=`<a class="button" href="profile.html?id=${this.escapeAttr(this.user.id)}">Profil</a>`+
            (this.isAdmin()?'<a class="button" href="/owner-hub">Centrum właściciela</a>':'')+
            '<button class="button" type="button" data-community-logout>Wyloguj</button>';
        }else{
          main.innerHTML='<span class="community-avatar">AIO</span><div class="community-account-copy"><strong>Społeczność AIO</strong><small>'+
            (error?'Społeczność jest chwilowo niedostępna':'Zaloguj się, aby czytać i publikować')+'</small></div>';
          actions.innerHTML='<button class="button primary" type="button" data-community-login>Zaloguj się / utwórz konto</button>';
        }
      });
    },

    requireAuth(message){
      if(this.user)return true;
      this.openAuth(message||'Zaloguj się, aby skorzystać z tej funkcji.');
      return false;
    },
    isAdmin(){return Boolean(this.profile&&this.profile.is_owner===true);},
    isOwner(id){return Boolean(this.user&&id&&this.user.id===id);},
    isBanned(){return Boolean(this.profile?.banned_until&&Date.parse(this.profile.banned_until)>Date.now());},

    async uploadMedia(file,kind='post'){
      if(!file)throw new Error('Nie wybrano pliku.');
      const compressed=await this.compressImage(file,kind==='avatar'?512:1600,kind==='avatar'?0.8:0.82);
      const fd=new FormData();fd.append('file',compressed,compressed.name||file.name);fd.append('kind',kind);
      const r=await fetch('/api/community-media',{method:'POST',credentials:'include',body:fd});
      const d=await r.json().catch(()=>({ok:false,error:'Błąd wysyłania obrazu.'}));
      if(!r.ok||d.ok===false)throw new Error(d.error||'Błąd wysyłania obrazu.');
      return d;
    },
    async compressImage(file,maxEdge=1600,quality=.82){
      if(!/^image\/(jpeg|png|webp)$/i.test(file.type)||file.size<450000)return file;
      try{
        const bmp=await createImageBitmap(file);
        let w=bmp.width,h=bmp.height;
        const scale=Math.min(1,maxEdge/Math.max(w,h));w=Math.max(1,Math.round(w*scale));h=Math.max(1,Math.round(h*scale));
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
        canvas.getContext('2d').drawImage(bmp,0,0,w,h);
        const blob=await new Promise(res=>canvas.toBlob(res,'image/webp',quality));
        if(!blob)return file;
        return new File([blob],(file.name.replace(/\.[^.]+$/,'')||'image')+'.webp',{type:'image/webp'});
      }catch(_){return file;}
    },

    category(id){return (this.config?.categories||[]).find(x=>x.id===id)||{id:'inne',label:'Inne',icon:'💬'};},
    postType(id){return (this.config?.postTypes||[]).find(x=>x.id===id)||{id:'problem',label:'Problem / pytanie',icon:'❓'};},
    roleLabel(role){return role==='admin'?'Administrator':role==='moderator'?'Moderator':'Użytkownik';},
    escape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));},
    escapeAttr(value){return this.escape(value);},

    formatText(text,limit,publicLinks=false){
       let value=String(text||'');
       if(limit&&value.length>limit)value=value.slice(0,limit).trimEnd()+'…';
       // AIO_COMMUNITY_POSTS_V3_20261111: format ONLY escaped text chunks, never generated links.
       // HTML entered by users stays escaped; this is a deliberately small Markdown subset.
       const formatSafeText = chunk => this.escape(chunk).split(/\r?\n/).map(rawLine=>{
         let line=rawLine;
         line=line.replace(/`([^`\n]{1,300})`/g,'<code>$1</code>');
         line=line.replace(/\*\*([^*\n]{1,1000})\*\*/g,'<strong>$1</strong>');
         line=line.replace(/__([^_\n]{1,1000})__/g,'<u>$1</u>');
         line=line.replace(/~~([^~\n]{1,1000})~~/g,'<s>$1</s>');
         line=line.replace(/(^|[^*])\*([^*\n]{1,1000})\*(?!\*)/g,'$1<em>$2</em>');
         if(/^\s*#{1,3}\s+/.test(line))return '<strong class="aio-rich-heading">'+line.replace(/^\s*#{1,3}\s+/,'')+'</strong>';
         if(/^\s*[-•]\s+/.test(line))return '<span class="aio-rich-bullet">• '+line.replace(/^\s*[-•]\s+/,'')+'</span>';
         if(/^\s*>\s?/.test(line))return '<span class="aio-rich-quote">'+line.replace(/^\s*>\s?/,'')+'</span>';
         return line;
       }).join('\n');

      const pattern=/⟦AIO-LINK:(\d{1,5})⟧|(?:https?:\/\/|www\.)[^\s<>"']+|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:pl|com|net|org|eu|io|tv|dev|app|info|me)(?:\/[^\s<>"']*)?/gi;
      let html='';
      let last=0;
      let match;

      while((match=pattern.exec(value))!==null){
        html+=formatSafeText(value.slice(last,match.index));

        if(match[1]){
          const token='post-slot-'+match[1];
          // A separate line ending in "tylko VIP" labels a masked link. Access is enforced by the API and file server.
          const vipLabel=/tylko VIP(?:\*\*)?[ \t]*\r?\n[ \t]*$/i.test(value.slice(Math.max(0,match.index-120),match.index));
          html+='<a class="community-link community-link-protected" href="#aio-community-link" '+
            'data-community-link-token="'+token+'" rel="nofollow ugc">'+
            (vipLabel?'🔒 Otwórz link (tylko VIP)':'🔒 Otwórz link (VIP / 7 dni)')+'</a>';
          last=match.index+match[0].length;
          continue;
        }
        let shown=match[0];
        let trailing='';
        while(/[.,;:!?\)\]\}]+$/.test(shown)){
          trailing=shown.slice(-1)+trailing;
          shown=shown.slice(0,-1);
        }

        const href=/^https?:\/\//i.test(shown)?shown:'https://'+shown;
        // Na czacie: jawne linki bez platnosci i bez AIO Access.
        // Inne sekcje zachowuja swoj dotychczasowy mechanizm.
        if(publicLinks){
          html+='<a class="community-link" href="'+this.escapeAttr(href)+'" '+
            'data-support-bypass="true" target="_blank" rel="noopener noreferrer nofollow ugc">'+
            this.escape(shown)+'</a>'+this.escape(trailing);
          last=match.index+match[0].length;
          continue;
        }
        const token=storeProtectedCommunityLink(href);
        const masked=maskCommunityLink(href);

        html+='<a class="community-link community-link-protected" '+
          'href="#aio-community-link" '+
          'data-community-link-token="'+this.escapeAttr(token)+'" '+
          'title="Link chroniony — kliknij, aby otworzyć" '+
          'rel="nofollow ugc"><span>'+this.escape(masked)+
          '</span><b aria-hidden="true">↗</b></a>'+this.escape(trailing);

        last=match.index+match[0].length;
      }

      html+=formatSafeText(value.slice(last));
      return html.replace(/\r?\n/g,'<br>');
    },

    timeAgo(value){
      const t=Date.parse(value);if(!t)return '';
      const s=Math.floor((Date.now()-t)/1000);
      if(s<60)return 'przed chwilą';if(s<3600)return Math.floor(s/60)+' min temu';if(s<86400)return Math.floor(s/3600)+' godz. temu';
      if(s<604800)return Math.floor(s/86400)+' dni temu';return new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium'}).format(new Date(t));
    },
    formatDate(value){const t=Date.parse(value);return t?new Intl.DateTimeFormat('pl-PL',{dateStyle:'medium',timeStyle:'short'}).format(new Date(t)):'';},
    characterLabel(n,max){return Number(n||0).toLocaleString('pl-PL')+' / '+Number(max||0).toLocaleString('pl-PL');},
    friendlyError(error){
       const raw=String(error?.message||error||'').replace(/^Error:\s*/,'').trim();
       if (/konto.{0,60}zablokowan/i.test(raw)) return 'Twoje konto zostało zablokowane. Jeśli uważasz to za pomyłkę, skontaktuj się z nami.';
       if (/adres e-mail.{0,80}zablokowan/i.test(raw)) return 'Nie można korzystać z tego adresu e-mail. Skontaktuj się z nami.';
       if (/Cloudflare|Supabase|\bD1\b|\bR2\b|backend|\/api\/|\/contact\.html|\bHTTP\s*[45]\d\d|SQL|stack|TypeError|ReferenceError|SyntaxError|AIO Security V\d|AIO_IP_POLICY/i.test(raw))
         return 'Nie udało się wykonać operacji. Spróbuj ponownie lub skontaktuj się z nami.';
       return raw.slice(0,350)||'Wystąpił problem. Spróbuj ponownie.';
     },
    avatarHtml(profile,name,link=true){
      const p=profile||{},label=this.escape(name||p.display_name||'Użytkownik'),src=p.avatar_url||'';
      const body=src?`<img class="community-avatar" src="${this.escapeAttr(src)}" alt="${label}" loading="lazy">`:`<span class="community-avatar">${this.escape((name||p.display_name||'A').slice(0,2).toUpperCase())}</span>`;
      return body;
    },
    showToast(message,type='info'){
      let box=document.querySelector('.community-toast-stack');
      if(!box){box=document.createElement('div');box.className='community-toast-stack';document.body.appendChild(box);}
      const el=document.createElement('div');el.className='community-toast '+type;el.textContent=String(message||'');box.appendChild(el);
      setTimeout(()=>el.remove(),4200);
    },
    showSetupError(error){this.showToast(this.friendlyError(error),'error');},
    openImage(src,alt){
      let d=document.querySelector('[data-community-image-dialog]');
      if(!d){d=document.createElement('dialog');d.className='community-image-dialog';d.setAttribute('data-community-image-dialog','');d.innerHTML='<button type="button" aria-label="Zamknij">✕</button><img alt="">';document.body.appendChild(d);d.querySelector('button').onclick=()=>d.close();}
      d.querySelector('img').src=src;d.querySelector('img').alt=alt||'Zdjęcie';d.showModal();
    },
    async preparePostMedia(post){return post;}
  };

  window.AIOCommunity=AIOCommunity;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>AIOCommunity.init());
  else AIOCommunity.init();
})();

/* AIO_USERNAME_PROTECTION_V1_20261118: owner-only branded names are checked server-side; UI only explains. */
(function(){const s=document.createElement('script');s.src='/assets/js/aio-username-policy-v1.js?v=20261119-v131'; /* AIO_USERNAME_PROTECTION_V1_3_1_20261119 */s.async=true;document.head.appendChild(s);})();

/* AIO_SOCIAL_REGISTRATION_V1_20261119: optional social login UI. */
(function(){
  if(document.querySelector('script[src*="aio-social-registration-v1.js"]'))return;
  const s=document.createElement('script');
  s.src='/assets/js/aio-social-registration-v1.js?v=20261206-oauth-ready';
  s.async=true;document.head.appendChild(s);
})();
