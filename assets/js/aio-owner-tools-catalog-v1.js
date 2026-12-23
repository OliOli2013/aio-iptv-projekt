/* AIO TunerHub — centralny katalog nowych wdrozen administracyjnych V1.
 * Wlaczany TYLKO na stronie /owner-hub, ktora serwer udostepnia po weryfikacji wlasciciela.
 * Nowe pozycje menu dopisuj tutaj — automatycznie pojawia sie w menu operacyjnym,
 * katalogu wlasciciela i wyszukiwarkach obu widokow.
 * Zadna pozycja nie nadaje uprawnien: chronia je koncowe API/Functions.
 */
(()=>{'use strict';
  if(window.AIO_OWNER_TOOLS_CATALOG_V1)return;
  const tools=[
    {id:'publisher',name:'Publikator wydań',icon:'🛠',
      desc:'Przygotuj wydanie i lokalną paczkę do GitKrakena.',
      url:'/publisher',tags:'publikacja wydanie paczka zip'},
    {id:'session-alerts',name:'Alerty sesji i płatnego dostępu',icon:'◎',
      desc:'Przejrzyj logowania, zmiany urządzeń i pobrania. Sprawdź, którym sesjom brakuje oceny sieci.',
      url:'/aio-owner-cleanup-once#alerty',tags:'sieci płatne pliki IP VPN proxy braki ocen logowanie konto współdzielenie urządzenie przegląd sesji'},
    {id:'security-intelligence',name:'Security Intelligence — automatyczny audyt',icon:'⛨',
      desc:'Codzienny audyt kont, historia bezpieczeństwa i sprawy wymagające uwagi.',
      url:'/aio-security-intelligence.html',tags:'automatyczny audyt historia multikonta analiza raport archiwum bezpieczeństwo'},
    {id:'owner-safety',name:'Bezpieczeństwo i dostęp',icon:'▤',
      desc:'Aktywne blokady, VPN, skan sygnałów i decyzje o dostępie w jednym miejscu.',
      url:'/owner-safety',tags:'pulpit bezpieczeństwo blokady ograniczenia VPN pobrania skan kont anomalie decyzje'},
    // AIO_POWIAZANIA_KONT_V1_FIX4_20261120 — ręczna weryfikacja podejrzanych powiązań.
    {id:'multikonta-powiazania-v1', name:'Kontrola powiązań kont — podobieństwa', icon:'⌕',
      desc:'Przeskanuj istniejące konta oraz przejrzyj podobne nazwy, e-maile i wspólne IP. Tylko ręczna ocena, bez automatycznych blokad.',
      url:'/aio-multikonta-review.html',
      tags:'multikonta powiazania powiązania kont kontrola podobieństwo email nazwy IP właściciel ręczna weryfikacja'
    },
    // AIO_SECURITY_EXPORTS_V1_20261115 — owner-only reports, no changes to policies.
    {id:'security-exports-v1',name:'Eksporty bezpieczeństwa — CSV / JSON',icon:'↓',
      desc:'Raporty VPN Guard, blokad, multikont, IP, Shield i dzienników — w jednym miejscu.',
      url:'/aio-security-exports.html',tags:'eksporty pobieranie raporty csv json VPN IP multikonta strict V4 V6 Security Core Shield dziennik'},
    // AIO_VPN_GUARD_V1_20261115 — owner-only VPN/proxy classification and existing-account audits.
    {id:'vpn-guard-v1',name:'VPN Guard — kontrola rejestracji i kont',icon:'⛨',
      desc:'Na żądanie sprawdź dotychczasowe konta pod kątem VPN, proxy i Tor. Rejestracja i logowanie: monitorowanie lub odmowa połączenia.',
      url:'/aio-vpn-guard.html',
      tags:'vpn proxy tor rejestracja skanowanie kont bezpieczeństwo Core klasyfikacja IP'},
    {
      id:'security-core-v1', name:'AIO Security Core V1 — kontrola pobrań', icon:'⛨',
      desc:'Bieżący podgląd blokad i chronionych ścieżek. Dostępy VIP, 7 dni i pliki publiczne.',
      url:'/aio-security-core.html',
      tags:'core security download pobierania v1 uprawnienia właściciel VIP 7 dni publiczne diagnostyka'
    },
    {
      id:'owner-security-guide', name:'Mapa funkcji i zabezpieczeń — przewodnik', icon:'⌑',
      desc:'Prosta, uporządkowana mapa narzędzi właściciela: gdzie sprawdzić blokady, reset haseł i dzienniki. Tylko do odczytu.',
      url:'/owner-security-guide',
      tags:'przewodnik mapa panel wlasciciela bezpieczenstwo porzadek narzedzia pomoc gdzie jest reset hasla blokady'
    },
    {
      id:'wyszukiwarka-blokad', name:'Blokady kont — wyszukiwarka', icon:'⌕',
      desc:'Osobna wyszukiwarka blokad po nazwie, e-mailu i ID; aktywne i historyczne wpisy wszystkich systemów.',
      url:'/owner-block-search',
      tags:'blokady kont wyszukiwarka historia email identyfikator id multikonta v4 v8.2 v6 VIP wstrzymane ograniczenia'
    },
    {
      id:'multikonta-audyt', name:'Multikonta — audyt IPv4 / IPv6', icon:'⌕',
      desc:'V1–V3: wspólne adresy IP, sieci IPv6 /64, historia, adresy e-mail i nazwy.',
      url:'/multikonta-audyt.html',
      tags:'multikonta audyt ipv4 ipv6 /64 /56 /48 wspólne ip email nazwy historyczne v1 v2 v3'
    },
    {
      id:'multikonta-blokady', name:'Multikonta — blokady i zwolnienia', icon:'⛨',
      desc:'V4.2: podgląd kolizji, zbiorcze wstrzymanie kont do wyjaśnienia i status blokad.',
      url:'/aio-jeden-ip.html',
      tags:'multikonta V4 V4.1 V4.2 blokada konto jeden ip 1IP skan historyczny zwolnij wstrzymane'
    },
    {
      id:'multikonta-odwolania', name:'Odwołania od blokad — Skrzynka AIO', icon:'✉',
      desc:'Wiadomości użytkowników zablokowanych kont; odpowiedzi i historia korespondencji.',
      url:'/community-admin.html?aio_section=inbox',
      tags:'odwołanie multikonta zablokowani kontakt skrzynka aio wiadomość administrator'
    },
    {
      id:'multikonta-status-reviews', name:'Rejestr wcześniejszych blokad — status', icon:'▤',
      desc:'Kontrola wcześniejszej listy powiązanych kont (widok techniczny JSON; tylko właściciel).',
      url:'/api/aio-review-status',
      tags:'19 kont aio review v1 poprzednie blokady status json techniczny'
    }
  ];
  window.AIO_OWNER_TOOLS_CATALOG_V1=Object.freeze(tools.map(x=>Object.freeze({...x})));
})();
