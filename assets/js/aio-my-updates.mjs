import { projectCategory, safePage } from './aio-ia-core-v1.mjs';

const storagePrefix = 'aio.my-updates.v1:';
const projectId = /^[a-z0-9][a-z0-9-]{0,109}$/;
const releaseCategories = new Set(['Wtyczki', 'Skórki']);
const attentionStates = new Set(['newer', 'changed']);
const stateLabels = {
  newer: 'Nowsza wersja w katalogu',
  changed: 'Zmiana wydania w katalogu',
  same: 'Ta sama wersja w katalogu',
  ahead: 'Zapisana wersja jest nowsza',
  variant: 'Sprawdź wariant w opisie wydania',
  watching: 'Obserwujesz wydania',
  unavailable: 'Brak wersji w katalogu',
};

function versionText(value) {
  return typeof value === 'string' ? value.trim().slice(0, 64) : '';
}

function normalizedVersion(value) {
  return versionText(value).toLowerCase().replace(/\s+/g, ' ');
}

function parseVersion(value) {
  const match = /^v?(\d{1,9}(?:\.\d{1,9}){0,3})(?:[ -]?rc(\d{1,9}(?:\.\d{1,9}){0,2}))?$/.exec(value);
  if (!match) return null;
  return { release: match[1].split('.').map(Number), rc: match[2]?.split('.').map(Number) };
}

function compareParts(left, right) {
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

export function compareVersions(leftVersion, rightVersion) {
  const leftText = normalizedVersion(leftVersion);
  const rightText = normalizedVersion(rightVersion);
  if (!leftText || !rightText) return null;
  if (leftText === rightText) return 0;

  const left = parseVersion(leftText);
  const right = parseVersion(rightText);
  // Package epochs, feed variants and build suffixes need the release notes.
  if (!left || !right) return null;

  const releaseOrder = compareParts(left.release, right.release);
  if (releaseOrder) return releaseOrder;
  if (left.rc && right.rc) return compareParts(left.rc, right.rc);
  return Number(Boolean(right.rc)) - Number(Boolean(left.rc));
}

export function watchStatus(entry, catalogVersion) {
  if (!catalogVersion) return 'unavailable';
  const comparison = compareVersions(entry.installed, catalogVersion);
  if (comparison === -1) return 'newer';
  if (comparison === 0) return 'same';
  if (comparison === 1) return 'ahead';
  if (normalizedVersion(entry.seen) !== normalizedVersion(catalogVersion)) return 'changed';
  return entry.installed ? 'variant' : 'watching';
}

export function catalogProjects(catalog) {
  if (!Array.isArray(catalog?.projects)) return [];
  const projects = [];
  for (const project of catalog.projects) {
    const id = typeof project?.id === 'string' ? project.id : '';
    const name = typeof project?.name === 'string' ? project.name.trim() : '';
    const category = String(project?.category || '');
    const page = safePage(project?.page);
    const version = versionText(project?.version);
    if (project?.status === 'archived' || !projectId.test(id) || !name || !page || !version) continue;
    if (!releaseCategories.has(category) && !releaseCategories.has(projectCategory(category))) continue;
    projects.push({ id, name, page, version });
  }
  return projects.sort((left, right) => left.name.localeCompare(right.name, 'pl'));
}

function watchedProjects() {
  if (window.AIOTunerSync) return window.AIOTunerSync.readWatches();
  const entries = new Map();
  try {
    const storage = window.localStorage;
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key?.startsWith(storagePrefix)) continue;
      const id = key.slice(storagePrefix.length);
      if (!projectId.test(id)) continue;
      try {
        const entry = JSON.parse(storage.getItem(key));
        const seen = versionText(entry?.seen);
        const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
        if (!name || !seen) continue;
        entries.set(id, { name, installed: versionText(entry.installed), seen });
      } catch { /* An unreadable entry does not hide the rest of the list. */ }
    }
  } catch { /* The browser may have disabled storage. */ }
  return entries;
}

async function setWatchedProject(id, entry) {
  if (window.AIOTunerSync) return window.AIOTunerSync.saveWatch(id,entry);
  try {
    if (entry) window.localStorage.setItem(storagePrefix + id, JSON.stringify(entry));
    else window.localStorage.removeItem(storagePrefix + id);
    return 'local';
  } catch {
    throw new Error('Przeglądarka zablokowała zapis listy.');
  }
}

function listenForWatchChanges(callback) {
  document.addEventListener('aio:watches-updated',callback);
  window.addEventListener('storage', event => {
    if (event.key === null || event.key.startsWith(storagePrefix)) callback();
  });
}

async function loadProjects() {
  const sharedCatalog = window.AIOHomeCatalogV1;
  let catalog;
  if (typeof sharedCatalog === 'function') {
    catalog = await sharedCatalog();
  } else {
    const response = await fetch('data/aio-catalog-v1.json', { cache: 'default' });
    if (!response.ok) throw new Error('Nie udało się odczytać katalogu');
    catalog = await response.json();
  }
  const projects = catalogProjects(catalog);
  if (!projects.length) throw new Error('Katalog nie zawiera wydań Enigma2');
  return new Map(projects.map(project => [project.id, project]));
}

