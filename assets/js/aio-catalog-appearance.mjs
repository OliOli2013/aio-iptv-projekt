import {readCardEdition,editionBadge} from './aio-catalog-edition.mjs';
function apply() {
  for(const card of document.querySelectorAll('#downloadCatalog [data-download-card],#aio-catalog-v1-featured [data-catalog-visual-file]')) {
    const status=readCardEdition(card);
    if(!status)continue;
    let badge=card.querySelector('.download-badge[class*="status-"],[data-edition-slot]');
    if(!badge)continue;
    editionBadge(status,badge);
  }
}
apply();
document.addEventListener('aio:download-catalog-updated',apply);
