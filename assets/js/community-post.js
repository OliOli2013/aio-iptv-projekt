/* Społeczność AIO — Cloudflare post view + edycja wpisów/zdjęć, 2026-10-08 */
(function(){
  'use strict';
  const q=(s,c=document)=>c.querySelector(s);
  let post=null,comments=[],replyTo=null,requestSeq=0;
  let loadedPost='',loadedComments='',loadedViewer=null;
  const viewer=()=>String(AIOCommunity.user?.id||'')+':'+Boolean(AIOCommunity.isAdmin());

  // Read the anchor immediately before changing the DOM, not before waiting for the server.
  // Never scroll a fresh page or override back/forward restoration.
  function keepReadingPlace(update,preferComposer=false){
    const viewport=document.documentElement.clientHeight;
    const topInset=Math.max(0,Math.min(viewport/3,q('.site-header')?.getBoundingClientRect().bottom||0));
    const visible=node=>{
      const rect=node?.getBoundingClientRect();
      return rect&&rect.height>0&&rect.bottom>topInset&&rect.top<viewport;
    };
    const composer=q('[data-comment-content]');
    const nodes=[...document.querySelectorAll('[data-community-post] h1,[data-comment-id],[data-comment-content]')].filter(visible);
    const anchor=(preferComposer||document.activeElement===composer)&&visible(composer)?composer:nodes[0];
    const id=anchor?.id,top=anchor?.getBoundingClientRect().top;
    const y=window.scrollY;
    update();
    if(!anchor||y===0)return;
    const current=anchor.isConnected?anchor:id?document.getElementById(id):q('[data-community-post] h1');
    const rect=current?.getBoundingClientRect();
    const delta=rect&&rect.height>0?rect.top-top:0;
    if(Math.abs(delta)>1)window.scrollBy({top:delta,behavior:'instant'});
  }
  const seenNotices=new Set();
  function markSeen(post){
    const user=AIOCommunity.user;
    if(!user?.id||!post||post.teaser||!post.id||! /^[a-z0-9_-]{8,100}$/i.test(post.id))return;
    const key=user.id+":"+post.id;if(seenNotices.has(key))return;seenNotices.add(key);
    fetch("/api/aio-owner-messages",{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"content-type":"application/json"},body:JSON.stringify({action:"open",id:"p_"+post.id})}).then(r=>{if(r.ok)document.dispatchEvent(new Event("aio-owner-messages-updated"));else if(r.status!==404)seenNotices.delete(key);}).catch(()=>seenNotices.delete(key));
  }

  function boot(){if(!window.AIOCommunity)return;if(AIOCommunity.ready)init();else document.addEventListener('aio-community-ready',init,{once:true});}

  async function init(){
    bind();
    document.addEventListener('aio-community-auth',()=>void load());
    await load();
  }

  function bind(){
    const form=q('[data-comment-form]');if(form)form.addEventListener('submit',submitComment);
    const input=q('[data-comment-content]'),count=q('[data-comment-count]');
    if(input&&count){
      const max=Number(AIOCommunity.config?.maxCommentLength||10000);
      input.oninput=()=>count.textContent=AIOCommunity.characterLabel(input.value.length,max);
      input.dispatchEvent(new Event('input'));
    }
    document.addEventListener('click',handle);
  }

  async function load(preferComposer=false){
    const id=new URLSearchParams(location.search).get('id')||'',root=q('[data-community-post]'),commentsRoot=q('[data-community-comments]');
    if(!id){root.innerHTML='<div class="community-error">Brak identyfikatora wpisu.</div>';return;}
    const current=viewer(), seq=++requestSeq;
    if(loadedViewer!==null&&loadedViewer!==current){
      // A genuine session change must not leave the previous account's content or draft visible.
      post=null;comments=[];replyTo=null;loadedPost='';loadedComments='';
      root.replaceChildren();commentsRoot?.replaceChildren();
      const input=q('[data-comment-content]');
      if(input){input.value='';input.dispatchEvent(new Event('input'));}
      renderForm();
      const form=q('[data-comment-form]');if(form)form.hidden=true;
    }
    loadedViewer=current;
    try{
      const d=await AIOCommunity.apiGet('post',{id});
      if(seq!==requestSeq||current!==viewer())return;
      const next=d.post,nextComments=d.comments||[];
      // Reply totals do not affect the post markup; a new answer must not recreate its photos.
      const {comment_count,updated_at,...visiblePost}=next;
      const postKey=JSON.stringify(visiblePost);
      const commentsKey=JSON.stringify([next.best_comment_id,next.author_id,nextComments]);
      const update=()=>{
        post=next;comments=nextComments;
        if(postKey!==loadedPost){renderPost();loadedPost=postKey;}
        if(commentsKey!==loadedComments){renderComments();loadedComments=commentsKey;}
        renderForm();
      };
      if(loadedPost)keepReadingPlace(update,preferComposer);else update();
      markSeen(post);
    }catch(err){
      if(seq!==requestSeq||current!==viewer())return;
      const msg=AIOCommunity.friendlyError(err);
      loadedPost='';loadedComments='';post=null;comments=[];replyTo=null;
      commentsRoot?.replaceChildren();
      const form=q('[data-comment-form]');if(form)form.hidden=true;
      if(/Zaloguj/i.test(msg)&&!AIOCommunity.user){
        root.innerHTML='<section class="community-access-gate compact"><div class="community-access-icon">🔒</div><h1>Zaloguj się, aby przeczytać ten wpis</h1><button class="button primary" type="button" data-community-login>Zaloguj się / utwórz konto</button></section>';
        if(commentsRoot)commentsRoot.innerHTML='';
      }else root.innerHTML=`<div class="community-error">${AIOCommunity.escape(msg)}</div>`;
    }
  }

  function renderPost(){
    const root=q('[data-community-post]');if(!root||!post)return;
    const topic=window.AIOTopicsV4?.badge(post,true)||'';
    if(post.teaser){
      const original=post.attachments?.[0]?.url;
      const image=original||window.AIOTopicArt?.thumbnail(post);
      root.innerHTML=`<article class="community-post-card aio-community-teaser"><div class="community-post-content">
        <span class="aio-teaser-eyebrow">PODGLĄD WPISU SPOŁECZNOŚCI AIO</span><div class="aio-topic-meta">${topic}</div><h1>${AIOCommunity.escape(post.title)}</h1>
        ${image?`<div class="aio-teaser-photo"><img src="${AIOCommunity.escapeAttr(image)}" loading="lazy" decoding="async" ${original?'alt="Grafika wpisu" data-community-image':'alt="" class="aio-topic-illustration"'}></div>`:''}
        <div class="aio-teaser-gate"><strong>🔒 Dalsza treść wymaga konta</strong>
        <p>Zarejestruj się lub zaloguj, aby przeczytać cały wpis, zobaczyć pozostałe zdjęcia i komentarze.</p>
        <button class="button primary" type="button" data-community-login>Zarejestruj się / Zaloguj</button>
        <a class="aio-teaser-link" href="community.html">Zobacz inne wpisy →</a></div></div></article>`;
      return;
    }
    const a=post.author||{},type=AIOCommunity.postType(post.post_type),imgs=(post.attachments||[]).filter(x=>x.url);
    const canManage=AIOCommunity.isOwner(post.author_id)||AIOCommunity.isAdmin();
    const canSolve=AIOCommunity.user&&canManage&&post.post_type==='problem';

    root.innerHTML=`<article data-post-id="${AIOCommunity.escapeAttr(post.id)}" class="community-post-card ${post.kind==='official'?'official':''}">
      <header class="community-post-head">${AIOCommunity.avatarHtml(a,a.display_name)}<div class="community-post-author"><strong><a href="profile.html?id=${AIOCommunity.escapeAttr(post.author_id)}">${AIOCommunity.escape(a.display_name||'Użytkownik')}</a></strong><small>${AIOCommunity.escape(AIOCommunity.timeAgo(post.created_at))}</small></div></header>
      <div class="community-post-content"><div class="community-post-tags">${post.kind==='official'?'<span class="community-status-pill official">✓ Oficjalne</span>':''}${post.pinned?'<span class="community-status-pill pinned">📌 Przypięte</span>':''}${post.featured?'<span class="community-status-pill featured">★ Wyróżnione</span>':''}<span class="community-status-pill post-type ${AIOCommunity.escapeAttr(type.id)}">${AIOCommunity.escape(type.icon+' '+type.label)}</span>${post.solved?'<span class="community-status-pill solved">✅ Rozwiązane</span>':''}</div><div class="aio-topic-meta">${topic}</div><h1>${AIOCommunity.escape(post.title)}</h1><div class="community-post-text">${AIOCommunity.formatText(post.content)}</div>${post.edited_at?`<p class="community-edit-note">✏️ Wpis edytowany ${AIOCommunity.escape(AIOCommunity.timeAgo(post.edited_at))}${post.edit_reason?' • '+AIOCommunity.escape(post.edit_reason):''}</p>`:''}${imgs.length?`<div class="community-media-grid ${imgs.length===1?'one':''}">${imgs.map(x=>`<img src="${AIOCommunity.escapeAttr(x.url)}" alt="Zdjęcie do wpisu" loading="lazy" data-community-image>`).join('')}</div>`:''}</div>
      <footer class="community-post-footer">${reaction('helpful','👍 Pomocne')}${reaction('works','✅ Działa')}${reaction('thanks','❤️ Dziękuję')}${canSolve?`<button class="community-action solution-action" type="button" data-toggle-solved>${post.solved?'↩ Otwórz ponownie':'✅ Oznacz jako rozwiązane'}</button>`:''}${AIOCommunity.user?`<button class="community-action" type="button" data-follow-post>${post.following?'🔔 Obserwujesz':'🔕 Obserwuj'}</button><button class="community-action" type="button" data-report-current-post>⚑ Zgłoś</button>`:''}${AIOCommunity.isAdmin()?`<button class="community-action" type="button" data-pin-current-post>${post.pinned?'📌 Odepnij':'📌 Przypnij'}</button><button class="community-action" type="button" data-feature-current-post>${post.featured?'★ Usuń wyróżnienie':'★ Wyróżnij'}</button>`:''}${canManage?'<button class="community-action" type="button" data-edit-current-post>✏️ Edytuj wpis</button><button class="community-action danger" type="button" data-delete-current-post>Usuń wpis</button>':''}</footer>
    </article>`;
  }

  function reaction(type,label){
    const r=post.reactions||{};
    return `<button class="community-reaction ${r.mine===type?'active':''}" type="button" data-post-reaction="${type}">${label} <span>${Number(r[type]||0)}</span></button>`;
  }

  function renderComments(){
    const root=q('[data-community-comments]');if(!root)return;
    if(!AIOCommunity.user){
      root.innerHTML='<div class="community-access-gate compact"><h2>Zaloguj się, aby zobaczyć komentarze</h2><button class="button primary" data-community-login>Zaloguj się</button></div>';
      return;
    }
    if(!comments.length){root.innerHTML='<div class="community-empty"><strong>Brak odpowiedzi.</strong></div>';return;}
    root.innerHTML=comments.map(c=>{
      const a=c.author||{},best=post.best_comment_id===c.id,canDelete=AIOCommunity.isOwner(c.author_id)||AIOCommunity.isAdmin(),canBest=(AIOCommunity.isOwner(post.author_id)||AIOCommunity.isAdmin())&&!best;
      return `<article data-post-id="${AIOCommunity.escapeAttr(post.id)}" data-comment-id="${AIOCommunity.escapeAttr(c.id)}" class="community-comment ${c.parent_id?'reply ':''}${best?'best-answer':''}" id="comment-${AIOCommunity.escapeAttr(c.id)}">${best?'<div class="community-best-answer-badge">✅ Najlepsza odpowiedź</div>':''}<header class="community-comment-head">${AIOCommunity.avatarHtml(a,a.display_name)}<div><strong><a href="profile.html?id=${AIOCommunity.escapeAttr(c.author_id)}">${AIOCommunity.escape(a.display_name||'Użytkownik')}</a></strong><small>${AIOCommunity.escape(AIOCommunity.timeAgo(c.created_at))}</small></div></header><div class="community-comment-body">${AIOCommunity.formatText(c.content)}</div><div class="community-comment-actions"><button class="community-action" type="button" data-comment-reply="${AIOCommunity.escapeAttr(c.id)}">Odpowiedz</button>${canBest?`<button class="community-action solution-action" data-best-answer="${AIOCommunity.escapeAttr(c.id)}">✅ Oznacz jako rozwiązanie</button>`:''}<button class="community-action" data-report-comment="${AIOCommunity.escapeAttr(c.id)}">Zgłoś</button>${canDelete?`<button class="community-action danger" data-delete-comment="${AIOCommunity.escapeAttr(c.id)}">Usuń</button>`:''}</div></article>`;
    }).join('');
  }

  function renderForm(){
    const guest=q('[data-comment-guest]'),form=q('[data-comment-form]'),locked=q('[data-comment-locked]');
    if(guest)guest.hidden=Boolean(AIOCommunity.user);
    if(form)form.hidden=!AIOCommunity.user||Boolean(post?.locked);
    if(locked)locked.hidden=!post?.locked;
  }

  async function submitComment(e){
    e.preventDefault();
    const input=q('[data-comment-content]',e.currentTarget);
    const draft=input.value;
    if(!post||!draft.trim())return;
    const b=e.currentTarget.querySelector('button[type="submit"]');
    if(b.disabled)return;
    b.disabled=true;
    const current=viewer();
    try{
      await AIOCommunity.api('create_comment',{postId:post.id,content:draft.trim(),parentId:replyTo?.id||null});
      if(current!==viewer())return;
      if(input.value===draft){input.value='';input.dispatchEvent(new Event('input'));}
      replyTo=null;await load(true);
      AIOCommunity.showToast('Odpowiedź dodana.','success');
    }catch(err){
      AIOCommunity.showToast(AIOCommunity.friendlyError(err),'error');
    }finally{b.disabled=false;}
  }

  function buildEditDialog(){
    let dialog=q('[data-community-edit-dialog]');
    if(dialog)return dialog;

    dialog=document.createElement('dialog');
    dialog.className='community-dialog aio-edit-dialog-v1';
    dialog.setAttribute('data-community-edit-dialog','');
    dialog.innerHTML=`
      <form class="community-dialog-card community-form" data-community-edit-form style="max-width:860px;width:min(94vw,860px);max-height:90vh;overflow:auto">
        <button class="community-dialog-close" type="button" aria-label="Zamknij">✕</button>
        <p class="eyebrow">Społeczność AIO</p>
        <h2>Edytuj wpis</h2>

        <div class="community-form-row">
          <div class="community-field">
            <label>Rodzaj wpisu</label>
            <select data-edit-post-type required></select>
          </div>
          <div class="community-field">
            <label>Kategoria</label>
            <select data-edit-category required></select>
          </div>
        </div>

        <label class="community-field">
          <span>Tytuł</span>
          <input data-edit-title maxlength="140" minlength="6" required>
        </label>

        <label class="community-field">
          <span>Treść</span>
          <textarea data-edit-content maxlength="50000" minlength="20" rows="14" required></textarea>
          <small data-edit-count></small>
        </label>

        <div class="community-field">
          <label>Obecne zdjęcia</label>
          <div data-edit-existing-images></div>
          <small>Odznacz zdjęcia, które mają zostać usunięte z wpisu.</small>
        </div>

        <div class="community-field">
          <label>Dodaj nowe zdjęcia</label>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple data-edit-new-images>
          <small>Łącznie po zapisaniu wpis może mieć maksymalnie 12 zdjęć.</small>
          <div class="community-image-preview" data-edit-preview></div>
        </div>

        <label class="community-notice success" data-edit-official-wrap hidden>
          <input type="checkbox" data-edit-official> Oficjalny wpis AIO TunerHub
        </label>


        <div class="community-form-actions">
          <button class="button primary" type="submit" data-edit-save>Zapisz zmiany</button>
          <button class="button" type="button" data-edit-cancel>Anuluj</button>
        </div>
      </form>`;

    document.body.appendChild(dialog);

    dialog.querySelector('.community-dialog-close').addEventListener('click',()=>dialog.close());
    dialog.querySelector('[data-edit-cancel]').addEventListener('click',()=>dialog.close());
    dialog.querySelector('[data-community-edit-form]').addEventListener('submit',saveEdit);
    dialog.querySelector('[data-edit-new-images]').addEventListener('change',previewEditImages);

    const textarea=dialog.querySelector('[data-edit-content]');
    textarea.addEventListener('input',()=>{
      dialog.querySelector('[data-edit-count]').textContent=AIOCommunity.characterLabel(textarea.value.length,50000);
    });

    return dialog;
  }

  async function openEditDialog(){
    if(!post||!(AIOCommunity.isOwner(post.author_id)||AIOCommunity.isAdmin()))return;
    let original;
    try{
      const response=await fetch('/api/community-edit?id='+encodeURIComponent(post.id),{credentials:'same-origin',cache:'no-store'});
      original=await response.json();
      if(!response.ok||!original.ok)throw Error('Nie udało się otworzyć treści do edycji.');
    }catch(error){AIOCommunity.showToast(AIOCommunity.friendlyError(error),'error');return;}
    const dialog=buildEditDialog();

    const typeSelect=dialog.querySelector('[data-edit-post-type]');
    const categorySelect=dialog.querySelector('[data-edit-category]');
    typeSelect.innerHTML=(AIOCommunity.config?.postTypes||[]).map(x=>`<option value="${AIOCommunity.escapeAttr(x.id)}">${AIOCommunity.escape(x.icon+' '+x.label)}</option>`).join('');
    categorySelect.innerHTML=(AIOCommunity.config?.categories||[]).map(x=>`<option value="${AIOCommunity.escapeAttr(x.id)}">${AIOCommunity.escape(x.icon+' '+x.label)}</option>`).join('');

    typeSelect.value=post.post_type||'problem';
    categorySelect.value=post.category||'inne';
    dialog.querySelector('[data-edit-title]').value=original.title||'';
    dialog.querySelector('[data-edit-content]').value=original.content||'';
    dialog.querySelector('[data-edit-content]').dispatchEvent(new Event('input'));

    const officialWrap=dialog.querySelector('[data-edit-official-wrap]');
    const officialInput=dialog.querySelector('[data-edit-official]');
    officialWrap.hidden=!AIOCommunity.isAdmin();
    officialInput.checked=post.kind==='official';


    const existing=dialog.querySelector('[data-edit-existing-images]');
    const attachments=Array.isArray(post.attachments)?post.attachments:[];
    if(!attachments.length){
      existing.innerHTML='<p class="community-muted">Ten wpis nie ma obecnie zdjęć.</p>';
    }else{
      existing.innerHTML=`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">${attachments.map((item,index)=>`
        <label style="display:block;border:1px solid rgba(127,127,127,.25);border-radius:12px;padding:10px">
          ${item.url?`<img src="${AIOCommunity.escapeAttr(item.url)}" alt="Zdjęcie ${index+1}" loading="lazy" style="width:100%;height:120px;object-fit:cover;border-radius:8px;margin-bottom:8px">`:''}
          <span style="display:flex;gap:8px;align-items:center">
            <input type="checkbox" data-keep-attachment="${index}" checked>
            <span>Zachowaj: ${AIOCommunity.escape(item.name||('zdjęcie '+(index+1)))}</span>
          </span>
        </label>`).join('')}</div>`;
    }

    dialog.querySelector('[data-edit-new-images]').value='';
    dialog.querySelector('[data-edit-preview]').innerHTML='';

    window.AIOTopicsV4?.bindForm(dialog,post); // AIO_TOPICS_V4_20261111
    if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  }

  function previewEditImages(e){
    const dialog=q('[data-community-edit-dialog]');
    if(!dialog)return;
    const root=dialog.querySelector('[data-edit-preview]');
    root.innerHTML='';
    const files=Array.from(e.target.files||[]).slice(0,12);
    files.forEach(file=>{
      const figure=document.createElement('figure');
      const img=document.createElement('img');
      const url=URL.createObjectURL(file);
      img.src=url;img.alt=file.name;
      img.onload=()=>URL.revokeObjectURL(url);
      figure.appendChild(img);root.appendChild(figure);
    });
  }

  async function deleteUploadedMedia(key){
    if(!key)return;
    try{
      await fetch('/api/community-media?key='+encodeURIComponent(key),{
        method:'DELETE',credentials:'include',cache:'no-store'
      });
    }catch(_){}
  }

  async function saveEdit(e){
    e.preventDefault();
    if(!post)return;

    const form=e.currentTarget;
    const dialog=form.closest('[data-community-edit-dialog]');
    const save=form.querySelector('[data-edit-save]');
    const title=form.querySelector('[data-edit-title]').value.trim();
    const content=form.querySelector('[data-edit-content]').value.trim();

    if(title.length<6){AIOCommunity.showToast('Tytuł musi mieć co najmniej 6 znaków.','error');return;}
    if(content.length<20){AIOCommunity.showToast('Treść musi mieć co najmniej 20 znaków.','error');return;}

    const oldAttachments=Array.isArray(post.attachments)?post.attachments:[];
    const kept=oldAttachments.filter((_,index)=>{
      const box=form.querySelector(`[data-keep-attachment="${index}"]`);
      return !box||box.checked;
    });

    const files=Array.from(form.querySelector('[data-edit-new-images]').files||[]);
    if(kept.length+files.length>12){
      AIOCommunity.showToast(`Po zapisaniu wpis może mieć maksymalnie 12 zdjęć. Obecnie wybrano ${kept.length+files.length}.`,'error');
      return;
    }

    save.disabled=true;
    save.textContent='Zapisuję…';
    const uploaded=[];

    try{
      for(const file of files){
        const item=await AIOCommunity.uploadMedia(file,'post');
        uploaded.push(item);
      }

      const response=await fetch('/api/community-edit',{
        method:'POST',
        credentials:'include',
        cache:'no-store',
        headers:{'content-type':'application/json'},
        body:JSON.stringify({
          action:'edit_post',
          id:post.id,
          title,
          content,
          category:form.querySelector('[data-edit-category]').value,
          ...(window.AIOTopicsV4?.fields(form)||{}),
          postType:form.querySelector('[data-edit-post-type]').value,
          official:Boolean(form.querySelector('[data-edit-official]')?.checked),
          reason:'',
          attachments:kept.concat(uploaded).map(x=>({
            key:x.key||x.path||'',
            path:x.key||x.path||'',
            name:x.name||'obraz',
            type:x.type||'image/jpeg',
            size:Number(x.size||0)
          }))
        })
      });

      const data=await response.json().catch(()=>({ok:false,error:'Nieprawidłowa odpowiedź serwera.'}));
      if(!response.ok||data.ok===false)throw new Error(data.error||('HTTP '+response.status));

      dialog.close();
      AIOCommunity.showToast('Wpis został zaktualizowany.','success');
      await load();
    }catch(err){
      for(const item of uploaded)await deleteUploadedMedia(item.key);
      AIOCommunity.showToast(AIOCommunity.friendlyError(err),'error');
    }finally{
      save.disabled=false;
      save.textContent='Zapisz zmiany';
    }
  }

  async function handle(e){
    if(!post)return;

    const r=e.target.closest('[data-post-reaction]');
    if(r){if(!AIOCommunity.requireAuth())return;await safe(()=>AIOCommunity.api('reaction',{postId:post.id,type:r.dataset.postReaction}));await load();return;}

    const rep=e.target.closest('[data-comment-reply]');
    if(rep){replyTo=comments.find(x=>x.id===rep.dataset.commentReply)||null;q('[data-comment-content]')?.focus();return;}

    const ownerAction=e.target.closest('[data-pin-current-post],[data-feature-current-post]');
     if(ownerAction){if(!AIOCommunity.isAdmin())return;try{await AIOCommunity.api('admin_action',{target:'post',id:post.id,op:ownerAction.hasAttribute('data-pin-current-post')?'pin':'feature'});await load();}catch(err){AIOCommunity.showToast(AIOCommunity.friendlyError(err),'error');}return;}
     const edit=e.target.closest('[data-edit-current-post]');
    if(edit){e.preventDefault();void openEditDialog();return;}

    const report=e.target.closest('[data-report-current-post]');
    if(report){await reportTarget('post',post.id);return;}

    const reportC=e.target.closest('[data-report-comment]');
    if(reportC){await reportTarget('comment',reportC.dataset.reportComment);return;}

    const del=e.target.closest('[data-delete-current-post]');
    if(del&&confirm('Usunąć wpis?')){await safe(()=>AIOCommunity.api('delete_post',{id:post.id}));location.href='community.html';return;}

    const delC=e.target.closest('[data-delete-comment]');
    if(delC&&confirm('Usunąć komentarz?')){await safe(()=>AIOCommunity.api('delete_comment',{id:delC.dataset.deleteComment}));await load();return;}

    const follow=e.target.closest('[data-follow-post]');
    if(follow){await safe(()=>AIOCommunity.api('subscribe',{postId:post.id}));await load();return;}

    const solved=e.target.closest('[data-toggle-solved]');
    if(solved){await safe(()=>AIOCommunity.api('toggle_solved',{id:post.id}));await load();return;}

    const best=e.target.closest('[data-best-answer]');
    if(best){await safe(()=>AIOCommunity.api('best_answer',{postId:post.id,commentId:best.dataset.bestAnswer}));await load();}
  }

  async function reportTarget(type,id){
    const reason=prompt('Powód zgłoszenia:');
    if(!reason)return;
    await safe(()=>AIOCommunity.api('report',{targetType:type,targetId:id,reason}));
  }

  async function safe(fn){
    try{await fn();}
    catch(err){AIOCommunity.showToast(AIOCommunity.friendlyError(err),'error');}
  }

  boot();
})();
