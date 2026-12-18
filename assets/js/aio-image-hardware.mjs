/* Exact hardware and package checklists. Keep destructive operations out of the
   default path. Never derive boot keys or file compatibility from a SoC or family. */
const fat='Przygotuj pusty pendrive FAT32. Formatowanie usunie dane z nośnika.';
const stop='Jeśli nazwy opcji, rewizja albo układ plików się różnią, przerwij przed zapisem.';
const wait='Poczekaj na potwierdzenie zakończenia i restart. Dopiero wtedy odłącz USB i sprawdź wersję systemu.';
const multi='Wymagany działający multiboot. Nie wybieraj Flash Recovery Image ani przywracania ustawień fabrycznych. Grozi to utratą pozostałych systemów.';
const slot='Porównaj numery partycji z aktywnym systemem. Wybierz wolny, nieaktywny slot Linux. Jeśli nie możesz potwierdzić miejsca docelowego, przerwij.';
const finish='Poczekaj na zakończenie zapisu. W Multiboot Selector wybierz nowo zapisany system i uruchom go przyciskiem OK.';
const boot=(id,title,source,reference,warning,steps,extra={})=>({id,title,source,reference,warning,steps,...extra});
const manual={manualChoice:true};

function nbox(model){
  const guard='Tylko dla NBox '+model+' już przystosowanego do Enigmy2. Najpierw potwierdź wersję bootloadera i przeznaczenie paczki NAND dla tej płyty. Zapis zastąpi obecny system w NAND. Nie zmieniaj bootloadera.';
  return [
    boot('b4team','U-Boot b4Team · UPDT','https://krupapiotr.pl/poradniki/emigma2-ustawienia-dekodera-nbox/','NBox · rozdział 36',
      guard+' To procedura z plikiem update bez rozszerzenia. Nie używaj pliku update.img.',
      ['Sprawdź bez podłączania USB, czy masz już U-Boot b4Team z pozycją UPDT oraz znasz układ NAND. Przy braku potwierdzenia przerwij.',
       'Przygotuj pusty pendrive FAT32, najlepiej 2–4 GB. Skopiuj do katalogu głównego kernel.img oraz rootfs.img z jednego wydania dla '+model+'.',
       'Dodaj pasujący plik update z zestawu b4Team. Dla OpenPLi lub Freebox pochodzi z katalogu „nand lamer”, dla Hyperion z „nand”. Nie zmieniaj nazw plików.',
       'Podłącz USB do wyłączonego tunera. Podczas startu wybierz strzałkami góra/dół na panelu UPDT i zatwierdź OK.',
       'Zaczekaj na wyświetlenie OK. Wyłącz zasilanie i wyjmij pendrive. Włącz odbiornik i wybierz właściwy wpis NAND dla Freebox/OpenPLi lub b4/Hyperion.'],manual),
    boot('prog','Tryb PROG · update.img','https://cardsplitter.pl/images/pdf/e2%20porady.pdf#page=1','Enigma2 · procedura PROG',
      guard+' Wyłącznie dla loadera z obsługą PROG i paczki z plikiem update.img. Nie łącz tej metody z UPDT b4Team.',
      ['Potwierdź w dokumentacji zainstalowanego loadera tryb PROG. Gdy nie wiesz, jaki masz loader, zrezygnuj z instalacji.',
       'Na pustym pendrivie FAT32 umieść w katalogu głównym zestaw dla '+model+' zawierający update.img, kernel.img i rootfs.img. Nie zamieniaj update na update.img.',
       'Włóż nośnik do wyłączonego tunera. Przytrzymaj POWER na przednim panelu i podłącz zasilanie. Po BOOT czekaj na PROG, wtedy puść przycisk.',
       'Obserwuj fazy odczytu L-1 i L-2 oraz zapisu S-1 i S-2. FAIL, E-1 lub E-2 oznaczają błąd. Nie próbuj wtedy innego loadera ani nie przerywaj trwającego zapisu.',
       'Dopiero po komunikacie -OK- wyłącz odbiornik, wyjmij pendrive i uruchom ponownie z NAND.'],manual)
  ];
}

