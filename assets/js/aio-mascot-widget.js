/* AIO AI GPT V2 — light, interactive page guide (NO remote calls) */
(function(){
  'use strict';
  if (window.__aioMascotWidgetLoaded) return;
  window.__aioMascotWidgetLoaded = true;

  const SEEN = 'aio_mascot_v2_intro_seen';
  const CHAT_DRAFT = 'aio_mascot_v2_chat_draft';
  const MOBILE_NUDGE_SEEN = 'aio_mascot_v3_mobile_nudge_seen';
  const isMobile = window.matchMedia && window.matchMedia('(max-width: 740px)').matches;
  const qs = (s,root=document) => root.querySelector(s);
  // AIO Mascot V2.1 routing & coverage fix: Cloudflare uses extensionless routes.
  const routeParts = location.pathname.toLowerCase().split('/').filter(Boolean);
  const routeSlug = routeParts.length ? routeParts[routeParts.length - 1] : 'index.html';
  const page = routeSlug.endsWith('.html') ? routeSlug : routeSlug + '.html';
  if (['community-admin.html','publisher.html','access.html','aio-connect-report.html','ai-chat.html','404.html'].includes(page)) return;
  if (document.body && document.body.dataset.aioMascot === 'off') return;

  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /* AIO Mascot Guide V2 (2026-10-14): context depends only on local page path. */
  const pageGuides = {
    'index.html': {
      greeting: 'Cześć! 👋 Pomogę Ci szybko znaleźć właściwy dział AIO.',
      links: [['Systemy','systems.html'], ['Wtyczki','plugins.html'], ['Listy kanałów','channel-lists.html']]
    },
    'systems.html': {
      greeting: 'Wybierasz system Enigma2? Sprawdź dokładny model tunera i instrukcję instalacji.',
      links: [['Pobieranie','downloads.html'], ['Instalacja image','guide-instalacja-image.html'], ['Poradniki','guides.html']],
      advice: ['Ważne przed instalacją', 'Obraz systemu musi być przeznaczony dokładnie dla modelu odbiornika. Smart Tuner pomaga dobrać rozwiązania, ale nie potwierdza zgodności obrazu.', 'Sprawdź model', 'smart-tuner.html']
    },
    'downloads.html': {
      greeting: 'Szukasz pliku? Najpierw sprawdź jego opis, przeznaczenie i wersję.',
      links: [['Systemy','systems.html'], ['Wtyczki','plugins.html'], ['Poradniki','guides.html']],
      advice: ['Wskazówka pobierania', 'Przed instalacją porównaj model odbiornika, wersję systemu i wymagania pliku. W razie wątpliwości zajrzyj do Smart Tunera.', 'Dobierz do tunera', 'smart-tuner.html']
    },
    'plugins.html': {
      greeting: 'Szukasz wtyczki? Sprawdź zgodność z wersją Pythona i swoim systemem.',
      links: [['Pobieranie','downloads.html'], ['Listy kanałów','channel-lists.html'], ['Poradniki','guides.html']]
    },
    'smart-tuner.html': {
      greeting: 'Wybierz model tunera, system i Python. Wynik pokaże, co wymaga potwierdzenia.',
      links: [['Wtyczki','plugins.html'], ['Systemy','systems.html'], ['Listy kanałów','channel-lists.html']]
    },
    'channel-lists.html': {
      greeting: 'Wybierasz listę kanałów? Sprawdź satelity, format bukietów i wykonaj backup.',
      links: [['Systemy','systems.html'], ['Wtyczki','plugins.html'], ['Poradniki','guides.html']]
    },
    'guides.html': {
      greeting: 'Tutaj znajdziesz poradniki Enigma2. Wybierz zadanie lub opisz problem.',
      links: [['Diagnostyka','errors.html'], ['Systemy','systems.html'], ['Pobieranie','downloads.html']]
    },
    'errors.html': {
      greeting: 'Co nie działa w tunerze? Zacznij od diagnostyki i najprostszych kroków.',
      links: [['Diagnostyka','guide-diagnostyka-enigma2.html'], ['Poradniki','guides.html'], ['Wtyczki','plugins.html']]
    },
    'community.html': {
      greeting: 'Potrzebujesz pomocy innych użytkowników? Zobacz wpisy lub zadaj pytanie.',
      links: [['Czat AIO','community-chat.html'], ['Poradniki','guides.html'], ['Pobieranie','downloads.html']]
    },
    'default': {
      greeting: 'Cześć! 👋 Jestem AIO. Wybierz dział lub wpisz pytanie do AI Chat.',
      links: [['Systemy','systems.html'], ['Wtyczki','plugins.html'], ['Poradniki','guides.html']]
    }
  };
  // Extra guidance for active public sections; specific pages take precedence.
  const sectionGuides = {
    'updates.html': {greeting:'Sprawdź aktualizacje projektów AIO i daty wydań.', links:[['Najnowsze pliki','downloads.html'],['Wtyczki','plugins.html'],['Systemy','systems.html']]},
    'news.html': {greeting:'Tutaj znajdziesz informacje i nowości AIO.', links:[['Aktualizacje','updates.html'],['Pobieranie','downloads.html'],['Społeczność','community.html']]},
    'studio.html': {greeting:'Wybierz narzędzie AIO Studio albo przejdź do poradników.', links:[['Smart Tuner','smart-tuner.html'],['Poradniki','guides.html'],['Diagnostyka','errors.html']]},
    'one-liner.html': {greeting:'Przed uruchomieniem polecenia sprawdź jego przeznaczenie oraz system.', links:[['Poradniki','guides.html'],['Pobieranie','downloads.html'],['Wtyczki','plugins.html']]},
    'log-analyzer.html': {greeting:'Analizujesz logi? Sprawdź diagnostykę i usuń dane wrażliwe przed publikacją.', links:[['Diagnostyka','errors.html'],['Poradniki','guides.html'],['Społeczność','community.html']]},
    'my-tuner.html': {greeting:'Zapisz model odbiornika, aby szybciej dobierać rozwiązania w AIO.', links:[['Smart Tuner','smart-tuner.html'],['Systemy','systems.html'],['Wtyczki','plugins.html']]},
    'start-here.html': {greeting:'Nie wiesz, od czego zacząć? Wybierz system, poradnik albo Smart Tuner.', links:[['Smart Tuner','smart-tuner.html'],['Systemy','systems.html'],['Poradniki','guides.html']]},
    'android-apps.html': {greeting:'Poznaj aplikacje Android i sprawdź instrukcje instalacji.', links:[['Pobieranie','downloads.html'],['Wtyczki','plugins.html'],['Poradniki','guides.html']]},
    'windows-apps.html': {greeting:'Sprawdź, czy wybierasz wersję Windows x64 lub x86 odpowiednią dla komputera.', links:[['Pobieranie','downloads.html'],['Poradniki','guides.html'],['Smart Tuner','smart-tuner.html']]},
    'contact.html': {greeting:'Potrzebujesz kontaktu? Możesz też sprawdzić poradniki i Społeczność AIO.', links:[['Społeczność','community.html'],['Poradniki','guides.html'],['AI Chat','ai-chat.html']]},
    'qr-install.html': {greeting:'Skorzystaj z kodów QR i sprawdź, czy polecenie lub adres są poprawne.', links:[['Poradniki','guides.html'],['Systemy','systems.html'],['Wtyczki','plugins.html']]},
    'compatibility.html': {greeting:'Zgodność zależy od tunera, systemu i wersji Pythona.', links:[['Smart Tuner','smart-tuner.html'],['Wtyczki','plugins.html'],['Systemy','systems.html']]},
    'status.html': {greeting:'Sprawdź stan usług i plików AIO; w razie problemu zgłoś błąd.', links:[['Zgłoś błąd','report-error.html'],['Pobieranie','downloads.html'],['Poradniki','guides.html']]},
    'report-error.html': {greeting:'Opisz problem, model tunera i wersję systemu — to ułatwi pomoc.', links:[['Poradniki','guides.html'],['Diagnostyka','errors.html'],['Społeczność','community.html']]},
    'post.html': {greeting:'Czytasz wpis społeczności? Sprawdź też poradniki i inne aktualizacje.', links:[['Społeczność','community.html'],['Aktualizacje','updates.html'],['Poradniki','guides.html']]}
  };
  const familyGuide = /^(?:plugin-|skin-)/.test(page) ? pageGuides['plugins.html']
    : /^(?:guide-|help-)/.test(page) ? pageGuides['guides.html']
    : /^(?:app-)/.test(page) ? pageGuides['downloads.html']
    : /^(?:aio-|qr-|remote-|project-|error-)/.test(page) ? pageGuides['errors.html']
    : null;
  const guide = pageGuides[page] || sectionGuides[page] || familyGuide || pageGuides.default;
  const intro = [
    guide.greeting,
    'Użyj skrótów, aby przejść do odpowiedniego działu bez szukania po menu.',
    'Możesz też wpisać pytanie. Przeniosę je do AI Chat bez automatycznego wysyłania.'
  ];
  const shortcutSeen = new Set();
  const shortcuts = [...guide.links,
    ['Smart Tuner', 'smart-tuner.html'],
    ['AI Chat', 'ai-chat.html'],
    ['Społeczność', 'community.html']
  ].filter(([label,href]) => {
    if (shortcutSeen.has(href)) return false;
    shortcutSeen.add(href);
    return true;
  }).slice(0,6);
  const safeStore = {
    get(k){try{return sessionStorage.getItem(k)}catch(_){return null}},
    set(k,v){try{sessionStorage.setItem(k,v)}catch(_){}}
  };

  // Pose the original transparent artwork in a small canvas. Keep the
  // launcher, panel and accessible controls independent of the animation.
  function mascotGestures(avatar) {
    const figure = qs('[data-aio-mascot-figure]', avatar);
    const art = figure?.querySelector('img');
    const widget = avatar.closest('.aio-mascot-widget');
    const control = qs('[data-aio-mascot-motion]',widget);
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    if (!figure || !art || !control || motion.matches || navigator.connection?.saveData) return () => {};

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d',{alpha:true,willReadFrequently:true});
    if (!ctx || !figure.animate) return () => {};
    canvas.className = 'aio-mascot-gesture';
    canvas.setAttribute('aria-hidden','true');
    Object.assign(canvas.style,{
      position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',
      pointerEvents:'none',display:'none'
    });
    figure.append(canvas);

    const aw=460, ah=575, w=224, h=280;
    const px=aw/w, py=ah/h;
    const head=new Float32Array(w*h), hand=new Float32Array(w*h);
    const smooth=(a,b,x)=>{
      const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
      return t*t*(3-2*t);
    };
    const cycle = ['wave','nod','wink'];
    const pauseBetween = [14000,18000,21000];
    const pref = 'aio_mascot_gestures_paused';
    let paused=false, timer=0, next=0;
    try{paused=localStorage.getItem(pref)==='1';}catch(_){}
    let source, output, frameId=0, ready=false, bob=null, lastEnd=-Infinity;

    function prepare() {
      if(ready || art.naturalWidth!==aw || art.naturalHeight!==ah) return;
      canvas.width=w;canvas.height=h;
      ctx.drawImage(art,0,0,w,h);
      source=ctx.getImageData(0,0,w,h).data;
      output=ctx.createImageData(w,h);
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const sx=x*px, sy=y*py, i=y*w+x;
        const split=78 + 62*smooth(146,258,sy);
        head[i]=smooth(split,split+30,sx)*(1-smooth(242,301,sy));
        hand[i]=smooth(134,180,sy)*(1-smooth(255,329,sy))*(1-smooth(split-22,split+1,sx));
      }
      canvas.style.filter=getComputedStyle(art).filter;
      ready=true;
    }
    function rotate(x,y,cx,cy,angle) {
      const dx=x-cx,dy=y-cy,c=Math.cos(angle),s=Math.sin(angle);
      return [cx+c*dx+s*dy,cy-s*dx+c*dy];
    }
    function sample(sx,sy,d,k) {
      const x=Math.floor(sx),y=Math.floor(sy);
      if(x<0 || y<0 || x>=w-1 || y>=h-1) {
        d[k]=d[k+1]=d[k+2]=d[k+3]=0;return;
      }
      const fx=sx-x,fy=sy-y,i=(y*w+x)*4,j=i+w*4;
      const wa=(1-fx)*(1-fy)*source[i+3], wb=fx*(1-fy)*source[i+7];
      const wc=(1-fx)*fy*source[j+3], wd=fx*fy*source[j+7];
      const a=wa+wb+wc+wd;
      if(a<.3){d[k]=d[k+1]=d[k+2]=d[k+3]=0;return;}
      for(let c=0;c<3;c++)d[k+c]=(source[i+c]*wa+source[i+4+c]*wb+source[j+c]*wc+source[j+4+c]*wd)/a;
      d[k+3]=a;
    }
    function pose(nod,wave,wink) {
      const d=output.data;
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        const i=y*w+x,k=i*4;
        if(!head[i]&&!hand[i]&&(wink<.015||x<137||x>179||y>122)){
          d[k]=source[k];d[k+1]=source[k+1];d[k+2]=source[k+2];d[k+3]=source[k+3];continue;
        }
        let sx=x*px,sy=y*py;
        if(head[i]&&Math.abs(nod)>.001) [sx,sy]=rotate(sx,sy,223,277,nod*head[i]);
        if(hand[i]&&Math.abs(wave)>.001) [sx,sy]=rotate(sx,sy,95,307,wave*hand[i]);
        sample(sx/px,sy/py,d,k);
        // Flat LED visor: tuck the right eye behind a short curved blue eyelid.
        if(wink>.015&&d[k+3]>185&&sx>274&&sx<359&&sy>160&&sy<242){
          const dx=sx-319,dy=sy-199;
          const ex=.96*dx+.28*dy,ey=-.28*dx+.96*dy;
          const eye=Math.sqrt((ex/39)**2+(ey/36)**2);
          const shade=(1-smooth(.79,1.08,eye))*wink;
          const line=(1-smooth(1.0,4.6,Math.abs(ey-(-2+.010*ex*ex))))*(1-smooth(23,29,Math.abs(ex)));
          const glow=(1-smooth(3,10,Math.abs(ey-(-2+.010*ex*ex))))*(1-smooth(25,34,Math.abs(ex)));
          d[k]=d[k]*(1-shade)+shade*(6+55*line);
          d[k+1]=d[k+1]*(1-shade)+shade*(18+139*line+36*glow);
          d[k+2]=d[k+2]*(1-shade)+shade*(34+171*line+48*glow);
        }
      }
      ctx.putImageData(output,0,0);
    }
    function canPlay() {
      return ready&&!paused&&!motion.matches&&!document.hidden&&avatar.isConnected;
    }
    function clearIdle() { clearTimeout(timer);timer=0; }
    function schedule(delay=pauseBetween[next]) {
      clearIdle();
      if(!canPlay()||frameId) return;
      timer=setTimeout(()=>{
        timer=0;
        if(!canPlay())return;
        if(!avatar.getClientRects().length || document.activeElement?.matches('.aio-mascot-form textarea')) {
          schedule();return;
        }
        const kind=cycle[next];
        if(play(kind))next=(next+1)%cycle.length;
        else schedule();
      },delay);
    }
    function end() {
      cancelAnimationFrame(frameId);frameId=0;
      bob?.cancel();bob=null;
      art.style.visibility='';canvas.style.display='none';
      delete canvas.dataset.gesture;
      lastEnd=performance.now();
      schedule();
    }
    function play(kind) {
      if(!canPlay()||frameId||performance.now()-lastEnd<900||!avatar.getClientRects().length)return false;
      clearIdle();
      let first,last=-Infinity;
      const duration=({greet:3650,react:2300,wave:1550,nod:1250,wink:1000})[kind];
      canvas.dataset.gesture=kind;
      canvas.style.display='block';
      art.style.visibility='hidden';
      if(kind==='greet'||kind==='react') {
        bob=figure.animate([
          {transform:'translateY(0)'},{transform:'translateY(-3px)',offset:.23},
          {transform:'translateY(-1px)',offset:.72},{transform:'translateY(0)'}
        ],{duration,easing:'ease-in-out'});
      }
      const step=now=>{
        first??=now;
        if(!canPlay()||now-first>=duration){end();return;}
        if(now-last>=33){
          const p=(now-first)/duration;
          const all=kind==='greet'||kind==='react';
          const envelope=smooth(.04,.18,p)*(1-smooth(.62,.85,p));
          const nod=all||kind==='nod'?Math.sin(p*Math.PI*2)*.067*smooth(0,.14,p)*(1-smooth(.75,1,p)):0;
          const speed=all?8.6:5.1;
          const wave=all||kind==='wave'?(.072+.151*Math.sin(p*speed*Math.PI))*envelope:0;
          const blinkAt=kind==='greet' ? .69 : kind==='react' ? .43 : .47;
          const blinkWidth=kind==='wink' ? .16 : .045;
          const wink=all||kind==='wink'?smooth(blinkAt-blinkWidth,blinkAt,p)*(1-smooth(blinkAt+blinkWidth,blinkAt+blinkWidth*2.15,p)):0;
          pose(nod,wave,wink);last=now;
        }
        frameId=requestAnimationFrame(step);
      };
      pose(0,0,0);frameId=requestAnimationFrame(step);
      return true;
    }
    function syncControl() {
      control.hidden=!ready||motion.matches;
      control.textContent=paused?'Włącz gesty robocika':'Wstrzymaj gesty robocika';
    }
    function load() {
      try {
        prepare();
        if(!ready)return;
        art.style.animation='none';
        syncControl();
        if(canPlay()){
          timer=setTimeout(()=>{timer=0;if(!play('greet'))schedule();},700);
        }
      } catch (_) { clearIdle(); }
    }
    control.addEventListener('click',()=>{
      paused=!paused;
      try{localStorage.setItem(pref,paused?'1':'0');}catch(_){}
      syncControl();
      if(paused){clearIdle();if(frameId)end();}
      else schedule(1400);
    });
    if(art.complete)load();else art.addEventListener('load',load,{once:true});
    avatar.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')play('react');});
    avatar.addEventListener('focus',()=>{if(avatar.matches(':focus-visible'))play('react');});
    motion.addEventListener?.('change',()=>{
      syncControl();
      if(motion.matches){clearIdle();if(frameId)end();}
      else schedule();
    });
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){clearIdle();if(frameId)end();}
      else schedule();
    });
    return () => play('react');
  }

  function start(){
    if (qs('[data-aio-mascot-v2]')) return;
    const root = document.createElement('aside');
    root.className = 'aio-mascot-widget';
    root.setAttribute('data-aio-mascot-v2','');
    root.setAttribute('aria-label','Asystent nawigacji AIO');
    // Markup is constant. User input is never injected as HTML.
    root.innerHTML = `
      <button class="aio-mascot-avatar" type="button" aria-label="AIO: otwórz pomoc" aria-expanded="false" aria-controls="aio-mascot-panel-v2">
        <span class="aio-mascot-aura" aria-hidden="true"></span>
        <span data-aio-mascot-figure aria-hidden="true" style="position:relative;display:block;width:100%;height:100%">
          <img src="assets/mascot/aio-mascot-20261011-v2.webp" alt="" width="112" height="139" decoding="async">
        </span>
        <span class="aio-mascot-dot" aria-hidden="true"></span>
        <span class="aio-mascot-label" aria-hidden="true">AIO AI GPT</span>
      </button>
      <div class="aio-mascot-panel" id="aio-mascot-panel-v2" aria-hidden="true">
        <div class="aio-mascot-panel-head">
          <div><strong>AIO AI GPT</strong><span data-aio-mascot-context>Twój przewodnik po AIO TunerHub</span></div>
          <button class="aio-mascot-x" type="button" aria-label="Zwiń pomoc">×</button>
        </div>
        <p class="aio-mascot-message"><span data-aio-mascot-typed></span><span class="aio-mascot-cursor" aria-hidden="true"></span></p>
        <div class="aio-mascot-advice" data-aio-mascot-advice hidden>
          <strong data-aio-mascot-advice-title></strong>
          <p data-aio-mascot-advice-body></p>
          <a data-aio-mascot-advice-link></a>
        </div>
        <p class="aio-mascot-menu-label">Szybkie przejścia</p>
        <div class="aio-mascot-chips" data-aio-mascot-shortcuts></div>
        <form class="aio-mascot-form">
          <label for="aio-mascot-question">Masz pytanie?</label>
          <textarea id="aio-mascot-question" maxlength="800" rows="2" placeholder="Np. jak dodać EPG do IPTV?"></textarea>
          <button class="aio-mascot-send" type="submit">Przejdź z pytaniem do AI Chat <span aria-hidden="true">→</span></button>
        </form>
        <p class="aio-mascot-foot">Pytanie zostanie tylko wpisane w AI Chat — sam zdecydujesz, czy je wysłać.</p>
        <button class="aio-mascot-chip" style="margin-top:8px" type="button" data-aio-mascot-motion hidden>Wstrzymaj gesty robocika</button>
      </div>
      <button class="aio-mascot-mobile-nudge" type="button" aria-label="Cześć. Jestem tu, żeby pomóc. Dotknij, aby zacząć.">
        <strong>Cześć! 👋</strong><span>Jestem tu, żeby pomóc. Dotknij, aby zacząć.</span>
      </button>
      <span class="aio-mascot-sr-only" aria-live="polite" data-aio-mascot-live></span>
    `;
    document.body.appendChild(root);

    const avatar = qs('.aio-mascot-avatar',root);
    const react = mascotGestures(avatar);
    const panel = qs('.aio-mascot-panel',root);
    const typed = qs('[data-aio-mascot-typed]',root);
    const live = qs('[data-aio-mascot-live]',root);
    const form = qs('.aio-mascot-form',root);
    const question = qs('#aio-mascot-question',root);
    const chips = qs('[data-aio-mascot-shortcuts]',root);
    const close = qs('.aio-mascot-x',root);
    const nudge = qs('.aio-mascot-mobile-nudge',root);
    const contextLine = qs('[data-aio-mascot-context]',root);
    if (contextLine) {
      const titles = {
        'index.html':'Strona główna', 'systems.html':'Systemy Enigma2',
        'downloads.html':'Centrum pobierania', 'plugins.html':'Wtyczki',
        'guides.html':'Poradniki', 'smart-tuner.html':'Smart Tuner',
        'channel-lists.html':'Listy kanałów', 'errors.html':'Diagnostyka',
        'community.html':'Społeczność AIO', 'updates.html':'Aktualizacje',
        'news.html':'Nowości', 'studio.html':'AIO Studio',
        'one-liner.html':'One-Liner', 'log-analyzer.html':'Analiza logów',
        'my-tuner.html':'Mój tuner', 'start-here.html':'Pierwsze kroki'
      };
      let area = titles[page] || '';
      if (!area && /^(?:plugin-|skin-)/.test(page)) area = 'Wtyczki i skórki';
      if (!area && /^(?:guide-|help-)/.test(page)) area = 'Poradniki Enigma2';
      if (!area && /^(?:app-)/.test(page)) area = 'Aplikacje AIO';
      contextLine.textContent = area ? 'Przewodnik • ' + area : 'Twój przewodnik po AIO TunerHub';
    }

    // V2: make the safety note visible only on pages where a wrong file matters.
    const advice = qs('[data-aio-mascot-advice]',root);
    if (guide.advice && advice) {
      const [title,body,label,href] = guide.advice;
      qs('[data-aio-mascot-advice-title]',advice).textContent = title;
      qs('[data-aio-mascot-advice-body]',advice).textContent = body;
      const link = qs('[data-aio-mascot-advice-link]',advice);
      link.textContent = label + ' →';
      link.href = href; // Static, local links defined in pageGuides above.
      advice.hidden = false;
    }

    for (const [label,href] of shortcuts) {
      const a = document.createElement('a');
      a.href = href;
      a.className = 'aio-mascot-chip';
      a.textContent = label;
      chips.appendChild(a);
    }

    let msgIndex=0, typeTimer=null, cycleTimer=null, closeTimer=null, openingTimer=null, nudgeTimer=null;
    const clear = (id,kind='timeout') => {
      if(id!==null) { if(kind==='interval') clearInterval(id); else clearTimeout(id); }
    };
    function stopTimers(){
      clear(typeTimer,'interval');clear(cycleTimer);clear(closeTimer);clear(openingTimer);
      typeTimer=cycleTimer=closeTimer=openingTimer=null;
    }
    function hideNudge(){
      root.classList.remove('has-nudge');
      if(nudgeTimer!==null){clearTimeout(nudgeTimer);nudgeTimer=null;}
    }
    function showNudge(){
      if(!isMobile || root.classList.contains('is-open')) return;
      root.classList.add('has-nudge');
      hideNudgeTimerOnly();
      nudgeTimer=setTimeout(hideNudge,12000);
    }
    function hideNudgeTimerOnly(){
      if(nudgeTimer!==null){clearTimeout(nudgeTimer);nudgeTimer=null;}
    }
    function typeMessage(message){
      clear(typeTimer,'interval'); typeTimer=null;
      typed.textContent='';live.textContent='';
      if(reduceMotion){typed.textContent=message;live.textContent=message;return;}
      let i=0;
      typeTimer=setInterval(()=>{
        if(!root.classList.contains('is-open')){clear(typeTimer,'interval');typeTimer=null;return;}
        i=Math.min(i+2,message.length);
        typed.textContent=message.slice(0,i);
        if(i>=message.length){clear(typeTimer,'interval');typeTimer=null;live.textContent=message;}
      },39);
    }
    function isEditing(){return document.activeElement===question || question.value.trim().length>0;}
    function scheduleMessage(){
      clear(cycleTimer);
      cycleTimer=setTimeout(()=>{
        if(root.classList.contains('is-open') && !isEditing()){
          msgIndex=(msgIndex+1)%intro.length;
          typeMessage(intro[msgIndex]);
          scheduleMessage();
        }
      },7700);
    }
    function scheduleClose(){
      clear(closeTimer);
      closeTimer=setTimeout(()=>{
        if(root.classList.contains('is-open') && !isEditing() && !root.matches(':hover') && !root.contains(document.activeElement)) closePanel();
      },21000);
    }
    function openPanel(auto=false){
      if(root.classList.contains('is-open')) return;
      hideNudge();
      stopTimers();
      root.classList.add('is-open');
      avatar.setAttribute('aria-expanded','true');
      avatar.setAttribute('aria-label','AIO: zwiń pomoc');
      panel.setAttribute('aria-hidden','false');
      typeMessage(intro[msgIndex]);
      if(!isMobile){scheduleMessage();if(auto)scheduleClose();}
    }
    function closePanel(){
      if(!root.classList.contains('is-open')) return;
      stopTimers();
      root.classList.remove('is-open');
      avatar.setAttribute('aria-expanded','false');
      avatar.setAttribute('aria-label','AIO: otwórz pomoc');
      panel.setAttribute('aria-hidden','true');
      if(panel.contains(document.activeElement)) avatar.focus();
    }
    avatar.addEventListener('click',()=>{react();root.classList.contains('is-open')?closePanel():openPanel();});
    close.addEventListener('click',closePanel);
    nudge.addEventListener('click',()=>openPanel());
    document.addEventListener('keydown',e=>{if(e.key==='Escape') closePanel()});

    form.addEventListener('submit',e=>{
      e.preventDefault();
      const draft=question.value.trim();
      if(!draft){question.focus();return;}
      safeStore.set(CHAT_DRAFT,draft);
      location.assign('ai-chat.html');
    });
    question.addEventListener('input',()=>{clear(cycleTimer);clear(closeTimer);});
    question.addEventListener('focus',()=>{clear(cycleTimer);clear(closeTimer);});

    // Desktop: V2 behaviour is intentionally preserved, with the full welcome panel.
    // Mobile: only a small, dismissing teaser; the full panel opens after a tap.
    if(isMobile){
      if(!safeStore.get(MOBILE_NUDGE_SEEN)){
        safeStore.set(MOBILE_NUDGE_SEEN,'1');
        openingTimer=setTimeout(()=>{openingTimer=null;showNudge();},900);
      }
    } else if(page==='index.html' && !safeStore.get(SEEN)){
      safeStore.set(SEEN,'1');
      openingTimer=setTimeout(()=>{openingTimer=null;openPanel(true);},1100);
    }
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',start,{once:true});
  else start();
})();
