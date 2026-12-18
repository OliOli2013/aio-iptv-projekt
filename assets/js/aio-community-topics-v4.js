/* AIO TunerHub — Centrum Tematyczne V4. Pure UI; API remains authoritative. */
(()=>{
  'use strict';
  const $=(q,r=document)=>r.querySelector(q);
  const params=new URLSearchParams(location.search);
  const config=()=>window.AIOCommunity?.config||{};
  const def=()=>config().topicHierarchy||{};
  const labels=()=>config().categories||[];
  const subList=category=>def().subcategories?.[category]||[];
  const brands=()=>def().brands||{};
  const statuses=()=>def().listingStatuses||[];
  const E=(tag,cl,text)=>{const n=document.createElement(tag);if(cl)n.className=cl;if(text!==undefined)n.textContent=String(text);return n;};
  const option=(select,value,label)=>{const n=E('option','',label);n.value=value;select.append(n);};
  function fillSelect(node,rows,defaultText,current=''){
    node.replaceChildren();option(node,'',defaultText);
    rows.forEach(r=>option(node,r.id,r.label));
    node.value=rows.some(r=>r.id===current)?current:'';
  }
  function receiverTools(root,cat,brand,model,filterMode){
    const active=cat==='backupy'||cat==='systemy';
    let tools=$('.aio-receiver-tools',root);
    if(!tools){
      if(!active)return;
      tools=E('div','aio-receiver-tools');
      const search=E('input','aio-receiver-find'),options=E('div','aio-receiver-options');
      search.type='search';search.placeholder='Szukaj w katalogu, np. H9S';search.autocomplete='off';
      search.setAttribute('aria-label','Szukaj tunera we wszystkich markach');
      search.maxLength=60;
      const report=E('button','','Zgłoś brakujący model'),guide=E('a','','Instrukcja instalacji');
      report.type='button';guide.target='_blank';guide.rel='noopener';
      report.onclick=async()=>{
        const label=brand.value&&brand.value!=='inne'?brands()[brand.value].label:'';
        try{
          const {reportReceiver}=await import('./aio-receivers.mjs?v=20261218-modele');
          reportReceiver(label);
        }catch{location.href='mailto:aio-iptv@wp.pl?subject=Brak%20modelu%20w%20AIO';}
      };
      search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
      search.oninput=async()=>{
        const value=search.value.trim();
        options.replaceChildren();
        if(!value)return;
        try{
          const {receivers,searchKey}=await import('./aio-receivers.mjs?v=20261218-modele');
          if(value!==search.value.trim())return;
          const term=searchKey(value);
          const results=receivers(def()).filter(r=>term&&searchKey(r.name).includes(term));
          for(const row of results.slice(0,8)){
            const button=E('button','',row.name);button.type='button';
            button.onclick=()=>{
              if(filterMode)publishFilter({deviceBrand:row.brand,deviceModel:row.model});
              else updateSelectGroup(root,$('[data-compose-category],[data-edit-category]',root.closest('form')).value,
                {...fields(root),deviceBrand:row.brand,deviceModel:row.model});
              model.focus({preventScroll:true});
            };
            options.append(button);
          }
          if(!results.length)options.textContent='Brak w katalogu. Możesz zgłosić model właścicielowi.';
          if(results.length>8)options.append(E('small','', 'Zawęź wyszukiwanie, aby zobaczyć pozostałe modele.'));
        }catch{options.textContent='Skorzystaj z listy marek i modeli.';}
      };
      options.setAttribute('aria-live','polite');
      tools.append(search,report,guide,options);
      ($('.aio-topic-fields',root)||root).append(tools);
      model.addEventListener('change',()=>syncReceiverLink(tools,brand,model));
    }
    tools.hidden=!active;
    $('input',tools).value='';
    $('.aio-receiver-options',tools).replaceChildren();
    syncReceiverLink(tools,brand,model);
  }
  function syncReceiverLink(tools,brand,model){
    const link=$('a',tools);
    link.hidden=!brand.value||!model.value;
    link.href='guide-instalacja-image.html?'+new URLSearchParams({brand:brand.value,model:model.value});
  }
  function updateSelectGroup(root,cat,values={},filterMode=false){
    const sub=$('[data-tx-field="subcategory"]',root);
    const brand=$('[data-tx-field="deviceBrand"]',root);
    const model=$('[data-tx-field="deviceModel"]',root);
    const listing=$('[data-tx-field="listingStatus"]',root);
    const hasDevices=cat==='backupy'||cat==='systemy';
    const hasMarket=cat==='gielda';
    if(sub){
      fillSelect(sub,subList(cat),filterMode?'Wszystkie podkategorie':'Bez podkategorii',values.subcategory||'');
      sub.closest('.aio-topic-field').hidden=!cat;
    }
    if(brand){
      fillSelect(brand,Object.entries(brands()).filter(([id,b])=>b.models.length||filterMode||id===values.deviceBrand).map(([id,b])=>({id,label:b.label})),filterMode?'Wszystkie marki':'Wybierz markę (opcjonalnie)',values.deviceBrand||'');
      brand.closest('.aio-topic-field').hidden=!hasDevices;
    }
    if(model){
      const source=brands()[brand?.value]?.models||[];
      fillSelect(model,source.map(x=>({id:x,label:x})),filterMode?'Wszystkie modele':'Wybierz model (opcjonalnie)',values.deviceModel||'');
      model.closest('.aio-topic-field').hidden=!hasDevices||!brand?.value||source.length===0;
    }
    if(listing){
      fillSelect(listing,statuses(),filterMode?'Wszystkie statusy':'Dostępne',values.listingStatus||'');
      listing.closest('.aio-topic-field').hidden=!hasMarket;
    }
    if(brand&&model)receiverTools(root,cat,brand,model,filterMode);
    const warning=$('.aio-topic-market-warning',root);
    if(warning)warning.hidden=!hasMarket;
  }
  function makeFields(form,categorySelector){
    let holder=$('[data-aio-topic-fields]',form);
    if(holder)return holder;
    holder=E('div','aio-topic-fields');holder.dataset.aioTopicFields='';
    const definitions=[
      ['subcategory','Podkategoria'],['deviceBrand','Marka tunera'],
      ['deviceModel','Model tunera'],['listingStatus','Status ogłoszenia']
    ];
    definitions.forEach(([key,title])=>{
      const wrap=E('label','aio-topic-field');const text=E('span','',title);
      const select=E('select');select.dataset.txField=key;
      wrap.append(text,select);holder.append(wrap);
    });
    const warning=E('p','aio-topic-market-warning','Ogłoszenie jest publikowane przez użytkownika. AIO nie pośredniczy w płatnościach. Nie publikuj danych karty, haseł ani kodów dostępu. Podejrzaną ofertę zgłoś administracji.');
    warning.hidden=true;holder.append(warning);
    const parent=categorySelector.closest('.community-form-row') || categorySelector.closest('.community-field');
    if(parent)parent.insertAdjacentElement('afterend',holder);else form.append(holder);
    categorySelector.addEventListener('change',()=>updateSelectGroup(holder,categorySelector.value));
    $('[data-tx-field="deviceBrand"]',holder).addEventListener('change',()=>{
      updateSelectGroup(holder,categorySelector.value,{...fields(holder),deviceModel:''});
    });
    categorySelector.form?.addEventListener('reset',()=>queueMicrotask(()=>updateSelectGroup(holder,categorySelector.value)));
    return holder;
  }
  function bindForm(form,post={}){
    if(!form)return;
    const cat=$('[data-compose-category],[data-edit-category]',form);
    if(!cat)return;
    const holder=makeFields(form,cat);
    const initial={subcategory:post.subcategory||'',deviceBrand:post.device_brand||'',deviceModel:post.device_model||'',listingStatus:post.listing_status||''};
    updateSelectGroup(holder,cat.value,initial);
  }
  function fields(form){
    const values={subcategory:'',deviceBrand:'',deviceModel:'',listingStatus:''};
    for(const key of Object.keys(values)){
      const select=$(`[data-tx-field="${key}"]`,form);
      values[key]=select?.closest('.aio-topic-field')?.hidden?'':(select?.value||'');
    }
    return values;
  }
  function badge(post, showCategory=false){
    if(!post)return '';
    const category=labels().find(x=>x.id===post.category);
    const sub=subList(post.category).find(x=>x.id===post.subcategory);
    const brand=brands()[post.device_brand],model=post.device_model;
    const listing=statuses().find(x=>x.id===post.listing_status);
    const escape=s=>window.AIOCommunity?.escape?.(s)||String(s).replace(/</g,'&lt;');
    const topicLink=(label,filter)=>{
      const query=new URLSearchParams({category:category.id,...filter});
      return `<a class="aio-topic-pill" href="community.html?${escape(query.toString())}">${escape(label)}</a>`;
    };
    let html=showCategory&&category?topicLink(category.label):'';
    if(sub&&category)html+=topicLink(sub.label,{subcategory:sub.id});
    if(brand?.models?.includes(model)){
      const query=new URLSearchParams({brand:post.device_brand,model});
      html+='<a class="aio-topic-pill" title="Instrukcja instalacji" href="guide-instalacja-image.html?'+escape(query.toString())+'">'+escape(brand.label+' • '+model)+'</a>';
    }else if(brand?.label)html+='<span class="aio-topic-pill">'+escape(brand.label)+'</span>';
    if(listing)html+=`<span class="aio-topic-pill aio-topic-market">${escape(listing.label)}</span>`;
    return html;
  }
  let state={category:params.get('category')||'',subcategory:params.get('subcategory')||'',deviceBrand:params.get('brand')||'',deviceModel:params.get('model')||'',listingStatus:params.get('listingStatus')||''};
  let controls,topicBoard,topicGrid,changeButton,resultHeader,resultName,resultInfo,resultChangeButton;
  // V4.3: oddzielne widoki wyboru dzialu i listy postow.
  // Nie ukrywaj pojedynczych wpisow przez przesuwanie ogromnej siatki.
  function setBoardExpanded(expanded,updateUrl=true){
    if(!topicBoard||!topicGrid)return;
    const directoryOpen=Boolean(expanded);
    topicBoard.hidden=!directoryOpen;
    topicGrid.hidden=false;
    document.body.classList.toggle('aio-topic-directory-open',directoryOpen);
    if(changeButton){
      changeButton.textContent='Pokaż wpisy';
      changeButton.setAttribute('aria-expanded',String(directoryOpen));
    }
    if(updateUrl){
      const url=new URL(location.href);
      if(directoryOpen)url.searchParams.set('topics','1');
      else url.searchParams.delete('topics');
      if(url.hash==='#aio-topics-v4')url.hash='';
      history.replaceState(null,'',url.pathname+url.search+url.hash);
    }
  }
  function scrollToNode(node){
    if(!node||typeof node.scrollIntoView!=='function')return;
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const frame=window.requestAnimationFrame?.bind(window)||((callback)=>setTimeout(callback,0));
    frame(()=>frame(()=>node.scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'})));
  }
  function showResults(){
    scrollToNode(resultHeader||$('.community-main [data-community-feed]')||$('[data-community-feed]'));
  }
  function publishFilter(changes,{emit=true,resetContext=false}={}){
    state={...state,...changes};
    if(changes.category!==undefined && changes.category!==state._lastCategory){
      state.subcategory='';state.deviceBrand='';state.deviceModel='';state.listingStatus='';
    }
    state._lastCategory=state.category;
    const allowed=new Set(labels().map(x=>x.id));
    if(!allowed.has(state.category))state.category='';
    const url=new URL(location.href);
    const query={category:state.category,subcategory:state.subcategory,brand:state.deviceBrand,model:state.deviceModel,listingStatus:state.listingStatus};
    Object.entries(query).forEach(([key,val])=>val?url.searchParams.set(key,val):url.searchParams.delete(key));
    url.searchParams.delete('topics');
    if(url.hash==='#aio-topics-v4')url.hash='';
    history.replaceState(null,'',url.pathname+url.search+url.hash);
    updateCards();
    if(emit)document.dispatchEvent(new CustomEvent('aio:topics-filter',{detail:{...query,resetContext}}));
  }
  function updateCards(){
    document.querySelectorAll('[data-aio-topic-card]').forEach(el=>{
      const on=el.dataset.aioTopicCard===state.category;
      el.classList.toggle('is-active',on);el.setAttribute('aria-pressed',String(on));
    });
    if(controls){
      updateSelectGroup(controls,state.category,state,true);
      const label=$('[data-aio-topic-current]');
      const cat=labels().find(x=>x.id===state.category);
      if(label)label.textContent=cat?cat.label:'Wszystkie działy';
      if(resultName)resultName.textContent=cat?`Dział: ${cat.label}`:'Wszystkie wpisy Społeczności';
      if(resultChangeButton)resultChangeButton.textContent=cat?'Wróć do działów':'Przeglądaj działy';
      if(resultInfo)resultInfo.textContent=cat?'Wyświetlam wyłącznie wpisy z wybranego działu.':'Przeglądaj posty ze wszystkich działów.';
      const filter=controls.closest('.aio-topic-filters')||controls;
      filter.hidden=!state.category;
    }
  }
  function makeBoard(){
    const host=$('.community-main');if(!host||$('#aio-topics-v4'))return;
    const section=E('section','aio-topics-v4 community-panel');section.id='aio-topics-v4';section.setAttribute('aria-label','Centrum tematyczne Społeczności AIO');topicBoard=section;
    const header=E('div','aio-topics-head');
    const headerText=E('div');headerText.append(E('p','eyebrow','ODKRYWAJ TEMATY'),E('h2','','Działy tematyczne Społeczności AIO'),E('p','aio-topics-subtitle','Wybierz dział zamiast przeszukiwać wszystkie wpisy. Możesz też zawęzić wyniki do marki i modelu tunera.'));
    const all=E('button','aio-topic-all','Wszystkie posty');all.type='button';all.onclick=()=>{
      publishFilter({category:'',subcategory:'',deviceBrand:'',deviceModel:'',listingStatus:''},{resetContext:true});
      setBoardExpanded(false);
      showResults();
    };
    const choose=E('button','aio-topic-change','Pokaż wpisy');choose.type='button';changeButton=choose;
    choose.setAttribute('aria-controls','aio-topics-v4-grid');
    choose.onclick=()=>{setBoardExpanded(false);showResults();};
    const actions=E('div','aio-topics-actions');actions.append(choose,all);
    header.append(headerText,actions);section.append(header);
    const grid=E('div','aio-topics-grid aio-topic-groups');grid.id='aio-topics-v4-grid';topicGrid=grid;
    const byId=new Map(labels().map(cat=>[cat.id,cat]));
    const groups=def().groups||[{label:'Tematy wpisów',topics:[...byId.keys()]}];
    function topicCard(cat){
      const b=E('button','aio-topic-card');b.type='button';b.dataset.aioTopicCard=cat.id;b.setAttribute('aria-pressed','false');
      const icon=E('span','aio-topic-icon',cat.icon||'•');icon.setAttribute('aria-hidden','true');
      b.append(icon,E('span','aio-topic-label',cat.label),E('small','aio-topic-count'));
      b.onclick=()=>{
        publishFilter({category:cat.id},{resetContext:true});
        setBoardExpanded(false);
        showResults();
      };
      return b;
    }
    for(const group of groups){
      const topics=group.topics.map(id=>byId.get(id)).filter(Boolean);
      if(!topics.length)continue;
      const panel=E('section','aio-topic-group');
      const list=E('div','aio-topic-group-grid');
      list.append(...topics.map(topicCard));
      panel.append(E('h3','aio-topic-group-title',group.label),list);
      grid.append(panel);
    }
    section.append(grid);
    const filter=E('div','aio-topic-filters');controls=filter;
    const title=E('strong','', 'Filtr działu: ');const chosen=E('span','aio-topic-selected','Wszystkie działy');chosen.dataset.aioTopicCurrent='';title.append(chosen);
    filter.append(title);
    const row=E('div','aio-topic-fields');
    for(const [key,label] of [['subcategory','Podkategoria'],['deviceBrand','Marka tunera'],['deviceModel','Model tunera'],['listingStatus','Status ogłoszenia']]){
      const wrap=E('label','aio-topic-field');wrap.append(E('span','',label));
      const select=E('select');select.dataset.txField=key;
      select.addEventListener('change',()=>{
        const v=select.value;
        const changes={[key]:v};
        if(key==='deviceBrand')changes.deviceModel='';
        publishFilter(changes);
        showResults();
      });
      wrap.append(select);row.append(wrap);
    }
    filter.append(row);
    // Filtry szczegolowe musza zostac przy wynikach, a nie w ukrytym katalogu.
    section.append(filter);host.insertBefore(section,host.firstElementChild);
    const feed=$('[data-community-feed]',host);
    if(feed){
      resultHeader=E('div','aio-topic-results-heading');
      resultHeader.dataset.aioTopicResults='';
      resultName=E('h2','aio-topic-results-title','Wszystkie wpisy Społeczności');
      resultInfo=E('p','aio-topic-results-info','Przeglądaj posty ze wszystkich działów.');
      const change=E('button','aio-topic-results-change','Przeglądaj działy');change.type='button';resultChangeButton=change;
      change.onclick=()=>{setBoardExpanded(true);scrollToNode(section);};
      const copy=E('div','aio-topic-results-copy');copy.append(resultName,resultInfo);
      resultHeader.append(copy,change);
      feed.parentNode.insertBefore(resultHeader,feed);
      feed.parentNode.insertBefore(filter,feed);
    }
    state._lastCategory=state.category;
    updateCards();
    const wantsDirectory=params.get('topics')==='1'||location.hash==='#aio-topics-v4';
    setBoardExpanded(wantsDirectory,false);
    // A category in the address filters the feed, it is not a request to scroll.
    // Keep an explicit directory link, but never override a restored/manual position.
    if(location.hash==='#aio-topics-v4'&&window.scrollY===0&&
       performance.getEntriesByType('navigation')[0]?.type==='navigate'){
      window.requestAnimationFrame(()=>{
        if(window.scrollY===0&&location.hash==='#aio-topics-v4')section.scrollIntoView({behavior:'instant',block:'start'});
      });
    }
    document.addEventListener('aio:topics-results',e=>{
      if(!resultInfo)return;
      const n=Number(e.detail?.shown||0);
      if(state.category){
        resultInfo.textContent=n?`Wyświetlono ${n} wpisów w tym dziale.`:'Brak wyników dla aktualnych filtrów.';
      }else{
        resultInfo.textContent=n?`Wyświetlono ${n} wpisów.`:'Brak wyników dla aktualnych filtrów.';
      }
    });
    fetch('/api/community?action=topic_counts',{credentials:'include',cache:'no-store'})
      .then(r=>r.ok?r.json():null).then(d=>{
        const counts=new Map((d?.rows||[]).map(r=>[r.category,Number(r.n||0)]));
        grid.querySelectorAll('[data-aio-topic-card]').forEach(b=>{
          const n=counts.get(b.dataset.aioTopicCard)||0;
          const mod=n%10,teens=n%100>=12&&n%100<=14;
          b.querySelector('.aio-topic-count').textContent=`${n} ${n===1?'wpis':mod>=2&&mod<=4&&!teens?'wpisy':'wpisów'}`;
        });
      }).catch(()=>{});
  }
  function boot(){
    if(!window.AIOCommunity)return;
    const init=()=>{if(document.body.dataset.communityPage==='feed')makeBoard();bindForm($('[data-compose-form]'));
      document.addEventListener('aio:topics-category-changed',e=>{
        const v=e.detail?.category||'';
        // Lista w community-feed.js juz laduje nowe wpisy przy zmianie selecta.
        // Nie wysylamy drugi raz aio:topics-filter, aby uniknac podwojnego fetch.
        publishFilter({category:v},{emit:false});
        setBoardExpanded(false);
        showResults();
      });
    };
    if(window.AIOCommunity.ready)init();else document.addEventListener('aio-community-ready',init,{once:true});
  }
  window.AIOTopicsV4={bindForm,fields,badge};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
})();