function uclan(model){
  if(['4K S2 OTT','4K Combo OTT','4K OTT'].includes(model))
    return boot('denys','Denys OS · aktualizacja online','https://uclan.sk/ako-aktualizovat-fw-os-denys-define-online-cez-internetovu-siet/','uClan · Denys / Define',
      'Dla uClan Ustym '+model+' z działającym Denys OS i skonfigurowanym źródłem producenta. Jest to aktualizacja systemu fabrycznego. Nie wgrywaj Enigmy2 z wersji X, Pro ani Premium.',
      ['Odczytaj pełną nazwę i wersję oprogramowania w informacjach urządzenia. Zachowaj kopię listy kanałów oraz ustawień. Podłącz tuner do internetu.',
       'Otwórz Menu → Ustawienia → Aktualizacja oprogramowania. Jeśli tuner o to poprosi, wpisz własny PIN.',
       'Wybierz Aktualizuj przez internet. Nie zmieniaj adresu serwera. Jeśli nie ma zaufanego źródła lub dokładnego wariantu „'+model+'”, przerwij.',
       'Wybierz oryginalne wydanie z numerem wersji dla tego tunera, pomijając cudze kopie ustawień. Sprawdź model ponownie i zatwierdź OK.',
       'Zaczekaj na pobranie, zapis i automatyczny restart. Sprawdź wersję i listę kanałów.'],{kind:'factory'});
  if(model==='4K OTT Premium')
    return boot('ott-recovery','OpenATV 6.4 · pełne recovery','https://westsat.net.ua/showthread.php?t=5962','Ustym OTT Premium · instrukcja archiwalna',
      'Ta starsza procedura usuwa Denys OS i zmienia układ pamięci. Dotyczy wyłącznie pierwszej instalacji multibootu z opisanej paczki 6.4 dla OTT Premium. Jeśli chcesz zachować obecne systemy, przerwij.',
      [fat,'Przed rozpoczęciem zabezpiecz dane i sprawdź sposób przywrócenia systemu fabrycznego. Wymagany plik openatv-6.4-ustym4kottpremium-…_recovery_emmc.zip ze zgodnego źródła.',
       'Wypakuj całą zawartość do głównego katalogu pendrive’a. Porównaj drzewo plików z dokumentacją. Nie zastępuj brakujących plików innymi.',
       'Włóż USB do odłączonego odbiornika. Trzymając OK na pilocie podłącz zasilanie, a po pojawieniu się logo uClan zwolnij OK.',
       'Po otwarciu menu ponownie potwierdź zamiar usunięcia Denys OS. Tylko wtedy wybierz Flash Recovery Image.',wait],manual);
  const pro={
    '4K Pro':'https://uclan.tv/index.php?controller=product&id_lang=1&id_product=21&rewrite=ustym-4k-pro',
    '4K Pro PVR HDD':'https://uclan.tv/index.php?controller=product&id_lang=1&id_product=54&rewrite=ustym-4k-pro',
    '4K Pro Twin':'https://uclan.tv/index.php?controller=product&id_lang=1&id_product=52&rewrite=ustym-4k-pro',
    '4K Pro Twin S2X PVR HDD':'https://uclan.tv/index.php?controller=product&id_lang=1&id_product=53&rewrite=ustym-4k-pro',
    '4K Pro Ultimate V4':'https://uclan.tv/index.php?controller=product&id_lang=1&id_product=112&rewrite=ustym-4k-pro'
  };
  if(!Object.hasOwn(pro,model))return;
  const twin=model.includes('Twin'),base=['4K Pro','4K Pro Twin'].includes(model);
  const method=base?'Przy wyłączonym odbiorniku podłącz USB '+(twin?'do tylnego portu USB 2.0':'do bocznego portu USB')+'. Trzymając przedni Power włącz tuner tylnym wyłącznikiem. '+
    (twin?'Puść przy UPDATE.':'Puść po otwarciu menu odzyskiwania.'):
    'Otwórz z działającego systemu menu odzyskiwania, jeśli ta funkcja jest dostępna. Sprawdź, czy masz opcję USB Multiboot Image Upgrade. Jeśli jej nie ma, nie próbuj przycisków innej rewizji.';
  return boot('ustym-slot','USB Multiboot · '+(base?'start z panelu':'z otwartego menu'),
    twin?'https://jungle-team.com/como-instalar-imagen-en-uclan-ustym-4k-pro-twin/':'https://digitalne.ellano.sk/recenzie-a-testy-2/item/preview-uclan-ustym-4k-pro?category_id=3',twin?'Jungle-Team · Pro Twin':'Ellano · 4K Pro',
    multi+' Użyj wyłącznie paczki wymienionej przez wydawcę dla '+model+'. '+(base?'': 'Opis dotyczy wspólnego menu serii Pro. Wejście do menu zależy od rewizji.'),
    ['Sprawdź wariant '+model+' na etykiecie. '+(model.includes('HDD')?'Zabezpiecz nagrania z dysku wewnętrznego. Nie formatuj dysku PVR.':'Podłącz odbiornik do telewizora przez HDMI.'),
     'Skopiuj ZIP multiboot '+(twin?'z końcówką _mmc.zip ':'')+'do katalogu głównego USB FAT32. Pozostaw archiwum spakowane.',
     method,'Wybierz USB Multiboot Image Upgrade. W Image Select wskaż plik z pendrive’a.',slot,
     'Sprawdź Slot Select i dopiero wtedy wybierz Start Upgrade.',finish],
     {modelSource:pro[model],...(!base?{kind:'menu'}:{})});
}

