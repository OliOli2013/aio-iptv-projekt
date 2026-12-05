import { channelNames, currentEdition, releaseCatalog, testLink } from './aio-release-catalog.mjs';
import { element, link, outcomes, tunerApi } from './aio-tuner-ui.mjs';

const api = '/api/aio-tuner-tests';
const dateLabel = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('.') : '';

function showEdition(edition, inCompatibility) {
  if (!edition) return [element('p', 'Wybierz wydanie, aby zobaczyć pliki i informacje o zgodności.')];
  const description = element('p', [channelNames[edition.track], dateLabel(edition.date)].filter(Boolean).join(' · '));
  const actions = element('div', '', 'aio-tuner-actions');
  for (const asset of edition.files) {
    const caption = asset.kind === 'LIVE' ? 'Otwórz aktualną listę' : `Pobierz ${asset.kind}`;
    if (asset.moving) {
      if (edition.track !== 'archive') actions.append(link(`${asset.kind} · najnowsza stabilna`, asset.href));
      actions.append(link(`${asset.kind} ${edition.version}`, asset.exact_href));
    } else {
      actions.append(link(caption, asset.href));
    }
  }
  if (edition.installation) actions.append(link('Instrukcja HD Satelit', edition.installation));
  else actions.append(link('Opis wydania', edition.page));
  if (edition.tuner_tests && !inCompatibility) actions.append(link('Wyniki testów na tunerach', testLink(edition)));
  return [element('h3', `${edition.name} ${edition.version}`), description, actions];
}

function mountReports(root, selectedEdition) {
  const area = root.querySelector('[data-tuner-results]');
  const tests = root.querySelector('[data-tuner-results-list]');
  const filter = root.querySelector('[data-tuner-results-filter]');
  const profileMatch = root.querySelector('[data-tuner-use-profile]');
  const details = root.querySelector('[data-tuner-test-details]');
  const login = root.querySelector('[data-tuner-tests-login]');
  const form = root.querySelector('[data-tuner-test-form]');
  const status = root.querySelector('[data-tuner-test-status]');
  const today = new Date();
  form.elements.testedOn.max = today.toISOString().slice(0,10);
  form.elements.testedOn.value = form.elements.testedOn.max;
  let latestRequest = 0;
  let rows = [];
  let failure = '';
  let loading = false;
  let onlyProfile = false;
  let account;
  const edited = new Set();
  const normalize = value => String(value || '').trim().toLocaleLowerCase('pl').replace(/\s+/g,' ');
  function draw() {
    if (loading || failure) {
      tests.replaceChildren(element('p', loading ? 'Wczytuję wyniki testów…' : failure));
      return;
    }
    const query = normalize(filter.value);
    const profile = window.AIOTunerSync?.readProfile() || {};
    const exact = report => normalize(profile.model) === normalize(report.model) &&
      normalize(profile.system) === normalize(report.image_name) && normalize(profile.systemVersion) === normalize(report.image_version);
    const visible = rows.filter(report => (!onlyProfile || exact(report)) &&
      normalize(`${report.model} ${report.image_name} ${report.image_version} ${outcomes[report.outcome]}`).includes(query));
    const cards = visible.map(report => {
      const card = element('article', '', 'aio-tuner-result');
      card.append(element('h4', report.model), element('p', `${report.image_name} ${report.image_version} · ${dateLabel(report.tested_on)}`),
        element('strong', outcomes[report.outcome]));
      if (report.notes) card.append(element('p', report.notes, 'aio-tuner-multiline'));
      return card;
    });
    const message = rows.length ? 'Brak wyników dla tych filtrów.' : 'Brak zatwierdzonych testów na tunerach dla tego wydania.';
    tests.replaceChildren(...(cards.length ? cards : [element('p', message)]));
  }

  function fillProfile() {
    const profile = window.AIOTunerSync?.readProfile() || {};
    for (const [field, key] of [['model','model'],['image','system'],['imageVersion','systemVersion']]) {
      if (!edited.has(field)) form.elements[field].value = profile[key] || '';
    }
    profileMatch.hidden = !(profile.model && profile.system && profile.systemVersion);
    if (profileMatch.hidden) {
      onlyProfile = false;
      profileMatch.setAttribute('aria-pressed','false');
    }
    draw();
  }

  function auth() {
    const bridge = window.AIOTunerSync;
    const identity = bridge?.profileSnapshot().account;
    if (identity !== account) {
      account = identity;
      edited.clear();
      form.reset();
      form.elements.testedOn.value = form.elements.testedOn.max;
      status.textContent = '';
    }
    const signedIn = bridge?.status().authenticated === true;
    login.hidden = signedIn;
    form.hidden = !signedIn;
  }

  async function change(edition) {
    const active = ++latestRequest;
    area.hidden = !edition;
    if (!edition) return;
    rows = [];
    failure = '';
    loading = true;
    status.textContent = '';
    draw();
    try {
      const data = await tunerApi(`${api}?edition=${encodeURIComponent(edition.id)}`);
      if (active === latestRequest) rows = data.tests;
    } catch (error) {
      if (active === latestRequest) failure = error.message;
    }
    if (active === latestRequest) { loading = false; draw(); }
  }

  details.addEventListener('toggle', () => { if (details.open) fillProfile(); });
  filter.addEventListener('input', draw);
  profileMatch.addEventListener('click', () => {
    onlyProfile = !onlyProfile;
    profileMatch.setAttribute('aria-pressed', String(onlyProfile));
    draw();
  });
  document.addEventListener('aio:tuner-sync', () => { auth(); fillProfile(); });
  document.addEventListener('aio:profile-updated', fillProfile);
  auth();
  fillProfile();
  form.addEventListener('input',event => edited.add(event.target.name));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const edition = selectedEdition();
    if (!edition) return;
    const input = Object.fromEntries(new FormData(form));
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    status.textContent = 'Wysyłam zgłoszenie…';
    try {
      const result = await tunerApi(api, { ...input, action:'submit', edition:edition.id, permission:form.elements.permission.checked });
      const message = result.duplicate ? 'Test z tego dnia został już zgłoszony dla tej konfiguracji.' : 'Test został zgłoszony do sprawdzenia.';
      if (selectedEdition()?.id === edition.id) {
        status.textContent = message;
        form.elements.notes.value = '';
        form.elements.permission.checked = false;
      }
    } catch (error) {
      if (selectedEdition()?.id === edition.id) status.textContent = error.message;
    } finally { button.disabled = false; }
  });
  return change;
}

