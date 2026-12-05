import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classifyEdition} from '../assets/js/aio-catalog-edition.mjs';

test('release labels preserve provenance and distinguish preview builds',()=>{
 for(const [input,expected] of [
  [{status:'Aktualna',title:'AIO Panel 18.2.1'},'current'],
  [{status:'Stabilna',version:'3.2.1-r3'},'stable'],
  [{status:'Aktualna',channel:'stable'},'stable'],
  [{status:'Aktualna',version:'3.2.6-rc11.1-menu-cleanup'},'test'],
  [{status:'Aktualna',title:'AIO HUB Radio 2.2.0 RC3 PL'},'test'],
  [{status:'Archiwalna',channel:'rc',version:'3.2.6-rc1'},'archive'],
  [{status:'Aktualna',title:'Project RCAM 2.0'},'current'],
  [{title:'OpenATV 8.0.1'},'']
 ]) assert.equal(classifyEdition(input),expected,JSON.stringify(input));
});
test('shared styles are scoped to catalog, not homepage or access screens',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 for(const p of ['downloads.html','systems.html','systems-multiclick.html','guides.html']){
  const s=read(p);
  assert.match(s,/<body data-aio-catalog-visual="(?:downloads|systems|guides)"/);
  assert.ok(s.includes('/assets/css/aio-catalog-visual.css?'));
 }
 for(const p of ['index.html','konto.html','access.html'])assert.ok(!read(p).includes('aio-catalog-visual.css'));
});