function octagon(model){
  if(model==='SX88 4K V2')return boot('sx88-dual','Dual OS · instalacja z sieci','https://world-of-satellite.com/threads/sx88-v2-how-to-add-openvix-for-first-time.67033/','Forum OpenViX · SX88 V2',
    multi+' Tylko dla SX88 V2 4K UHD Dual OS. Sprawdź oznaczenie 4K na obudowie. Nie stosuj do SX88 SE V2 WL HD.',
    ['Podłącz tuner do routera przewodem LAN i telewizora przez HDMI. Zanotuj aktywny slot i położenie systemu Define OS.',
     'Włącz odbiornik i przytrzymaj OK na pilocie. Puść po pojawieniu się UPDT i zaczekaj na menu odzyskiwania.',
     'Wybierz Network Multiboot Image Upgrade. Jeśli nie ma tej opcji lub wydania dla Twojej rewizji, przerwij.',
     'Wskaż wydanie z listy dla tego odbiornika. Sprawdź model, dystrybucję i wersję.',slot,
     'Potwierdź pobranie i instalację. Nie przerywaj zasilania ani połączenia z siecią.',finish]);
  if(model==='SX988 4K UHD')return boot('sx988-dual','Dual OS · pełne recovery','https://www.hdfreaks.cc/index.php/Thread/33205-OCTAGON-SX988-4K-DUAL-OS-Software-Tools-Anleitungen-Manual/','Octagon SX988 · wydanie 08.01.2022',
    'Archiwalna procedura wyłącznie dla SX988 4K UHD i oryginalnego zestawu Dual OS Recovery z 8 stycznia 2022 r. Odbudowuje układ z OpenATV w slocie 1 i Define OS w slocie 2. Grozi skasowaniem wszystkich slotów. Nie stosuj do V2.',
    [fat,'Przed rozpoczęciem zabezpiecz dane. Rozpakuj zestaw dla tej rewizji. W katalogu głównym muszą być apploader.bin, bootargs.bin i usb_update.bin z tego samego archiwum.',
     'Wyłącz odbiornik wyłącznikiem, podłącz USB i skieruj pilot w stronę tunera. Włącz tuner, trzymając przycisk na pilocie. Po około 5 sekundach zwolnij go.',
     'Zaczekaj na menu na ekranie. Jeżeli potwierdziłeś wersję i świadomie odbudowujesz całą pamięć, wybierz Flash Recovery Image.',
     'Zaczekaj na zakończenie i powrót menu. Sprawdź listę w Multiboot Selector, wybierz system i zatwierdź OK.'],manual);
  const legacy={
    'SF98 E2 HD':['sf98','https://www.enigma2.net/tuto-how-to-flash-update-octagon-sf98/',
      'Włóż nośnik i włącz tuner. Żółta dioda wskazuje zapis. Dopiero gdy po zapisie przednia dioda zgaśnie, wyjmij USB i uruchom odbiornik ponownie.'],
    'SF208 E2 HD':['sf208','https://www.manualslib.com/manual/1683181/Octagon-Sf208-Hd-E2.html',
      'Podłącz nośnik z lewej strony i włącz odbiornik. Po pytaniu o aktualizację naciśnij CH+ na górze obudowy. Zaczekaj na sygnał zakończenia przed wyjęciem USB.'],
    'SF3038':['sf3038','https://www.enigma2.net/tuto-how-to-flash-update-octagon-sf3038/',
      'Włóż nośnik i włącz tuner. Po około 5 sekundach naciśnij Standby przy przednim panelu. Odczekaj do automatycznego restartu, następnie odłącz nośnik.']
  };
  if(Object.hasOwn(legacy,model)){
    const [folder,source,step]=legacy[model];
    return boot('oct-usb','Instalacja przez USB',source,'Octagon · '+model,'Zapis zastępuje dotychczasowy system. '+stop,
      [fat,'Rozpakuj paczkę USB dla '+model+'. Przenieś folder '+folder+' z zawartością do katalogu głównego USB. Nie zmieniaj nazw plików.',
       'Wyłącz zasilanie odbiornika i odłącz inne nośniki.',step]);
  }
  if(model==='SF108 E2 HD')return boot('sf108','Oryginalny zestaw USB · dOne','https://www.hdfreaks.cc/index.php/Thread/23302-Flashanleitung-Octagon-SF108/','HDFreaks · SF108',
    'Dotyczy wyłącznie zestawu do automatycznego startu SF108. Po włączeniu zapis może ruszyć bez pytania. Nie wymuszaj instalacji przez zmianę nazw w innej paczce.',
    [fat,'Wypakuj folder sf108 do katalogu głównego USB. Użyj wyłącznie obrazu z potwierdzonym przez wydawcę trybem force. Jeśli paczka wymaga modyfikacji, przerwij i sprawdź jej własną instrukcję.',
     'Odłącz zasilanie i podłącz pendrive do tylnego USB. Po włączeniu zacznie się automatyczny zapis.',
     'Zaczekaj na komunikat dOne. Wyjmij nośnik, wyłącz odbiornik i włącz ponownie.'],manual);
  if(['SFX6008 HD','SFX6018 HD'].includes(model))
    return boot('sfx','OpenBH · USB Multiboot','https://board.openbh.net/threads/howto-flash-octagon-sfx6008-6018.2913/','OpenBH · SFX6008 / SFX6018',multi,
      ['Skopiuj pełny ZIP OpenBH z końcówką _multi.zip do katalogu głównego USB FAT32 o pojemności co najmniej 2 GB. Musi obejmować model '+model+'.',
       'Podłącz nośnik do tylnego USB wyłączonego tunera. Podczas włączania przytrzymaj Standby na pilocie. Zwolnij przy UPDT.',
       'Na ekranie TV wybierz USB Multiboot Image Upgrade i wskaż spakowane archiwum.',slot,finish]);
  if(model==='SF1008P')return boot('hs9510-usb','HS9510 · start z USB','https://github.com/Audioniek/flash/blob/86c02625c9c8c36ecff8688650a7c1b80aaf9e93/scripts/USB/make_tar_gz.sh#L229-L255','Audioniek · rozruch USB',
    'Dotyczy Octagon SF1008P HD Intelligence (HS9510) z już działającym TDT Maxiboot lub zgodnym loaderem. SF1008P SE+ ma inną płytę HS7420. Bez potwierdzenia płyty i obsługi USB przerwij. Nie zmieniaj bootloadera.',
    ['Potwierdź HS9510 w informacjach urządzenia i dokumentacji image. Dla tej metody potrzebujesz przeznaczonego dla HS9510 archiwum USB .tar.gz z plikiem boot/uImage. Zweryfikuj sumę kontrolną.',
     'Przygotuj pusty pendrive z dwiema partycjami. Pierwsza musi być FAT32, druga ext2. Sprawdź pojemność i nazwę nośnika, bo tworzenie partycji usuwa dane. Nie używaj dysku z nagraniami.',
     'W systemie Linux rozpakuj zawartość .tar.gz do głównego katalogu drugiej partycji ext2. Zachowaj uprawnienia, właścicieli i dowiązania. Nie twórz dodatkowego folderu nad katalogami systemu.',
     'Z katalogu boot tego samego wydania skopiuj plik uImage do katalogu głównego pierwszej partycji FAT32. Bezpiecznie odmontuj obie partycje.',
     'Przy wyłączonym odbiorniku podłącz USB i włącz zasilanie. W TDT Maxiboot strzałkami góra/dół wybierz wpis odpowiadający użytemu portowi i partycji. Nie zmieniaj domyślnego rozruchu.',
     'Po starcie sprawdź wersję Enigmy2. System pracuje z pendrive’a, więc zostaw go podłączonego aż do całkowitego wyłączenia tunera.'],
    {...manual,modelSource:'https://github.com/Audioniek/flash/blob/86c02625c9c8c36ecff8688650a7c1b80aaf9e93/flash.sh#L597-L605'});
}

