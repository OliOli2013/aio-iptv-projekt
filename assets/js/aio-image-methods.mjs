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
function dream(model){
  const front=['DM820 HD','DM7080 HD'].includes(model);
  if(!front&&!['DM520','DM525','DM900 UHD','DM920 UHD','One Ultra HD','Two Ultra HD'].includes(model))return;
  return {id:'dream',title:'Rescue Loader przez LAN',reference:'Gemini Wiki · Rescue Loader',source:'https://wiki.blue-panel.com/index.php/Rescue_Loader',
    warning:'Dotyczy Dreambox z Rescue Loaderem. Potrzebujesz routera z DHCP oraz komputera w tej samej sieci.',
    steps:['Podłącz tuner przewodem do routera. Pobierz na komputer obraz dla dokładnego modelu w formacie akceptowanym przez Rescue Loader.',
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
  if(brand==='dreambox')return dream(model);
  if(brand==='zgemma'){
    if(['H9S','H9.2S','H9.2H','H9T','i55 Plus'].includes(model))
      return vix('vix-reset','OpenViX z USB i przycisk Reset',model==='i55 Plus'?'https://www.openvix.co.uk/openvix-builds/Guides%20and%20Tutorials/Flashing%20Guides/Zgemma%20USB%20Flashing%20Guides/How%20to%20flash%20a%20Zgemma%20i55%20plus%20by%20USB.pdf':'https://www.openvix.co.uk/openvix-builds/Guides%20and%20Tutorials/Flashing%20Guides/Zgemma%20USB%20Flashing%20Guides/How%20to%20flash%20a%20Zgemma%20H9%20Series%20by%20USB.pdf',h9,'Wyłącznie klasyczna paczka USB dla '+model+'. Jeśli w paczce brakuje któregoś pliku, przerwij. Nie dokładaj plików z innego wydania.');
    if(model==='H9S SE')return vix('vix-mmc','OpenViX · Boot Menu','https://www.openvix.co.uk/openvix-builds/Guides%20and%20Tutorials/Flashing%20Guides/Zgemma%20USB%20Flashing%20Guides/How%20to%20flash%20a%20Zgemma%20H9S%20SE%20by%20USB.pdf',
      ['Skopiuj paczkę zgemmah9sse … _mmc.zip bez rozpakowania do katalogu głównego USB FAT32.',
       'Wyłącz tuner. Podłącz nośnik do tylnego USB. Zaraz po włączeniu przytrzymaj OK na pilocie. Puść, gdy wskaźnik zmieni kolor na czerwony.',menu,slot,boot],noRecovery);
    if(model==='H9 Combo')return {id:'h9combo',title:'Boot Menu · multiboot',warning:noRecovery,reference:'Zgemma · instrukcja PDF',source:'https://zgemma.org/uploads/3/4/8/7/34872893/how_to_use__zgemma_multiboot.pdf',
      steps:['Na USB FAT32 skopiuj obraz H9 Combo _mmc.zip w całości. Otwórz już zainstalowane Boot Menu. Jeśli go nie masz, sprawdź oddzielną instrukcję recovery producenta.',menu,slot,boot]};
  }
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
  if(brand==='gigablue'&&model==='UHD Trio 4K Pro')return {id:'trio-recovery',title:'Pełne recovery przez USB',source:'https://www.gigablue-support.org/gigablueforum/forum/index.php?postID=144252&thread%2F15757-how-to-flash-einer-gigablue-uhd-trio-4k-pro%2F=',reference:'Forum GigaBlue · Trio 4K Pro',warning:'Tylko przy świadomej odbudowie pamięci. Recovery może skasować wszystkie sloty. Aby zachować inne systemy, przerwij i wybierz instalację z działającego image.',
    steps:[fat,'Wypakuj dedykowane recovery_emmc.zip dla wersji Pro wprost na pendrive. Sprawdź pliki według dokumentacji paczki.',
      'Wyłącz odbiornik i włóż nośnik do tylnego USB 2.0. Trzymaj przedni Standby i włącz tuner z tyłu. Puść przy UPDT.',
      'Dopiero po potwierdzeniu zakresu kasowania wybierz w menu telewizora wgranie Recovery z USB i zatwierdź OK.',wait]};
}
