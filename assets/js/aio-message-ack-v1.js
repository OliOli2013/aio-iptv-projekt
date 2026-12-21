// Native form submission and the required checkbox work without JavaScript too.
(()=>{
  'use strict';
  const dialog=document.querySelector('dialog[aria-labelledby="message-title"]');
  if(!dialog||typeof dialog.showModal!=='function')return;
  dialog.addEventListener('cancel',event=>event.preventDefault());
  dialog.close();
  dialog.showModal();
  dialog.querySelector('h1').focus({preventScroll:true});
  dialog.scrollTop=0;
  window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
})();
