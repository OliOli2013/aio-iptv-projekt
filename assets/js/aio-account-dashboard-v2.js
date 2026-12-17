/* AIO Moje Konto V2 — separate administrative mail and unread posts. */
(()=>{'use strict';
 const root=document.querySelector('.a2-main');if(!root)return;
 const q=s=>root.querySelector(s),all=s=>[...root.querySelectorAll(s)];
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};
 const api='/api/aio-owner-messages';
 let active='account',mailOffset=0,postOffset=0,generation=0,busy=false;
 const mailList=q('[data-a2-mail-list]'),postList=q('[data-a2-post-list]'),mailStatus=q('[data-a2-mail-status]'),postStatus=q('[data-a2-post-status]'),more=q('[data-a2-more]'),mailBadge=q('[data-a2-mail-count]'),postCount=q('[data-a2-post-count]'),mailNav=q('[data-a2-mail-nav]');
 const fmt=v=>{const d=new Date(v);return Number.isNaN(+d)?'':d.toLocaleString('pl-PL',{dateStyle:'short',timeStyle:'short'});};
 const btn=(label,fn)=>{const b=el('button','a2-small',label);b.type='button';b.addEventListener('click',fn);return b;};
 const feedback=(node,msg,error=false)=>{node.textContent=msg;node.classList.toggle('a2-error',error);};
 const count=(v)=>Math.max(0,Number(v)||0);
 function select(name){const b=q('[data-a2-tab="'+name+'"]');if(!b||getComputedStyle(b).display==='none')name='account';active=name;for(const tab of all('[data-a2-tab]'))tab.setAttribute('aria-pressed',String(tab.dataset.a2Tab===name));for(const panel of all('[data-a2-panel]'))panel.hidden=panel.dataset.a2Panel!==name;}
 const anchors={'aio-messages':'mail','aio-my-support-history':'support','aio-account-support':'support','aio-account-settings':'account','aio-delete-account':'account','aio-contact-admin':'contact','aio-account-contact-slot':'contact','aio-post-notify-settings':'notifications','aio-account-notifications':'notifications'};
 let routedHash='';
 function route(){const hash=location.hash.slice(1);if(!Object.hasOwn(anchors,hash)){routedHash='';return;}
  if(routedHash===hash)return;
  select(anchors[hash]);
  if(active!==anchors[hash])return; // retry selection once authentication reveals the tab
  routedHash=hash;
  if(hash==='aio-delete-account'){const fold=q('#aio-delete-account');if(fold)fold.open=true;}
 }
 async function request(url,body){const r=await fetch(url,{credentials:'same-origin',cache:'no-store',...(body?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});const d=await r.json().catch(()=>({}));if(!r.ok||d.ok!==true)throw Object.assign(Error(d.error||'Nie udało się odczytać danych.'),{status:r.status});return d;}
 function notify(){document.dispatchEvent(new Event('aio-owner-messages-updated'));}
 function updateCounts(d){const m=count(d.mail_unread),p=count(d.post_unread);mailBadge.textContent=String(m);mailBadge.hidden=m===0;postCount.textContent='('+p+')';}
 function rowText(msg){const t=el('div','a2-row-text');t.append(el('strong','',msg.subject||'Bez tytułu'),el('small','', [msg.sender_name,fmt(msg.created_at)].filter(Boolean).join(' · ')));return t;}
 function renderMail(d){mailList.replaceChildren();mailNav.replaceChildren();const rows=d.mail_rows||[];feedback(mailStatus,rows.length?'':'Brak wiadomości od administracji.');for(const msg of rows){const row=el('article','a2-row a2-mail-row'+(msg.read_at?'':' a2-unread')),top=el('div','a2-mail-top'),body=el('p','a2-mail-body');body.hidden=true;const open=btn(msg.read_at?'Otwórz':'Przeczytaj',async()=>{if(busy)return;if(!body.hidden){body.hidden=true;open.textContent='Otwórz';return;}busy=true;open.disabled=true;const gen=generation;try{const data=await request(api,{action:'open',id:msg.id});if(gen!==generation)return;body.textContent=data.message.body||'';body.hidden=false;row.classList.remove('a2-unread');open.textContent='Zwiń';if(!msg.read_at){msg.read_at=true;const n=Math.max(0,count(mailBadge.textContent)-1);mailBadge.textContent=String(n);mailBadge.hidden=n===0;}notify();}catch(e){if(gen===generation)feedback(mailStatus,e.message,true);}finally{busy=false;open.disabled=false;}});top.append(rowText(msg),open);row.append(top,body);mailList.append(row);}
 if(mailOffset>0)mailNav.append(btn('← Nowsze',()=>{mailOffset=Math.max(0,mailOffset-10);void load();}));if(d.mail_has_more)mailNav.append(btn('Starsze →',()=>{mailOffset+=10;void load();}));}
 function renderPosts(d){postList.replaceChildren();const rows=(d.post_rows||[]).filter(x=>x.kind==='post'&&!x.read_at);feedback(postStatus,rows.length?'':(count(d.post_unread)?'Brak postów na tej stronie.':'Nie masz nieprzeczytanych postów.'));for(const msg of rows){const row=el('article','a2-row a2-unread');const open=btn('Otwórz →',async()=>{if(busy)return;busy=true;open.disabled=true;const gen=generation;try{const data=await request(api,{action:'open',id:msg.id});if(gen!==generation)return;const url=String(data.message?.post_url||'');if(!/^post\.html\?id=[a-z0-9_-]{8,100}$/i.test(url)){await load();feedback(postStatus,'Odczytano powiadomienie. Post znajdziesz w Społeczności.');return;}row.remove();notify();location.assign('/'+url);}catch(e){if(gen===generation)feedback(postStatus,e.message,true);}finally{busy=false;open.disabled=false;}});row.append(rowText(msg),open);postList.append(row);}
 more.hidden=!d.post_has_more;const prior=q('[data-a2-post-prev]');prior?.remove();if(postOffset>0){const prev=btn('← Nowsze',()=>{postOffset=Math.max(0,postOffset-10);void load();});prev.dataset.a2PostPrev='1';more.before(prev);}}
 async function load(){const gen=++generation;feedback(postStatus,'Sprawdzamy nowe posty…');try{const d=await request(api+'?view=account_dashboard&mail_offset='+mailOffset+'&post_offset='+postOffset);if(gen!==generation)return;if(postOffset>0&&!d.post_rows?.length){postOffset=0;void load();return;}if(mailOffset>0&&!d.mail_rows?.length){mailOffset=0;void load();return;}updateCounts(d);renderMail(d);renderPosts(d);}catch(e){if(gen!==generation)return;mailList.replaceChildren();postList.replaceChildren();mailNav.replaceChildren();q('[data-a2-post-prev]')?.remove();more.hidden=true;mailBadge.hidden=true;mailBadge.textContent='';postCount.textContent='';const guest=e.status===401||e.status===403;feedback(mailStatus,guest?'Zaloguj się i potwierdź e-mail.':e.message,!guest);feedback(postStatus,guest?'Zaloguj się, aby zobaczyć nowe posty.':e.message,!guest);}}
 function reset(){mailOffset=0;postOffset=0;mailList.replaceChildren();postList.replaceChildren();mailBadge.hidden=true;mailBadge.textContent='';postCount.textContent='';more.hidden=true;void load();}
 for(const tab of all('[data-a2-tab]'))tab.addEventListener('click',()=>{if(location.hash)history.replaceState(null,'',location.pathname+location.search);routedHash='';select(tab.dataset.a2Tab);});
 for(const b of all('[data-a2-reload]'))b.addEventListener('click',()=>{if(b.dataset.a2Reload==='mail')mailOffset=0;else postOffset=0;void load();});
 more.addEventListener('click',()=>{postOffset+=10;void load();});
 window.addEventListener('hashchange',route);window.addEventListener('pageshow',ev=>{if(ev.persisted)reset();});
 document.addEventListener('aio-community-auth',reset);document.addEventListener('aio-post-notify-settings-saved',()=>{postOffset=0;void load();});
 // The existing status controller emits this after checking actual authentication.
 document.addEventListener('aio-account-v2-state',()=>{const b=q('[data-a2-tab="'+active+'"]');if(!b||getComputedStyle(b).display==='none')select('account');route();});
 select('account');route();void load();
})();
