
(function(){
  'use strict';
  const d=document;
  const body=d.body;
  if(!body || !body.classList.contains('aio-guides-v2')) return;

  const search=d.getElementById('aioGuidesV2Search');
  const resets=[d.getElementById('aioGuidesV2Reset'),d.getElementById('aioGuidesV2ResetTop')].filter(Boolean);
  const count=d.getElementById('aioGuidesV2Count');
  const empty=d.getElementById('aioGuidesV2Empty');
  const chips=[...d.querySelectorAll('button[data-guides-v2-category]')];
  const cards=[...d.querySelectorAll('.content-main .choice-card')];
  const groups=[...d.querySelectorAll('[data-guides-v2-group]')];
  const intro=d.querySelector('[data-guides-v2-intro]');
  let category='all';
  const systemSelect=d.getElementById('aioGuideSystem');
  let system='all';
  const requested=new URLSearchParams(location.search).get('system');
  if(systemSelect&&[...systemSelect.options].some(o=>o.value===requested)){system=requested;systemSelect.value=system;}

  const norm=s=>String(s||'').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l');

  function classify(text){
    const t=norm(text);
    if(/oscam|softcam|cam feed/.test(t)) return 'oscam';
    if(/xstremity|iptv|playlist/.test(t)) return 'iptv';
    if(/picon|serviceref|satellites|kanal|bukiet/.test(t)) return 'channels';
    if(/terminal|openwebif|root|haslo|siec|diagnost|restart gui/.test(t)) return 'tools';
    if(/image|openatv|pamiec|zgemma|instalacja/.test(t)) return 'system';
    if(/pilot|pierwsze|konfiguracja/.test(t)) return 'start';
    return 'other';
  }

  cards.forEach(card=>{
    const text=card.textContent||'';
    const topic=card.dataset.guidesV2Topic;
    if(!card.dataset.guideSystem){card.dataset.guideSystem=card.getAttribute('href')?.startsWith('guide-openatv-76.html')?'openatv':'common';
      const label=d.createElement('span');label.className='aio-academy-tag';label.textContent=card.dataset.guideSystem==='openatv'?'OpenATV 7.6':card.dataset.guideManager==='ipk'?'IPK / opkg':card.dataset.guideManager==='deb'?'DEB / dpkg':'Ogólny · sprawdź wymagania';card.appendChild(label);}
    card.dataset.guidesV2Category=topic||classify(text);
    card.dataset.guidesV2Search=norm(text+' '+(card.dataset.guidesV2Keywords||''));
    if(!topic&&!card.querySelector('.aio-guides-v2-badge')){
      const labels={
        start:'Start',system:'System / image',tools:'Narzędzia',
        oscam:'OSCam / SoftCam',iptv:'IPTV',channels:'Kanały',other:'Pomoc'
      };
      const b=d.createElement('span');
      b.className='aio-guides-v2-badge';
      b.textContent=labels[card.dataset.guidesV2Category]||'Poradnik';
      card.appendChild(b);
    }
  });

  function apply(){
    const words=norm(search?.value).match(/[a-z0-9]+/g)||[];
    let visible=0;
    cards.forEach(card=>{
      const okQ=words.every(word=>card.dataset.guidesV2Search.includes(word));
      const okC=category==='all' || card.dataset.guidesV2Category.split(/\s+/).includes(category);
      const okS=system==='all'||card.dataset.guideSystem==='common'||card.dataset.guideSystem===system;
      const manager=card.dataset.guideManager;
      const okM=!manager||system==='all'||system==='common'||(system==='dreamos'?manager==='deb':manager==='ipk');
      const ok=okQ && okC && okS && okM;
      card.hidden=!ok;
      if(ok) visible++;
    });
    groups.forEach(group=>{group.hidden=!group.querySelector('.choice-card:not([hidden])');});
    if(intro) intro.hidden=Boolean(words.length)||category!=='all'||system!=='all';
    chips.forEach(chip=>{
      const selected=chip.dataset.guidesV2Category===category;
      chip.classList.toggle('is-active',selected);
      chip.setAttribute('aria-pressed',String(selected));
    });
    if(count) count.textContent=String(visible);
    if(empty) empty.classList.toggle('is-visible',visible===0);
  }

  search?.addEventListener('input',apply);
  systemSelect?.addEventListener('change',()=>{system=systemSelect.value;apply();});

  resets.forEach(reset=>reset.addEventListener('click',()=>{
    if(search) search.value='';
    category='all';system='all';if(systemSelect)systemSelect.value='all';
    apply();
    search?.focus();
  }));

  chips.forEach(chip=>chip.addEventListener('click',()=>{
    category=chip.dataset.guidesV2Category||'all';
    apply();
  }));

  apply();
  const summary=count?.closest('.aio-guides-v2-summary');
  if(summary) summary.hidden=false;
})();
