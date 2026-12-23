/* Keep the release image, copy and action together. The featured links stay in place. */
(()=>{
  'use strict';
  const region=document.querySelector('#najnowsze-wydania');
  const list=region?.querySelector('.aio-home-releases__list');
  const controls=region?.querySelector('[data-live-release-controls]');
  if(!list||!controls||list.children.length<2)return;

  const cards=[...list.children];
  const toggle=controls.querySelector('[data-live-release-toggle]');
  const position=controls.querySelector('[data-live-release-position]');
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  const delay=5000;
  let current=0,timer=null,hovered=false,pressed=false;
  let inView=typeof IntersectionObserver!=='function';
  let enabled=Boolean(toggle)&&!motion.matches;

  // Read labels from the published cards. No second catalogue or extra requests.
  const picker=region.querySelector('[data-release-picker]');
  const choices=[];
  let menu=null;
  if(picker){
    const row=document.createElement('div');
    row.className='aio-release-choices';
    row.setAttribute('role','group');
    row.setAttribute('aria-label','Wybierz wydanie');
    menu=document.createElement('select');
    menu.setAttribute('aria-label','Wybierz wydanie');
    menu.setAttribute('aria-controls',list.id);
    cards.forEach((card,i)=>{
      const title=card.querySelector('h3').textContent.trim();
      const option=document.createElement('option');
      option.value=String(i);
      option.textContent=title;
      menu.append(option);
      const button=document.createElement('button');
      button.type='button';
      button.textContent=title.replace(/\s+\d+\.\d+.*$/,'').replace(' NEXT Meridian',' NEXT');
      button.setAttribute('aria-label',title);
      button.setAttribute('aria-controls',list.id);
      button.addEventListener('click',()=>choose(i));
      row.append(button);
      choices.push(button);
    });
    menu.addEventListener('change',()=>choose(menu.selectedIndex));
    // Keep an open native menu stable on phones while rotation is enabled.
    menu.addEventListener('pointerdown',()=>setEnabled(false));
    menu.addEventListener('focus',()=>setEnabled(false));
    picker.append(row,menu);
    picker.hidden=false;
  }
  function choose(index){
    setEnabled(false);
    position.setAttribute('aria-live','polite');
    select(index);
  }

  function select(index){
    current=(index+cards.length)%cards.length;
    cards.forEach((card,i)=>{
      const active=i===current;
      card.toggleAttribute('inert',!active);
      if(active){
        card.dataset.current='true';
        card.removeAttribute('aria-hidden');
      }else{
        delete card.dataset.current;
        card.setAttribute('aria-hidden','true');
      }
    });
    choices.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===current)));
    if(menu)menu.selectedIndex=current;
    position.textContent=(current+1)+' / '+cards.length;
  }

  function canRotate(){
    return enabled&&inView&&!document.hidden&&!hovered&&!pressed&&!list.contains(document.activeElement);
  }
  function schedule(){
    clearTimeout(timer);
    timer=null;
    if(!canRotate())return;
    timer=setTimeout(()=>{
      if(!canRotate())return;
      position.setAttribute('aria-live','off');
      select(current+1);
      schedule();
    },delay);
  }
  function setEnabled(value){
    enabled=value&&Boolean(toggle);
    if(toggle){
      toggle.textContent=enabled?'Pauza':'Wznów';
      toggle.toggleAttribute('data-paused',!enabled);
      toggle.setAttribute('aria-label',enabled?'Pauza automatycznej zmiany wydań':'Wznów automatyczną zmianę wydań');
    }
    schedule();
  }
  function step(delta){
    position.setAttribute('aria-live','polite');
    select(current+delta);
    schedule();
  }

  controls.querySelector('[data-live-release-prev]').addEventListener('click',()=>step(-1));
  controls.querySelector('[data-live-release-next]').addEventListener('click',()=>step(1));
  toggle?.addEventListener('click',()=>setEnabled(!enabled));
  motion.addEventListener?.('change',e=>{if(e.matches)setEnabled(false);});

  // Give the reader a full interval after returning or leaving a card.
  list.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse'){hovered=true;schedule();}});
  list.addEventListener('pointerdown',()=>{pressed=true;schedule();});
  const release=()=>{if(pressed){pressed=false;schedule();}};
  list.addEventListener('pointerup',release);
  list.addEventListener('pointercancel',release);
  list.addEventListener('pointerleave',()=>{hovered=false;pressed=false;schedule();});
  list.addEventListener('focusin',schedule);
  list.addEventListener('focusout',()=>queueMicrotask(schedule));
  document.addEventListener('visibilitychange',schedule);
  window.addEventListener('pageshow',schedule);
  if(!inView){
    const observer=new IntersectionObserver(entries=>{
      const entry=entries[entries.length-1];
      inView=entry.isIntersecting&&entry.intersectionRatio>=0.25;
      schedule();
    },{threshold:0.25});
    observer.observe(list);
  }

  select(0);
  controls.hidden=false;
  setEnabled(enabled);
})();