// OpenPLi uses target names different from those used by OpenATV.
// The USB-labelled ZIPs here are opened inside a running Flash Image, not at power-on.
function openpli(brand,model){
  const octagon=brand==='octagon';
  const targets={
    'SF8008':['SF8008','sf8008','multiboot'],
    'SF8008 Combo':['SF8008','sf8008','multiboot'],
    'SF8008 Single':['SF8008','sf8008','multiboot'],
    'SF8008 Twin':['SF8008','sf8008','multiboot'],
    'SF8008 Supreme':['SF8008','sf8008','multiboot'],
    'SF8008 Supreme Combo':['SF8008','sf8008','multiboot'],
    'SF8008 Supreme Twin':['SF8008','sf8008','multiboot'],
    'SF8008 V3 Supreme Combo':['SF8008','sf8008','multiboot'],
    'SF8008 V3 Supreme Twin':['SF8008','sf8008','multiboot'],
    'H3 AC':['H3.AC','h3','usb'],'H5 AC':['H5.AC','h5','usb'],
    H4:['H4','h4','usb'],H6:['H6','h6','usb'],
    'H7 AC':['H7.AC','h7','multiboot'],
    'H9.2S SE':['H9.2S%2BSE','h9se','emmc'],
    'H9 Combo SE':['H9%2BCombo%2BSE','h9combose','emmc'],
    'H10 Combo':['H10','h10','emmc']
  };
  if(!Object.hasOwn(targets,model)||octagon!==(targets[model][1]==='sf8008'))return;
  const [page,code,type]=targets[model],multiple=type!=='usb',h10=model==='H10 Combo';
  return boot('openpli-local','OpenPLi · Flash image','https://openpli.org/download/'+brand+'/'+page+'/','Wydania OpenPLi · '+page.replaceAll('%2B',' '),
    'Potrzebujesz działającego OpenPLi z funkcją Flash image. '+(multiple?multi:'Przy pojedynczej partycji zapis zastąpi obecny system.')+
    (model==='H9.2S SE'?' Oznaczenie h9se dotyczy paczki z karty H9.2S SE w OpenPLi. Nie przenoś go na kopie innych dystrybucji.':'')+
    (h10?' Karta wydawcy obejmuje rodzinę H10. Kontynuuj tylko po potwierdzeniu zgodności z wariantem Combo.':'')+
    (octagon?' To wydanie dla rodziny SF8008. Mini korzysta z osobnych paczek. Dla Supreme wymagane jest OpenPLi 9.0 lub nowsze. Potwierdź swoją rewizję i pozostaw slot Define OS bez zmian.':''),
    ['Sprawdź na etykiecie '+(octagon?'Octagon ':'Zgemma ')+model+'. Otwórz przypisaną kartę OpenPLi, wybierz stabilne wydanie z oznaczeniem -'+code+'- i końcówką _'+type+'.zip. Pomiń pliki recovery.',
     'Skopiuj cały ZIP do folderu images na nośniku USB lub dysku widocznym w tunerze. Nie rozpakowuj paczki ani nie zmieniaj jej nazwy.',
     'Z działającego systemu wejdź w Menu → Ustawienia → Flash image → Downloaded Images. Sprawdź nazwę pobranego pliku i wybierz Flash Image. Jeśli instalator nie wyświetla pliku, przerwij.',
     multiple?slot:'Sprawdź cel zapisu i możliwość powrotu do działającego systemu. Potwierdź nadpisanie dopiero po wykonaniu kopii poza tunerem.',
     'Sprawdź opcję kopii ustawień przed zatwierdzeniem. Poczekaj na zakończenie instalacji.'+(multiple?' Jeśli trzeba, w menu wyłączania otwórz Multiboot image selector i wybierz nowy slot.':' Po ponownym starcie sprawdź wersję OpenPLi.')],
    {kind:'pli',modelSource:'https://github.com/OpenPLi/enigma2/blob/144715639b83c258b35b0f1ec0c52c819f9d95bd/lib/python/Screens/FlashImage.py'});
}
function zgemma(model){
  if(model==='H9 Combo SE')return boot('combo-se-alpha','HD Satelit 0.8.0 · alfa','https://stb.hdsatelit.com/en/receptoare/zgemma-h9-combo-se/','HD Satelit · H9 Combo SE',
    'Tylko dla testerów. Wydawca nie potwierdził pierwszego startu na Combo SE. Wspólna nazwa z Twin SE dotyczy wyłącznie tej konkretnej paczki HD Satelit. Nie wynika z niej zgodność innych image ani kopii Multi-Click.',
    ['Sprawdź na stronie wydawcy oznaczenie hdsatelit-0.8.0-zgemmah9twinse-20261206_multi.zip oraz SHA-256. Jeżeli nazwa lub suma się różnią, przerwij.',
     'Suma dla tego wydania to 59f95d9fd5760ee6269517610d0d1b6b6c531072f46dde3fca607a62f9f2e0ef. Wykonaj pełną kopię działającego systemu i upewnij się, że potrafisz go przywrócić.',
     'Pozostaw ZIP w całości. Skopiuj go do folderu images na USB. W działającym systemie przejdź do Flash image → Downloaded images. Jeśli instalator nie pokazuje pliku, przerwij. Nie wymuszaj wykrycia.',
     'Wskaż tylko wolny, nieaktywny slot linux2, linux3 albo linux4. Nie wybieraj slotu 1, pełnego recovery ani automatycznego zapisu.',
     'Po potwierdzeniu zaczekaj na zakończenie zapisu. Uruchom nowy slot. Sprawdź wykryte głowice. Przy problemach uruchom poprzedni, zachowany system.'],
    {...manual,modelSource:'https://stb.hdsatelit.com/en/receptoare/zgemma-h9-twin-se/descarca/'});
  if(model==='H7 AC')return boot('h7-disk','H7 · pełny obraz USB','https://zgemma.org/uploads/3/4/8/7/34872893/zgemma_h7.pdf#page=28','Zgemma · instrukcja H7',
    'Tylko dla potwierdzonego przez wydawcę wydania H7 AC z plikiem disk.img. Pełny obraz może usunąć inne sloty. Do wymiany pojedynczego systemu użyj menu w działającym image.',
    [fat,'Rozpakuj zgodny zestaw i skopiuj katalog zgemma do głównego katalogu pendrive’a. W zgemma/h7/ sprawdź obecność disk.img, noforce i imageversion.',
     'Całkowicie wyłącz tuner. Podłącz pamięć do tylnego USB. Włącz odbiornik i zaczekaj na USB na wyświetlaczu.',
     'Dopiero po potwierdzeniu zakresu kasowania naciśnij Power na panelu. Jeśli napis USB się nie pojawia, nie wymuszaj zapisu.',wait],manual);
  if(model==='i55')return boot('i55-usb','i55 · rozruch USB','https://www.techkings.org/threads/zgemma-i55-this-is-how-to-flash-new-image.137016/','Techkings · Zgemma i55',
    'Pierwsza wersja i55 bez wyświetlacza. Tylko dla paczki USB z automatycznym startem. Nie stosuj procedury i55 Plus.',
    [fat,'Rozpakuj właściwe wydanie dla i55 i skopiuj folder zgemma do katalogu głównego pendrive’a. Sprawdź podfolder i55. Nie zmieniaj nazw plików.',
     'Wyłącz tuner z tyłu, podłącz nośnik do tylnego USB i włącz zasilanie.',
     'Kontrolka z przodu może zmieniać kolor z czerwonego na zielony. Nie odłączaj nośnika na podstawie samego koloru. Zaczekaj na zakończenie instalacji i uruchomienie kreatora na telewizorze.']);
  const classic={
    'Star S':['sh1','https://www.why-tech.it/zgemma-star-s-come-scaricare-e-installare-software-firmware.html'],'H5.2TC':['h5','https://www.techkings.org/threads/flashing-a-zgemma-h5-2tc.129806/'],
    'H2S Plus':['h3','https://www.manualslib.com/manual/2400585/Zgemma-H-2sPlus.html?page=28'],'H3.2TC':['h3','https://ww.zgemma.org/uploads/3/4/8/7/34872893/zgemma_h3.2tc.pdf#page=28'],'HS':['h3','https://paperzz.com/doc/7006391/zgemma-h.s-manual'],
    'Star LC':['lc','https://www.techkings.org/threads/flashing-zgemma-star-lc.119211/'],'Star 2S':['sh1','https://www.techkings.org/threads/how-to-reflash-zgemma-star-h1-2s-guide.66719/'],'Star H1':['sh1','https://www.techkings.org/threads/how-to-reflash-zgemma-star-h1-2s-guide.66719/'],'Star H2':['sh1','https://why-tech.it/scaricare-e-installare-il-firmware-su-zgemma-star-h2.html']
  };
  if(Object.hasOwn(classic,model)){
    const [dir,source]=classic[model];
    return boot('z-usb','Tylne USB · Power',source,'Zgemma · '+model,
      'Klasyczna paczka USB dla '+model+'. Sam folder nie rozróżnia wszystkich wariantów. Nie zmieniaj flag force i noforce.',
      [fat,'Rozpakuj wydanie USB. Skopiuj cały katalog zgemma na nośnik. Sprawdź, czy ścieżka zaczyna się od zgemma/'+dir+'/.',
       'Wyłącz odbiornik, podłącz pendrive do tylnego USB i włącz zasilanie.',
       'Gdy pojawi się USB, krótko naciśnij Power / Standby na panelu. Poczekaj na FLSH lub FLASH. Jeśli zapis już ruszył, niczego nie naciskaj.',wait]);
  }
  if(model==='H17 Twin')return boot('h17','Tylne USB · Reset','https://manuals.plus/ae/1005010436610818','Zgemma H17 Twin · instrukcja',
    'Wyłącznie dla rozpakowywanego wydania USB H17 Twin. Nie używaj kopii H17 Combo ani ZIP-a do zapisu jednego slotu.',
    [fat,'Rozpakuj właściwą paczkę do katalogu głównego USB. Zachowaj całą zawartość i układ katalogów wydawcy.',
     'Wyłącz odbiornik, włóż nośnik do tylnego USB i przytrzymaj Reset. Włącz tuner, cały czas trzymając Reset.',
     'Zwolnij Reset po 8–10 sekundach. Logo powinno migać. Odczekaj do automatycznego restartu, a następnie wyjmij USB.']);
}

