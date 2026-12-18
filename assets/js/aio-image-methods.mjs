import {receiverBuild,menuMethod} from './aio-image-builds.mjs?v=20261218-4';
import {extraMethods} from './aio-image-hardware.mjs?v=20261218-4';

/* Only explicit model lists select a hardware procedure or a Multi-Click card.
   A build identifier, processor, brand or partial name is never a compatibility rule. */
export const backups=[
  ['multi-152','zgemma',['H11S'],'boot'],
  ['multi-160','zgemma',['H8.2H'],'h8'],
  ['multi-150','zgemma',['H8.2H SE'],'h8se'],
  ['multi-156','zgemma',['H9 Twin SE'],'boot'],
  ['multi-155','zgemma',['H7S'],'h7'],
  ['multi-157','zgemma',['H17 Combo'],'online'],
  ['multi-145','zgemma',['H9S SE'],'boot'],
  ['multi-161','zgemma',['H9S','H9.2S'],'reset'],
  ['multi-123','zgemma',['H9 Twin'],'boot'],
  ['multi-158','octagon',['SF8008 Combo','SF8008 Twin','SF8008 Supreme'],'recovery'],
  ['multi-132','octagon',['SX V2 WL 4K'],'remote'],
  ['multi-159','ustym',['4K Pro','4K Combo'],'recovery']
].map(([id,brand,models,kind])=>({id,brand,models,kind}));
export const packageFor=row=>backups.find(b=>b.brand===row.brand&&b.models.includes(row.model));
export const cardLink=id=>'systems.html#mc-'+id.slice(6);

const standby='Wyłącz tuner, odłącz pozostałe urządzenia USB i włóż przygotowany pendrive.';
const wait='Poczekaj na potwierdzenie końca zapisu lub automatyczny restart. Dopiero wtedy odłącz nośnik i sprawdź wersję uruchomionego systemu.';
const slot='Wybierz wolny slot Linux albo taki, który celowo chcesz zastąpić. Sprawdź oznaczenie aktywnego systemu przed zatwierdzeniem. Jeśli masz wątpliwości, przerwij.';
const boot='Poczekaj na zakończenie zapisu i powrót menu. Wybierz uruchomienie systemu ze świeżo zapisanego slotu.';
const noRecovery='Tylko dla działającego multibootu. Recovery i Full Recovery mogą usunąć inne systemy. Do zapisu jednego slotu użyj wyłącznie obrazu przeznaczonego do multibootu.';
const fat='Przygotuj pusty pendrive FAT32. Formatowanie usunie zawartość nośnika.';
const unzip='Rozpakuj paczkę USB do katalogu głównego pendrive’a. Zachowaj oryginalną strukturę plików.';
const button='Podczas włączania przytrzymaj przycisk na pilocie skierowanym w stronę odbiornika.';
const menu='W Boot Menu wybierz „Flash local image”, następnie pendrive i właściwy ZIP.';
const h9=['Skopiuj z rozpakowanej paczki katalog h9 oraz pliki bootargs i fastboot do katalogu głównego pendrive’a FAT32. Muszą pochodzić z tej samej paczki.',
  'Włóż pendrive do tylnego USB wyłączonego odbiornika. Przytrzymaj z tyłu Reset i włącz zasilanie.',
  'Puść Reset, gdy przednie logo A zacznie migać na czerwono lub biało-czerwono.',wait];
