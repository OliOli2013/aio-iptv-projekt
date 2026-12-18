/* Offline integration checks for the installation guide, profiles and Multi-Click cards. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {receivers,profileReceiver,guideURL,searchKey} from '../assets/js/aio-receivers.mjs';
import {deviceMethod,backups,backupMethod,packageFor,cardLink,guideFor} from '../assets/js/aio-image-methods.mjs';
import {inspectZip,isSourcePage} from '../assets/js/aio-image-builds.mjs';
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
const builds=data('receiver-builds'),options={usb,sources,builds,packages:downloads};
const forModel=(brand,model)=>guideFor(row(brand,model),options);
const profiles=new Set(),counts={};
for(const r of rows){
  assert.equal(exact(r.name),r);
  const u=new URL(guideURL(r.brand,r.model),'https://example.org/');
  assert.equal(u.searchParams.get('model'),r.model);
  const {methods,preset,filters,build}=guideFor(r,options);
  assert.ok(methods.length&&filters.has('steps'),r.name);
  assert.equal(methods.length,new Set(methods.map(m=>m.id)).size,r.name);
  assert.equal(filters.has('zip'),!!build?.listed);
  assert.ok(!preset?.manualChoice,r.name);
  assert.ok(preset||methods.every(m=>m.manualChoice),r.name);
  for(const filter of filters)counts[filter]=(counts[filter]||0)+1;
  if(build){
    profiles.add(build.box);
    assert.ok(isSourcePage(build.source),build.source);
    assert.ok(build.source.endsWith('/meta-brands/'+build.config));
    assert.match(build.source,/^https:\/\/github\.com\/oe-alliance\/oe-alliance-core\/blob\/[0-9a-f]{40}\//);
    assert.ok(build.listed?build.box===sources.openatv[r.brand][r.model]:r.name==='Zgemma H9 Combo SE');
    const instructions=methods.find(x=>x.id==='openatv').steps.join(' ');
    assert.ok(instructions.includes(build.box)&&instructions.includes(build.folder+'/'),r.name);
    if(build.listed)assert.ok(instructions.includes(build.folder+'/'+build.root)&&instructions.includes(build.folder+'/'+build.kernel));
  }
  for(const method of methods){
    assert.ok(method.warning&&method.title&&method.source&&method.reference,r.name);
    assert.ok(method.steps.length>=3&&method.steps.every(Boolean),r.name);
    assert.equal(method.steps.length,new Set(method.steps).size);
    if(!method.id.startsWith('multi-'))assert.equal(new URL(method.source).protocol,'https:');
    if(method.modelSource)assert.equal(new URL(method.modelSource).protocol,'https:');
    for(const url of [method.source,method.modelSource].filter(Boolean)){
      assert.equal(isSourcePage(url),url.startsWith('https://github.com/')&&url.includes('/blob/'),url);
    }
  }
}
assert.deepEqual([...profiles].sort(),Object.keys(builds.profiles).sort());
assert.equal(counts.steps,rows.length);
assert.equal(counts.copy,16);
assert.ok(counts.hardware>=192&&counts.menu>=330&&counts.pli>=8);
assert.equal(counts.factory,3);
const configPage=forModel('octagon','SF8008').build.source;
for(const url of [configPage+'?raw=true',configPage.replace('/blob/','/raw/'),configPage.replace('github.com','github.com.example.org'),
  'https://github.com/openatv/enigma2/releases/download/test/image.zip','https://openpli.org/download/zgemma/',
  'https://raw.githubusercontent.com/openatv/enigma2/master/flash.sh','/api/aio-member-download?id=multi-158']){
  assert.equal(isSourcePage(url),false,url);
}
for(const model of ['BSKA','BSLA','BXZB','BZZB']){
  const n=forModel('nbox',model);
  assert.equal(n.preset,undefined);
  assert.deepEqual(n.methods.map(x=>x.id),['b4team','prog']);
  assert.match(n.methods[0].steps.join(' '),/UPDT/);
  assert.match(n.methods[1].steps.join(' '),/PROG/);
}
assert.equal(forModel('octagon','SF1008P').methods[0].id,'hs9510-usb');
assert.equal(forModel('octagon','SF1008P').preset,undefined);
for(const name of ['SF8008 Twin','SF8008 Supreme','SF8008 V3 Supreme Twin']){
  const g=forModel('octagon',name);
  assert.equal(g.build.box,'sf8008');
  assert.ok(g.filters.has('zip')&&g.filters.has('pli'));
  assert.ok(g.methods.find(x=>x.id==='openpli-local').steps[0].includes('_multiboot.zip'));
  assert.ok(g.methods.find(x=>x.id==='openatv').warning.includes('sf8008m'));
}
assert.equal(forModel('octagon','SF8008 V3 Supreme Twin').entry,undefined);
assert.equal(forModel('octagon','SF8008 Mini').build.box,'sf8008m');
assert.equal(forModel('octagon','SF8008 Mini').filters.has('pli'),false);
assert.equal(forModel('octagon','SF208 E2 HD').preset.steps.join(' ').includes('CH+'),true);
assert.equal(forModel('gigablue','UHD Trio 4K').preset.id,'openatv');
assert.equal(forModel('gigablue','UHD Trio 4K Pro').preset.id,'openatv');
assert.equal(forModel('gigablue','UHD IP 4K').build.folder,'gigablue/ip4k');
assert.equal(forModel('gigablue','IP Box').build.folder,'gigablue/ipbox');
assert.equal(forModel('zgemma','H9.2S SE').preset.id,'openpli-local');
assert.equal(forModel('zgemma','H9 Combo SE').preset.id,'openpli-local');
assert.equal(forModel('zgemma','H9 Combo SE').build.listed,false);
assert.equal(forModel('ustym','4K Combo OTT').preset.id,'denys');
assert.equal(forModel('ustym','4K Pro Twin').preset.id,'ustym-slot');
assert.equal(forModel('ustym','4K S2 OTT X').preset.id,'ustymx');
assert.equal(guideFor({brand:'octagon',model:'SF1008P SE+'},options).methods.length,0);
assert.equal(guideFor(row('zgemma','H9S SE'),{...options,packages:null,builds:null}).methods.length,1);
assert.equal(guideFor(row('zgemma','H9S SE'),{...options,sources:null}).build,undefined);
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

// Small synthetic ZIP indices. No payload extraction or real firmware is necessary.
function zip(name,paths){
  const entries=paths.map(path=>{
    const record=Buffer.alloc(46+Buffer.byteLength(path));
    record.writeUInt32LE(0x02014b50,0); record.writeUInt32LE(4,24);
    record.writeUInt16LE(record.length-46,28); record.write(path,46);
    return record;
  });
  const index=Buffer.concat(entries),end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(index.length,12);end.writeUInt32LE(64,16);
  return Object.assign(new Blob([Buffer.alloc(64),index,end]),{name});
}
const testBuild=forModel('zgemma','H3.2TC').build;
const good='openatv-8.0.1-zgemmah32tc-20261217_usb.zip';
const files=['zgemma/h3/kernel.bin','zgemma/h3/rootfs.bin'];
assert.equal((await inspectZip(zip(good,files),testBuild)).match,true);
for(const wrong of ['openatv-8.0.1-zgemmah32tcse-20261217_usb.zip','openatv-8.0.1-zgemmah32tc-20261217_recovery_usb.zip','other.zip','image.ipk']){
  assert.equal((await inspectZip(zip(wrong,files),testBuild)).match,false);
}
for(const paths of [files.slice(1),[...files,files[0]],[...files,'usb_update.bin'],[...files,'gigablue/gpt4.bin'],[...files,'../escape'],['h9/kernel.bin','h9/rootfs.bin']]){
  assert.equal((await inspectZip(zip(good,paths),testBuild)).match,false);
}
assert.equal((await inspectZip(Object.assign(new Blob(['bad index']),{name:good}),testBuild)).match,false);
const sfZip=zip('openatv-8.0.1-sf8008-20261217_mmc.zip',['octagon/sf8008/kernel.bin','octagon/sf8008/rootfs.tar.bz2']);
assert.equal((await inspectZip(sfZip,forModel('octagon','SF8008 V3 Supreme Twin').build)).match,true);
assert.equal((await inspectZip(sfZip,forModel('octagon','SF8008 Mini').build)).match,false);
console.log('Instalacja image OK • '+rows.length+' modeli • '+JSON.stringify(counts)+' • '+profiles.size+' profili OE • '+backups.length+' kopii • '+Object.keys(images).length+' systemów');
