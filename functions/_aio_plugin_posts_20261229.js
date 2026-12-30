import {editions} from './_aio_auto_editions.js';

// Six official plugin releases, approved together and published as individual posts.
export const releases = [
  {
    "id": "5ed039eb-7394-5f9b-b211-02fce36f2726",
    "title": "PiconUpdater 2.1.0 — wybierz, które picony wymienić",
    "content": "Brakuje Ci logo kilku stacji, a może chcesz wymienić tylko jeden picon? Teraz możesz obejrzeć picony z bazy AIO i zaznaczyć te, które chcesz zapisać. Pozostałe grafiki w bukiecie zostaną na swoim miejscu.\n\nW MENU wybierz „Baza AIO • uzupełnij lub wymień wybrane picony”. Wskaż bukiet i poczekaj na podgląd. Niebieskim przyciskiem pokażesz same braki, a żółtym zmienisz wariant logo, jeśli jest dostępny. Zaznacz wybór przyciskiem OK i zatwierdź zielonym.\n\nPicony zachowują kolory i proporcje w formacie 220 × 132. Przed wymianą wtyczka zachowuje kopię poprzednich grafik. Nowy tryb wymaga biblioteki Pillow.",
    "category": "wtyczki",
    "cover": "/assets/img/releases/picon-updater-2.1.0.webp",
    "size": 24644
  },
  {
    "id": "70db8be1-9305-5f47-a14f-bf0321ae60ae",
    "title": "Simple IPTV EPG 4.1.0-r1 — sprawdź, dlaczego brakuje programu lub logo",
    "content": "Jeśli przy stacji nadal brakuje programu albo piconu, możesz teraz sprawdzić przyczynę dla tego konkretnego kanału. Wtyczka rozróżnia warianty emisji i korzysta z przypisań zapisanych przy bukiecie AIO.\n\nPo imporcie otwórz MENU, wybierz „Raport braków EPG i piconów”, zaznacz stację i naciśnij OK. Uzupełnianie piconów uruchomisz osobno w MENU. Wtyczka zachowa Twoje dotychczasowe grafiki.\n\nDomyślnie działa tryb AUTO. Jeśli masz własny program telewizyjny, wybierz AIO XMLTV i wpisz adres pliku XML lub XML.GZ z audycjami. Sama lista kanałów nie zawiera ramówki.",
    "category": "wtyczki",
    "cover": "/assets/img/releases/simple-iptv-epg-4.1.0-r1.webp",
    "size": 12444
  },
  {
    "id": "427c561d-d622-566e-8c5c-b82ede3ac193",
    "title": "IPTV Dream 9.1.0 — ułóż własny bukiet z kanałów świata",
    "content": "W menu głównym pojawiła się „Telewizja światowa”. Możesz szukać stacji według kraju, języka lub kategorii. Polskę i język polski znajdziesz na początku odpowiednich list.\n\nPrzyciskiem OK włączysz kanał, zielonym wyszukasz stację, a niebieskim dodasz ją do ulubionych. Żółtym zaznacz wybrane kanały. Naciśnij MENU i potwierdź zapis osobnego bukietu.\n\nLista dostawcy i jej ustawienia EPG pozostają bez zmian. Nowy bukiet zawiera przypisania dla Simple IPTV EPG. Dostępność transmisji zależy od nadawcy, regionu i odtwarzacza.",
    "category": "wtyczki",
    "cover": "/assets/img/releases/iptv-dream-9.1.0.webp",
    "size": 38956
  },
  {
    "id": "6583470b-e561-5f42-bf3f-ab464419d25f",
    "title": "AIO Panel 18.3.0 — dodaj bukiet IPTV obok listy satelitarnej",
    "content": "Teraz możesz dołożyć jeden bukiet IPTV i zachować układ swoich kanałów satelitarnych. W zakładce „Listy kanałów” wybierz „AIO IPTV — dodatkowe bukiety”, a następnie kraj lub temat.\n\nPrzed zapisem Panel sprawdzi pobrany plik i pokaże, ile pozycji doda, a ile pominie. Dopiero po Twoim potwierdzeniu bukiet pojawi się na liście TV.\n\nPrzy kolejnym odświeżeniu Panel rozpozna ten sam bukiet. Jeżeli w międzyczasie ręcznie zmienisz jego zawartość, zatrzyma aktualizację, żeby zachować Twoje poprawki.",
    "category": "aio-panel",
    "cover": "/assets/img/releases/aio-panel-18.3.0.webp",
    "size": 170228
  },
  {
    "id": "bbf9344d-deef-523d-8e23-09f44b0169ee",
    "title": "MyUpdater 5.4 — odśwież wybrany bukiet IPTV",
    "content": "W menu znajdziesz nową pozycję „7. AIO IPTV — dodatkowe bukiety”. Możesz dodać albo odświeżyć jeden zestaw kanałów bez ponownego wgrywania całej listy.\n\nWybierz kraj lub temat. Sprawdź liczbę przyjętych i pominiętych pozycji, a następnie potwierdź zapis. MyUpdater pomija powtórzone adresy i chroni ręczne zmiany w bukiecie.\n\nJeśli ten sam bukiet został już dodany w AIO Panelu, MyUpdater go rozpozna. Dzięki temu na liście TV nie powstanie druga kopia.",
    "category": "wtyczki",
    "cover": "/assets/img/releases/myupdater-5.4.webp",
    "size": 14812
  },
  {
    "id": "01ad37c5-c7ee-578f-8d64-1abe11f83a85",
    "title": "PP Channel Sync 2.2.0 — sprawdź możliwe zmiany nazw stacji",
    "content": "Nowy „Raport nazw i zmian AIO” porównuje nazwy kanałów satelitarnych w Twoich bukietach. Pokazuje inne znane nazwy, niejednoznaczne dopasowania i możliwych następców stacji.\n\nWybierz pozycje orbitalne i otwórz raport przyciskiem OK. Żółtym zmienisz filtr, a po zaznaczeniu stacji przyciskiem OK zobaczysz szczegóły. Zielonym przyciskiem w raporcie zapiszesz pełne zestawienie na tunerze.\n\nRaport nie zmienia bukietów ani parametrów odbioru. Informację o możliwym zakończeniu nadawania warto sprawdzić przed usunięciem kanału.",
    "category": "wtyczki",
    "cover": "/assets/img/releases/pp-channel-sync-2.2.0.webp",
    "size": 116052
  }
];

// Only the packaged public illustrations may be used, never a URL supplied by a user.
const covers = new Map();
// The first attachment retains its existing D1 key, including for JPEG and PNG.
export function editionMediaKey(id, index) {
  return 'aio-releases/' + id + (index ? '-' + index : '') + '.webp';
}
for (const p of [...releases, ...editions]) {
  const images = [p, ...(Array.isArray(p.gallery) ? p.gallery.slice(0, 11) : [])];
  for (const [index, image] of images.entries()) {
    const key = editionMediaKey(p.id, index);
    if (!covers.has(key) && /^\/assets\/(?:[A-Za-z0-9_+-][A-Za-z0-9_.+-]*\/)*[A-Za-z0-9_+-][A-Za-z0-9_.+-]*\.(?:webp|jpe?g|png)$/i.test(image?.cover)) {
      covers.set(key, {cover:image.cover, size:image.size, mime:image.mime});
    }
  }
}
export function editionCover(key) {
  return covers.get(key)?.cover || '';
}

// Keep the original media keys and comments when replacing a release screenshot.
export function editionAsset(key) {
  const post = covers.get(key);
  if (!post) return null;
  return {name:post.cover.split('/').pop(), type:post.mime || 'image/webp', size:post.size, url:post.cover};
}
