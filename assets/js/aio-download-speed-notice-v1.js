(()=>{'use strict';
 const box=document.getElementById('aio-speed-notice');if(!box)return;
 const account=Boolean(document.querySelector('[data-account-message]'));let generation=0;
 async function refresh(){const g=++generation;box.hidden=true;try{
 let r=await fetch('/api/aio-download-speed?personal=1',{cache:'no-store',credentials:'same-origin'});
 if(r.status===401&&!account)r=await fetch('/api/aio-download-speed',{cache:'no-store',credentials:'same-origin'});
 if(!r.ok||g!==generation)return;const j=await r.json();if(g!==generation||!j.ok||!j.enabled)return;
 const speed=box.querySelector('[data-speed]');if(!speed)return;
 speed.textContent=j.unlimited?'bez limitu prędkości':j.loyalty_enabled&&!j.loyalty_tier?`${j.young_kbps} KB/s (nowe) / ${j.senior_kbps} KB/s (od ${j.loyalty_days} dni)`:j.kbps+' KB/s';
 let note=box.querySelector('[data-loyalty-detail]');if(!note){note=document.createElement('span');note.dataset.loyaltyDetail='1';box.append(note);}
 let copy='';if(j.loyalty_tier){const age=j.account_age_days;copy=age===null?' Staż niepotwierdzony.':` Staż: ${age} dni.`;if(j.upgrade_at){const d=new Date(j.upgrade_at);if(Number.isFinite(+d))copy+=` Wyższy próg od ${d.toLocaleString('pl-PL')}.`;}else if(j.loyalty_tier==='senior')copy+=' Wyższy próg FREE aktywny.';if(j.individual)copy+=' Uwzględniono wyjątek właściciela.';}note.textContent=copy;box.hidden=false;
 }catch{if(g===generation)box.hidden=true;}}
 for(const e of ['aio-account-v2-state','aio-community-auth'])document.addEventListener(e,refresh);
 window.addEventListener('pageshow',refresh);refresh();
})();