function gigablue(model){
  if(model==='UHD Quad 4K Pro')return boot('gbquad-local','Multiboot · lokalny ZIP','https://www.hdfreaks.cc/index.php/Thread/35566-Keine-Multiboot-Auswahl-mehr/','GigaBlue Quad 4K Pro · instalacja lokalna',
    multi+' Użyj wydania dla gbquad4kpro. UHD Quad 4K bez dopisku Pro wymaga innej paczki.',
    ['Sprawdź w menu multiboot, który wpis STARTUP jest uruchomiony. Zanotuj go i potwierdź, że masz wolne miejsce w innym slocie.',
     'Umieść pełny, nierozpakowany ZIP dla wersji Pro w katalogu images na nośniku USB obsługiwanym przez bieżący system.',
     'W działającym systemie przejdź przez Ustawienia → Oprogramowanie → Wgraj image → Pobrane obrazy. Wybierz nośnik i sprawdź nazwę ZIP-a.',
     slot,'Jeśli odbiornik proponuje tylko zapis w aktywnym slocie lub nie pokazuje docelowego STARTUP, przerwij. W przeciwnym razie potwierdź i poczekaj na zakończenie.',
     'W menu multiboot wskaż zapisany wpis STARTUP i uruchom tuner ponownie.']);
  if(['IP Box','UHD X3 4K'].includes(model)){
    const folder=model==='IP Box'?'ipbox':'x34k';
    return boot('gb-usb','GigaBlue · klasyczne USB','https://wiki.gigablue.de/index.php?title=Openmips_Installation','GigaBlue Wiki · IPBOX i X3 4K',
      'Dotyczy paczki USB dla '+model+' zgodnej z instrukcją GigaBlue. Zapis może zastąpić istniejący system. Nie używaj pliku do pojedynczego slotu ani paczki dla UHD IP 4K.',
      [fat,'Rozpakuj image i skopiuj cały folder gigablue do katalogu głównego USB. Dla tej wersji sprawdź ścieżkę gigablue/'+folder+'/.',
       'Wyłącz tuner do głębokiego czuwania, a potem odłącz zasilanie i dodatkowe urządzenia USB. Podłącz przygotowany nośnik i włącz odbiornik.',
       'Po wykryciu paczki dioda zaświeci na fioletowo. Wtedy naciśnij Power na obudowie. Podczas zapisu dioda miga na fioletowo.',
       'Poczekaj, aż miganie ustanie i tuner sam się zrestartuje. Wyjmij nośnik po zakończeniu operacji.']);
  }
  const trio=model==='UHD Trio 4K';
  if(!trio&&model!=='UHD IP 4K')return;
  return boot('gb-restore','Pełne recovery przez USB',trio?'https://www.hdfreaks.cc/index.php/Thread/30520-Flashanleitung-GB-UHD-TRIO-4K-mit-USB-Stick/':'https://www.gigablue-support.org/gigablueforum/forum/index.php?postID=124300&thread%2F14057-ip-4k-flashen-und-bootzeiten%2F=','Instrukcja · '+model,
    'Pełne recovery dla '+model+' może usunąć wszystkie systemy i dane. Jeśli chcesz wymienić tylko jeden slot, użyj metody z działającego systemu. '+(trio?'Wersja Pro ma inną procedurę.':'Nie stosuj do IP Box HD.'),
    [fat,'Pobierz pełny obraz recovery dla '+model+'. Rozpakuj całość do katalogu głównego pendrive’a. Nie używaj obrazu do pojedynczego slotu.',
     'Wyłącz tuner tylnym wyłącznikiem. Podłącz pendrive '+(trio?'do przedniego USB.':'do portu USB.'),
     'Trzymając przycisk Standby na panelu włącz zasilanie z tyłu. Zwolnij przycisk, gdy '+(trio?'wyświetlacz pokaże UPDT.':'pasek na panelu zaświeci na czerwono.'),
     'Poczekaj na menu na ekranie telewizora. Po ponownym sprawdzeniu modelu i zakresu kasowania wybierz Recovery from USB i potwierdź OK.',wait],manual);
}

