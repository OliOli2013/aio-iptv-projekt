/* Offline integration checks for the installation guide, profiles and Multi-Click cards. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receivers,profileReceiver,guideURL,searchKey} from '../assets/js/aio-receivers.mjs';
import {deviceMethod,backups,backupMethod,packageFor,cardLink,runningATV} from '../assets/js/aio-image-methods.mjs';
import {images} from '../assets/js/aio-image-compare.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const data=key=>JSON.parse(read('data/'+key+'.json'));
const hierarchy=data('community_config').topicHierarchy,rows=receivers(hierarchy);
const sources=data('receiver-sources'),usb=data('receiver-usb');
const row=(brand,model)=>{
  const receiver=rows.find(x=>x.brand===brand&&x.model===model);
  assert.ok(receiver,'Nieznany tuner '+brand+' '+model);
  return receiver;
};
const exact=label=>profileReceiver(hierarchy,rows,label);
assert.equal(new Set(rows.map(r=>r.name.toLowerCase())).size,rows.length);
for(const [alias,name] of Object.entries(hierarchy.profileAliases))assert.equal(exact(alias)?.name,name);
assert.equal(exact('Zgemma H5 / H5.2S'),undefined);
assert.equal(exact('SF8008 XYZ'),undefined);
assert.equal(searchKey('Vu+ Duo²'),searchKey('vuplus duo2'));
assert.equal(exact('Octagon SF8008 V3 Supreme Twin 4K'),row('octagon','SF8008 V3 Supreme Twin'));
for(const [brand,map] of Object.entries(sources.openatv))for(const model of Object.keys(map))row(brand,model);
for(const name of Object.keys(sources.hdsatelit))assert.equal(exact(name)?.name,name);
const verifiedUSB=new Set();
for(const guide of usb)for(const model of guide.models){
  const receiver=row(guide.brand,model);
  assert.ok(!verifiedUSB.has(receiver),receiver.name);
  verifiedUSB.add(receiver);
  assert.equal(deviceMethod(receiver,usb).source,guide.source);
  assert.ok(guide.folder&&guide.start);
}
const systems=read('systems.html'),downloads=data('downloads');
for(const b of backups){
  assert.ok(downloads.some(d=>d.href==='/api/aio-member-download?id='+b.id&&d.category==='Systemy'),b.id);
  assert.ok(systems.includes('id="'+cardLink(b.id).split('#')[1]+'"'));
  for(const model of b.models){
    const receiver=row(b.brand,model);
    assert.equal(packageFor(receiver),b);
    const target=guideURL(b.brand,model)+'&metoda='+b.id;
    assert.ok(systems.includes('href="'+target.replaceAll('&','&amp;')+'"'),target);
    assert.equal(backupMethod(b).source,cardLink(b.id));
  }
}
let coverage=0;
for(const r of rows){
  assert.equal(exact(r.name),r);
  const u=new URL(guideURL(r.brand,r.model),'https://example.org/');
  assert.equal(u.searchParams.get('model'),r.model);
  const d=deviceMethod(r,usb),b=packageFor(r);
  if(d||b)coverage++;
  for(const method of [runningATV,d,b&&backupMethod(b)].filter(Boolean)){
    assert.ok(method.warning&&method.title&&method.source&&method.reference,r.name);
    assert.ok(method.steps.length>=3&&method.steps.every(Boolean),r.name);
    assert.equal(method.steps.length,new Set(method.steps).size);
    if(!method.id.startsWith('multi-'))assert.equal(new URL(method.source).protocol,'https:');
  }
}
assert.ok(coverage>=150);
for(const r of rows){
  const d=deviceMethod(r,usb);
  if(d?.id==='hd-080'){
    assert.equal(d.manualChoice,true,r.name);
    assert.ok(d.source.endsWith('/'+sources.hdsatelit[r.name]+'/'),r.name);
  }
}
assert.equal(deviceMethod(row('octagon','SF8008 Mini'),usb).id,'mini-spa');
assert.equal(deviceMethod(row('dreambox','DM800 SE V2'),usb).id,'secondstage');
assert.equal(deviceMethod(row('dreambox','DM920 UHD'),usb).id,'dream');
assert.equal(deviceMethod(row('zgemma','H8.2H Plus'),usb).id,'hd-080');
assert.equal(deviceMethod(row('zgemma','H8.2H SE'),usb).id,'atv-recovery');
assert.equal(packageFor(row('zgemma','H9S')).id,'multi-161');
assert.equal(packageFor(row('zgemma','H9S SE')).id,'multi-145');
assert.equal(packageFor(row('zgemma','H9.2S SE')),undefined);
assert.equal(packageFor(row('octagon','SF8008 Mini')),undefined);
assert.equal(packageFor(row('octagon','SF8008 V3 Supreme Twin')),undefined);
assert.equal(deviceMethod({brand:'octagon',model:'SF8008 Supreme X'},usb),undefined);
assert.match(deviceMethod(row('vuplus','Duo 4K'),usb).steps.join(' '),/vuplus\/duo4k\//);
assert.match(deviceMethod(row('vuplus','Duo 4K SE'),usb).steps.join(' '),/vuplus\/duo4kse\//);
assert.ok(Object.keys(images).length>=10);
for(const [id,entry] of Object.entries(images)){
  assert.equal(new URL(entry.source).protocol,'https:');
  assert.ok(entry.focus&&entry.tool&&entry.check);
  if(!entry.manager)assert.ok(read('guide-system-'+id+'.html').includes('<h1'));
}
console.log('Instalacja image OK • '+rows.length+' modeli • '+coverage+' instrukcji według modelu lub kopii • '+backups.length+' kopii • '+Object.keys(images).length+' systemów');
