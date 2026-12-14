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
  function renderAudit(d){
    const target=$('aio-owner-downloads');let area=$('aoc-v2-audit');
    if(!area){area=make('section');area.id='aoc-v2-audit';target.prepend(area);}
    area.replaceChildren(make('h2','Audyt kompleksowy — transfery, konta i blokady'));
    area.append(make('p',d.note),make('p','VPN: rejestracja '+d.vpn.mode+', logowanie '+d.vpn.login_mode+', konfiguracja '+(d.vpn.ready?'gotowa':'niegotowa')));
    if(d.unavailable.length)area.append(make('p','Niedostępne źródła: '+d.unavailable.join(', ')));
    const section=(title,rows,cols)=>{
      const details=make('details');details.append(make('summary',title+' ('+(rows?.length??'brak danych')+')'));area.append(details);
      const wrap=make('div');wrap.style.overflowX='auto';details.append(wrap);
      renderRows(wrap,rows||[],cols.map(([title,key])=>({title,view:x=>key==='bytes'?(x[key]==null?'—':fmt(x[key])):x[key]??'—'})),'Brak zapisów w tym zakresie albo niedostępne źródło.');
    };
    section('Transfery obsłużone przez AIO',d.data.delivery,[['Zdarzenie','event'],['Dostęp','access'],['Źródło','source'],['Liczba','n'],['Bajty','bytes']]);
    section('Pakiety / wersje',d.data.packages,[['Projekt','project'],['Wersja','version'],['Zdarzenie','event'],['Liczba','n'],['Bajty','bytes']]);
    section('Historia wydań i przekierowań',d.data.legacy_downloads,[['Dostęp','audience'],['Powód','access_reason'],['HTTP','status_code'],['Liczba','n'],['Deklarowane bajty','declared_bytes']]);
    section('Kliknięcia zewnętrzne',[...(d.data.post_clicks||[]),...(d.data.catalog_clicks||[])],[['Typ','event'],['Liczba','n']]);
    section('Dziennik bezpieczeństwa',d.data.logins,[['Typ','event'],['Liczba','n']]);
    section('Wnioski oczekujące na zatwierdzenie',d.data.deletion_requests,[['Konto','account_name'],['ID','account_id'],['Data','created_at'],['Status','status']]);
    section('Usunięte konta — 90 dni retencji',d.data.deletions,[['Konto','account_name'],['ID','account_id'],['Źródło','source'],['Przyczyna','reason'],['Data','deleted_at']]);
    section('Aktywne blokady według kont',d.blocks.map(x=>({...x,summary:x.modules.map(m=>m.kind+': '+m.reason).join(' / ')})),[['Konto','name'],['ID','user_id'],['Moduły','summary']]);
    section('Osierocone Strict V4 — do weryfikacji',d.data.orphan_strict,[['ID','user_id'],['Źródło','source'],['Data','created_at']]);
    section('Osierocone IP Policy — do weryfikacji',d.data.orphan_ip,[['ID','user_id'],['Źródło','source'],['Data','created_at']]);
    section('Historyczne skany sieci (nie aktywne sesje)',d.data.vpn_history,[['Konto','name'],['Klasyfikacja','verdict'],['Data','checked_at']]);
    section('Odmowy logowania VPN',d.data.current_network_denials,[['Konto','name'],['Zdarzenie','event'],['Data','created_at'],['Szczegóły','detail']]);
  }
  async function retrieveAudit(days,revision){
    try{
      const r=await fetch('/api/aio-owner-audit-v2?days='+encodeURIComponent(days==='all'?90:days),{credentials:'include',cache:'no-store'});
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
      {title:'Użytkownik',view:x=>x.user_id ? (x.user_name||'Konto') : 'Anonimowo'},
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
  function exportCsv() {
    if(!latest) return;
    const headers=['data_iso','uzytkownik','nazwa_pliku','rodzaj','uprawnienie','status_http'];
    const csvCell=value=>'"'+String(value??'').replace(/"/g,'""').replace(/^[=+\-@]/,'\'$&')+'"';
    const data=latest.events.map(x=>[
      x.created_at,x.user_id?(x.user_name||'Konto'):'Gość',x.file_name,x.audience,x.access_reason||'',x.status_code
    ]);
    const csv='\uFEFF'+[headers,...data].map(row=>row.map(csvCell).join(';')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
    const a=make('a');a.href=url;a.download='aio-pobrania-'+new Date().toISOString().slice(0,10)+'.csv';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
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
