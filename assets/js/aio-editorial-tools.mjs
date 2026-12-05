import { releaseCatalog } from './aio-release-catalog.mjs';
import { element, link, outcomes, tunerApi } from './aio-tuner-ui.mjs';

function mountGuide(root) {
  const form = root.querySelector('form');
  const note = root.querySelector('[role="status"]');
  const header = root.querySelector('h2');
  const source = root.querySelector('[data-guide-source]');
  const published = root.querySelector('[data-guide-published]');
  const withdraw = root.querySelector('[data-guide-withdraw]');
  const save = root.querySelector('[data-guide-save]');
  let editing;
  let busy = false;
  let generation = 0;

  function show(guide) {
    editing = guide;
    for (const key of ['title','symptom','solution']) form.elements[key].value = guide[key];
    source.href = `/post.html?id=${encodeURIComponent(guide.post_id)}`;
    published.href = `/errors.html#error-community-${encodeURIComponent(guide.post_id)}`;
    withdraw.hidden = published.hidden = guide.state !== 'published';
    save.hidden = guide.state === 'published';
    note.textContent = guide.state === 'published' ? 'Poradnik jest opublikowany.' : 'Szkic poradnika. Przejrzyj treść przed publikacją.';
    root.hidden = false;
  }

  function close() {
    generation++;
    root.hidden = true;
    form.reset();
    editing = undefined;
  }

  document.addEventListener('aio-community-auth',close);
  root.querySelector('[data-guide-close]').addEventListener('click',() => {
    close();
    document.querySelector('[data-aio-guide-post]')?.focus();
  });
  document.addEventListener('click', async event => {
    const trigger = event.target.closest('[data-aio-guide-post]');
    if (!trigger || busy || !window.AIOCommunity?.isAdmin()) return;
    const epoch = ++generation;
    busy = trigger.disabled = true;
    try {
      const { guide } = await tunerApi('/api/aio-solved-guides', { action:'draft', postId:trigger.dataset.aioGuidePost });
      if (epoch === generation) {
        show(guide);
        header.focus();
        root.scrollIntoView({ block:'start' });
      }
    } catch (error) {
      if (epoch === generation) {
        form.hidden = true;
        root.hidden = false;
        note.textContent = error.message;
        header.focus();
      }
    } finally { busy = trigger.disabled = false; if (editing) form.hidden = false; }
  });

  form.addEventListener('submit',async event => {
    event.preventDefault();
    if (!editing || busy) return;
    const action = event.submitter?.value || 'save';
    const draft = Object.fromEntries(new FormData(form));
    const controls = [...form.querySelectorAll('button[type="submit"]')];
    const epoch = generation;
    busy = true;
    controls.forEach(button => { button.disabled = true; });
    note.textContent = 'Zapisuję poradnik…';
    try {
      const { guide } = await tunerApi('/api/aio-solved-guides', {
        ...draft, action, postId:editing.post_id, revision:editing.revision
      });
      if (epoch === generation) {
        show(guide);
        note.textContent = { save:'Zapisano szkic.', publish:'Poradnik jest dostępny w Bazie błędów.', withdraw:'Poradnik wycofano do szkicu.' }[action];
      }
    } catch (error) {
      if (epoch === generation) note.textContent = error.message;
    } finally {
      busy = false;
      controls.forEach(button => { button.disabled = false; });
    }
  });
}

function mountModeration(root) {
  const filter = root.querySelector('select');
  const output = root.querySelector('[data-aio-tests-queue]');
  const status = root.querySelector('[role="status"]');
  const catalog = releaseCatalog().catch(() => ({ editions:[] }));
  let generation = 0;
  let busy = false;
  async function load() {
    const epoch = ++generation;
    if (!window.AIOCommunity?.isAdmin()) {
      root.hidden = true;
      output.replaceChildren();
      status.textContent = '';
      return;
    }
    root.hidden = false;
    status.textContent = 'Wczytuję zgłoszenia…';
    output.replaceChildren();
    try {
      const [{ tests }, { editions }] = await Promise.all([tunerApi(`/api/aio-tuner-tests?queue=${filter.value}`),catalog]);
      if (epoch !== generation) return;
      const names = new Map(editions.map(edition => [edition.id,`${edition.name} ${edition.version}`]));
      const cards = tests.map(test => {
        const card = element('article','','aio-tuner-result');
        const title = names.get(test.edition) || test.edition;
        card.append(element('h3',`${title} · ${outcomes[test.outcome]}`),
          element('p',`${test.model} · ${test.image_name} ${test.image_version} · ${test.tested_on}`),
          element('p',test.notes,'aio-tuner-multiline'));
        const actions = element('div','','aio-tuner-actions');
        for (const [decision,label] of [['approved','Zatwierdź i opublikuj'],['rejected',test.status === 'approved' ? 'Wycofaj wynik' : 'Odrzuć']]) {
          if (test.status === decision) continue;
          const button = element('button',label,'button');
          button.type = 'button';
          button.addEventListener('click',async () => {
            if (busy) return;
            busy = true;
            button.disabled = true;
            try {
              await tunerApi('/api/aio-tuner-tests', { action:'review', id:test.id, status:decision });
              if (epoch === generation) {
                await load();
                if (!root.hidden) status.textContent = decision === 'approved' ? 'Wynik został opublikowany.' : 'Wynik jest wycofany z publikacji.';
              }
            } catch (error) { if (epoch === generation) status.textContent = error.message; }
            finally { busy = false; button.disabled = false; }
          });
          actions.append(button);
        }
        if (names.has(test.edition)) actions.append(link('Otwórz wyniki dla wydania',`/compatibility.html?edition=${encodeURIComponent(test.edition)}#wyniki-testow`));
        card.append(actions);
        return card;
      });
      output.replaceChildren(...(cards.length ? cards : [element('p','Brak zgłoszeń w tej kolejce.')]));
      status.textContent = '';
    } catch (error) { if (epoch === generation) status.textContent = error.message; }
  }
  filter.addEventListener('change',load);
  document.addEventListener('aio-community-ready',load);
  document.addEventListener('aio-community-auth',load);
  if (window.AIOCommunity?.ready) load();
}

const guide = document.querySelector('[data-aio-guide-editor]');
const moderation = document.querySelector('[data-aio-test-moderation]');
if (guide) mountGuide(guide);
if (moderation) mountModeration(moderation);
