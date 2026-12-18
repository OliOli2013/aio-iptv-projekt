/* The model-to-build list comes from the catalogue. A directory name can be shared
   across machines and must never be used to select a receiver or a backup. */
export function isSourcePage(url){
  return /^https:\/\/github\.com\/(?:oe-alliance\/oe-alliance-core\/blob\/[a-f0-9]{40}\/meta-brands\/meta-[a-z0-9-]+\/conf\/machine\/[\w-]+\.conf|Audioniek\/flash\/blob\/[a-f0-9]{40}\/(?:flash|scripts\/USB\/make_tar_gz)\.sh|(?:OpenPLi|openatv)\/enigma2\/blob\/[a-f0-9]{40}\/lib\/python\/(?:Screens\/FlashImage|Components\/SystemInfo)\.py)(?:#L\d+-L\d+)?$/.test(url);
}

export function receiverBuild(row,sources,builds){
  const listed=sources?.openatv?.[row.brand]?.[row.model];
  // OE-Alliance also describes this target, without a current feed in our catalogue.
  const box=listed||(row.brand==='zgemma'&&row.model==='H9 Combo SE'?'zgemmah9combose':null);
  const p=builds?.profiles?.[box];
  if(!box||!p||!/^[a-z0-9]+$/.test(box)||!/^[a-f0-9]{40}$/.test(builds.revision)||
     !/^meta-[a-z0-9-]+\/conf\/machine\/[\w.-]+\.conf$/.test(p.config)||
     ![p.folder,p.kernel,p.root].every(s=>typeof s==='string'&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(s)))return;
  return {...p,box,listed:!!listed,
    source:'https://github.com/oe-alliance/oe-alliance-core/blob/'+builds.revision+'/meta-brands/'+p.config};
}

export function menuMethod(row,build,base){
  if(!build)return;
  const {box,folder,kernel,root,smallFlash,listed}=build;
  const octagon=box==='sf8008'||box==='sf8008m';
  return {...base,build,
    ...(octagon?{modelSource:'https://github.com/openatv/enigma2/blob/a01ec61b29fde40243d87e0da6535620580e3a8f/lib/python/Components/SystemInfo.py#L547-L550'}:{}),
    warning:'Wyłącznie na działającym OpenATV z funkcją Flash Online. Jeżeli tuner nie startuje, ta metoda nie zadziała. '+
      (octagon?'Dla '+row.model+' sprawdź oznaczenie „'+box+'”. Mini używa sf8008m, pozostałe wymienione warianty SF8008 mają wspólny identyfikator sf8008. Potwierdź rewizję u wydawcy. Użyj ZIP-a dla jednego slotu. Pomiń recovery i zachowaj działający system.':
       listed?'Do wymiany jednego systemu pomiń paczki recovery i obrazy całego dysku.':
       'OE-Alliance opisuje ten wariant, ale nie potwierdziliśmy dostępności wydania OpenATV. Kontynuuj wyłącznie, gdy sam odbiornik oferuje pasujący obraz.'),
    steps:[
      'Odczytaj z etykiety pełny model i rewizję. W informacjach odbiornika potwierdź '+row.name+'. Sprawdź u wydawcy oznaczenie „'+box+'”. Sam folder '+folder+'/ nie potwierdza zgodności.',
      'Zatrzymaj nagrywanie i timeshift. Zapisz kopię ustawień poza tunerem. '+
        (smallFlash?'Ten wariant ma małą pamięć flash. Przygotuj zamontowany nośnik z wolnym miejscem i sprawdź wymagania wydania dla starszych tunerów.':'Upewnij się, że masz miejsce na pobranie i rozpakowanie image.'),
      base.steps[2],
      'Zostaw źródło OpenATV. Wybierz wydanie oferowane dla tego modelu. Jeśli lista jest pusta lub wskazuje inny sprzęt, przerwij.',
      ...(listed?['Jeśli zamiast pobierania używasz lokalnego ZIP-a, sprawdź w nim '+folder+'/'+kernel+' i '+folder+'/'+root+'. Skopiuj cały ZIP do folderu images na widocznym nośniku i wybierz go w obrazach lokalnych. Gdy układ lub nazwa się różnią, wróć do listy wydań w tunerze.']:[]),
      octagon?'Zanotuj aktywny slot i miejsce instalacji Define OS, jeśli go używasz. Wskaż pusty, nieaktywny slot Linux. Jeśli nie widzisz wyboru slotu, przerwij.':base.steps[4],base.steps[5],
      'Po uruchomieniu sprawdź nazwę systemu, wersję, aktywny slot i odbiór kanałów. Przywracaj wyłącznie ustawienia zgodne z nowym image.'
    ]};
}

// Inspect only the ZIP index in the browser. Do not inflate firmware, read payloads,
// send filenames or persist the selected file. Reject ambiguous and split archives.
const invalid='Nie można sprawdzić tego archiwum. Użyj oryginalnego, jednoczęściowego ZIP-a OpenATV bez szyfrowania.';
async function zipNames(file){
  const tailOffset=Math.max(0,file.size-65557);
  const tail=new DataView(await file.slice(tailOffset).arrayBuffer());
  let end=tail.byteLength-22;
  while(end>=0&&(tail.getUint32(end,true)!==0x06054b50||end+22+tail.getUint16(end+20,true)!==tail.byteLength))end--;
  if(end<0||tail.getUint32(end+4,true)!==0)throw Error();
  const count=tail.getUint16(end+10,true),length=tail.getUint32(end+12,true),offset=tail.getUint32(end+16,true);
  if(!count||count>4096||length>2097152||tail.getUint16(end+8,true)!==count||offset+length!==tailOffset+end)throw Error();
  const index=new DataView(await file.slice(offset,offset+length).arrayBuffer());
  const decoder=new TextDecoder('utf-8',{fatal:true}),names=new Map();
  let pos=0;
  for(let i=0;i<count;i++){
    if(index.getUint32(pos,true)!==0x02014b50||index.getUint16(pos+8,true)&1||index.getUint16(pos+34,true)!==0)throw Error();
    const n=index.getUint16(pos+28,true),size=index.getUint32(pos+24,true);
    const path=decoder.decode(new Uint8Array(index.buffer,pos+46,n));
    if(!path||path.startsWith('/')||path.includes('\\')||path.includes('\0')||path.split('/').includes('..')||
       names.has(path)||index.getUint32(pos+42,true)>=offset||size===0xffffffff)throw Error();
    names.set(path,size);
    pos+=46+n+index.getUint16(pos+30,true)+index.getUint16(pos+32,true);
  }
  if(pos!==length)throw Error();
  return names;
}
export async function inspectZip(file,build){
  const fail=text=>({match:false,text});
  if(!build?.listed||!file?.size||!/^openatv-.*\.zip$/i.test(file.name))return fail(invalid);
  if(/recovery|rescue|factory|sdcard|emmc|disk|bootloader|fullbackup/i.test(file.name))
    return fail('To może być pełny obraz nośnika lub recovery. Nie używaj go do instalacji w jednym slocie.');
  const parts=file.name.toLowerCase().match(/^openatv-[a-z0-9.]+-([a-z0-9]+)-\d{8}(?:_(?:mmc|multi|multiboot|usb|nand))?\.zip$/);
  if(!parts||parts[1]!==build.box)return fail('Nie potwierdzono nazwy paczki. Oczekiwane oznaczenie modelu to „'+build.box+'”. Nie zmieniaj nazwy pliku.');
  try{
    const names=await zipNames(file);
    if([...names.keys()].some(s=>/(^|\/)(?:recovery|disk\.img|usb_update\.bin|fastboot\.bin|bootloader|partition\.xml|gpt\d*\.bin|bolt[_\d]*\.bin|boot\d+\.bin|rescue\.bin)/i.test(s)))
      return fail('W archiwum są pliki rozruchowe lub recovery. Sprawdź przeznaczenie całej paczki u wydawcy.');
    for(const name of [build.kernel,build.root]){
      const path=build.folder+'/'+name;
      if(!names.get(path))return fail('Brak oczekiwanego pliku lub pusty plik „'+path+'”. Sprawdź wydanie przed instalacją.');
    }
    return {match:true,text:'Nazwa i wpisy w spisie ZIP pasują do „'+build.box+'”. To nie potwierdza integralności, pochodzenia ani zgodności z rewizją. Porównaj sumę kontrolną z podaną przez wydawcę.'};
  }catch{return fail(invalid);}
}
