# AIO Orbit Theme V2 — 04.12.2026
Baza: 727b7fc (scalony PR #19). Ujednolicenie warstwy komponentów, nie przebudowa funkcji.

- Wspólna paleta śliwkowo-grafitowa i brzoskwiniowy akcent: starsze panele, karty, menu pomocy, formularze, wyszukiwanie, czat, narzędzia, katalogi, okna i pulpit właściciela.
- Selektywne reguły CSS, pierwsza warstwa ważnych deklaracji, bez globalnego filtra kolorów, bez zmian widoczności. Zostają kolory stanów AI, błędów i zakładek konta; kolorystyka niektórych aktywnych kontrolek i specjalnych modułów nadal może się różnić celowo.
- Wersjonowanie zasobów wszystkich szablonów Orbit i aktualizacja istniejącej kontroli statycznej. Istniejący test przeglądarkowy pozostaje, dodany test stylów obliczonych AI Chat i Poradniki na Ubuntu 24.04.
- Brak zmian w mechanizmach autoryzacji, API, limitach, D1, R2 i zawartości stron. Nie wymaga ustawień Cloudflare.

Instalacja: na czystej osobnej gałęzi od main, uruchom PRZYGOTUJ.sh z argumentem katalogu repo. Commit i push ręcznie. Nie scalaj, jeśli testy nie przejdą.

Ograniczenia: pełne repozytorium i zalogowany panel nie były dostępne lokalnie. Testy rzeczywistych szablonów będą wykonane przez GitHub Actions. Nie obiecujemy identyczności wszystkich dynamicznych ekranów i komponentów z osadzonych zewnętrznych usług. Test lokalny dotyczy izolowanych elementów z legacy CSS, a nie sesji produkcyjnej.