function mountPicker(root, catalog) {
  const select = root.querySelector('[data-edition-select]');
  const output = root.querySelector('[data-edition-detail]');
  const inCompatibility = !!root.querySelector('[data-tuner-results]');
  const editions = new Map(catalog.editions.filter(item => !inCompatibility || item.tuner_tests).map(item => [item.id,item]));
  for (const [channel, name] of Object.entries(channelNames)) {
    const group = element('optgroup');
    group.label = name;
    for (const edition of editions.values()) {
      if (edition.track === channel) group.append(new Option(`${edition.name} ${edition.version}`, edition.id));
    }
    if (group.children.length) select.append(group);
  }
  const selectedEdition = () => editions.get(select.value);
  const refreshTests = inCompatibility ? mountReports(root, selectedEdition) : () => {};
  const url = new URL(location.href);
  const chosen = url.searchParams.get('edition');
  if (editions.has(chosen)) select.value = chosen;
  else if (inCompatibility) select.value = currentEdition(catalog,'aio-panel','stable')?.id || '';
  select.disabled = false;
  function draw() {
    const edition = selectedEdition();
    output.replaceChildren(...showEdition(edition,inCompatibility));
    refreshTests(edition);
  }
  select.addEventListener('change', () => {
    const target = new URL(location.href);
    if (select.value) target.searchParams.set('edition',select.value);
    else target.searchParams.delete('edition');
    history.replaceState(null,'',target);
    draw();
  });
  draw();
}

function updateCompatibility(catalog) {
  const projects = new Map(catalog.projects.map(project => [project.page,project]));
  for (const card of document.querySelectorAll('[data-compat-card]')) {
    const project = projects.get(card.querySelector('a.button')?.getAttribute('href'));
    const version = card.querySelector('h3 small');
    if (!project || !version) continue;
    card.dataset.search = `${(card.dataset.search || '').replace(version.textContent, project.version)}`;
    version.textContent = project.version;
    const edition = currentEdition(catalog,project.id);
    if (edition?.tuner_tests) card.append(link(`Testy ${edition.version}`,testLink(edition),'button aio-edition-link'));
  }
}

