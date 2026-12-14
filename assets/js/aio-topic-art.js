/* Local editorial covers for posts without photographs. Never use a post value as a URL. */
(() => {
  'use strict';
  const subjects = {
    pomoc:'diagnostics', systemy:'system', backupy:'backup', kanaly:'channels',
    porady:'workshop', 'aio-panel':'projects', wtyczki:'plugins', skorki:'picons',
    aplikacje:'devices', iptv:'channels', picony:'picons', oscam:'terminal',
    testy:'diagnostics', gielda:'devices', inne:'community'
  };
  const topics = {
    'pomoc/sieci':'terminal', 'backupy/czysty-image':'system',
    'backupy/multiclick':'preview/multi', 'backupy/aktualizacja':'updates',
    'aio-panel/wydania':'updates', 'aio-panel/bledy':'diagnostics',
    'oscam/diagnostyka':'diagnostics', 'oscam/instalacja':'downloads',
    'picony/epg-sat':'preview/epg', 'picony/xmltv':'preview/epg',
    'wtyczki/iptv':'channels', 'wtyczki/problemy':'diagnostics',
    'aplikacje/pilot':'preview/remote', 'porady/instalacja':'downloads',
    'porady/ratowanie':'backup', 'inne/bezpieczenstwo':'security',
    'inne/konto':'security', 'inne/ogloszenia':'news', 'inne/wsparcie':'community'
  };
  function thumbnail(post) {
    const category = post?.category;
    const topic = category + '/' + post?.subcategory;
    const key = Object.hasOwn(topics, topic) ? topics[topic]
      : Object.hasOwn(subjects, category) ? subjects[category]
      : post?.kind === 'official' ? 'news' : 'community';
    return '/assets/img/aio-team/' + (key.startsWith('preview/') ? key : 'thumb/' + key) + '.webp';
  }
  window.AIOTopicArt = Object.freeze({thumbnail});
})();
