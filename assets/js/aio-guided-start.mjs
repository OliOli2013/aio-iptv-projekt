import { fetchListManifest } from './aio-list-manifest.mjs?v=20261208-download-access-v2';
import { wireSolutions } from './aio-guide-solutions.mjs';
import {systemId,guideLink,diagnosticQuestion,diagnosticAdvice} from './aio-tuner-journey-core.mjs?v=20261213-v1';

const profileKey = 'aio_tuner_profile_v1';
const listKey = 'aio:chosen-list:v1';
const resumeKey = 'aio:guide-resume:v1';
const draftKey = 'aio:community-problem-draft:v1';

const lists = {
  '13e': { id: 'polska_13e_aio_panel', name: 'Polska 13E AIO Panel' },
  dual: { id: 'polska_13e_19e_aio_panel', name: 'Polska 13E 19.2E AIO Panel' },
  multi: { id: 'polska_13e_19e_16e_23e_aio_panel', name: 'Polska 13E 19.2E 16E 23E AIO Panel' }
};
const firstGuide = 'guide-enigma2-pierwsze-kroki.html';
const packageGuide = 'guide-instalacja-pakietow-enigma2.html';
const serviceGuide = 'guide-kopie-i-serwis-enigma2.html';
const symptoms = {
  package: {
    title: 'Sprawdź, co mówi instalator',
    copy: 'Spisz pełny komunikat. Upewnij się, że plik jest dla Twojego systemu i że tuner ma wolne miejsce.',
    href: packageGuide + '#bledy-pakietow', search: 'instalac', category: 'wtyczki'
  },
  channels: {
    title: 'Sprawdź własne bukiety i zachowaną kopię',
    copy: 'Sprawdź, czy lista jest widoczna po ponownym wczytaniu bukietów. Jeśli układ został zastąpiony, skorzystaj z kopii poprzedniej listy.',
    href: serviceGuide + '#bukiety', search: 'bukiet', category: 'kanaly'
  },
  epg: {
    title: 'Ustal, czy brakuje programu TV, ikon czy obu',
    copy: 'Sprawdź jeden kanał satelitarny i jeden kanał IPTV, jeśli korzystasz z obu. Program TV (EPG) i ikony kanałów (picony) mają osobne ustawienia.',
    href: serviceGuide + '#epg-picony', search: 'EPG', category: 'picony'
  },
  network: {
    title: 'Sprawdź adres tunera w ustawieniach sieci',
    copy: 'Telefon lub komputer i tuner powinny być w tej samej domowej sieci. Porównaj adres z menu sieci tunera z tym wpisanym w przeglądarce.',
    href: firstGuide + '#siec-i-openwebif', search: 'OpenWebif'
  },
  recording: {
    title: 'Sprawdź, czy tuner widzi dysk',
    copy: 'Sprawdź wolne miejsce i folder nagrań w ustawieniach. Zrób krótkie nagranie próbne i spróbuj je odtworzyć.',
    href: serviceGuide + '#nagrania-timeshift', search: 'nagrywan'
  },
  crash: {
    title: 'Zapisz, po jakiej czynności tuner się restartuje',
    copy: 'Jeśli tuner wraca do menu, zachowaj najnowszy log awarii. Przed udostępnieniem usuń z niego prywatne adresy i dane logowania.',
    href: serviceGuide + '#crashlog', search: 'restart', category: 'pomoc'
  },
  other: {
    title: 'Poszukaj komunikatu w bazie błędów',
    copy: 'Zapisz, kiedy wystąpił problem i co było ostatnio zmieniane. Te informacje pomogą w dalszej diagnozie.',
    href: 'errors.html', search: ''
  }
};

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function listById(id) {
  return Object.values(lists).find(list => list.id === id);
}

function listCatalogUrl(list) {
  return 'channel-lists.html#lista-' + list.id;
}

async function loadListDate(element, id) {
  element.textContent = 'Sprawdzam datę wydania…';
  let message = 'Data wydania jest chwilowo niedostępna.';
  try {
    const rows = await (manifest ??= fetchListManifest().catch(error => {
      manifest = null;
      throw error;
    }));
    const item = rows.find(row => row.id === id && row.author === 'AIO Team');
    const date = typeof item?.version === 'string' ? item.version : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const release = new Date(date);
      if (!Number.isNaN(+release) && release.toISOString().startsWith(date)) {
        const [year, month, day] = date.split('-');
        message = 'Najnowsze wydanie z ' + day + '.' + month + '.' + year;
      }
    }
  } catch { /* The catalog link remains available. */ }
  if (element.dataset.listId === id) element.textContent = message;
}
let manifest;

