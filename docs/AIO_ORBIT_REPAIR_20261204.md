# AIO Orbit Repair V1 — 04.12.2026

Podstawa: `09735a3c8631a282d9ca41f963e570bf6357fc48` (ostatnia przebudowa Orbit). Zakres: naprawa układu, warstwa wizualna i odświeżanie cache. Nie jest to kolejna zmiana koncepcji graficznej.

## Przyczyny

* `aio-orbit.js` umieszcza `.ao-routebar` przez `host.before(bar)` przed `main.oh-main`. W Centrum Właściciela `main` oraz `aside` są dziećmi `#oh-app` (grid desktop). Dodanie trzeciego dziecka wypycha główny obszar do kolejnego pola/wiersza. Na telefonie układ blokowy ukrywa problem. Poprawka: wstawianie routebar do wnętrza `main`, jawne tory grid, obsługa osadzonych modułów właściciela; nie zmienia mechanizmu autoryzacji.
* `aio-navigation-home-v1.css` przypisuje przyciskowi wyszukiwania `grid-area:search` poniżej 600 px. W Orbit przycisk jest już w nowym `.ao-launch`, który na małym ekranie tworzy siatkę bez obszaru `search`. Powstają niejawne tory. Poprawka: pełnoszerokie, pojedyncze tory, reset `grid-area`, zawijanie tekstu.
* Kaskada poprzednich arkuszy oraz Orbit: pierwszeństwo warstwy naprawczej dla wybranych właściwości, wspólne neutralne powierzchnie, zachowanie kolorów zakładek konta i stanów semantycznych. Nie globalny reset CSS.
* Mobilny dymek maskotki zakrywa działania użytkownika. Pozostaje przycisk AI i otwierane ręcznie okno; tylko automatyczny dymek jest ukryty na małym ekranie. Pozycja Udostępnij i paneli uwzględnia dolną krawędź viewportu.
* Nawigacja stacjonarna z boczną szyną wyłącznie w shellu portalowym. Osadzone moduły właściciela nie tworzą drugiej szyny i dodatkowego routebar.
* Wersjonowanie wszystkich odwołań Orbit w szablonach statycznych i pięciu szablonach serwerowych. Redirecty i weryfikacja Google nietknięte. Poprawiony test istnienia wersjonowanych zasobów.

## Granice weryfikacji

Testy dostarczone dla pełnego checkoutu i automatycznego CI. Test Chromium uruchamia lokalny serwer plików, blokuje połączenia zewnętrzne oraz pozostałe skrypty API, symuluje widok właściciela bez prawdziwych danych. Nie jest testem autoryzacji, żywych modułów, płatności ani produkcyjnego D1. Dodatkowe ostrzeżenia o szerokości szablonów są raportowane, nie ukrywane. Nie było dostępu do zalogowanego panelu produkcyjnego ani pełnego checkoutu w środowisku przygotowania paczki. Nie dokonano push, zmian Cloudflare ani D1/R2.
