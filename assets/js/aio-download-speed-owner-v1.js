(()=>{'use strict';
 const form=document.getElementById('aio-speed-form');if(!form)return;
 const get=id=>document.getElementById('aio-speed-'+id);
 const enabled=get('enabled'),kbps=get('kbps'),loyal=get('loyalty'),young=get('young'),senior=get('senior'),days=get('days'),msg=get('msg'),save=form.querySelector('button');
 let busy=true;
 const endpoint='/api/owner-download-speed';
 async function read(opts){const r=await fetch(endpoint,{credentials:'same-origin',cache:'no-store',...opts});const j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'Błąd ustawień');return j;}
 function sync(){enabled.disabled=busy;loyal.disabled=busy;kbps.disabled=busy||loyal.checked;for(const e of [young,senior,days])e.disabled=busy||!loyal.checked;save.disabled=busy;}
 function display(j){enabled.checked=j.enabled;kbps.value=j.kbps;loyal.checked=j.loyalty_configured?j.loyalty_enabled:true;young.value=j.young_kbps;senior.value=j.senior_kbps;days.value=j.loyalty_days;
 msg.textContent=!j.loyalty_configured?'Nowa polityka nie jest jeszcze zapisana. Włącz ograniczenie i zapisz, aby aktywować 15/50 KB/s.':!j.enabled?'Ograniczenie wyłączone.':j.loyalty_enabled?`Aktywny staż FREE: ${j.young_kbps} KB/s do ${j.loyalty_days} dni, następnie ${j.senior_kbps} KB/s.`:`Aktywny jednolity limit FREE: ${j.kbps} KB/s.`;}
 loyal.addEventListener('change',sync);
 form.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;const data={enabled:enabled.checked,kbps:Number(kbps.value),loyalty_enabled:loyal.checked,young_kbps:Number(young.value),senior_kbps:Number(senior.value),loyalty_days:Number(days.value)};
 if(![data.kbps,data.young_kbps,data.senior_kbps].every(v=>Number.isInteger(v)&&v>=5&&v<=10000)||data.senior_kbps<data.young_kbps||!Number.isInteger(data.loyalty_days)||data.loyalty_days<1||data.loyalty_days>3650){msg.textContent='Sprawdź zakresy i upewnij się, że wyższy próg nie jest niższy od podstawowego.';return;}
 busy=true;sync();try{display(await read({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}));}catch(e){msg.textContent=e.message;}finally{busy=false;sync();}});
 read().then(j=>{display(j);busy=false;sync();}).catch(e=>{msg.textContent=e.message;});
})();