function element(tag, className = '', text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function mountHome(home) {
  const summary = home.querySelector('[data-updates-summary]');
  const link = home.querySelector('[data-updates-link]');
  const defaultSummary = summary.textContent;
  const defaultLink = link.textContent;
  let catalogPromise;

  function show(entries, projects) {
    const pending = [...entries].filter(([id, entry]) =>
      attentionStates.has(watchStatus(entry, projects?.get(id)?.version))).length;
    if (pending) summary.textContent = `Projekty do sprawdzenia (${pending})`;
    else summary.textContent = entries.size ? `Obserwowane projekty (${entries.size})` : defaultSummary;
    link.textContent = entries.size ? 'Otwórz listę' : defaultLink;
  }

  async function refresh() {
    const entries = watchedProjects();
    show(entries);
    if (!entries.size) return;
    try {
      catalogPromise ??= loadProjects();
      const projects = await catalogPromise;
      show(watchedProjects(), projects);
    } catch { catalogPromise = undefined; }
  }

  listenForWatchChanges(refresh);
  refresh();
}

function mountPanel(panel) {
  const form = panel.querySelector('[data-updates-form]');
  const select = form.elements.project;
  const installed = form.elements.version;
  const submit = form.querySelector('button[type="submit"]');
  const retry = panel.querySelector('[data-updates-retry]');
  const status = panel.querySelector('[data-updates-status]');
  const list = panel.querySelector('[data-updates-list]');
  let projects = new Map();

  function updateForm() {
    const entry = watchedProjects().get(select.value);
    installed.value = entry?.installed || '';
    submit.textContent = entry ? 'Zapisz wersję' : 'Obserwuj wydania';
  }

  let saving = false;
  async function save(id, entry, message) {
    if (saving) return false;
    saving = true;
    status.textContent = 'Zapisuję…';
    try { await setWatchedProject(id, entry); }
    catch (error) {
      status.textContent = error.message;
      return false;
    } finally { saving = false; }
    status.textContent = message;
    updateForm();
    render();
    return true;
  }

  function cardButton(label, accessibleLabel, action) {
    const button = element('button', 'button', label);
    button.type = 'button';
    button.setAttribute('aria-label', accessibleLabel);
    button.addEventListener('click', action);
    return button;
  }

  function renderCard({ id, entry, project, name, state }) {
    const card = element('article', 'aio-updates-card');
    card.dataset.attention = String(attentionStates.has(state));
    const heading = element('header');
    heading.append(element('h3', '', name), element('span', 'aio-updates-release-state', stateLabels[state]));

    const versions = element('dl', 'aio-updates-versions');
    for (const [label, value] of [
      ['Zainstalowana wersja', entry.installed || 'Nie podano'],
      ['Wersja w katalogu', project?.version || 'Niedostępna'],
    ]) {
      const field = element('div');
      field.append(element('dt', '', label), element('dd', '', value));
      versions.append(field);
    }

    const actions = element('div', 'aio-updates-actions');
    if (project) {
      const link = element('a', 'button', 'Opis wydania');
      link.href = project.page;
      link.setAttribute('aria-label', `Opis wydania ${name}`);
      actions.append(link, cardButton('Zmień zapisaną wersję', `Zmień zapisaną wersję ${name}`, () => {
        select.value = id;
        updateForm();
        installed.focus();
      }));
    }
    if (state === 'changed') {
      actions.append(cardButton('Wydanie sprawdzone', `Oznacz wydanie ${name} jako sprawdzone`, async () => {
        const current = watchedProjects().get(id);
        if (current && await save(id, { ...current, seen: project.version }, 'Oznaczono wydanie jako sprawdzone.')) {
          select.focus();
        }
      }));
    }
    actions.append(cardButton('Usuń z listy', `Usuń ${name} z obserwowanych`, async () => {
      if (await save(id, null, 'Usunięto projekt z obserwowanych.')) {
        if (form.hidden) retry.focus();
        else select.focus();
      }
    }));
    card.append(heading, versions, actions);
    return card;
  }

  function render() {
    const rows = [...watchedProjects()].map(([id, entry]) => {
      const project = projects.get(id);
      return { id, entry, project, name: project?.name || entry.name, state: watchStatus(entry, project?.version) };
    });
    rows.sort((a, b) => Number(attentionStates.has(b.state)) - Number(attentionStates.has(a.state)) ||
      a.name.localeCompare(b.name, 'pl'));
    list.replaceChildren(...rows.map(renderCard));
    if (!rows.length && !form.hidden) {
      list.append(element('p', 'aio-updates-empty', 'Brak obserwowanych projektów.'));
    }
  }

  async function refresh() {
    retry.hidden = true;
    status.textContent = 'Wczytuję katalog wydań…';
    try {
      projects = await loadProjects();
      for (const project of projects.values()) {
        const option = element('option', '', project.name);
        option.value = project.id;
        select.append(option);
      }
      form.hidden = false;
      status.textContent = '';
    } catch {
      status.textContent = 'Katalog wydań jest chwilowo niedostępny.';
      retry.hidden = false;
    }
    render();
  }

  select.addEventListener('change', updateForm);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const project = projects.get(select.value);
    if (!project) return;
    const entry = watchedProjects().get(project.id);
    save(project.id, {
      name: project.name,
      installed: versionText(installed.value),
      seen: entry?.seen || project.version,
    }, entry ? 'Zapisano wersję.' : 'Dodano projekt do obserwowanych.');
  });
  retry.addEventListener('click', async () => {
    await refresh();
    if (form.hidden) retry.focus();
    else select.focus();
  });
  listenForWatchChanges(() => {
    submit.textContent = watchedProjects().has(select.value) ? 'Zapisz wersję' : 'Obserwuj wydania';
    render();
  });
  refresh();
}

if (typeof document !== 'undefined') {
  const home = document.querySelector('[data-my-updates-home]');
  const panel = document.querySelector('[data-my-updates]');
  if (home) mountHome(home);
  if (panel) mountPanel(panel);
}
