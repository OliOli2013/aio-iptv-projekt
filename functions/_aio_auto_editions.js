export const editions = [
  {
    "id": "5e1b5a66-6de7-5b8a-b447-8ec2a7cc1c74",
    "slug": "aio-vpn",
    "version": "1.0.0",
    "title": "AIO VPN 1.0.0 — steruj połączeniem VPN z pilota Enigmy2",
    "content": "Przedstawiam Wam nowy projekt AIO Team. Chciałem, żeby do uruchomienia VPN na tunerze wystarczył pilot. Na pierwszym zdjęciu widzicie wynik mojej próby na odbiorniku. AIO VPN połączył się z serwerem RiseupVPN w Paryżu przez OpenVPN 2.7 i UDP na porcie 1194. Obok czasu połączenia widać, ile danych tuner pobrał i wysłał.\n\nGdzie pobrać wtyczkę?\n\nW AIO TunerHub otwórzcie Wtyczki i wybierzcie AIO VPN. Pobieranie wymaga aktywnego dostępu 7 dni lub VIP. Wybierzcie IPK dla systemu z opkg albo DEB dla systemu z apt. Na razie wtyczki nie ma w AIO Panelu.\n\nCo się stanie po instalacji?\n\nPo pierwszym restarcie interfejsu Enigma2 wtyczka sama spróbuje połączyć tuner z RiseupVPN. Do tej usługi nie trzeba zakładać osobnego konta ani wpisywać hasła. Potrzebny jest obraz z Pythonem 3, OpenVPN i obsługą TUN. Połączenie zmienia trasę ruchu internetowego IPv4 całego tunera, także innych wtyczek.\n\nŻółtym przyciskiem otworzycie profile. Możecie zostawić wybór automatyczny albo wskazać Holandię, Francję, Kanadę lub USA. Jeśli macie własny profil OpenVPN, wgrajcie plik .ovpn do katalogu /etc/enigma2/aiovpn/profiles/ i wybierzcie go z listy przyciskiem OK.\n\nCzerwony przycisk wyłącza VPN, a zielony łączy ponownie. Wtyczka zapamiętuje wybór po restarcie. Niebieskim otworzycie diagnostykę i ustawienia ikony na ekranie TV. Możecie przenieść ją do drugiego rogu albo ukryć. EXIT wraca do oglądania bez rozłączania VPN.\n\nPrzed logowaniem do AIO TunerHub wyłączcie VPN. Po zerwaniu tunelu wtyczka ponawia próbę, ale nie blokuje zwykłego łącza. Zapytania DNS i ruch IPv6 mogą ominąć tunel.\n\nJeśli sprawdzicie wtyczkę u siebie, napiszcie w komentarzu, na jakim tunerze i obrazie działa.\n\nAIO Team – Paweł Pawełek",
    "category": "wtyczki",
    "published": "2026-12-30T01:34:06.000Z",
    "cover": "/assets/img/aio-vpn-1.0.0/polaczono.webp",
    "size": 52310,
    "mime": "image/webp",
    "gallery": [
      {
        "cover": "/assets/img/aio-vpn-1.0.0/profile.webp",
        "size": 26318,
        "mime": "image/webp"
      },
      {
        "cover": "/assets/img/aio-vpn-1.0.0/ustawienia.webp",
        "size": 24580,
        "mime": "image/webp"
      }
    ]
  }
];
