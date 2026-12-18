/* Receiver identities are (brand id, exact catalogue model). Search never authorizes a match. */
export async function getHierarchy(){
  const response=await fetch('/data/community_config.json?v=20261218-modele',{cache:'no-store'});
  if(!response.ok)throw Error('Katalog modeli jest niedostępny.');
  const {topicHierarchy}=await response.json();
  if(!topicHierarchy?.brands)throw Error('Brak listy modeli.');
  return topicHierarchy;
}

export const nameKey=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ');
export function searchKey(value){
  return nameKey(value).replace(/vu\+/g,'vuplus').replace(/mut@nt/g,'mutant').replace(/²/g,'2')
    .replace(/[^a-z0-9+]/g,'');
}
export function receivers(hierarchy){
  return Object.entries(hierarchy.brands).flatMap(([brand,{label,models}])=>
    models.map(model=>({brand,model,label,name:label+' '+model})));
}
export function profileReceiver(hierarchy,rows,value){
  const key=nameKey(value);
  if(!key)return;
  const alias=Object.entries(hierarchy.profileAliases||{}).find(([old])=>nameKey(old)===key);
  const target=alias?nameKey(alias[1]):key;
  const exact=rows.filter(row=>nameKey(row.name)===target);
  if(exact.length===1)return exact[0];
  const short=rows.filter(row=>nameKey(row.model)===target);
  return short.length===1?short[0]:undefined;
}
export function readReceiver(hierarchy,rows){
  try{
    const profile=JSON.parse(localStorage.getItem('aio_tuner_profile_v1')||'{}');
    return profileReceiver(hierarchy,rows,profile?.model);
  }catch{return undefined;}
}
export function guideURL(brand,model){
  const query=new URLSearchParams({brand});
  if(model)query.set('model',model);
  return 'guide-instalacja-image.html?'+query;
}

// Keep historical profile strings and hardware metadata. Never guess specifications for new models.
export async function profileOptions(hardware){
  const hierarchy=await getHierarchy(),rows=receivers(hierarchy);
  const known=new Map();
  for(const record of hardware){
    const row=profileReceiver(hierarchy,rows,record.brand+' '+record.model);
    if(row&&!known.has(row))known.set(row,record);
  }
  return rows.map(row=>({
    ...(known.get(row)||{catalogOnly:true}),brand:row.label,model:row.model,
    guide:guideURL(row.brand,row.model)
  }));
}

function el(tag,content){
  const node=document.createElement(tag);
  if(content)node.textContent=content;
  return node;
}

// A report is an authenticated inbox message. It never writes to the model catalogue.
export function reportReceiver(brand='',model=''){
  const dialog=el('dialog'),form=el('form'),title=el('h2',model?'Zgłoś brak instrukcji':'Zgłoś brakujący model');
  dialog.className='aio-receiver-report';
  title.id='receiver-report-title';
  dialog.setAttribute('aria-labelledby',title.id);
  const input=(caption,value,limit)=>{
    const label=el('label',caption),field=el('input');
    field.type='text';field.required=true;field.maxLength=limit;field.value=value;
    field.pattern='.*\\S.*';
    label.append(field);form.append(label);
    return field;
  };
  form.append(title,el('p','Zgłoszenie trafi do właściciela AIO TunerHub. Podaj oznaczenie z obudowy, bez numeru seryjnego i danych logowania.'));
  const make=input('Marka',brand,45),variant=input('Model i wersja sprzętowa',model,65);
  const label=el('label','Uwagi lub link do instrukcji (opcjonalnie)'),body=el('textarea');
  body.rows=3;body.maxLength=450;label.append(body);
  const actions=el('div'),send=el('button','Wyślij z konta AIO'),close=el('button','Zamknij');
  const message=el('p'),mail=el('a','Przygotuj e-mail');
  send.type='submit';close.type='button';close.onclick=()=>dialog.close();
  actions.append(send,close);message.setAttribute('role','status');
  form.append(label,actions,mail,message);
  dialog.append(form);document.body.append(dialog);
  dialog.addEventListener('close',()=>dialog.remove(),{once:true});
  function payload(){
    const item=make.value.trim()+' '+variant.value.trim();
    return {action:'send',subject:((model?'Instrukcja dla ':'Brak modelu ')+item).slice(0,120),
      body:(model?'Proszę o sprawdzenie instrukcji instalacji dla ':'Proszę o dodanie do katalogu AIO modelu ')+item+'.\n'+body.value.trim()};
  }
  function updateMail(){
    const data=payload();
    mail.href='mailto:aio-iptv@wp.pl?subject='+encodeURIComponent(data.subject)+'&body='+encodeURIComponent(data.body);
  }
  form.addEventListener('input',updateMail);updateMail();
  mail.onclick=e=>{if(!form.reportValidity())e.preventDefault();};
  form.onsubmit=async e=>{
    e.preventDefault();
    if(send.disabled||!form.reportValidity())return;
    send.disabled=true;message.textContent='Wysyłanie zgłoszenia…';
    try{
      const response=await fetch('/api/list-inbox',{method:'POST',credentials:'same-origin',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(payload())});
      const data=await response.json();
      if(!response.ok||data.ok!==true){
        message.textContent=response.status===401?'Zaloguj się na konto AIO lub skorzystaj z poczty.':data.error||'Nie udało się wysłać zgłoszenia.';
        send.disabled=false;return;
      }
      message.textContent='Zgłoszenie zapisane w skrzynce AIO. Właściciel sprawdzi dane przed dodaniem do katalogu.';
      for(const field of [make,variant,body])field.disabled=true;
      mail.hidden=true;send.hidden=true;close.focus();
    }catch{
      message.textContent='Brak potwierdzenia. Przed ponowną wysyłką sprawdź wiadomości na swoim koncie.';
      send.disabled=false;
    }
  };
  dialog.showModal();
  (brand?model?body:variant:make).focus();
}