function spark(row){
  const gi=row.brand==='galaxyinnovations';
  if(gi?row.model!=='S 8120':!['Alien 2','SHD-8900 Alien'].includes(row.model))return;
  return boot('spark-e2','Enigma2 · tryb FORC',gi?'https://gomel-sat.bz/topic/4901-proshivka-gi-s8120-cherez-usb/':'https://manualzz.com/doc/10300289/amiko-alien-shd-8900-alien--2--2--set-top-box-how-to-guide',
    gi?'Instrukcja GI S8120':'Amiko · instalacja E2',
    'Dotyczy tylko odbiornika '+row.name+' z trybem FORC i wydania Enigma2 dla tej wersji. To zapis partycji E2. Nie używaj plików Spark ani paczek innego odbiornika.',
    [fat,'Rozpakuj pliki uImage oraz e2jffs2.img z jednego wydania do folderu enigma2 w katalogu głównym USB. Zachowaj wielkość liter.',
     'Jeżeli trzeba przełączyć ze Spark na E2, wyłącz tuner. Trzymając OK na panelu włącz zasilanie. Przy FORC puść OK, naciśnij strzałkę w dół (CH−), potwierdź tryb '+(gi?'EN16':'Enigma2')+' przyciskiem OK i poczekaj na zakończenie przełączenia.',
     'Wyłącz tuner, włóż nośnik do '+(gi?'USB':'tylnego USB')+' i ponownie uruchom go z wciśniętym OK na panelu. Puść po pojawieniu się FORC.',
     'Na panelu naciśnij strzałkę w prawo (VOL+). '+(gi?'Poczekaj na U LD, następnie SUCC i restart.':'Poczekaj na zakończenie aktualizacji i automatyczny restart do Enigmy2.')+' Dopiero wtedy odłącz USB.']);
}
function amiko(model){
  if(model==='Alien Mini')return boot('alien-mini','Spark · instalacja Enigmy2','https://digitaltvinfo.gr/arthrografia/proti-dokimi/amiko-alien-mini-2/','Digital TV Info · Alien Mini',
    'Wyłącznie dla Alien Mini z działającym systemem Spark i zainstalowaną wtyczką plugin_e2upgrade.s. Zapis zastępuje partycję E2. Nie wgrywaj plików SHD-8900 ani Alien 2.',
    [fat,'Rozpakuj obraz Enigmy2 przeznaczony dla Alien Mini. Dla tej wtyczki skopiuj uImage i e2jffs2.img wprost do katalogu głównego USB.',
     'Podłącz USB. W systemie Spark otwórz Plugin → plugin_e2upgrade.s i naciśnij OK. Sprawdź oba pliki i rozpocznij instalację E2 według komunikatów wtyczki.',
     'Zaczekaj na potwierdzenie zakończenia. Dopiero wtedy wyłącz tuner tylnym wyłącznikiem i odłącz USB.',
     'Trzymaj OK na przednim panelu i włącz tuner z tyłu. Zwolnij OK po pojawieniu się FORC.',
     'Naciśnij CH−. Przy komunikacie Enig lub EN16 potwierdź OK. Aby powrócić do Spark, przy kolejnym starcie wybierz po FORC przycisk CH+ i zatwierdź Spark.'],{kind:'menu',modelSource:'https://digitalne.ellano.sk/recenzie-a-testy-3/digitalne-prijimace/dvb-s2-hdtv-prijimae/item/prewiev-amiko-alien-mini'});
  if(model==='Viper 4K V10')return boot('viper-v10','HD Satelit · instalacja w slocie 1',
    'https://stb.hdsatelit.com/en/receptoare/amiko-viper-4k-v10/','HD Satelit · V10',
    'Tylko dla testowego wydania HD Satelit 0.8.0 dla V10. Wymaga działającego instalatora w tunerze. Zapis może nadpisać slot 1. Jeśli jest tam potrzebny system albo wybrany slot jest nieznany, przerwij.',
    [fat,'Pobierz paczkę z karty V10 i porównaj SHA-256. Skopiuj cały plik hdsatelit-0.8.0-viper4k-…_mmc.zip do katalogu głównego pendrive’a.',
     'Zgodnie z instrukcją tego wydania obok ZIP-a rozpakuj jego zawartość. Sprawdź amiko/viper4k/ oraz pliki kernel.bin i rootfs.tar.bz2.',
     'Podłącz USB do działającego tunera. W menu instalacji z USB wskaż ZIP albo katalog amiko/viper4k zgodnie z żądaniem instalatora.',
     'Jeśli instalator pyta o miejsce, sprawdź, czy możesz zastąpić zawartość pierwszego slotu. Tylko wtedy wybierz 1 i potwierdź.',wait],{...manual,kind:'menu'});
}

