(() => {
  'use strict';
  const profileKey = 'aio_tuner_profile_v1';
  const watchPrefix = 'aio.my-updates.v1:';
  const projectId = /^[a-z0-9][a-z0-9-]{0,109}$/;
  let state;
  let issue = '';
  let generation = 0;
  let queue = Promise.resolve();
  let refreshJob;
  let previousProfile;
  let previousWatches;
  let channel;
  try { channel = new BroadcastChannel('aio-tuner-preferences'); } catch { /* Focus still refreshes settings. */ }

  function localProfile() {
    try {
      const data = JSON.parse(localStorage.getItem(profileKey));
      if (data && typeof data === 'object' && !Array.isArray(data)) return data;
    } catch { /* Local storage is optional. */ }
    return {};
  }

  function localWatches() {
    const records = new Map();
    try {
      for (let index = 0; index < localStorage.length; index++) {
        const key = localStorage.key(index);
        if (!key?.startsWith(watchPrefix)) continue;
        const id = key.slice(watchPrefix.length);
        if (!projectId.test(id)) continue;
        try {
          const entry = JSON.parse(localStorage.getItem(key));
          if (typeof entry?.name === 'string' && entry.name.trim() && typeof entry.seen === 'string' && entry.seen.trim()) {
            records.set(id, { name:entry.name.trim(), installed:String(entry.installed || '').trim().slice(0,64), seen:entry.seen.trim().slice(0,64) });
          }
        } catch { /* Skip invalid entries written by earlier browsers. */ }
      }
    } catch { /* Local storage is optional. */ }
    return records;
  }

  const profile = () => state?.enabled ? state.preferences.profile : localProfile();
  const watches = () => state?.enabled ? new Map(Object.entries(state.preferences.watches)) : localWatches();
  const status = () => ({ authenticated:!!state?.authenticated, enabled:!!state?.enabled, busy:!state && !issue, issue });
  const profileSnapshot = () => ({ account:state?.account, key:state?.preferences?.key, revision:state?.preferences?.profileRevision });

  function notify() {
    const savedProfile = profile();
    const fingerprint = JSON.stringify(savedProfile);
    if (fingerprint !== previousProfile) {
      previousProfile = fingerprint;
      document.dispatchEvent(new CustomEvent('aio:profile-updated', { detail:savedProfile }));
    }
    const watchFingerprint = JSON.stringify([...watches()]);
    if (watchFingerprint !== previousWatches) {
      previousWatches = watchFingerprint;
      document.dispatchEvent(new Event('aio:watches-updated'));
    }
    document.dispatchEvent(new Event('aio:tuner-sync'));
  }

  async function api(input) {
    const options = { cache:'no-store', credentials:'same-origin', signal:AbortSignal.timeout(7000) };
    if (input) Object.assign(options, { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify(input) });
    const response = await fetch('/api/aio-tuner-preferences',options);
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      const error = new Error(data.error || 'Synchronizacja jest chwilowo niedostępna.');
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function enqueue(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
  }

  async function get(epoch) {
    try {
      const data = await api();
      if (epoch !== generation) return;
      state = data;
      issue = '';
    } catch (error) {
      if (epoch !== generation) return;
      if ([401,403].includes(error.status)) state = { authenticated:false, enabled:false };
      issue = 'Synchronizacja jest chwilowo niedostępna.';
    }
    notify();
  }

  function refresh() {
    const epoch = generation;
    if (refreshJob?.epoch === epoch) return refreshJob.promise;
    const promise = enqueue(() => get(epoch)).finally(() => {
      if (refreshJob?.promise === promise) refreshJob = undefined;
    });
    refreshJob = { epoch,promise };
    return promise;
  }

  async function write(input, epoch) {
    try {
      const data = await api(input);
      if (epoch !== generation) throw new Error('Zalogowane konto zmieniło się. Spróbuj ponownie.');
      state = data;
      issue = '';
      notify();
      channel?.postMessage(input.action === 'enable' || input.action === 'disable' ? 'mode' : 'change');
      return 'account';
    } catch (error) {
      if (epoch === generation && [401,403,409].includes(error.status)) await get(epoch);
      throw new Error(error.status ? error.message : 'Nie udało się zapisać ustawień. Spróbuj ponownie.');
    }
  }

  function change(action, data = {}, snapshot = profileSnapshot()) {
    const epoch = generation;
    const expected = action === 'watch' ? watches().get(data.projectId) || null : null;
    return enqueue(async () => {
      if (epoch !== generation || (snapshot.account && state?.account !== snapshot.account) ||
          (action !== 'enable' && snapshot.key !== state?.preferences?.key)) {
        throw new Error('Tryb zapisu lub konto zmieniły się. Otwórz aktualny profil i spróbuj ponownie.');
      }
      if (action === 'enable') {
        if (!state?.authenticated) throw new Error('Zaloguj się do konta AIO.');
        return write({ action, account:state.account, profile:localProfile(), watches:Object.fromEntries(localWatches()) },epoch);
      }
      if (state?.enabled) {
        return write({ action,key:snapshot.key,profileRevision:snapshot.revision,...data,
          ...(action === 'watch' ? { expected } : {}) },epoch);
      }
      if (action === 'disable') throw new Error('Synchronizacja jest już wyłączona.');
      try {
        if (action === 'profile') {
          if (Object.keys(data.profile).length) localStorage.setItem(profileKey, JSON.stringify({ ...data.profile, updatedAt:new Date().toISOString() }));
          else localStorage.removeItem(profileKey);
        } else {
          if (data.entry) localStorage.setItem(watchPrefix + data.projectId, JSON.stringify(data.entry));
          else localStorage.removeItem(watchPrefix + data.projectId);
        }
      } catch { throw new Error('Przeglądarka zablokowała zapis lokalny.'); }
      notify();
      return 'local';
    });
  }

  function reset() {
    generation++;
    state = undefined;
    issue = '';
    notify();
    refresh();
  }

  document.addEventListener('aio-community-auth', () => { reset(); channel?.postMessage('auth'); });
  channel?.addEventListener('message', event => { if (event.data === 'auth') reset(); else refresh(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
  addEventListener('pageshow', event => { if (event.persisted) reset(); });
  addEventListener('storage', event => { if (event.key === null || event.key === profileKey || event.key.startsWith(watchPrefix)) notify(); });

  function mount() {
    const root = document.querySelector('[data-tuner-sync-controls]');
    if (!root) return;
    const button = root.querySelector('button');
    const login = root.querySelector('a');
    const text = root.querySelector('[data-tuner-sync-status]');
    let saving = false;
    let error = '';
    function render() {
      const { authenticated, enabled, busy, issue } = status();
      const explanation = enabled ? 'Profil i obserwowane wydania są zapisane na koncie.' : (authenticated
        ? 'Włącz synchronizację, aby skopiować zapis z tej przeglądarki do konta.' : 'Zaloguj się, aby móc włączyć synchronizację.');
      text.textContent = saving ? 'Zapisuję ustawienia…' : error || issue || (busy ? 'Sprawdzam dostęp do konta…' : explanation);
      button.hidden = !authenticated && (!issue || busy);
      button.disabled = saving || busy;
      button.textContent = !authenticated ? 'Sprawdź ponownie' : (enabled ? 'Wyłącz synchronizację i usuń zapis z konta' : 'Synchronizuj z kontem');
      login.hidden = busy || authenticated || !!issue;
    }
    document.addEventListener('aio:tuner-sync',render);
    button.addEventListener('click', async () => {
      saving = true;
      error = '';
      render();
      try {
        if (!status().authenticated) await refresh();
        else await change(state.enabled ? 'disable' : 'enable');
      } catch (failure) { error = failure.message; }
      saving = false;
      render();
    });
    render();
  }

  window.AIOTunerSync = {
    readProfile:profile, readWatches:watches, status, profileSnapshot,
    saveProfile:(value,snapshot) => change('profile',{ profile:value },snapshot),
    saveWatch:(id, entry) => change('watch',{ projectId:id,entry }),
    ready:refresh()
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount,{ once:true });
  else mount();
})();
