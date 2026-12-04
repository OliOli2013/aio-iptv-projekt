/* Compare the same published records used by the download catalogue. Selection lives in this page. */
export function createComparison(grid, returnButton) {
  const selected = new Map();
  const buttons = new Map();
  const make = (tag, text) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  function button(text, label) {
    const node = make('button', text);
    node.type = 'button';
    if (label) node.setAttribute('aria-label', label);
    return node;
  }
  const section = make('section');
  section.className = 'ao-comparison';
  section.id = 'ao-porownanie';
  section.setAttribute('aria-labelledby', 'ao-compare-title');
  section.hidden = true;
  const title = make('h2','Porównanie plików');
  title.id = 'ao-compare-title';
  title.tabIndex = -1;
  const hint = make('p', 'Zaznacz maksymalnie trzy grupy plików. Zestawienie obejmuje ich opublikowane warianty.');
  const scroll = make('div');
  scroll.className = 'ao-compare-scroll';
  scroll.tabIndex = 0;
  scroll.setAttribute('role','region');
  scroll.setAttribute('aria-label','Zestawienie wybranych grup plików');
  const status = make('p');
  status.className = 'ao-compare-status';
  status.setAttribute('role', 'status');
  section.append(title, hint, scroll);
  grid.before(status, section);

  function field(items, get) {
    const values = [...new Set(items.map(get).map(value => value?.trim()).filter(Boolean))];
    return values.length ? values.join(' · ') : 'Brak danych w katalogu';
  }
  function updateButtons() {
    for (const [id, entry] of buttons) {
      const active = selected.has(id);
      entry.toggle.setAttribute('aria-pressed',String(active));
      entry.toggle.textContent = active ? 'W porównaniu' : 'Porównaj';
      entry.toggle.disabled = !active && selected.size === 3;
      entry.jump.hidden = !active;
    }
  }
  function render() {
    section.hidden = !selected.size;
    scroll.replaceChildren();
    if (selected.size) {
      const table = make('table');
      const head = table.createTHead().insertRow();
      const label = make('th', 'Dane z katalogu'); label.scope='col'; head.append(label);
      for (const data of selected.values()) {
        const th = make('th',data.label); th.scope='col'; head.append(th);
      }
      const body = table.createTBody();
      for (const [name, get] of [
        ['Kategoria', item => item.category], ['Platforma', item => item.card.dataset.platform],
        ['Format', item => item.type], ['Opublikowane warianty', item => item.title],
        ['Status w katalogu', item => item.card.dataset.status]
      ]) {
        const row = body.insertRow(), th = make('th',name);
        th.scope='row';row.append(th);
        for (const data of selected.values()) row.insertCell().textContent = field(data.items,get);
      }
      const actions=body.insertRow(), actionLabel=make('th','Wybór');
      actionLabel.scope='row';actions.append(actionLabel);
      for (const [id,data] of selected) {
        const remove=button('Usuń', 'Usuń z porównania: '+data.label);
        remove.addEventListener('click', () => {
          toggleGroup(id, data);
          const target = scroll.querySelector('button') || buttons.get(id)?.toggle;
          (target?.getClientRects().length ? target : returnButton).focus();
        });
        actions.insertCell().append(remove);
      }
      scroll.append(table);
    }
    updateButtons();
  }
  function toggleGroup(id, data) {
    if (selected.has(id)) selected.delete(id);
    else if (selected.size < 3) selected.set(id, data);
    render();
    status.textContent = 'Grupy w porównaniu: ' + selected.size + ' z 3.';
  }
  return {
    resetButtons() { buttons.clear(); },
    addButton(row, group, variants) {
      const id=group.identity, toggle=button('Porównaj','Porównaj: '+group.label);
      toggle.className='ao-compare-toggle';
      const jump=make('a','Pokaż porównanie');
      jump.className='ao-compare-jump';jump.href='#ao-porownanie';
      jump.addEventListener('click', () => title.focus({preventScroll:true}));
      buttons.set(id,{toggle,jump});
      toggle.addEventListener('click', () => toggleGroup(id,{label:group.label,items:variants()}));
      row.append(toggle,jump);
    },
    refresh() { updateButtons(); }
  };
}
