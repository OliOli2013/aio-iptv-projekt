(()=>{'use strict';
const $=id=>document.getElementById(id);
const status=$('appeal-status'),form=$('appeal-form'),button=$('appeal-submit');
const history=$('appeal-history'),items=$('appeal-items'),hint=$('appeal-login-hint');
const registration=$('appeal-registration-help'),guidance=$('appeal-guidance');
const accountActions=$('appeal-account-actions');
if(!status||!form||!button||!history||!items||!hint)return;
const link='/api/aio-review-appeal';
const followupMessageId='appeal-followup-message';
function setStatus(s,error=false){status.textContent=s;status.classList.toggle('error',error);}
function text(tag,value){const el=document.createElement(tag);el.textContent=value;return el;}
function response(box,title,message){
  if(message)box.append(text('strong',title),text('p',message));
}
function addFollowup(box,id){
  const fold=document.createElement('details');
  fold.append(text('summary','Dodaj jedno uzupełnienie'));
  const entry=document.createElement('form');
  const label=text('label','Podaj tylko nowe fakty');
  label.htmlFor=followupMessageId+'-'+id;
  const message=document.createElement('textarea');
  message.id=label.htmlFor;message.rows=4;message.minLength=20;message.maxLength=2000;
  message.required=true;message.placeholder='Nie podawaj hasła, kodów ani danych płatniczych.';
  const send=text('button','Wyślij uzupełnienie do właściciela');
  send.type='submit';send.className='appeal-button';
  entry.append(label,message,send);
  entry.addEventListener('submit',async e=>{
    e.preventDefault();if(send.disabled)return;
    const value=message.value.trim();
    if(value.length<20){setStatus('Opisz nowe fakty w co najmniej 20 znakach.',true);return;}
    send.disabled=true;setStatus('Wysyłam uzupełnienie…');
    try{
      const data=await api('POST',{action:'follow_up',appeal_id:id,message:value});
      await refresh();setStatus(data.message);
    }catch(err){setStatus(err.message,true);}finally{send.disabled=false;}
  });
  fold.append(entry);box.append(fold);
}
function showHistory(rows){
  items.replaceChildren();history.hidden=!rows.length;
  for(const r of rows){
    const box=document.createElement('article');box.className='appeal-item';
    const d=new Date(r.created_at);
    const date=text('small',Number.isNaN(d.getTime())?'Wiadomość':d.toLocaleString('pl-PL'));
    box.append(date);
    response(box,'Potwierdzenie automatyczne',r.automatic_reply);
    if(r.admin_reply)response(box,'Odpowiedź właściciela',r.admin_reply);
    else box.append(text('strong','Oczekuje na odpowiedź właściciela'));
    if(r.followup_at){
      box.append(text('small','Uzupełnienie zapisano'));
      response(box,'Odpowiedź właściciela na uzupełnienie',r.followup_admin_reply);
    }else if(r.can_follow_up)addFollowup(box,r.id);
    items.append(box);
  }
}
async function api(method,body){
  const res=await fetch(link,{method,credentials:'include',cache:'no-store',headers:method==='POST'?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
  const data=await res.json().catch(()=>({ok:false,error:'Błąd odpowiedzi serwera'}));
  if(!res.ok||data.ok!==true)throw new Error(data.error||'Błąd połączenia.');return data;
}
async function refresh(){
  try{
    const data=await api('GET');
    form.hidden=!data.eligible;hint.hidden=!!data.authenticated;
    if(guidance)guidance.hidden=!data.authenticated;
    if(accountActions)accountActions.hidden=!data.authenticated;
    if(registration && data.registration_help)registration.textContent=data.registration_help;
    showHistory(data.authenticated?(data.items||[]):[]);
    setStatus(data.eligible?'Konto: '+data.account_name+'. Możesz wysłać odwołanie.':data.message);
  }catch(_){
    form.hidden=true;history.hidden=true;items.replaceChildren();hint.hidden=false;
    if(guidance)guidance.hidden=true;
    if(accountActions)accountActions.hidden=true;
    setStatus('Nie udało się sprawdzić sesji. Możesz skorzystać z kontaktu e-mail.',true);
  }
}
form.addEventListener('submit',async e=>{
  e.preventDefault();if(button.disabled)return;
  const message=$('appeal-message').value.trim();if(message.length<20){setStatus('Opisz sytuację w co najmniej 20 znakach.',true);return;}
  button.disabled=true;setStatus('Wysyłam odwołanie…');
  try{const data=await api('POST',{action:'send',message});$('appeal-message').value='';await refresh();setStatus(data.message||'Wiadomość wysłana.');}
  catch(err){setStatus(err.message,true);}finally{button.disabled=false;}
});
refresh();
})();
