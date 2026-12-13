/* Editorial carousel: explicit controls; no timer, motion or hidden focus. */
(()=>{'use strict';const region=document.querySelector('#najnowsze-wydania'),list=region?.querySelector('.aio-home-releases__list'),controls=region?.querySelector('[data-live-release-controls]');if(!list||!controls)return;
const cards=[...list.children];if(cards.length<2)return;let current=0;
function select(index){current=(index+cards.length)%cards.length;cards.forEach((card,i)=>{const active=i===current;card.toggleAttribute('inert',!active);if(active){card.dataset.current='true';card.removeAttribute('aria-hidden');}else{delete card.dataset.current;card.setAttribute('aria-hidden','true');}});controls.querySelector('[data-live-release-position]').textContent=(current+1)+' / '+cards.length;}
controls.querySelector('[data-live-release-prev]').addEventListener('click',()=>select(current-1));controls.querySelector('[data-live-release-next]').addEventListener('click',()=>select(current+1));select(0);controls.hidden=false;
})();
