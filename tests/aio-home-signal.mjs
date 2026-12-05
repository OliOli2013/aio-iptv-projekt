import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validDate,selectLists,selectPlugin,selectGuide} from '../assets/js/aio-home-signal.mjs';

const today='2026-12-05';
test('signal accepts real dates and rejects future or invalid values',()=>{
  assert.equal(validDate('2026-12-05',today),today);
  for(const d of ['2026-12-06','2026-11-31','05.12.2026','2026-2-03',null]){
    assert.equal(validDate(d,today),'');
  }
});
test('list signal follows only the three AIO Team builds and shows the right subset',()=>{
  const primary={id:'polska_13e_aio_panel',author:'AIO Team',version:'2026-12-04'};
  const dual={id:'polska_13e_19e_aio_panel',author:'AIO Team',version:today};
  const multi={id:'polska_13e_19e_16e_23e_aio_panel',author:'AIO Team',version:today};
  assert.equal(selectLists([{...primary,author:'Someone else'},{...dual,id:'other'}],today),null);
  const own=selectLists([null,primary,dual],today);
  assert.equal(own.date,today);assert.equal(own.href,'channel-lists.html#lista-polska_13e_19e_aio_panel');
  const shared=selectLists([primary,dual,dual,multi],today);
  assert.equal(shared.href,'channel-lists.html');assert.equal(shared.detail,'2 warianty SAT');
});
test('plugin banner excludes beta, archive, non-plugins and unlisted packages',()=>{
  const base={id:'old',project_name:'IPTV Dream',page:'plugin-iptv-dream.html',
    version:'9.0.0',date:'2026-11-22',channel:'stable'};
  const releases=[base,{...base,id:'trial',date:today,version:'10.0.0-rc1'},
    {...base,id:'system',date:today,page:'systems.html'},{...base,id:'archive',date:today},
    {...base,id:'unknown',date:today},{...base,id:'hd',date:today,version:'9.1.0+hds2'}];
  const files=['old','trial','system','hd'].map(release_id=>({release_id,status:'Aktualna',kind:'IPK'}));
  files.push({release_id:'archive',status:'Archiwalna',kind:'IPK'});
  assert.deepEqual(selectPlugin({releases,files},today),{date:'2026-11-22',name:'IPTV Dream 9.0.0',href:'plugin-iptv-dream.html'});
  assert.equal(selectPlugin({releases,files:[]},today),null);
});
test('guide signal uses sitemap modification dates and trusted internal routes only',()=>{
  const loc='https://aio-iptv-projekt.pages.dev';
  const result=selectGuide([{loc:loc+'/guide-test?go=other',lastmod:today},
    {loc:'https://example.com/guide-fake',lastmod:today},
    {loc:loc+'/guide-old',lastmod:'2026-12-03'},
    {loc:loc+'/guide-instalacja-pakietow-enigma2',lastmod:today},
    {loc:loc+'/guide-enigma2-pierwsze-kroki',lastmod:today}],today);
  assert.equal(result.href,'/guide-enigma2-pierwsze-kroki');
  assert.equal(result.name,'Pierwsze kroki z Enigma2');
});
