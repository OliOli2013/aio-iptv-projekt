/* AIO Owner Account Dashboard V3 — short, actionable owner-only account view.
 * Only read receipts are written here. Decisions, older messages and all management remain in /owner-hub.
 * All source APIs authorize the owner server-side; no entitlement is changed here.
 */
(()=>{'use strict';
  const administrativeView=new URLSearchParams(location.search).get('widok')==='administracja'||location.hash==='#aio-owner-attention-panel';
  if(!administrativeView)return;
  if(window.__aioOwnerAccountDashboardV3)return;
  window.__aioOwnerAccountDashboardV3=true;
  const AUTH='/api/community-auth';
  const ATTENTION='/api/aio-owner-attention';
  const INBOX='/api/list-inbox?scope=admin';
  const HEALTH='/api/aio-health';
  const FULL='/owner-hub';
  const SECURITY=new Set(['message-ack','session-alerts','security-holds','v6-blocks','ip-policy-blocks','ip-denials','ip-history-pending','anonymous-bursts','distributed-anonymous','security-intelligence']);
  const $=(selector,scope=document)=>scope.querySelector(selector);
  const el=(tag,cls,txt)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(txt!==undefined)x.textContent=String(txt);return x;};
  const fmt=iso=>{const n=Date.parse(iso||'');return Number.isFinite(n)?new Date(n).toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short'}):'';};
  const digits=n=>Math.max(0,Number(n)||0).toLocaleString('pl-PL');
  const safeHref=h=>/^\/(?:owner-hub(?:#panel=[a-z0-9-]+)?|aio-owner-cleanup-once#alerty|owner-support-intents\.html|aio-security-center\.html|aio-security-intelligence\.html|aio-list-upload\.html#aluAdmin)$/.test(String(h||''));
  const typed=(url,timeout=14000,body=null)=>{
    const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),timeout);
    return fetch(url,{credentials:'include',cache:'no-store',headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},
      ...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:ac.signal})
      .then(async r=>{const d=await r.json().catch(()=>null);return {status:r.status,ok:r.ok,data:d};})
      .finally(()=>clearTimeout(timer));
  };
  let root=null,owner=false,epoch=0,working=false,pending=false,last=0,ownerId="";
  let fields={};
  let currentAttentionItems=[];
  let latestSnapshot=null;
  /* Read/acknowledged OWNER BELL items: presentation only, never a D1 decision. */
  const READ_PREFIX='aio_owner_attention_read_v1:';
  const fingerprint=item=>String(item?.latest||'') || ('count:'+String(Math.max(0,Number(item?.count)||0)));
  const seenKey=()=>ownerId?READ_PREFIX+ownerId:'';
  const auditKey=()=>ownerId?'aio_owner_audit_read_v1:'+ownerId:'';
  const auditRevision=data=>/^[a-f0-9]{64}$/.test(data?.audit_revision||'')?data.audit_revision:'';
  function readSeen(){
    if(!seenKey())return {};
    try{const d=JSON.parse(localStorage.getItem(seenKey())||'{}');return d&&typeof d==='object'&&!Array.isArray(d)?d:{};}
    catch(_){return {};}
  }
  let saving=false,migrated=false;
  async function saveReads(items,includeAudit=false,legacy=false){
    if(!owner||!ownerId||!latestSnapshot||saving)return;
    const a=latestSnapshot[0]?.data,current=epoch,revision=includeAudit?auditRevision(a):'';
    const keys=[...items.flatMap(item=>item.read_keys||[]),...(includeAudit?a?.audit_keys||[]:[])];
    if(!a?.ok||(!items.length&&!revision))return;
    saving=true;
    fields.acknowledgeButton.disabled=fields.auditButton.disabled=true;
    try{
      if(a.server_reads){
        if(!keys.length)throw Error('Missing receipt keys');
        for(let i=0;i<keys.length;i+=800){
          const result=await typed(ATTENTION,20000,{action:'acknowledge',keys:keys.slice(i,i+800)});
          if(!owner||current!==epoch)return;
          if(result.status===401||result.status===403){reset();return;}
          if(!result.ok||!result.data?.ok||result.data.complete===false)throw Error('Incomplete acknowledgement');
        }
        // Other tabs also refresh. The account receipts work without browser storage.
        try{
          const data=readSeen();
          if(legacy){
            for(const item of items)if(data[item.id]===fingerprint(item))delete data[item.id];
            if(revision&&localStorage.getItem(auditKey())===revision)localStorage.removeItem(auditKey());
          }
          localStorage.setItem(seenKey(),JSON.stringify({...data,_sync:Date.now()}));
        }catch(_){}
      }else{
        // During a rolling deploy the previous API has no receipt keys.
        if(items.length){
          const data=readSeen();
          for(const item of items)data[item.id]=fingerprint(item);
          localStorage.setItem(seenKey(),JSON.stringify(data));
        }
        if(revision)localStorage.setItem(auditKey(),revision);
      }
      saving=false;
      document.dispatchEvent(new Event('aio-owner-attention-read-v1'));
      if(a.server_reads)await refresh(true);
      else showData(...latestSnapshot);
    }catch(_){
      if(!owner||current!==epoch||!root)return;
      saving=false;
      showData(...latestSnapshot);
      fields.state.textContent='Nie potwierdzono zapisu wszystkich odczytów. Odśwież pulpit i spróbuj ponownie.';
      fields.state.classList.add('aod3-warning');
    }
  }
  function acknowledge(){void saveReads(currentAttentionItems);}
  function acknowledgeAudit(){if(!fields.audit.hidden)void saveReads([],true);}

  function link(label,href,cls=''){
    const a=el('a','aod3-link '+cls,label);a.href=href;return a;
  }
  function section(title,id){
    const box=el('section','aod3-section');box.dataset.aodSection=id;
    box.append(el('h3','',title));return box;
  }
  function build(){
    if(root)return;
    const host=$('.aio-account-main'),anchor=$('.aio-account-notice');
    if(!host||!anchor)return;
    root=el('section','aod3');root.id='aio-owner-attention-panel';
    root.setAttribute('aria-labelledby','aod3-title');
    const head=el('div','aod3-head'),intro=el('div','aod3-intro');
    intro.append(el('p','aod3-eyebrow','TYLKO DLA WŁAŚCICIELA'));
    const title=el('h2','','Pulpit spraw wymagających uwagi');title.id='aod3-title';intro.append(title);
    intro.append(el('p','aod3-lead','Tutaj widzisz tylko nowe wiadomości, oczekujące decyzje i istotne alerty. Pełna korespondencja, historia i narzędzia są w Centrum Właściciela.'));
    const actions=el('div','aod3-actions'),reload=el('button','aod3-button','↻ Odśwież');reload.type='button';
    reload.addEventListener('click',()=>void refresh(true));actions.append(reload,link('Moje konto','/konto.html','aod3-secondary'),link('Pełne Centrum →',FULL,'aod3-primary'));
    head.append(intro,actions);root.append(head);
    const counters=el('div','aod3-counters');
    const metrics=[['all','Nowe powiadomienia'],['messages','Nowe wiadomości'],['security','Bezpieczeństwo: sprawy'],['other','Inne decyzje']];
    for(const [key,label] of metrics){const card=el('div','aod3-counter');card.append(el('span','aod3-counter-name',label));
      const number=el('strong','aod3-counter-value','—');number.dataset.aodCount=key;card.append(number);
      if(key==='security'){const audit=el('small','aod3-warning');audit.dataset.aodAuditCount='';audit.hidden=true;card.append(audit);}
      counters.append(card);}
    root.append(counters);
    const state=el('p','aod3-state','Sprawdzam aktualne zgłoszenia…');state.dataset.aodState='';state.setAttribute('role','status');state.setAttribute('aria-live','polite');root.append(state);
    const acknowledgeButton=el('button','aod3-button','✓ Zapoznano się — wycisz dzwonek');
    acknowledgeButton.type='button';acknowledgeButton.disabled=true;acknowledgeButton.style.marginBottom='14px';
    acknowledgeButton.addEventListener('click',acknowledge);root.append(acknowledgeButton);
    const msgs=section('✉ Nowe wiadomości od użytkowników','messages');
    msgs.append(el('div','aod3-entries'));msgs.append(link('Otwórz skrzynkę w Pełnym Centrum →','/owner-hub#panel=inbox','aod3-section-footer'));
    const sec=section('⛨ Bezpieczeństwo','security');sec.append(el('div','aod3-entries'));
    const audit=el('div','aod3-audit');audit.hidden=true;sec.append(audit);
    const auditDetails=el('div','aod3-audit-details');
    const auditButton=el('button','aod3-button aod3-audit-button','Oznacz audyt jako przejrzany');
    auditButton.type='button';auditButton.addEventListener('click',acknowledgeAudit);
    const auditNote=el('p','aod3-empty');auditNote.setAttribute('role','status');
    audit.append(auditDetails,auditButton,auditNote);
    sec.append(link('Historia alertów sesji →','/aio-owner-cleanup-once?historia=1#alerty','aod3-section-footer'),link('Centrum Bezpieczeństwa →','/aio-security-center.html','aod3-section-footer'),link('Security Intelligence →','/aio-security-intelligence.html','aod3-section-footer'));
    const tasks=section('▤ Decyzje i moderacja','tasks');tasks.append(el('div','aod3-entries'));
    const grid=el('div','aod3-grid');grid.append(msgs,sec,tasks);root.append(grid);
    const footer=el('div','aod3-footer');
    const health=el('p','aod3-health','Stan D1 i R2: sprawdzanie…');health.dataset.aodHealth='';
    footer.append(health,link('Przejdź do Pełnego Centrum →',FULL,'aod3-secondary'));root.append(footer);
    anchor.after(root);
    fields={state,health,grid,msgs,sec,audit,auditDetails,auditButton,auditNote,tasks,reload,acknowledgeButton};
    if(location.hash==='#aio-owner-attention-panel')requestAnimationFrame(()=>root?.scrollIntoView({block:'start'}));
  }
  function reset(){saving=false;migrated=false;root?.remove();root=null;fields={};currentAttentionItems=[];latestSnapshot=null;ownerId='';owner=false;working=false;pending=false;last=0;document.body.classList.remove('aio-owner-dashboard-v3-active');}
  function counter(key,text){const n=$('[data-aod-count="'+key+'"]',root);if(n)n.textContent=text;}
  function messageRow(msg){
    const a=link('', '/owner-hub#panel=inbox','aod3-item');a.setAttribute('aria-label','Otwórz nową wiadomość');
    const wrap=el('div','aod3-item-text');wrap.append(el('strong','',msg.subject||'Wiadomość bez tematu'));
    const kind={submission:'Nowa lista',update:'Aktualizacja listy',contact:'Kontakt'}[msg.kind]||'Wiadomość';
    wrap.append(el('small','',String(msg.sender_name||'Użytkownik')+' • '+kind+(fmt(msg.created_at)?' • '+fmt(msg.created_at):'')));
    a.append(wrap,el('span','aod3-arrow','Otwórz →'));return a;
  }
  function taskRow(item){
    const a=link('',safeHref(item.href)?item.href:FULL,'aod3-item');
    const wrap=el('div','aod3-item-text');wrap.append(el('strong','',item.title||'Sprawa do obsłużenia'));
    wrap.append(el('small','',String(item.detail||'')+(fmt(item.latest)?' • '+fmt(item.latest):'')));
    a.append(el('span','aod3-pill',digits(item.count)),wrap,el('span','aod3-arrow','Przejdź →'));return a;
  }
  function empty(parent,text){parent.append(el('p','aod3-empty',text));}
  function setErrorArea(area,text){const list=$('.aod3-entries',area);list.replaceChildren();empty(list,text);}
  function order(a,b){const ah=a.priority==='high'?1:0,bh=b.priority==='high'?1:0;
    if(ah!==bh)return bh-ah;return (Date.parse(b.latest||'')||0)-(Date.parse(a.latest||'')||0);}
  function showData(att,inbox,health){
    const missing=[];
    const a=att?.ok && att.data?.ok===true ? att.data:null;
    const m=inbox?.ok && inbox.data?.ok===true ? inbox.data:null;
    const h=health?.data;
    if(!a)missing.push('licznika spraw');
    if(!m)missing.push('skrzynki wiadomości');
    if(!health || !health.ok || h?.ok!==true)missing.push('kontroli usług');
    if(a && Array.isArray(a.unavailable) && a.unavailable.length)missing.push('części źródeł zgłoszeń');
    const candidates=Array.isArray(a?.items)?a.items.filter(x=>Number(x.count)>0):[];
    const previous=readSeen(),revision=auditRevision(a);
    const matches=item=>previous[item.id]===fingerprint(item);
    const items=candidates.filter(item=>!matches(item));
    let reviewed=false;
    try{reviewed=!!(auditKey()&&revision&&localStorage.getItem(auditKey())===revision);}catch(_){}
    currentAttentionItems=items;latestSnapshot=[att,inbox,health];
    const toRead=items.reduce((sum,x)=>sum+Number(x.count),0),all=a?toRead:null;
    fields.acknowledgeButton.disabled=saving||!ownerId||!toRead;
    fields.acknowledgeButton.textContent=toRead?'✓ Zapoznano się — ukryj powiadomienia ('+digits(toRead)+')':
      a&&a.complete!==false?'✓ Brak nowych powiadomień':'Niepełny odczyt powiadomień';
    const messageItem=items.find(x=>x.id==='messages');
    const security=items.filter(x=>SECURITY.has(x.id));
    const other=items.filter(x=>x.id!=='messages'&&!SECURITY.has(x.id));
    const sum=arr=>arr.reduce((n,x)=>n+Math.max(0,Number(x.count)||0),0);
    counter('all',all===null?'—':(a.complete===false?'≥ ':'')+digits(all));
    counter('messages',a?digits(messageItem?.count||0):m?digits(m.unread):'—');
    counter('security',a?digits(sum(security)):'—');counter('other',a?digits(sum(other)):'—');
    const warnings=!reviewed&&Array.isArray(a?.audit_warnings)?a.audit_warnings:[];
    const auditCount=$('[data-aod-audit-count]',root);
    auditCount.hidden=fields.audit.hidden=!warnings.length;
    auditCount.textContent=warnings.length?'Ostrzeżenia audytu: '+digits(warnings.length):'';
    fields.auditButton.disabled=saving||!revision||!auditKey()||reviewed;
    fields.auditButton.textContent=reviewed?'✓ Audyt przejrzany':'Oznacz audyt jako przejrzany';
    fields.auditNote.textContent=revision?'Po odczytaniu zobaczysz tylko nowe lub zmienione ostrzeżenia.':'Odśwież pulpit, aby oznaczyć audyt jako przejrzany.';
    fields.auditDetails.replaceChildren();
    if(warnings.length){
      fields.auditDetails.append(el('h4','aod3-warning','Ostrzeżenia audytu ('+digits(warnings.length)+')'));
      const reasons=el('ul','');
      warnings.forEach(reason=>reasons.append(el('li','',reason)));
      fields.auditDetails.append(reasons);
    }
    const msgList=$('.aod3-entries',fields.msgs);msgList.replaceChildren();
    if(m){
      const ids=Array.isArray(a?.message_ids)?new Set(a.message_ids):null;
      const unread=(m.items||[]).filter(x=>x.status==='new'&&(!a||messageItem)&&(!ids||ids.has(String(x.id))));
      if(unread.length)unread.slice(0,3).forEach(x=>msgList.append(messageRow(x)));
      else if(messageItem)empty(msgList,'Otwórz skrzynkę, aby zobaczyć nowe wiadomości.');
      else empty(msgList,'✓ Brak nowych wiadomości. Historia pozostaje w Pełnym Centrum.');
      if(unread.length>3)msgList.append(el('p','aod3-more','Wyświetlono 3 najnowsze. Wszystkie nowe wiadomości znajdziesz w skrzynce.'));
    }else setErrorArea(fields.msgs,'Nie udało się odczytać nowych wiadomości. Nie oznacza to, że skrzynka jest pusta.');
    for(const [area,records] of [[fields.sec,security],[fields.tasks,other]]){
      const list=$('.aod3-entries',area);list.replaceChildren();
      if(!a)empty(list,'Nie udało się odczytać tych spraw. Otwórz Pełne Centrum.');
      else if(!records.length)empty(list,'✓ Brak nowych spraw wymagających działania.');
      else records.sort(order).forEach(x=>{
        list.append(taskRow(x));
        if(a.server_reads&&items.length>1){
          const mark=el('button','aod3-button','✓ Przejrzano tę grupę ('+digits(x.count)+')');
          mark.type='button';mark.disabled=saving;
          mark.setAttribute('aria-label','Oznacz jako przejrzane — '+x.title);
          mark.addEventListener('click',()=>void saveReads([x]));
          list.append(mark);
        }
      });
    }
    fields.health.textContent=health?.ok&&h?.ok===true?'● D1 i magazyn R2 odpowiadają prawidłowo.':'⚠ Stan D1/R2 niepotwierdzony lub usługi zgłaszają problem.';
    fields.health.classList.toggle('aod3-warning',!(health?.ok&&h?.ok===true));
    fields.state.textContent=(a?'Odczyt '+new Date().toLocaleTimeString('pl-PL')+'. ':'Nie udało się odczytać zgłoszeń. ')+
      (missing.length?'Uwaga: dane niepełne ('+[...new Set(missing)].join(', ')+').':(toRead?'Masz '+digits(toRead)+' nowych powiadomień. Możesz je oznaczyć jako przeczytane.':'Wszystkie wykryte powiadomienia zostały przeczytane.'))+
      ' Sprawy nadal wymagające decyzji pozostają w Centrum Właściciela.';
    fields.state.classList.toggle('aod3-warning',missing.length>0);
    // Migrate only exact old browser receipts, never a new or changed group.
    if(a?.server_reads&&a.complete!==false&&!migrated&&!saving&&(reviewed||candidates.some(matches))){
      migrated=true;
      void saveReads(candidates.filter(matches),reviewed,true);
    }
  }
  async function refresh(force=false){
    if(!owner||!root)return;
    if(working){pending=true;return;}
    if(!force && Date.now()-last<45000)return;
    const current=epoch;working=true;fields.reload.disabled=true;
    try{
      const results=await Promise.allSettled([typed(ATTENTION),typed(INBOX),typed(HEALTH)]);
      if(!owner||current!==epoch||!root)return;
      const value=i=>results[i].status==='fulfilled'?results[i].value:null;
      if([value(0),value(1)].some(x=>x&&(x.status===401||x.status===403))){reset();return;}
      showData(value(0),value(1),value(2));last=Date.now();
    }catch(_){if(root&&owner&&current===epoch){fields.state.textContent='Nie udało się odświeżyć pulpitu. Sprawdź Pełne Centrum.';fields.state.classList.add('aod3-warning');}}
    finally{working=false;if(root)fields.reload.disabled=false;if(pending&&owner){pending=false;void refresh(true);}}
  }
  async function sync(){
    const current=++epoch;
    reset(); // Clear owner-only content immediately during logout or session switch.
    try{
      const response=await typed(AUTH);
      if(current!==epoch)return;
      const d=response.data;
      const allowed=!!(response.ok&&d?.authenticated===true&&d?.user?.is_owner===true&&d?.email_verified===true);
      if(!allowed){reset();return;}
      ownerId=String(d.user?.id||'');
      owner=true;document.body.classList.add('aio-owner-dashboard-v3-active');build();void refresh(true);
    }catch(_){if(current===epoch)reset();}
  }
  function boot(){
    void sync();
    document.addEventListener('aio-community-ready',()=>void sync());
    document.addEventListener('aio-community-auth',()=>void sync());
    window.addEventListener('storage',event=>{
      if(!owner||!latestSnapshot)return;
      if(event.key==='aio_owner_signal_sync_v1'||event.key===seenKey()||event.key===auditKey()){
        if(latestSnapshot[0]?.data?.server_reads)void refresh(true);
        else showData(...latestSnapshot);
      }
    });
    window.addEventListener('focus',()=>{if(owner&&!document.hidden)void refresh();});
    document.addEventListener('visibilitychange',()=>{if(owner&&!document.hidden)void refresh();});
    window.setInterval(()=>{if(owner&&!document.hidden)void refresh(true);},120000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
