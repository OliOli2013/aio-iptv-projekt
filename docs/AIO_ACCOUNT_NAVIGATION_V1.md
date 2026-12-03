# AIO Account Navigation V1 — 03.12.2026

- Moje konto zawsze otwiera widok osobisty. Właściciel ma na górze osobny przycisk Centrum właściciela.
- Koperta ma własny odnośnik `/konto.html#aio-messages`; licznik obejmuje wiadomości i nowe posty, jak dotychczas. Zero nie ukrywa linku po poprawnym uwierzytelnieniu. Nie jest nakładką na link konta.
- Dzwonek nadal otwiera pulpit spraw i pozwala je oznaczyć jako przejrzane, teraz w jawnie wybranym widoku `?widok=administracja#aio-owner-attention-panel`. Stary bezpośredni adres z kotwicą pozostaje obsługiwany. W tym widoku można wrócić do własnego konta.
- CSS umożliwia zawijanie górnego paska na wąskich ekranach; liczniki zajmują miejsce w normalnym układzie.
- Konto właściciela nie ma zmienianych uprawnień, jego prywatna skrzynka nie jest ukrywana przez stary CSS. Nie zmieniono ochrony przed usunięciem konta właściciela ani polityk dostępu.
- Nie potrzeba migracji D1, nowych zmiennych ani zmian R2. Wersje zasobów nagłówka są odświeżane we wszystkich śledzonych HTML i serwerowym HTML.
- Testy lokalne sprawdzają zachowanie klienta, a nie rzeczywiste sesje produkcyjne. Po wdrożeniu sprawdź oba linki właściciela i kopertę na telefonie.
