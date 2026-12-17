/* All links and release dates remain available with scripting disabled. */
(() => {
  const panel = document.querySelector('.aio-tile-filters');
  if (!panel) return;
  const search = panel.querySelector('#pluginsV2Search');
  const status = panel.querySelector('#pluginsV2Count');
  const options = panel.querySelector('.aio-tile-options');
  const normalize = value => value.toLocaleLowerCase('pl').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/\s+/g,' ').trim();
  const items = Array.from(document.querySelectorAll('.aio-plugin-tiles [data-plugin-card]'),
    node => ({node, topic:node.dataset.topic, text:normalize(Array.from(node.querySelectorAll('small,strong,b,time,.aio-tile-summary'),el=>el.textContent).join(' '))}));
  let selected = 'Wszystkie';
  function refresh() {
    const words = normalize(search.value).split(' ');
    let count = 0;
    for (const {node,topic,text} of items) {
      node.hidden = (selected !== 'Wszystkie' && topic !== selected) || !words.every(w => text.includes(w));
      if (!node.hidden) count++;
    }
    for (const b of options.children) b.setAttribute('aria-pressed',String(b.textContent===selected));
    status.textContent = count ? 'Widoczne projekty • '+count+' z '+items.length : 'Brak wyników. Zmień filtr lub wyczyść wyszukiwanie.';
  }
  for (const topic of ['Wszystkie',...new Set(items.map(item=>item.topic))]) {
    const button=document.createElement('button');
    button.type='button';
    button.textContent=topic;
    button.addEventListener('click',()=>{selected=topic;refresh()});
    options.append(button);
  }
  search.addEventListener('input',refresh);
  panel.querySelector('#pluginsV2Reset').addEventListener('click',()=>{
    search.value='';selected='Wszystkie';refresh();search.focus({preventScroll:true});
  });
  refresh();
  panel.hidden=false;
})();
