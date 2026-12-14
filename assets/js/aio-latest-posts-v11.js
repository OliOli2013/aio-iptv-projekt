/* AIO TunerHub — Najnowsze Posty V1.1. Existing Community API; no new data store. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const list = $('latest-grid'), feedback = $('latest-feedback'), more = $('latest-more');
  const form = $('latest-search-form'), input = $('latest-search-input');
  const topicSelect=$('latest-category'), subSelect=$('latest-subcategory'), typeSelect=$('latest-type'), clear=$('latest-clear');
  const validId=x=>/^[a-z0-9-]{1,60}$/i.test(x||'')?x:'';
  const urlState=new URLSearchParams(location.search);
  let category=validId(urlState.get('category')||''),postType=validId(urlState.get('postType')||'');
  let subcategory=validId(urlState.get('subcategory')||'');
  const categoryLabels={},typeLabels={};
  let subcategories={};
  if (!list || !feedback || !more || !form || !input) return;
  const buttons = [...document.querySelectorAll('[data-latest-mode]')];
  let mode = urlState.get('mode')==='official'?'official':'recent';
  let search = (urlState.get('search')||'').trim().slice(0,80), page = 0, busy = false, hasMore = true, serial = 0, controller = null;
  const el = (tag, className, text) => {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined) n.textContent = String(text);
    return n;
  };
  const safeDate = raw => {
    const ms = Date.parse(raw || '');
    return Number.isFinite(ms) ? new Date(ms).toLocaleString('pl-PL',{dateStyle:'medium',timeStyle:'short'}) : 'Data niedostępna';
  };
  const safeImage = raw => {
    if (typeof raw !== 'string' || !raw || raw.length > 2048) return '';
    try {
      const u = new URL(raw, location.origin);
      return (u.protocol === 'https:' || (u.protocol === 'http:' && u.origin === location.origin)) ? u.href : '';
    } catch (_) { return ''; }
  };
  function topicPill(categoryId,label,subId=''){
    const query=new URLSearchParams({category:categoryId});
    if(subId)query.set('subcategory',subId);
    if(mode==='official')query.set('mode',mode);
    const link=el('a','aio-ia-latest-pill',label);
    link.href='latest-posts.html?'+query;
    return link;
  }
  function card(p) {
    const article = el('article','latest-card'+(p.pinned?' is-pinned':'')+(p.featured?' is-featured':''));
    const teaser = p.teaser === true;
    const official = p.kind === 'official';
    const id = String(p.id || '');
    const href = 'post.html?id=' + encodeURIComponent(id);
    const original = safeImage(p.attachments?.[0]?.url);
    const cover = window.AIOTopicArt?.thumbnail(p);
    const thumb = el('a','latest-thumb');
    thumb.href = href;
    thumb.setAttribute('aria-label','Otwórz '+String(p.title||'wpis'));
    const fallback = () => {
      thumb.classList.add('latest-thumb-fallback');
      thumb.textContent = official ? 'AIO' : 'POST';
    };
    if (original || cover) {
      const photo = document.createElement('img');
      photo.alt = '';
      photo.loading = 'lazy';
      photo.decoding = 'async';
      if (!original) photo.className = 'aio-topic-illustration';
      photo.addEventListener('error', () => {
        if (!cover || photo.classList.contains('aio-topic-illustration')) return fallback();
        photo.className = 'aio-topic-illustration';
        photo.src = cover;
      });
      photo.src = original || cover;
      thumb.append(photo);
    } else fallback();
    article.append(thumb);
    const wrap = el('div','latest-card-main');
    const badge = el('span','latest-badge '+(official?'official':'community'),official?'✓ OFICJALNY':'◉ SPOŁECZNOŚĆ');
    wrap.append(badge);
     if(p.pinned)wrap.append(el('span','latest-badge aio-latest-pinned','📌 PRZYPIĘTY'));
     if(p.featured)wrap.append(el('span','latest-badge aio-latest-featured','★ WYRÓŻNIONY'));
    if(Object.hasOwn(categoryLabels,p.category)){
      wrap.append(topicPill(p.category,categoryLabels[p.category]));
      const subtopic=subcategories[p.category]?.find(item=>item.id===p.subcategory);
      if(subtopic)wrap.append(topicPill(p.category,subtopic.label,subtopic.id));
    }
    if(p.post_type)wrap.append(el('span','aio-ia-latest-pill',typeLabels[p.post_type]||p.post_type));
    wrap.append(el('time','latest-time',safeDate(p.published_at||p.created_at)));
    const h = el('h2','latest-title'); const link = el('a','',p.title||'Post Społeczności AIO'); link.href=href;h.append(link);wrap.append(h);
    if (teaser) {
      wrap.append(el('p','latest-excerpt','🔒 Zapowiedź wpisu. Pełna treść i komentarze są dostępne po zalogowaniu.'));
    } else {
      const preview=String(p.content||'').replace(/\s+/g,' ').trim();
      wrap.append(el('p','latest-excerpt',preview.length>190?preview.slice(0,190)+'…':preview));
      if (p.author?.display_name) wrap.append(el('span','latest-author','Autor: '+p.author.display_name));
    }
    const bottom = el('a','latest-open',teaser?'Zobacz zapowiedź →':'Czytaj cały wpis →');bottom.href=href;wrap.append(bottom);
    article.append(wrap);return article;
  }
  function setFilter() {
    buttons.forEach(button => {
      const active = button.dataset.latestMode === mode;
      button.classList.toggle('is-active',active);
      button.setAttribute('aria-pressed',String(active));
    });
  }
  async function load(reset) {
    if (!reset && (busy || !hasMore)) return;
    if (reset) {
      serial++;
      controller?.abort();
      list.replaceChildren(); page = 0; hasMore = true;
    }
    const seq=serial, requestedPage=page;
    const ac = new AbortController(); controller=ac; busy=true; more.disabled=true;
    if(reset)more.hidden=true;
    feedback.textContent='Wczytuję '+(reset?'najnowsze':'kolejne')+' posty…';
    try {
      const params = new URLSearchParams({action:'feed',mode,page:String(requestedPage),pageSize:'12'});
      if (search) params.set('search',search);
      if (category) params.set('category',category);
      if (subcategory) params.set('subcategory',subcategory);
      if (postType) params.set('postType',postType);
      const response = await fetch('/api/community?'+params,{credentials:'include',cache:'no-store',signal:ac.signal,headers:{accept:'application/json'}});
      const data = await response.json();
      if (!response.ok || !data?.ok) throw new Error(data?.error||'Nie udało się odczytać publikacji.');
      if (ac.signal.aborted || serial !== seq) return;
      const rows=Array.isArray(data.rows)?data.rows:[];
      const fragment=document.createDocumentFragment(); rows.forEach(p=>fragment.append(card(p)));list.append(fragment);
      hasMore=Boolean(data.hasMore) && rows.length>0;
      if (hasMore) page=requestedPage+1;
      more.hidden=!hasMore;
      more.textContent='Pokaż kolejne posty ↓';
      feedback.textContent=list.children.length?`Wyświetlono ${list.children.length} wpisów${hasMore?' • dostępne kolejne':''}.`:'Nie znaleziono opublikowanych postów spełniających kryteria.';
    } catch (err) {
      if(ac.signal.aborted || serial!==seq)return;
      feedback.textContent='Nie udało się pobrać postów. '+String(err.message||'Spróbuj ponownie.');
      // Preserve the current page number; the user can retry without losing earlier cards.
      more.hidden=false;more.textContent='Ponów pobieranie';
    } finally {
      if(serial===seq){busy=false; more.disabled=false; if(controller===ac)controller=null; if(more.hidden)more.textContent='Pokaż kolejne posty ↓';}
    }
  }
  function applyFilters(){syncFilterUrl();setFilter();void load(true);}
  buttons.forEach(b=>b.addEventListener('click',()=>{if(b.dataset.latestMode===mode)return;mode=b.dataset.latestMode;applyFilters();}));
  input.value=search;
  form.addEventListener('submit',e=>{e.preventDefault();search=input.value.trim().slice(0,80);applyFilters();});
  input.addEventListener('search',()=>{if(!input.value){search='';applyFilters();}});
  function syncFilterUrl(){
    const u=new URL(location.href);
    const filters={category,subcategory,postType,search,mode:mode==='official'?mode:''};
    for(const [key,value] of Object.entries(filters)){
      if(value)u.searchParams.set(key,value);else u.searchParams.delete(key);
    }
    if(clear)clear.hidden=!Object.values(filters).some(Boolean);
    history.replaceState(null,'',u.pathname+u.search+u.hash);
  }
  function refreshSubtopics(){
    if(!subSelect)return;
    const choices=subcategories[category]||[];
    subSelect.replaceChildren(el('option','','Wszystkie podtematy'));
    subSelect.options[0].value='';
    for(const item of choices){
      const option=el('option','',item.label);option.value=item.id;subSelect.append(option);
    }
    subcategory=choices.some(item=>item.id===subcategory)?subcategory:'';
    subSelect.value=subcategory;
    subSelect.closest('label').hidden=choices.length===0;
  }
  topicSelect?.addEventListener('change',()=>{category=validId(topicSelect.value);subcategory='';refreshSubtopics();applyFilters();});
  subSelect?.addEventListener('change',()=>{subcategory=validId(subSelect.value);applyFilters();});
  typeSelect?.addEventListener('change',()=>{postType=validId(typeSelect.value);applyFilters();});
  clear?.addEventListener('click',()=>{
    category='';subcategory='';postType='';search='';mode='recent';
    if(topicSelect)topicSelect.value='';
    if(typeSelect)typeSelect.value='';
    input.value='';refreshSubtopics();applyFilters();input.focus();
  });
  // The same definitions as the post creation form — no duplicated category list.
  (async()=>{try{
    const r=await fetch('data/community_config.json',{cache:'no-store'});
    if(!r.ok)throw new Error('Config unavailable');
    const cfg=await r.json();
    subcategories=cfg.topicHierarchy?.subcategories||{};
    const build=(node,items,labels,selected)=>{
      if(!node||!Array.isArray(items))return '';
      for(const item of items){if(!validId(item.id)||typeof item.label!=='string')continue;
        labels[item.id]=item.label;const opt=document.createElement('option');opt.value=item.id;opt.textContent=item.label;node.append(opt);
      }
      node.value=Object.prototype.hasOwnProperty.call(labels,selected)?selected:'';
      return node.value;
    };
    category=build(topicSelect,cfg.categories,categoryLabels,category);
    postType=build(typeSelect,cfg.postTypes,typeLabels,postType);
    refreshSubtopics();applyFilters();
  }catch(_){category='';subcategory='';postType='';applyFilters();}})();
  more.addEventListener('click',()=>void load(false));
  // Keep list in sync if login changes; the API decides what may be returned.
  document.addEventListener('aio-community-auth',()=>void load(true));
  setFilter();
})();