function updateNews(catalog) {
  const projects = new Map(catalog.projects.map(project => [project.page,project]));
  for (const card of document.querySelectorAll('.aio-news-v2-feature-grid a.aio-news-v2-card')) {
    const project = projects.get(card.getAttribute('href'));
    if (!project) continue;
    card.querySelector('h3').textContent = `${project.name} ${project.version}`;
    if (dateLabel(project.updated)) card.querySelector('.aio-news-v2-meta').textContent = dateLabel(project.updated);
    if (project.summary) card.querySelector('.aio-news-v2-card-body p').textContent = project.summary;
  }
}

function updateStarter(catalog) {
  function setLink(selector, href) {
    const anchor = document.querySelector(selector);
    if (anchor.getAttribute('href') === href) return anchor;
    // Let the download guard register a fresh anchor with the current release URL.
    const updated = anchor.cloneNode(true);
    updated.removeAttribute('data-aio-download-protected');
    updated.href = href;
    anchor.replaceWith(updated);
    return updated;
  }
  const deb = currentEdition(catalog,'aio-panel','stable');
  const asset = deb?.files.find(file => file.kind === 'DEB');
  const ipk = deb?.files.find(file => file.kind === 'IPK');
  if (ipk) setLink('[data-start-release-ipk]',ipk.href);
  if (asset) {
    const button = setLink('[data-start-release-deb]',asset.href);
    button.textContent = `Pobierz AIO Panel ${deb.version} dla DreamOS`;
    for (const node of document.querySelectorAll('[data-start-release-version="deb"]')) node.textContent = deb.version;
  }
  const hd = currentEdition(catalog,'aio-panel','hd-satelit');
  if (hd?.installation) {
    setLink('[data-start-release-hd]',hd.installation);
    for (const node of document.querySelectorAll('[data-start-release-version="hd"]')) node.textContent = hd.version;
  }
}

function updateDownloads(catalog) {
  const editions = new Map(catalog.editions.map(edition => [edition.id,edition]));
  const files = new Map(catalog.files.filter(file => file.edition_id).map(file => [new URL(file.href,location.href).href,file]));
  function annotate() {
    for (const card of document.querySelectorAll('[data-download-card], .aio-catalog-v1-item')) {
      const actions = card.querySelector('.download-actions, .aio-catalog-v1-actions');
      if (!actions || actions.querySelector('.aio-edition-link')) continue;
      const stored = [...actions.querySelectorAll('a[href]')].map(a => files.get(a.href)).find(Boolean);
      const edition = editions.get(stored?.edition_id || card.dataset.aioEdition);
      if (!edition) continue;
      const badge = card.querySelector('.download-badges .download-badge[class*="status-"]');
      if (badge && ['testing','archive'].includes(edition.track)) badge.textContent = channelNames[edition.track];
      if (stored?.exactHref && !actions.querySelector('[data-aio-exact-download]')) {
        const exact = link(`IPK ${edition.version}`,stored.exactHref);
        exact.dataset.aioExactDownload = '';
        actions.append(exact);
        const rolling = [...actions.querySelectorAll('a[href]')].find(a => a.href === new URL(stored.href,location.href).href);
        if (rolling) rolling.textContent = 'Pobierz najnowszy IPK';
      }
      if (edition.tuner_tests) actions.append(link(`Testy ${edition.version}`,testLink(edition),'button aio-edition-link'));
    }
  }
  document.addEventListener('aio:download-catalog-updated',annotate);
  annotate();
}

const picker = document.querySelector('[data-aio-edition-picker]');
releaseCatalog().then(catalog => {
  if (picker) mountPicker(picker,catalog);
  if (document.querySelector('[data-compat-card]')) updateCompatibility(catalog);
  if (document.querySelector('.aio-news-v2-feature-grid')) updateNews(catalog);
  if (document.querySelector('[data-start-release-deb]')) updateStarter(catalog);
  if (document.querySelector('#downloadCatalog')) updateDownloads(catalog);
}).catch(error => {
  if (picker) picker.querySelector('[data-edition-detail]').textContent = error.message;
});