function profileSystem(system) {
  const value = typeof system === 'string' ? system.toLowerCase().trim() : '';
  const id=systemId(value);
  if(id)return id;
  if (/^hd\s*satelit$/.test(value)) return 'hds';
  return '';
}

function mountStart(root) {
  const find = selector => root.querySelector(selector);
  const all = selector => [...root.querySelectorAll(selector)];
  const goals = all('[data-start-goal]');
  const choices = all('.aio-start-choices a');
  const profile = read(profileKey) || {};

  function showGoal(moveFocus) {
    const goal = goals.find(element => '#' + element.id === location.hash);
    for (const element of goals) element.hidden = element !== goal;
    for (const link of choices) {
      if (goal && link.hash === location.hash) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
    if (!goal) return;
    requestAnimationFrame(() => {
      if (goal.hidden) return;
      if (moveFocus) goal.querySelector('h2').focus({ preventScroll: true });
      goal.scrollIntoView({ block: 'start' });
    });
  }

  addEventListener('hashchange', () => showGoal(true));
  for (const link of choices) {
    link.addEventListener('click', () => {
      if (link.hash === location.hash) showGoal(true);
    });
  }
  showGoal(false);

  const listField = find('#start-list');
  const method = find('#start-list-method');
  const remember = find('[data-start-remember-list]');
  const forget = find('[data-start-forget-list]');
  const chosenDate = find('[data-start-chosen-date]');
  const listStatus = find('[data-start-list-status]');
  const savedChoice = Object.keys(lists).find(key => lists[key].id === read(listKey));
  if (savedChoice) listField.value = savedChoice;

  function showListMethod() {
    find('[data-start-list-panel]').hidden = method.value !== 'panel';
    find('[data-start-list-zip]').hidden = method.value !== 'zip';
  }

  function showList() {
    const list = lists[listField.value];
    find('[data-start-list-unknown]').hidden = listField.value !== 'unknown';
    find('[data-start-list-result]').hidden = !list;
    listStatus.textContent = '';
    if (!list) return;
    find('[data-start-chosen-list]').textContent = list.name;
    for (const link of all('[data-start-list-catalog]')) link.href = listCatalogUrl(list);
    const saved = read(listKey) === list.id;
    remember.disabled = saved;
    remember.textContent = saved ? 'Lista zapamiętana' : 'Zapamiętaj tę listę';
    forget.hidden = !saved;
    chosenDate.dataset.listId = list.id;
    loadListDate(chosenDate, list.id);
  }

  listField.addEventListener('change', showList);
  method.addEventListener('change', showListMethod);
  addEventListener('storage', event => {
    if (event.storageArea === localStorage && (event.key === listKey || event.key === null)) showList();
  });
  remember.addEventListener('click', () => {
    const list = lists[listField.value];
    if (!list) return;
    try {
      localStorage.setItem(listKey, JSON.stringify(list.id));
      showList();
      listStatus.textContent = 'Datę wydania tej listy zobaczysz na stronie głównej.';
    } catch { listStatus.textContent = 'Przeglądarka zablokowała zapis listy.'; }
  });
  forget.addEventListener('click', () => {
    if (read(listKey) !== lists[listField.value]?.id) return;
    try {
      localStorage.removeItem(listKey);
      showList();
      remember.focus();
      listStatus.textContent = 'Usunięto listę ze strony głównej.';
    } catch { listStatus.textContent = 'Przeglądarka zablokowała zmianę.'; }
  });
  showList();
  showListMethod();

  const plugin = find('#start-plugin');
  const system = find('#start-system');
  system.value = profileSystem(profile.system);
  find('[data-start-saved-system]').hidden = !system.value;

  function showPlugin() {
    find('[data-start-plugin-other]').hidden = plugin.value !== 'other';
    find('[data-start-panel-system]').hidden = plugin.value !== 'panel';
    const value = system.value;
    const variant = { openatv: 'ipk', openpli: 'ipk', egami: 'ipk', openvix: 'ipk', openbh: 'ipk', vti: 'ipk', pure2: 'ipk', 'other-ipk': 'ipk', dreamos: 'deb', hds: 'hds', unknown: 'unknown' }[value];
    for (const box of all('[data-start-panel-result]')) box.hidden = box.dataset.startPanelResult !== variant;
    const how = find('[data-start-panel-how]');
    how.href = value === 'openatv' ? firstGuide + '#ipk-z-pendrive' : systemId(value)?guideLink({system:value},'pakiety'):packageGuide + '#instalacja-ipk-terminal';
    how.textContent = value === 'openatv' ? 'Instrukcja instalacji z pendrive’a' : systemId(value)?'Instrukcja pakietów dla wybranego image':'Instrukcja przesłania i instalacji pakietu przez sieć';
  }
  plugin.addEventListener('change', showPlugin);
  system.addEventListener('change', () => {
    find('[data-start-saved-system]').hidden = true;
    showPlugin();
  });
  showPlugin();

  const symptom = find('#start-symptom');
  const model = find('#start-help-model');
  const helpSystem = find('#start-help-system');
  const draft = find('[data-start-draft]');
  const draftStatus = find('[data-start-draft-status]');
  const updateSolutions = wireSolutions(find('[data-start-solutions]'));
  model.value = typeof profile.model === 'string' ? profile.model : '';
  helpSystem.value = [profile.system, profile.systemVersion].filter(x => typeof x === 'string' && x).join(' ');

  const diagnosticAnswer=find('#start-diagnostic-answer');
  const diagnosticResult=find('[data-start-diagnostic-result]');
  function showDiagnostic(){
    const advice=diagnosticAdvice(symptom.value,diagnosticAnswer.value);
    diagnosticResult.hidden=!advice;
    if(!advice)return;
    find('[data-start-diagnostic-copy]').textContent=advice.text;
    const link=find('[data-start-diagnostic-link]');link.href=advice.href;link.textContent=advice.label;
  }
  diagnosticAnswer.addEventListener('change',showDiagnostic);
  function showHelp() {
    const problem = symptoms[symptom.value];
    find('[data-start-help]').hidden = !problem;
    draftStatus.hidden = true;
    diagnosticAnswer.value='';showDiagnostic();
    if (!problem) return;
    find('[data-start-diagnostic-question]').textContent=diagnosticQuestion(symptom.value);
    find('[data-start-help-title]').textContent = problem.title;
    find('[data-start-help-copy]').textContent = problem.copy;
    const primary = find('[data-start-help-link]');
    primary.href = problem.href;
    primary.textContent = symptom.value === 'other' ? 'Otwórz bazę błędów' : 'Otwórz poradnik';
    updateSolutions(problem.search, problem.category);
  }

  symptom.addEventListener('change', showHelp);
  draft.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !symptoms[symptom.value]) return;
    const problem = symptoms[symptom.value];
    const title = symptom.selectedOptions[0].textContent;
    const content = [
      'Model tunera: ' + (model.value.trim().slice(0, 80) || '[uzupełnij]'),
      'System i wersja: ' + (helpSystem.value.trim().slice(0, 80) || '[uzupełnij]'),
      'Problem: ' + title, '', 'Dokładny objaw i komunikat: ', 'Co zostało już sprawdzone: '
    ].join('\n');
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ title, content, category: problem.category || 'pomoc' }));
    } catch {
      event.preventDefault();
      draftStatus.textContent = 'Przeglądarka zablokowała szkic. Wpis możesz przygotować z linku „Zapytaj społeczność”.';
      draftStatus.hidden = false;
    }
  });

  for (const element of all('[data-start-interactive]')) element.hidden = false;
}