export function backupMethod(b){
  const zip='Skopiuj cały plik ZIP tej kopii do katalogu głównego pendrive’a FAT32. Pozostaw archiwum spakowane.';
  let warning='Instrukcja dotyczy tylko wskazanej kopii Multi-Click. Przed zapisem potwierdź wariant sprzętu i miejsce docelowe.';
  let steps;
  switch(b.kind){
    case 'boot':steps=[zip,standby,button,menu,slot,boot];break;
    case 'h8':case 'h8se':
      steps=[fat,unzip,'Sprawdź, czy na nośniku jest folder '+b.kind+' oraz dołączony do niego plik.',standby,button+' Puść przycisk po rozpoczęciu migania diody.',wait];break;
    case 'h7':
      steps=[fat,unzip,'Sprawdź układ zgemma/h7s w tej konkretnej kopii.',standby,'Przytrzymaj przycisk pod przednią klapką i włącz zasilanie. Puść po pojawieniu się USB / FLSH.',wait];break;
    case 'reset':steps=h9;break;
    case 'online':steps=[zip,'Podłącz pendrive i uruchom działający OpenATV. Niebieskim przyciskiem otwórz menu wgrywania oprogramowania.',
      'Wybierz backup i wskaż plik kopii. Jeśli odbiornik nie rozpoznaje pliku, przerwij.',slot,'Po zabezpieczeniu własnych danych pomiń automatyczne przywracanie starszej konfiguracji.',wait];break;
    case 'remote':case 'recovery':
      warning='Możliwy zapis całej pamięci. Przed potwierdzeniem sprawdź tryb instalacji tej kopii u jej autora. Kolejność opcji w menu zależy od bootloadera.';
      steps=[fat,unzip,standby,b.kind==='remote'?button:'Przytrzymaj Power na obudowie i włącz odbiornik.',
        'Poczekaj na menu odzyskiwania. Sprawdź opis paczki i nazwę opcji USB na ekranie. Jeżeli nie potwierdzono rodzaju kopii lub zakresu kasowania, przerwij.',
        'Zatwierdź tylko potwierdzoną przez autora operację. Recovery może skasować pozostałe sloty.',wait];break;
    default:return null;
  }
  return {id:b.id,title:'Kopia Multi-Click',warning,steps,source:cardLink(b.id),reference:'Karta kopii i pobieranie'};
}
export const runningATV={
  id:'openatv',title:'Z działającego OpenATV',reference:'Podręcznik OpenATV',
  source:'https://openatv.github.io/enigma2-doku/en/wartung/flash-online/',
  warning:'Użyj tylko wtedy, gdy tuner już uruchamia OpenATV i ma opcję instalacji obrazu. To procedura z menu systemu. Nie służy do ratowania tunera, który się nie włącza.',
  steps:[
    'W menu informacji odczytaj model i wersję systemu. Zatrzymaj nagrywanie oraz timeshift. Zapisz kopię ustawień poza tunerem.',
    'Dla instalacji lokalnej skopiuj zgodny ZIP do folderu images na nośniku widocznym w tunerze. Zostaw plik spakowany. Kopia samych ustawień nie zawiera całego systemu.',
    'Otwórz Menu → Ustawienia → Zarządzanie oprogramowaniem → Flash online/lokalnie. Nazwy zależą od wersji i języka.',
    'Wybierz lokalny obraz lub wydanie z listy dla tego odbiornika. Sprawdź wersję i pełną nazwę pliku przed naciśnięciem OK.',
    'Jeśli tuner ma multiboot, sprawdź aktywny slot i wskaż inny, który można nadpisać. Przy pojedynczym systemie instalacja zastąpi dotychczasowy obraz.',
    'Sprawdź opcje przywracania ustawień, a następnie potwierdź zapis. Poczekaj na zakończenie i uruchom nowy system zgodnie z komunikatem.'
  ]
};
function vu(model){
  const folders={'Duo 4K':'duo4k','Duo 4K SE':'duo4kse','Duo 4K Lite':'duo4klite','Solo 4K':'solo4k',
    'Uno 4K SE':'uno4kse','Ultimo 4K':'ultimo4k','Duo 2':'duo2','Solo 2':'solo2','Ultimo':'ultimo','Uno':'uno',
    'Solo SE':'solose','Solo SE V2':'solose','Zero 4K':'zero4k','Zero':'zero','Uno 4K':'uno4k','Duo':'duo','Solo':'solo'};
  if(!Object.hasOwn(folders,model))return;
  const led=['Zero','Zero 4K','Uno 4K','Solo SE','Solo SE V2'].includes(model);
  const classic=['Duo','Solo','Duo 2','Solo 2','Uno','Ultimo'].includes(model);
  const port=model==='Uno 4K SE'?'tylnego portu USB':led?'portu USB':'przedniego portu USB';
  const power={'Uno':'CH−','Ultimo':'−','Solo 4K':'Power pod klapką','Ultimo 4K':'dotykowego Power (przesuń po kresce)','Duo 4K Lite':'Power po prawej stronie'}[model]||'Power';
  const start=led?'Zapis rozpocznie się automatycznie. Kontrolka pulsuje w trakcie zapisu. Dopiero wyraźne miganie sygnalizuje zakończenie.':
    model==='Duo'?'Zapis ruszy automatycznie. Czekaj na „Finished … please reboot”.':
    model==='Solo'?'Zapis ruszy automatycznie. Poczekaj, aż dioda Standby zacznie migać na zielono.':
    'Po pojawieniu się pytania o aktualizację użyj przycisku '+power+' na przednim panelu'+(classic&&model!=='Duo 2'?'.':' w ciągu 5 sekund.');
  return {id:'vti',title:'VTi z USB',source:'https://wiki.vuplus-support.org/index.php?title=VTi_Installation',reference:'Vu+ Wiki · VTi',
    warning:'Dotyczy wersji USB dla Vu+ '+model+'. Dla starszych modeli sprawdź najpierw wymagania bootloadera w dokumentacji VTi.',
    steps:[fat,'Rozpakuj archiwum. Na pendrivie musi powstać ścieżka vuplus/'+folders[model]+'/. Zachowaj zawartość folderu wydawcy.',
      'Wyłącz odbiornik i odłącz inne nośniki. Włóż pendrive do '+port+' i włącz tuner.',start,
      led||classic?'Zaczekaj na sygnał zakończenia. Wyjmij USB i uruchom odbiornik ponownie.':wait]};
}
// An HD Satelit beta must be selected explicitly. These filenames and slot constraints
// belong to the referenced 0.8.0 package, never to a different distribution or release.
const hdMulti={
  'AX HD51':['ax-hd51','ax51-20261127.zip'],
  'Novaler Multibox 4K':['novaler-multibox-4k','novaler4k-20261205_multi.zip'],
  'Novaler Multibox 4K PRO':['novaler-multibox-4k-pro','novaler4kpro-20261205_multi.zip'],
  'Novaler Multibox 4K SE':['novaler-multibox-4k-se','novaler4kse-20261205_multi.zip'],
  'PULSe 4K':['ab-com-pulse-4k','pulse4k-20261207_mmc.zip'],
  'Qviart Dual 4K':['qviart-dual-4k-uhd','dual-20261205_mmc.zip'],
  'Zgemma H9.2H SE':['zgemma-h9-2h-se','zgemmah92hse-20261205_multi.zip']
};
function hdBeta(row){
  const single=row.brand==='zgemma'&&row.model==='H8.2H Plus';
  if(!single&&!Object.hasOwn(hdMulti,row.name))return;
  const [slug,file]=single?['zgemma-h8-2h-plus','zgemmah82hplus-20261128.zip']:hdMulti[row.name];
  const check='Na stronie HD Satelit sprawdź model i sumę SHA-256 paczki hdsatelit-0.8.0-'+file+'. Jeżeli masz inną wersję lub suma się różni, przerwij.';
  return {id:'hd-080',title:'HD Satelit 0.8.0 · beta',manualChoice:true,
    reference:'HD Satelit · '+row.name,source:'https://stb.hdsatelit.com/en/receptoare/'+slug+'/',
    warning:'Wydanie testowe. Przygotuj pełną kopię i sprawdź, jak wrócić do poprzedniego systemu. '+
      (single?'Procedura zastąpi obecny system na H8.2H Plus.':'Wymagany działający multiboot i wolny slot Linux od 2 do 4. Nie wybieraj pełnego recovery.'),
    steps:single?[check,
      'Skopiuj spakowany ZIP do głównego katalogu pendrive’a FAT32. Podłącz go do uruchomionego tunera z fabrycznym image.',
      'Otwórz Menu → Ustawienia → Zarządzanie oprogramowaniem → Flash Online → Downloaded images. Wybierz wskazany ZIP i opcję Flash Image.',
      'Po zabezpieczeniu danych poza tunerem pomiń kolejną kopię ustawień. Wybierz Clean, aby uruchomić system bez przywracania konfiguracji.',wait]:[check,
      'Pozostaw ZIP w całości. Skopiuj go na USB lub dysk do folderu używanego przez menedżer obrazów, zwykle images.',
      'W działającym systemie przejdź do Flash image → Downloaded images. Wybierz sprawdzony plik. Jeśli go nie widać, nie wymuszaj instalacji.',
      'Sprawdź, który slot jest aktywny. Wskaż pusty, nieaktywny slot 2, 3 albo 4. Jeżeli nie ma takiego miejsca, przerwij.',boot]};
}
function oldDream(model){
  const sources={
    'DM500 HD V2':'https://www.linuxsat-support.com/thread/17165-dm500hd-mini-usb-help/?postID=64562',
    'DM7020 HD V2':'https://ww.dmm-tv.com/dreambox/DM7020HD/Manual/dm7020hd_user_manual.pdf#page=81',
    'DM500 HD':'https://www.linuxsat-support.com/cms/article/10-how-to-flash-a-dreambox-dm500-hd-via-a-browser/',
    'DM800 HD':'https://stb.hdsatelit.com/en/receptoare/dreambox-dm800hd/',
    'DM800 SE':'https://dreambox.de/board/index.php?postID=249217&thread%2F26974-dm800-hd-se-original-software-installieren%2F=',
    'DM800 SE V2':'https://stb.hdsatelit.com/en/receptoare/dreambox-dm800sev2/',
    'DM7020 HD':'https://ww.dmm-tv.com/dreambox/DM7020HD/Manual/dm7020hd_user_manual.pdf#page=81',
    'DM8000 HD':'https://openpli.org/docs/boxtype/dm7025/installation-on-dm7025-dm800-or-dm8000/'
  };
  if(!Object.hasOwn(sources,model))return;
  const start=model.startsWith('DM500 HD')
    ?'Przytrzymaj przedni Power i włącz zasilanie. Gdy dioda zmieni kolor, zwolnij przycisk. Odczytaj adres przydzielony tunerowi w routerze.'
    :'Przytrzymaj na panelu '+(model==='DM8000 HD'?'przycisk strzałki w dół obok wyświetlacza':'Power')+' i włącz zasilanie. Po komunikacie STOP zwolnij przycisk. Odczytaj przydzielony adres IP z wyświetlacza.';
  return {id:'secondstage',title:'Plik NFI przez LAN',reference:'Wejście do bootloadera · '+model,source:sources[model],
    ...(model.endsWith(' V2')?{modelSource:'https://www.dreambox-blog.com/index.php/7908/merlin3-fuer-die-ueberarbeiteten-v2-dreamboxen-veroeffentlicht'}:{}),
    warning:'Tylko dla oryginalnego Dreambox '+model+' z obsługą plików NFI. Sprawdź rewizję i wersję Secondstage Loader. Wgranie obrazu zastąpi obecny system. Plik startowy dla systemu na USB nie jest pełnym image.',
    steps:['Zapisz na komputerze pełny obraz .nfi dla '+model+'. '+(model.endsWith(' V2')?'Sprawdź, czy paczka jest przeznaczona dla rewizji V2. ':'')+'Połącz tuner przewodem z routerem z DHCP. Komputer musi być w tej samej sieci. Całkowicie wyłącz tuner.',
      start,'Otwórz w przeglądarce adres IP odbiornika. Sprawdź, czy bootloader rozpoznał właściwy model i udostępnia opcję Firmware upgrade.',
      'Wybierz Firmware upgrade, wskaż plik .nfi i zatwierdź przez Flash. Jeśli przesyłanie się nie zacznie, sprawdź zgodność przeglądarki z bootloaderem.',
      'Poczekaj na potwierdzenie zakończenia. Uruchom tuner ponownie przyciskiem Reboot i sprawdź wersję image.']};
}
function zgemmaUSB(model){
  const sources={
    'H2H':'https://www.zgemma.org/uploads/3/4/8/7/34872893/zgemma_h.2h_manual.pdf#page=27',
    'H2S':'https://sat-mar.com.pl/pliki/ZGEMMA_H2S_Polish.pdf#page=27',
    'H5':'https://sat-mar.com.pl/pliki/ZGEMMA_H5_Polish.pdf#page=27',
    'H5.2S':'https://manualsplanet.com/manualPdf/zgemma-h52s.pdf#page=28',
    'H5.2S Plus':'https://ww.zgemma.org/uploads/3/4/8/7/34872893/zgemma_h5.2s_.pdf#page=28',
    'H8.2H':'https://zgemma.org/wp-content/uploads/2026/11/H8.2H-flash-openATV.pdf',
    'H8.2H SE':'https://zgemma.org/wp-content/uploads/2026/11/H8.2H-SE-reflash-way-for-openATV.pdf'
  };
  if(!Object.hasOwn(sources,model))return;
  const ref={reference:'Instrukcja Zgemma · '+model,source:sources[model]};
  if(model==='H8.2H'||model==='H8.2H SE'){
    const symbol=model==='H8.2H'?'zgemmah82h':'zgemmah8se';
    return {...ref,id:'atv-recovery',manualChoice:true,title:'OpenATV · recovery USB',
      warning:'Pełna instalacja dla '+model+'. Może usunąć bieżący system i dane. Ta metoda wymaga paczki recovery_usb.zip.',
      steps:[fat,'Pobierz plik z oznaczeniem '+symbol+' i zakończeniem _recovery_usb.zip. Pomiń paczkę _nand.zip.',
        unzip,standby,button+' Puść przycisk, gdy logo na obudowie zacznie migać.',wait]};
  }
  const front=model==='H2S'||model==='H5';
  const folder=model==='H5'?'katalog zgemma z niezmienioną zawartością':model==='H2H'||model==='H2S'?'zgemma/h3/':'zgemma/h5/';
  return {...ref,id:'zgemma-usb',title:'Instalacja z tylnego USB',
    warning:'Dotyczy paczki USB dla '+model+'. Różne modele mogą mieć taki sam układ katalogów. Nie zmieniaj nazw folderów ani plików force i noforce.',
    steps:[fat,'Rozpakuj obraz do katalogu głównego USB. Sprawdź, czy na nośniku jest '+folder+'.',
      'Wyłącz zasilanie odbiornika i włóż nośnik do tylnego USB.',
      front?'Przytrzymaj Standby na obudowie i włącz zasilanie. Obserwuj FLSH. Zwolnij przycisk po pojawieniu się BOOT.':
      'Włącz odbiornik. Po pojawieniu się USB na wyświetlaczu naciśnij Power. Jeśli zapis już ruszył, niczego nie naciskaj.',wait]};
}
function dream(model){
  const front=['DM820 HD','DM7080 HD'].includes(model);
  const mini=model==='DM520 Mini';
  if(!front&&!mini&&!['DM520','DM525','DM900 UHD','DM920 UHD','One Ultra HD','Two Ultra HD'].includes(model))return;
  return {id:'dream',title:'Rescue Loader przez LAN',reference:'Gemini Wiki · Rescue Loader',source:'https://wiki.blue-panel.com/index.php/Rescue_Loader',
    ...(mini?{modelSource:'https://digitalne.ellano.sk/recenzie-a-testy-3/digitalne-prijimace/dvb-s2-hdtv-prijimae/item/preview-dreambox-dm520-mini-hd'}:{}),
    warning:'Dotyczy Dreambox z Rescue Loaderem. Potrzebujesz routera z DHCP oraz komputera w tej samej sieci.',
    steps:['Podłącz tuner przewodem do routera. Pobierz na komputer obraz dla dokładnego modelu w formacie akceptowanym przez Rescue Loader.',
    mini?'Na DM520 Mini z fabrycznym systemem wybierz Wyłącz / Restart → Tryb serwisowy (Rescue Mode) i potwierdź. Zaczekaj na czerwoną diodę i adres na ekranie telewizora. Jeśli brakuje tej opcji, sprawdź instrukcję Mini.':
    front?'Przytrzymaj Power na panelu i włącz tylny wyłącznik. Poczekaj na „Enter setup?” i wejście w Rescue.':
      'Włącz odbiornik tylnym wyłącznikiem. Gdy LED zaświeci na czerwono, przytrzymaj Power na obudowie. Puść, gdy po pulsowaniu znów stale świeci na czerwono.',
    'Otwórz w przeglądarce adres pokazany przez tuner. Sprawdź, czy widzisz Rescue Loader i prawidłowy model.',
    'Wybierz Firmware upload, wskaż obraz i sprawdź ustawienia odtwarzania kopii. Zatwierdź zapis.',
    'Zaczekaj na potwierdzenie powodzenia i wybierz Reboot. Sprawdź wersję systemu po ponownym uruchomieniu.']};
}
const vix=(id,title,source,steps,warning)=>({id,title,source,steps,warning,reference:'OpenViX · instrukcja PDF'});
export function deviceMethod(row,usb){
  const {brand,model}=row;
  const entry=usb.find(item=>item.brand===brand&&item.models.includes(model));
  if(entry)return vix('vix-usb','OpenViX z USB',entry.source,
    [fat,'Rozpakuj wydanie USB. Skopiuj folder '+entry.folder+' z całą zawartością do katalogu głównego pendrive’a. Jeżeli struktura się różni, przerwij.',
     standby+' Włącz zasilanie.',entry.start,entry.finish||wait],
    entry.warning||'Instrukcja dla klasycznego wydania USB opisanego w poradniku OpenViX. Sprawdź rewizję i układ plików. Nowsze wydania mogą wymagać innej metody.');
  if(brand==='vuplus')return vu(model);
  if(brand==='dreambox')return dream(model)||oldDream(model);
  if(brand==='zgemma'){
    const usbMethod=zgemmaUSB(model);
    if(usbMethod)return usbMethod;
    if(['H9S','H9.2S','H9.2H','H9T','i55 Plus'].includes(model))
      return vix('vix-reset','OpenViX z USB i przycisk Reset',model==='i55 Plus'?'https://www.openvix.co.uk/openvix-builds/Guides%20and%20Tutorials/Flashing%20Guides/Zgemma%20USB%20Flashing%20Guides/How%20to%20flash%20a%20Zgemma%20i55%20plus%20by%20USB.pdf':'https://www.openvix.co.uk/openvix-builds/Guides%20and%20Tutorials/Flashing%20Guides/Zgemma%20USB%20Flashing%20Guides/How%20to%20flash%20a%20Zgemma%20H9%20Series%20by%20USB.pdf',h9,'Wyłącznie klasyczna paczka USB dla '+model+'. Jeśli w paczce brakuje któregoś pliku, przerwij. Nie dokładaj plików z innego wydania.');
    if(model==='H9S SE')return vix('vix-mmc','OpenViX · Boot Menu','https://www.openvix.co.uk/openvix-builds/Guides%20and%20Tutorials/Flashing%20Guides/Zgemma%20USB%20Flashing%20Guides/How%20to%20flash%20a%20Zgemma%20H9S%20SE%20by%20USB.pdf',
      ['Skopiuj paczkę zgemmah9sse … _mmc.zip bez rozpakowania do katalogu głównego USB FAT32.',
       'Wyłącz tuner. Podłącz nośnik do tylnego USB. Zaraz po włączeniu przytrzymaj OK na pilocie. Puść, gdy wskaźnik zmieni kolor na czerwony.',menu,slot,boot],noRecovery);
    if(model==='H9 Combo')return {id:'h9combo',title:'Boot Menu · multiboot',warning:noRecovery,reference:'Zgemma · instrukcja PDF',source:'https://zgemma.org/uploads/3/4/8/7/34872893/how_to_use__zgemma_multiboot.pdf',
      steps:['Na USB FAT32 skopiuj obraz H9 Combo _mmc.zip w całości. Otwórz już zainstalowane Boot Menu. Jeśli go nie masz, sprawdź oddzielną instrukcję recovery producenta.',menu,slot,boot]};
  }
  if(brand==='octagon'&&model==='SF8008 Mini')
    return {id:'mini-spa',title:'OpenSPA · USB dla Mini',reference:'OpenSPA · SF8008 Mini',source:'https://openspa.info/threads/instalar-openspa-en-octagon-sf8008-mini-por-usb.52720/',
      warning:'Tylko dla pakietu OpenSPA dla Mini opisanego w instrukcji. Sprawdź sposób przygotowania paczki w swoim wydaniu. '+noRecovery,
      steps:[fat,'Wybierz wariant _mmc.zip dla Mini. W wydaniu z tej instrukcji rozpakuj zawartość wprost na USB. Jeżeli wydawca wymaga zapisu ZIP w całości, stosuj jego instrukcję.',
      'Odłącz zasilanie i podłącz nośnik do prawego portu USB. Przytrzymaj boczny Recovery i włącz zasilanie. Zwolnij przy UPDT.',
      'Wybierz USB Multiboot Image Upgrade. Jeśli masz tylko Flash Recovery Image, przerwij.',slot,boot]};
  if(brand==='octagon'&&['SF8008','SF8008 Single','SF8008 Twin','SF8008 Combo'].includes(model))
    return {id:'sf8008',title:'OpenBH · USB Multiboot',reference:'OpenBH · SF8008',source:'https://board.openbh.net/threads/howto-flash-the-octagon-sf8008.248/',
      warning:noRecovery,steps:['Zostaw paczkę sf8008 … _mmc.zip spakowaną. Skopiuj do katalogu głównego pendrive’a FAT32.',
      'Włóż pendrive do bocznego USB 3.0 wyłączonego tunera. Przytrzymaj Standby na obudowie i włącz odbiornik. Po UPDT zwolnij przycisk.',
      'Wybierz „USB Multiboot Image Upgrade” i właściwy ZIP. Jeśli menu oferuje wyłącznie Recovery, przerwij.',slot,boot]};
  if(brand==='octagon'&&['SF8008 Supreme','SF8008 Supreme Combo','SF8008 Supreme Twin','SF8008 V3 Supreme Combo','SF8008 V3 Supreme Twin'].includes(model))
    return {id:'sf-supreme',title:'Z menu multiboot SF8008',reference:'Dokumentacja i opis menu SF8008',source:'https://www.digital-forum.it/threads/octagon-sf8008-guida-installazione-firmware-e-multiboot.209297/',
      warning:'Procedura z już otwartego menu, wyłącznie gdy wersja Supreme i plik są wymienione przez wydawcę. Nie zakładaj zgodności paczki z inną rewizją SF8008. '+noRecovery,
      steps:['Z działającego systemu wybierz restart do trybu odzyskiwania, jeśli ta funkcja jest dostępna. W razie braku menu sprawdź instrukcję swojej rewizji.',
        'Skopiuj właściwy plik multiboot _mmc.zip w całości do katalogu głównego USB FAT32 i podłącz nośnik.',
        'Sprawdź, czy masz „USB Multiboot Image Upgrade”. Wskaż spakowany obraz. Jeśli nie ma tej opcji lub pliku, przerwij.',slot,boot]};
  if(brand==='pulse'&&model==='4K Mini')return {id:'pulse',title:'OpenBH · Boot Menu',source:'https://board.openbh.net/threads/how-to-flash-pulse-4k.447/',reference:'OpenBH · PULSe 4K Mini',warning:noRecovery,
    steps:['Skopiuj cały pulse4kmini … _mmc.zip na USB. W środku powinny być folder pulse4kmini i plik unforce_pulse4kmini.txt.',
    'Wyłącz tuner tylnym wyłącznikiem i włóż USB. Włącz tuner, trzymając Power na pilocie do pojawienia się menu.',menu,slot,boot]};
  if(brand==='ustym'&&model==='4K S2 OTT X')return {id:'ustymx',title:'Multiboot · dodatkowy slot',reference:'DMTrade · instrukcja PL',source:'https://www.dmtrade.pl/download/multiboot-ustym_4K-S2-OTT-X_PL.pdf',warning:noRecovery+' Pierwsza instalacja recovery usuwa fabryczny Denys_OS.',
    steps:['Skopiuj właściwy ZIP multiboot do katalogu głównego USB. Nie rozpakowuj go.','Przytrzymaj OK na pilocie i podłącz zasilanie. Puść przycisk po pojawieniu się obrazu rozruchowego.',
    'Podłącz USB. Wybierz USB Multiboot Image Upgrade i wskaż plik w Image Select.',slot,'Sprawdź Slot Select. Wybierz Start Upgrade. Po zakończeniu w Multiboot Selector wskaż zapisany system.']};
  if(brand==='gigablue'&&model==='UHD Trio 4K Pro')return {id:'trio-recovery',manualChoice:true,title:'Pełne recovery przez USB',source:'https://www.gigablue-support.org/gigablueforum/forum/index.php?postID=144252&thread%2F15757-how-to-flash-einer-gigablue-uhd-trio-4k-pro%2F=',reference:'Forum GigaBlue · Trio 4K Pro',warning:'Tylko przy świadomej odbudowie pamięci. Recovery może skasować wszystkie sloty. Aby zachować inne systemy, przerwij i wybierz instalację z działającego image.',
    steps:[fat,'Wypakuj dedykowane recovery_emmc.zip dla wersji Pro wprost na pendrive. Sprawdź pliki według dokumentacji paczki.',
      'Wyłącz odbiornik i włóż nośnik do tylnego USB 2.0. Trzymaj przedni Standby i włącz tuner z tyłu. Puść przy UPDT.',
      'Dopiero po potwierdzeniu zakresu kasowania wybierz w menu telewizora wgranie Recovery z USB i zatwierdź OK.',wait]};
  return hdBeta(row);
}

export function guideFor(row,{usb,sources,builds,packages}){
  const backup=packageFor(row);
  const entry=backup&&packages?.find(item=>item.href==='/api/aio-member-download?id='+backup.id&&item.category==='Systemy');
  const copy=entry&&backupMethod(backup);
  const devices=[deviceMethod(row,usb),...extraMethods(row)].filter(Boolean);
  const build=receiverBuild(row,sources,builds);
  const menu=menuMethod(row,build,runningATV);
  const methods=[...devices,copy,menu].filter(Boolean);
  const filters=new Set(['all']);
  if(copy)filters.add('copy');
  if(methods.length)filters.add('steps');
  else filters.add('verify');
  if(copy||devices.some(item=>!item.kind))filters.add('hardware');
  if(menu)filters.add('menu');
  if(build?.listed)filters.add('zip');
  if(devices.some(item=>item.kind==='pli'))filters.add('pli');
  if(devices.some(item=>item.kind==='factory'))filters.add('factory');
  const preset=devices.find(method=>!method.manualChoice&&method.kind!=='pli')||copy||
    (build?.listed&&menu)||devices.find(method=>!method.manualChoice)||menu;
  return {methods,build,entry,backup,filters,preset};
}
