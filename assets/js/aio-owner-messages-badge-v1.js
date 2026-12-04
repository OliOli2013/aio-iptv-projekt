/* AIO Messages — independent, accessible header link. Counts remain server-side. */
(()=>{'use strict';
 if(window.__aioOwnerMessagesBadgeV1)return;window.__aioOwnerMessagesBadgeV1=true;
 const css=document.createElement('link');css.rel='stylesheet';css.href='/assets/css/aio-owner-messages-v1.css?v=20261203-account-nav-v1';document.head.append(css);
 let authenticated=false,inflight=false,epoch=0,rerun=false,link=null,counter=null;
 function clear(){link?.remove();link=null;counter=null;authenticated=false;}
 function paint(raw){
   const n=Math.max(0,Math.floor(Number(raw)||0));
   const bar=document.querySelector('.portal-topbar .portal-topbar-links');if(!bar)return;
   if(!link||!bar.contains(link)){
     link=document.createElement('a');link.className='aio-topbar-messages';link.href='/konto.html?widok=konto#aio-messages';
     const icon=document.createElement('span');icon.className='aom1-nav-icon';icon.textContent='✉';icon.setAttribute('aria-hidden','true');
     const label=document.createElement('span');label.className='aom1-nav-label';label.textContent='Wiadomości';
     counter=document.createElement('span');counter.className='aom1-nav-count';counter.setAttribute('aria-hidden','true');
     link.append(icon,label,counter);
     const account=bar.querySelector('a.aio-topbar-account, a[href="konto.html"], a[href="/konto.html"], a[href="/konto"]');
     bar.insertBefore(link,account);
   }
   counter.textContent=n>99?'99+':String(n);counter.hidden=n===0;
   const label=n?`Wiadomości i nowe posty: ${n} nieprzeczytanych`:'Wiadomości i nowe posty: brak nowych';
   link.title=label;link.setAttribute('aria-label',label);
 }
 async function refresh(){
   if(document.hidden)return;
   if(inflight){rerun=true;return;}
   inflight=true;const current=epoch;
   try{
     const r=await fetch('/api/aio-owner-messages?view=unread',{credentials:'include',cache:'no-store'});
     if(current!==epoch)return;
     if(r.status===401||r.status===403){clear();return;}
     if(!r.ok)throw Error('Błąd licznika');
     const data=await r.json();if(current!==epoch)return;
     if(data.ok!==true||!Number.isFinite(data.unread)||data.unread<0)throw Error('Brak danych');
     authenticated=true;paint(data.unread);
   }catch(_){/* Transient failure does not mark notifications read. */}
   finally{inflight=false;if(rerun){rerun=false;void refresh();}}
 }
 function init(){
   void refresh();
   document.addEventListener('aio-community-auth',()=>{epoch++;clear();void refresh();});
   document.addEventListener('aio-owner-messages-updated',()=>void refresh());
   window.addEventListener('focus',()=>void refresh());
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
   window.setInterval(()=>{if(authenticated&&!document.hidden)void refresh();},120000);
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