function refreshHome() {
  const profile = read(profileKey);
  const tuner = document.querySelector('[data-start-profile]');
  const name = [profile?.model, profile?.system, profile?.systemVersion].filter(x => typeof x === 'string' && x).join(' · ');
  tuner.textContent = name || 'Zapisz model i system, aby mieć je pod ręką.';

  const resume = document.querySelector('[data-start-resume]');
  const saved = read(resumeKey);
  const valid = /^(?:guide|help)-[a-z0-9-]+$/.test(saved?.page || '') &&
    /^[a-z0-9-]+$/.test(saved?.anchor || '') && typeof saved?.title === 'string' && saved.title;
  resume.hidden = !valid;
  if (valid) {
    resume.querySelector('[data-start-resume-title]').textContent = saved.title;
    resume.querySelector('[data-start-resume-link]').href = saved.page + '.html#' + saved.anchor;
  }

  const listCard = document.querySelector('[data-start-list-home]');
  const list = listById(read(listKey));
  listCard.hidden = !list;
  if (list) {
    listCard.querySelector('[data-start-list-title]').textContent = list.name;
    const date = listCard.querySelector('[data-start-list-date]');
    date.dataset.listId = list.id;
    loadListDate(date, list.id);
  }
}

const root = document.querySelector('[data-guided-start]');
if (root) mountStart(root);
if (document.querySelector('[data-start-profile]')) {
  refreshHome();
  addEventListener('pageshow', event => {
    if (event.persisted) {
      manifest = null;
      refreshHome();
    }
  });
  addEventListener('storage', event => {
    if (event.key === null || [profileKey, listKey, resumeKey].includes(event.key)) refreshHome();
  });
}
