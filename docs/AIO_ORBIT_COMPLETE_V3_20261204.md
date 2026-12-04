# AIO Orbit Complete V3 — 04.12.2026

Baza: `9abd8242209aa9a62aabf4ca6197c170b8688a14` (main po PR #20).

## Zmiany
- Naprawa kaskady wspólnych zmiennych CSS: poprzednie zmienne w warstwie były nadpisywane przez deklaracje bez warstwy. Nowe neutralne tokeny mają prawidłowy priorytet.
- Dodatkowe neutralne powierzchnie starszych modułów: czat społeczności, formularze i okna prywatności, skrzynka AIO, szczegóły użytkownika, dziennik bezpieczeństwa, menu właściciela, wyszukiwarki i narzędzia. Kolorów stanów, podglądów QR, skór i oznaczeń konta nie zmieniamy celowo.
- Poradniki: usunięcie tylko nieczynnego drugiego pola wyszukiwania (brak `data-hub-card` w szablonie), redukcja wielkości powtórnego nagłówka; 14 poradników, główny filtr i treść pozostają.
- Stabilna wysokość osadzonych modułów właściciela: pomiar od stałej bazy 690 px, maks. 8000 px, brak narastania przez `scrollHeight+32`, reagowanie na skurczenie treści, ignorowanie opóźnionych wywołań starej ramki. Tło iframe korzysta z Orbit.
- Osobiste wiadomości zawsze prowadzą do `widok=konto`; dzwonek administracyjny nie przechwytuje przejścia z widoku osobistego. Uprawnienia i serwerowa autoryzacja bez zmian.
- Spójna wersja zasobów Orbit we wszystkich aktywnych szablonach, w tym generowanych przez Pages Functions.
- Rozszerzenie istniejącego workflow Ubuntu 24.04 o kontrolę rzeczywistych szablonów i 4 szerokości (320,390,768,1440): błędy JS, zasoby, duplikaty ID, odnośniki, możliwe błędy szerokości, kandydaci starej palety, dodatkowo testy filtra poradników i symulacja zalogowanego właściciela. Wyniki w artefakcie `aio-orbit-full-audit`, REPORT.md i report.json oraz zrzuty widoków z wykrytymi problemami. Diagnostyczne kandydaty nie są automatycznym wyrokiem o błędzie; błędy bramek i nieudane testy funkcjonalne blokują workflow.

## Wdrożenie
Zapisz ZIP do Pobrane, utwórz nową gałąź z aktualnego main i uruchom `PRZYGOTUJ.sh` z katalogiem repozytorium jako argumentem. Instalator zatrzymuje się przed zapisami przy niezgodnych plikach bazowych, nie nadpisuje lokalnych zmian. Commit i push wykonujesz ręcznie.

Commit: `fix(ui): complete Orbit theme, stabilize owner workspace and audit all pages`

Brak migracji bazy danych, zmian D1/R2, konfiguracji Cloudflare, polityk dostępu, pobierania lub treści. Nie jest to certyfikat 100% bezbłędności: pełny checkout i zalogowane środowisko produkcyjne nie były dostępne lokalnie. Workflow korzysta z lokalnych plików, blokuje połączenia zewnętrzne, API zastępuje odpowiedzią testową. Nie sprawdza realnych transakcji, SMTP, D1/R2, każdej kombinacji uprawnień, wszystkich urządzeń i przeglądarek. Wykonuje symulację właściciela, nie logowanie produkcyjne.
