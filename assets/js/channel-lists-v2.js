import { fetchListManifest } from './aio-list-manifest.mjs?v=20261208-download-access-v2';

(function(){
  'use strict';
  var all=[], filter='all', query='';
  var output=document.getElementById('listsV2Output');
  if(!output) return;
  function norm(s){return String(s||'').toLowerCase().normalize ? String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l') : String(s||'').toLowerCase();}
  function isBouquet(x){return String(x.type||'').toUpperCase()==='BOUQUET';}
  function text(x){return norm([x.name,x.author,x.version,x.description,x.id,x.bouquet_id].join(' '));}
  var TEAM_IDS=['polska_13e_aio_panel','polska_13e_19e_aio_panel','polska_13e_19e_16e_23e_aio_panel'];
  function isAio(x){var a=norm(x.author).trim();return a==='aio team'||a==='pawel pawelek'||(!a&&(TEAM_IDS.includes(String(x.id||''))||norm(x.name).startsWith('pawel pawelek')));}
  function matches(x){var t=text(x);if(query && t.indexOf(query)<0) return false;if(filter==='aio') return isAio(x)&&!isBouquet(x);if(filter==='bouquet') return isBouquet(x);if(isBouquet(x)) return filter==='all';if(filter==='uhd') return t.indexOf('uhd')>-1;if(filter==='dual') return (t.indexOf('19.2e')>-1||t.indexOf('19,2e')>-1||t.indexOf('19e')>-1) && t.indexOf('13e')>-1 && t.indexOf('16e')<0 && t.indexOf('23e')<0;if(filter==='multi') return t.indexOf('16e')>-1||t.indexOf('23e')>-1||t.indexOf('multi')>-1;if(filter==='13e') return t.indexOf('13e')>-1||t.indexOf('hot bird')>-1||t.indexOf('hotbird')>-1;return true;}
  function escapeHtml(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function safeUrl(u){try{var x=new URL(String(u||''),location.href);return /^https?:$/.test(x.protocol)?x.href:'#';}catch(e){return '#';}}
  function card(x, anchored){var b=isBouquet(x), aio=isAio(x);var type=b?'IPTV / bukiet':'Lista kanałów';var action=b?'Pobierz bukiet':'Pobierz ZIP';var editAction=(!b&&['polska_13e_aio_panel','polska_13e_19e_aio_panel','polska_13e_19e_16e_23e_aio_panel'].includes(String(x.id||'')))?'<a href="aio-list-editor.html?list='+encodeURIComponent(x.id)+'">Edytuj online</a>':'';var author=x.author||((norm(x.name).indexOf('pawel pawelek')>-1)?'Paweł Pawełek':'AIO');var id=anchored&&/^[a-z0-9_-]+$/i.test(x.id||'')?' id="lista-'+x.id+'"':'';return '<article'+id+' class="lists-v2-card'+(aio?' is-aio':'')+'"><div class="lists-v2-card-top"><div class="lists-v2-badges"><span class="lists-v2-badge '+(b?'iptv':'')+'">'+escapeHtml(type)+'</span>'+(aio?'<span class="lists-v2-badge aio">AIO</span>':'')+'</div></div><h3>'+escapeHtml(x.name||'Bez nazwy')+'</h3><p>'+escapeHtml(x.description||(b?'Pojedynczy bukiet IPTV dostępny z manifestu.':'Paczka list kanałów dostępna z manifestu AIO Panel Lists.'))+'</p><div class="lists-v2-card-meta"><span>Autor: '+escapeHtml(author)+'</span>'+(x.version?'<span>Wersja: '+escapeHtml(x.version)+'</span>':'')+(x.bouquet_id?'<span>'+escapeHtml(x.bouquet_id)+'</span>':'')+'</div><div class="lists-v2-card-actions"><a class="primary" href="'+safeUrl(x.url)+'" rel="noopener">'+action+'</a>'+editAction+(b?'<a href="plugin-aio-panel.html">AIO Panel</a>':'<a href="#bezpieczenstwo">Backup najpierw</a>')+'</div></article>';}
  function render(){var list=all.filter(matches);output.innerHTML=list.map(function(x){return card(x,true);}).join('');document.getElementById('listsV2Count').textContent=list.length;document.getElementById('listsV2Empty').hidden=list.length!==0;}
  function renderFeatured(){var f=TEAM_IDS.map(function(id){return all.find(function(x){return x.id===id&&isAio(x)&&!isBouquet(x);});}).filter(Boolean);var sec=document.getElementById('listsV2Featured');if(!f.length){sec.hidden=true;return;}sec.hidden=false;document.getElementById('listsV2FeaturedGrid').innerHTML=f.map(function(x){return card(x,false);}).join('');}
  function latest(){var valid=all.map(function(x){return String(x.version||'');}).filter(function(v){return /^\d{4}-\d{2}-\d{2}$/.test(v);}).sort().reverse();return valid[0]||'';}
  function bind(){var search=document.getElementById('listsV2Search');search.addEventListener('input',function(){query=norm(this.value.trim());render();});document.getElementById('listsV2Clear').addEventListener('click',function(){search.value='';query='';render();search.focus();});document.querySelectorAll('[data-list-filter]').forEach(function(btn){btn.addEventListener('click',function(){document.querySelectorAll('[data-list-filter]').forEach(function(b){b.classList.remove('is-active');});this.classList.add('is-active');filter=this.getAttribute('data-list-filter');render();});});document.addEventListener('click',function(e){var b=e.target.closest('[data-copy]');if(!b)return;var val=b.getAttribute('data-copy');navigator.clipboard&&navigator.clipboard.writeText? navigator.clipboard.writeText(val).then(function(){flash(b);}).catch(function(){fallback(val,b);}):fallback(val,b);});}
  function fallback(val,b){var t=document.createElement('textarea');t.value=val;t.style.position='fixed';t.style.opacity='0';document.body.appendChild(t);t.select();try{document.execCommand('copy');flash(b);}catch(e){}document.body.removeChild(t);}
  function flash(b){var old=b.textContent;b.textContent='Skopiowano';setTimeout(function(){b.textContent=old;},1300);}
  fetchListManifest().then(function(data){all=data;document.getElementById('listsV2Total').textContent=all.length;document.getElementById('listsV2Status').textContent='Manifest załadowany poprawnie';var d=latest();document.getElementById('listsV2Latest').textContent=d?'Najnowsza poprawna data w manifeście: '+d:'Manifest online';renderFeatured();render();
    var hash=location.hash;
    if(/^#lista-[a-z0-9_-]+$/i.test(hash)){
      var target=document.getElementById(hash.slice(1));
      if(target){
        target.style.scrollMarginTop='6rem';
        target.tabIndex=-1;
        target.focus({preventScroll:true});
        target.scrollIntoView({block:'start'});
      }
    }
  }).catch(function(err){document.getElementById('listsV2Total').textContent='!';document.getElementById('listsV2Status').textContent='Nie udało się pobrać manifestu';document.getElementById('listsV2Latest').textContent='Sprawdź połączenie lub źródło manifestu';output.innerHTML='<div class="lists-v2-empty">Manifest list jest chwilowo niedostępny. Instalacja przez AIO Panel pozostaje niezależną opcją.</div>';});
  bind();
})();
