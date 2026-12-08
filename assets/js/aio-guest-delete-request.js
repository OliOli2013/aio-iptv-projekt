/* Only a request for manual review; never authentication or direct deletion. */
(()=>{'use strict';
 const API='/api/aio-guest-delete-request';
 const node=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e;};
 const button=text=>{const b=node('button',text);b.type='submit';b.className='button';return b;};
 async function send(body){
  const res=await fetch(API,{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const d=await res.json().catch(()=>({}));if(!res.ok||!d.ok)throw Error(d.error||'Usługa jest chwilowo niedostępna.');
  return d.message;
 }
 function render(root){
  const help=node('p','Bez logowania złóż wniosek dotyczący jednego konta. Kod potwierdzi dostęp do przypisanego adresu. O usunięciu zdecyduje administrator.');
  const form=node('form'),emailLabel=node('label','E-mail konta, które chcesz usunąć '),email=node('input');email.type='email';email.required=true;email.maxLength=254;email.autocomplete='email';emailLabel.append(email);
  const next=button('Wyślij kod na e-mail'),sendRow=node('p');sendRow.append(next);form.append(emailLabel,sendRow);
  const status=node('p');status.setAttribute('role','status');
  const step=node('form'),codeLabel=node('label','Kod z wiadomości e-mail '),code=node('input');code.type='text';code.required=true;code.autocomplete='one-time-code';code.maxLength=88;codeLabel.append(code);
  const description=node('p'),confirm=button('Przekaż wniosek administratorowi'),row=node('p');row.append(confirm);step.append(description,codeLabel,row);step.hidden=true;
  const fallback=node('p','Nie masz kodu? '),mail=node('a','Napisz do administratora');mail.href='mailto:aio-iptv@wp.pl?subject=Wniosek%20o%20usuni%C4%99cie%20konta%20AIO';fallback.append(mail,document.createTextNode(' z adresu przypisanego do konta. Nie podawaj hasła.'));
  root.append(help,form,step,status,fallback);
  let fixedEmail='';
  form.addEventListener('submit',async e=>{e.preventDefault();next.disabled=true;
   const target=email.value.trim();
   email.readOnly=true;
   try{status.textContent=await send({action:'send_code',email:target});fixedEmail=target;email.value=target;
    description.textContent='Wniosek dotyczy tylko konta przypisanego do: '+fixedEmail;
    step.hidden=false;next.textContent='Wyślij kod ponownie';code.focus();
   }catch(error){email.readOnly=!!fixedEmail;status.textContent=error.message;}finally{next.disabled=false;}
  });
  const back=node('button','Zmień e-mail');back.type='button';back.className='button';row.append(document.createTextNode(' '),back);
  back.addEventListener('click',()=>{fixedEmail='';email.readOnly=false;step.hidden=true;code.value='';status.textContent='';next.textContent='Wyślij kod na e-mail';email.focus();});
  step.addEventListener('submit',async e=>{e.preventDefault();if(!fixedEmail)return;confirm.disabled=true;back.disabled=true;next.disabled=true;
   try{status.textContent=await send({action:'submit_request',email:fixedEmail,code:code.value.trim()});form.hidden=true;step.hidden=true;code.value='';}
   catch(error){status.textContent=error.message;}finally{confirm.disabled=false;back.disabled=false;next.disabled=false;}
  });
 }
 window.AIOGuestDeleteRequest=Object.freeze({render});
})();