function external(row){
  if(row.brand==='wetek'&&row.model==='Play 2')return boot('wetek-sd','WeTek Play 2 · start z karty SD',
    'https://www.linuxsat-support.com/thread/121478-openatv-6-0-for-wetek-play-2-4k-ultra-hd/?postID=383101','OpenATV · wydanie SD dla Play 2',
    'Tylko dla paczki sdcard z obrazem dysku dla Play 2 i aktywnym rozruchem z karty. Nie używaj obrazu dla WeTek Play, Hub lub innego urządzenia.',
    ['Pobierz obraz SD przeznaczony dla wetekplay2. Przykład archiwalnego formatu to wetekplay2-…_sdcard.zip. Rozpakuj plik obrazu karty. Jeśli go nie ma, przerwij.',
     'W programie do zapisu obrazów dysku wybierz pustą kartę microSD według jej pojemności. Zapis obrazu usunie wszystkie dane z karty. Nie kopiuj samego ZIP-a.',
     'Po weryfikacji zapisu wyjmij kartę z komputera. Włóż ją do wyłączonego odbiornika i uruchom z SD według komunikatu programu rozruchowego.',
     'Gdy wystartuje kreator Enigmy2, sprawdź ustawienia. Jeżeli nadal uruchamia się WeOS, sprawdź obsługę rozruchu SD. Nie używaj resetu fabrycznego.'],{...manual,modelSource:'https://forum.libreelec.tv/thread/30275-wetek-play-2-is-it-possible-to-have-an-automatic-boot-to-sd-card/?postID=204376'});
  if(row.brand!=='gtmedia'||!['GT Combo','GTX Combo'].includes(row.model))return;
  const c20=row.model==='GT Combo',drive=c20?'karty SD':'pendrive’a USB';
  return boot('gt-external','OpenATV 8.0.1 · start z '+(c20?'SD':'USB'),c20?'https://www.linuxsat-support.com/thread/164302-openatv-8-0-1-for-the-gtmedia-gt-combo-c20/':'https://www.linuxsat-support.com/thread/164284-openatv-8-0-1-for-the-gtmedia-gtx-combo/?postID=973991','OpenATV · '+(c20?'C20':'C21'),
    'Sprawdź na etykiecie oznaczenie '+(c20?'GT Combo C20':'GTX Combo C21')+'. To uruchomienie z '+drive+'. Instalacja w wewnętrznej pamięci eMMC kasuje Androida. Nie potwierdzaj takiej operacji.',
    ['Wybierz w instrukcji tego modelu sekcję pierwszego uruchomienia. Z paczki -recovery.zip przygotuj oddzielny nośnik ratunkowy ORM. Wykonaj pełną kopię Androida i zachowaj ją poza tunerem.',
     c20?'W Open Recovery Manager włącz SD boot order → Enable SD first → Save boot order. Po potwierdzeniu wyłącz urządzenie.':'Najpierw wykonaj procedurę włączenia rozruchu z USB z instrukcji C21. Jeśli nie możesz potwierdzić trybu uruchamiania, przerwij.',
     'Rozpakuj obraz IMG z paczki '+(c20?'gtcombo-…-sdcard.img.zip':'gtxcombo-…-usb-emmc.zip')+'. Nie wybieraj _multiboot.zip do przygotowania nowego nośnika.',
     'W Rufusie sprawdź nazwę i pojemność '+drive+'. Zapisz IMG na drugim pustym nośniku'+(c20?'':' o pojemności co najmniej 4 GB')+'. Ta operacja kasuje jego zawartość.',
     'Podłącz gotowy nośnik przy wyłączonym zasilaniu. Uruchom odbiornik i przejdź kreator Enigmy2. Aby wrócić do Androida, zamknij system, wyłącz tuner, wyjmij nośnik i uruchom ponownie.']);
}

// Each array belongs to one exact catalogue entry. Bootloader selection is explicit.
export function extraMethods(row){
  const {brand,model}=row;
  if(brand==='nbox'&&['BSKA','BSLA','BXZB','BZZB'].includes(model))return nbox(model);
  let method;
  if(brand==='octagon')return [octagon(model),openpli(brand,model)].filter(Boolean);
  if(brand==='zgemma')return [zgemma(model),openpli(brand,model)].filter(Boolean);
  if(brand==='gigablue')method=gigablue(model);
  if(brand==='ustym')method=uclan(model);
  if(brand==='amiko')method=amiko(model)||spark(row);
  if(brand==='galaxyinnovations')method=spark(row);
  if(brand==='gtmedia'||brand==='wetek')method=external(row);
  return method?[method]:[];
}
