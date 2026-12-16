/* AIO Owner Center V1. Read-only dashboard; all permission checks are server-side. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  let latest = null;
  let pageOffset=0;
  let refreshRevision=0;
  const txt = (name, value) => { const node = $(name); if(node) node.textContent = String(value); };
  const fmt = n => Number(n || 0).toLocaleString('pl-PL');
  const date = v => { const n = new Date(v); return Number.isNaN(n.getTime()) ? String(v || '') : n.toLocaleString('pl-PL'); };
  function make(tag, value, className) {
    const n = document.createElement(tag);
    if (value !== undefined) n.textContent = String(value);
    if (className) n.className = className;
    return n;
  }
  function renderRows(parent, data, fields, empty) {
    parent.replaceChildren();
    if (!data.length) { parent.append(make('p',empty,'aoc-empty')); return; }
    const t = make('table');
    const head = make('thead'); const tr = make('tr');
    fields.forEach(col => tr.append(make('th',col.title)));
    head.append(tr); t.append(head);
    const body=make('tbody');
    for (const item of data) {
      const row=make('tr');
      for (const col of fields) row.append(make('td',col.view(item)));
      body.append(row);
    }
    t.append(body); parent.append(t);
  }
  async function retrieve() {
    const opts = new URLSearchParams({
      days:$('aoc-days').value,
      day:$('aoc-date').value,
      offset:String(pageOffset),
      file:$('aoc-file').value.trim().slice(0,80),
      user:$('aoc-user').value.trim().slice(0,80)
    });
    const r = await fetch('/api/owner-downloads?' + opts,{credentials:'include',cache:'no-store'});
    const data = await r.json().catch(()=>({}));
    if(!r.ok || !data.ok) throw Object.assign(new Error(data.error || 'Nie można odczytać statystyk.'),{status:r.status});
    return data;
  }
  const labels={
    public_download_requested:'Żądanie FREE',public_download_completed:'Pobrano FREE',plugin_update_download:'W tym z tunera',
    protected_download_issued:'Wydano dostęp',protected_download_completed:'Pobrano chroniony',
    post_external_click:'Kliknięcie z posta',catalog_external_click:'Kliknięcie z katalogu',download_interrupted:'Przerwano',
    download_range_requested:'Żądanie fragmentu',download_range_completed:'Wysłano fragment',
    free_anon:'FREE bez sesji',free:'FREE',site:'Strona',tuner_client:'Tuner',unknown:'Nieustalone',
    owner:'Właściciel',grant:'7 dni',vip:'VIP',protected:'Chroniony',login_ok:'Logowanie',register_ok:'Rejestracja',
    session_vpn_restricted:'Sesja zakończona',login_vpn_restricted:'Logowanie odrzucone',
    profile:'Profil',strict:'Strict V4',ip:'IP V8',manual_ip:'Blokada IP',vpn:'VPN • połączenie',v6:'Anti-Abuse V6',
    multi:'Anti-Abuse • weryfikacja',paid:'Konto płatne',shared:'Wspólna sieć'
  };
  // Match the scheduled report's SHA-256 key (json.dumps with default spacing).
  // Build this file locally from the owner response, excluding network and profile data.
  async function exportClaims(modules){
    const csv=[['Moduł','Kod sprawy','Przypisania','Zachowaj','Do weryfikacji','Zakres']];
    for(const {name,source,rows} of modules){
      if(!rows){csv.push([name,'','','','','Brak źródła']);continue;}
      const partial=rows.length<Number(rows[0]?.total||0);
      const groups=new Map();
      for(const row of rows){
        const group=groups.get(row.user_id)||{count:0,keep:0,incomplete:false};
        group.count++;
        if(row.recommendation.startsWith('Zachowaj'))group.keep++;
        if(row.recommendation.includes('niepełne dane'))group.incomplete=true;
        groups.set(row.user_id,group);
      }
      if(!rows.length)csv.push([name,'',0,0,0,'Brak przypisań']);
      for(const [user,g] of groups){
        const input='["orphan_claim", ['+JSON.stringify(user)+', '+JSON.stringify(source)+'], []]';
        const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(input));
        const code=Array.from(new Uint8Array(digest,0,6),n=>n.toString(16).padStart(2,'0')).join('');
        csv.push([name,'AIO-'+code,g.count,g.keep,g.count-g.keep,
          partial?'Częściowy (limit wierszy)':g.incomplete?'Niepełne dane':'Wszystkie wiersze']);
      }
    }
    saveCsv(csv,'aio-ocena-przypisan');
  }
  function renderAudit(d){
    const area=$('aoc-v2-audit'),data=d.data;
    const label=v=>Object.hasOwn(labels,v)?labels[v]:v;
    area.replaceChildren(make('h2','Transfery, konta i blokady'));
    const kpis=make('div',undefined,'aoc-kpis');
    const card=(title,value)=>{
      const box=make('article');
      box.append(make('strong',value==null?'—':fmt(value)),make('span',title));kpis.append(box);
    };
    const total=(key,test)=>data.delivery?.reduce((sum,row)=>sum+(test(row)?Number(row[key]||0):0),0);
    card('Ukończone FREE',total('n',x=>x.event==='public_download_completed'));
    card('FREE bez ciasteczka sesji',total('n',x=>x.event==='public_download_completed'&&x.access==='free_anon'));
    card('Pakiety z tunera',total('n',x=>x.event==='plugin_update_download'));
    card('Ukończone chronione',total('n',x=>x.event==='protected_download_completed'));
    card('Wysłane bajty, w tym fragmenty',total('bytes',x=>x.event!=='plugin_update_download'));
    card('Przekierowania do paczek',total('n',x=>x.event==='public_download_requested'&&x.status===302));
    card('Przerwane transfery',total('n',x=>x.event==='download_interrupted'));
    card('Wnioski o usunięcie',data.deletion_requests?.length);
    area.append(kpis,make('p',d.note),make('p','Wyszukiwanie po pliku i koncie obejmuje historię wydań poniżej audytu.'));
    if(d.unavailable.length)area.append(make('p','Brak danych z części źródeł ('+d.unavailable.map(label).join(', ')+'). Wynik może być niepełny.'));
    const section=(title,rows,cols)=>{
      const details=make('details');
      details.append(make('summary',title+' ('+(rows?.length??'brak danych')+')'));area.append(details);
      const wrap=make('div');details.append(wrap);
      const view=(x,key)=>{
        const value=x[key];
        if(value==null||value===''||(key==='status'&&value===0))return '—';
        if(key==='email_status'){
          const sent={sent:'Serwer przyjął wiadomość',pending:'Oczekiwanie na wynik',disabled:'Brak potwierdzenia',paused:'Wysyłka wyłączona',
            failed:'Błąd wysyłki',error:'Błąd wysyłki',not_configured:'Brak konfiguracji',invalid_config:'Błędna konfiguracja'};
          return Object.hasOwn(sent,value)?sent[value]:'Brak potwierdzenia';
        }
        if(key==='status'&&value==='new')return 'Nowy';
        if(key==='status'&&value==='read')return 'Odczytany';
        if(key==='bytes'&&x.event==='plugin_update_download')return 'wliczone w pobrania';
        if(['n','bytes','declared_bytes'].includes(key))return fmt(value);
        if(['created_at','deleted_at','checked_at'].includes(key))return date(value);
        return ['event','access','source'].includes(key)?label(value):value;
      };
      renderRows(wrap,rows||[],cols.map(([title,key])=>({title,view:x=>view(x,key)})),rows?'Brak wpisów w tym zakresie.':'Źródło jest chwilowo niedostępne.');
      return details;
    };
    const stats=[['Zdarzenie','event'],['Dostęp','access'],['Źródło','source'],['HTTP','status'],['Liczba','n'],['Bajty','bytes']];
    section('Transfery i kliknięcia',data.delivery,stats);
    section('Pliki i materiały • do 500 wierszy',data.packages,[['Projekt lub materiał','project'],['Wersja','version'],['Plik','file'],...stats]);
    section('Odsłony materiałów • pierwsze 300 stron',data.views,[['Strona','path'],['Odsłony','n']]);
    section('Linki z postów według domeny',data.post_clicks,[['Post','title'],['ID','post_id'],['Domena','host'],['Kliknięcia','n']]);
    section('Zewnętrzne linki katalogu według domeny',data.catalog_clicks,[['Domena','host'],['Kliknięcia','n']]);
    section('Historia wydań i przekierowań',data.legacy_downloads,[['Odbiorca','audience'],['Dostęp','access_reason'],['HTTP','status_code'],['Liczba','n'],['Deklarowane bajty','declared_bytes']]);
    area.append(make('h3','Obsługa kont'));
    const queue=section('Wnioski do zatwierdzenia',data.deletion_requests,[['Konto','account_name'],['ID','account_id'],['Data','created_at'],['Status','status'],['Powiadomienie','email_status']]);
    if(data.deletion_requests?.length){
      queue.open=true;
      const link=make('a','Przejdź do Skrzynki AIO');link.href='/owner-hub#panel=inbox';link.target='_top';queue.append(link);
    }
    section('Usunięte konta • retencja 90 dni',data.deletions,[['Konto','account_name'],['ID','account_id'],['Wniosek','initiator'],['Wykonał','actor'],['Przyczyna','reason'],['Data','deleted_at']]);
    section('Aktywne ograniczenia według kont',d.blocks.map(x=>({...x,summary:x.modules.map(m=>label(m.kind)+(m.reason?' • '+m.reason:'')).join(' / ')})),[['Konto','name'],['ID','user_id'],['Moduły','summary']]);
    section('Anti-Abuse • blokady bez konta',data.anonymous,[['Przyczyna','reason'],['Aktywne','n']]);
    section('Dziennik bezpieczeństwa',data.logins,[['Typ','event'],['Liczba','n']]);
    area.append(make('h3','Sieć i logowania'));
    const mode=m=>m==='enforce'?'wymagana weryfikacja':'odmowa po rozpoznaniu';
    area.append(make('p','Rejestracja • '+mode(d.vpn.mode)+'. Logowanie • '+mode(d.vpn.login_mode)+'. Konfiguracja '+(d.vpn.ready?'gotowa.':'niepełna.')+' Skan historyczny nie przesądza o aktualnym połączeniu. Konto właściciela ma wyjątek administracyjny.'));
    const fields=[['Konto','name'],['Zdarzenie','event'],['Data','created_at'],['Szczegóły','detail']];
    section('Udane logowania i rejestracje • ostatnie 200',data.accepted,fields);
    section('Odmowy i zakończone sesje VPN, Tor, proxy lub relay',data.current_network_denials,fields);
    section('Historyczne skany sieci',data.vpn_history,[['Konto','name'],['Klasyfikacja','verdict'],['Data','checked_at']]);
    area.append(make('h3','Przypisania sieci bez profilu'),make('p','Każdy wiersz to przypisanie w danym module. Jedna sieć może wystąpić w obu modułach. Ocena nie usuwa wpisów ani nie zakłada blokad.'));
    const modules=[{name:'Strict V4',source:'Strict V4',rows:data.orphan_strict},
      {name:'IP V8',source:'IP Policy',rows:data.orphan_ip}];
    for(const {rows,name} of modules){
      const title=rows?name+' • zalecane do zachowania '+rows.filter(r=>r.recommendation.startsWith('Zachowaj')).length+' z '+rows.length+(rows.length<rows[0]?.total?' • pokazano pierwsze 500 z '+rows[0].total:''):name;
      section(title,rows,[['Ocena','recommendation'],['Skrót sieci','ref'],['ID profilu','user_id'],['Źródło','source'],['Data','created_at']]);
    }
    if(modules.some(m=>m.rows?.length)){
      const download=make('button','Pobierz ocenę przypisań (CSV)','button');
      download.type='button';
      const note=make('p','Plik zawiera kody spraw i liczby przypisań według modułu. Pomija nazwy kont, adresy IP i identyfikatory profili.');
      download.addEventListener('click',async()=>{
        download.disabled=true;
        try{await exportClaims(modules);}
        catch{note.textContent='Nie udało się utworzyć pliku z oceną przypisań.';}
        finally{download.disabled=false;}
      });
      area.append(download,note);
    }
  }
  async function retrieveAudit(days,revision){
    try{
      const r=await fetch('/api/aio-owner-audit-v2?days='+encodeURIComponent(days==='all'?90:days)+'&day='+encodeURIComponent($('aoc-date').value),{credentials:'include',cache:'no-store'});
      const d=await r.json();if(revision!==refreshRevision)return;
      if(!r.ok||!d.ok)throw Error('audit unavailable');renderAudit(d);
    }catch{if(revision===refreshRevision){let area=$('aoc-v2-audit');if(!area){area=make('section');area.id='aoc-v2-audit';$('aio-owner-downloads').prepend(area);}area.replaceChildren(make('p','Audyt kompleksowy chwilowo niedostępny.'));}}
  }
  function render(d) {
    latest=d;
    $('aio-owner-center').hidden=false;
    $('aio-owner-downloads').hidden=false;
    txt('aoc-issued',fmt(d.totals.issued));
    txt('aoc-account',fmt(d.totals.accounts));
    txt('aoc-guest',fmt(d.totals.guests));
    txt('aoc-active',d.totals.active_grants == null ? '—' : fmt(d.totals.active_grants));
    txt('aoc-summary','Zdarzenia pobierania ('+(d.day?'dzień UTC: '+d.day:d.all?'cała zachowana historia — 90 dni':'ostatnie '+d.days+' dni')+'): '+fmt(d.totals.issued)+
      '. Wydane pliki lub części: '+fmt(d.totals.direct)+'. Przekierowania do paczek: '+fmt(d.totals.handoffs)+
      '. Przekierowanie nie oznacza ukończonego pobrania.');
    const block=$('aoc-project-block'),views=d.project_views;
    if(block){
      block.hidden=!d.project_views_enabled;
      txt('aoc-project-period',views?views.since+' – '+views.until:'');
      renderRows($('aoc-project-views'),views?.rows||[],[
        {title:'Projekt',view:x=>x.name},
        {title:'Odsłony',view:x=>fmt(x.views)}
      ],views?'Brak odsłon projektów w tym okresie.':'Statystyki odwiedzin są chwilowo niedostępne.');
    }
    renderRows($('aoc-top-files'),d.files,[
      {title:'Plik',view:x=>x.file_name},
      {title:'Wydane pliki',view:x=>fmt(x.direct)},
      {title:'Przekierowania',view:x=>fmt(x.handoffs)}
    ],'Brak zapisanych zdarzeń w tym okresie.');
    renderRows($('aoc-top-users'),d.users,[
      {title:'Konto',view:x=>x.name||'Użytkownik'},
      {title:'Wydania',view:x=>fmt(x.n)}
    ],'Brak pobrań przypisanych do kont w tym okresie.');
    renderRows($('aoc-days-table'),d.daily,[
      {title:'Data (UTC)',view:x=>x.day},
      {title:'Wydane pliki',view:x=>fmt(x.direct)},
      {title:'Przekierowania',view:x=>fmt(x.handoffs)}
    ],'Brak danych dziennych.');
    const accessLabel=x=>x.status_code===302?'FREE — przekierowanie':x.access_reason==='public_author_plugin'?'FREE — wydanie pliku':x.access_reason==='vip'?'Konto — VIP (30 dni)':x.access_reason==='grant'?'Konto — dostęp po wsparciu (7 dni)':x.access_reason==='free_retry'?'Konto — darmowe wznowienie':x.audience==='account_free'?'Konto — darmowe (7 dni)':x.audience==='account_7d'?'Konto — rozszerzony dostęp (starszy wpis)':x.audience==='guest'?'Gość':'—';
    renderRows($('aoc-history'),d.events,[
      {title:'Data',view:x=>date(x.created_at)},
      {title:'Użytkownik',view:x=>x.user_name||'Brak powiązania'},
      {title:'Nazwa pliku',view:x=>x.file_name},
      {title:'Rodzaj',view:x=>accessLabel(x)},
      {title:'HTTP',view:x=>String(x.status_code)}
    ],'Nie odnotowano pobrań ani przekierowań dla wybranych filtrów.');
    const from=d.totals.issued?d.offset+1:0;
    const to=d.offset+d.events.length;
    txt('aoc-page-info','Wyświetlono '+from+'–'+to+' z '+fmt(d.totals.issued));
    $('aoc-prev').disabled=d.offset===0;
    $('aoc-next').disabled=!d.has_more;
  }
  async function confirmOwner() {
    try {
      const r=await fetch('/api/community-auth',{credentials:'include',cache:'no-store'});
      const d=await r.json();
      return r.ok && d.authenticated===true && d.user?.is_owner===true;
    } catch (_) { return false; }
  }
  async function refresh() {
    const b=$('aoc-refresh'),s=$('aoc-status');
    const revision=++refreshRevision;
    b.disabled=true;s.textContent='Ładuję dane…';
    try {
      const data=await retrieve();
      if(revision!==refreshRevision)return;
      render(data);s.textContent='Zaktualizowano: '+new Date().toLocaleString('pl-PL');void retrieveAudit($('aoc-days').value,revision);
    } catch(e) {
      if(revision!==refreshRevision)return;
      if(e.status===401 || e.status===403) {
        latest=null;
        $('aio-owner-center').hidden=true;
        $('aio-owner-downloads').hidden=true;
      } else {
        const panel=$('aio-owner-downloads');
        if(panel.hidden) {
          const owner=await confirmOwner();
          if(revision!==refreshRevision)return;
          if(owner) {
            panel.hidden=false;
            txt('aoc-summary','Serwer nie zwrócił historii pobrań.');
          }
        }
        if(!panel.hidden)void retrieveAudit($('aoc-days').value,revision);
        s.textContent='Nie można odczytać historii. Użyj „Odśwież”, aby spróbować ponownie.';
      }
    }
    finally {if(revision===refreshRevision)b.disabled=false;}
  }
  async function clearHistory(mode){
    const day=$('aoc-date').value;
    if(mode==='day' && !day){$('aoc-status').textContent='Najpierw wybierz konkretny dzień.';return;}
    const scope=mode==='day'?'z dnia '+day+' (UTC)':'CAŁĄ zachowaną historię pobierania';
    if(!confirm('Czy na pewno usunąć '+scope+'?\n\nNie będzie można przywrócić usuniętych wpisów. Zgłoszenia, decyzje i aktywne dostępy pozostaną bez zmian.'))return;
    const answer=prompt('Aby trwale usunąć historię, wpisz dokładnie: USUN');
    if(answer!=='USUN')return;
    const b=$('aoc-clear-'+mode); b.disabled=true;
    try{
      const r=await fetch('/api/owner-downloads',{method:'POST',credentials:'include',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action:'clear_download_history',mode,day,confirm:'USUN'})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok||!d.ok)throw Error(d.error||'Nie można wyczyścić historii.');
      pageOffset=0; await refresh();$('aoc-status').textContent='Usunięto '+fmt(d.deleted)+' wpisów. Dostępy i zgłoszenia pozostały bez zmian.';
    }catch(e){$('aoc-status').textContent='Błąd czyszczenia: '+e.message;}
    finally{b.disabled=false;}
  }
  function saveCsv(rows,basename){
    const csvCell=value=>'"'+String(value??'').replace(/"/g,'""').replace(/^[=+\-@]/,'\'$&')+'"';
    const csv='\uFEFF'+rows.map(row=>row.map(csvCell).join(';')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=make('a');a.href=url;a.download=basename+'-'+new Date().toISOString().slice(0,10)+'.csv';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function exportCsv() {
    if(!latest) return;
    const headers=['data_iso','uzytkownik','nazwa_pliku','rodzaj','uprawnienie','status_http'];
    const data=latest.events.map(x=>[
      x.created_at,x.user_name||'Brak powiązania',x.file_name,x.audience,x.access_reason||'',x.status_code
    ]);
    saveCsv([headers,...data],'aio-pobrania');
  }
  function goTab(tab) {
    const button=document.querySelector('[data-admin-tab="'+tab+'"]');
    if(button && !button.hidden){button.click();document.querySelector('[data-community-admin]')?.scrollIntoView({behavior:'smooth',block:'start'});}
  }
  function boot() {
    if (!$('aio-owner-center') || !$('aio-owner-downloads')) return;
    document.querySelectorAll('[data-aoc-tab]').forEach(b=>b.addEventListener('click',()=>goTab(b.dataset.aocTab)));
    $('aoc-refresh').addEventListener('click',()=>{pageOffset=0;void refresh();});
    $('aoc-days').addEventListener('change',()=>{pageOffset=0;$('aoc-date').value='';void refresh();});
    $('aoc-date').addEventListener('change',()=>{pageOffset=0;if($('aoc-date').value)$('aoc-days').value='all';void refresh();});
    $('aoc-prev').addEventListener('click',()=>{pageOffset=Math.max(0,pageOffset-100);void refresh();});
    $('aoc-next').addEventListener('click',()=>{if(latest?.has_more){pageOffset+=100;void refresh();}});
    $('aoc-clear-day').addEventListener('click',()=>void clearHistory('day'));
    $('aoc-clear-all').addEventListener('click',()=>void clearHistory('all'));
    $('aoc-file').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();pageOffset=0;refresh();}});
    $('aoc-user').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();pageOffset=0;refresh();}});
    $('aoc-export').addEventListener('click',exportCsv);
    refresh(); // 401/403 leaves private sections hidden.
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
