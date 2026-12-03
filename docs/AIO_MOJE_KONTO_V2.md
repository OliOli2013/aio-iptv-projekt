# Moje Konto V2 — 03.12.2026

- Nowy układ: stan konta oraz trzy liczniki na górze; pięć kolorowych zakładek; nieprzeczytane posty na końcu, po 10 na stronę.
- Nowy widok `account_dashboard` istniejącego API wiadomości rozdziela korespondencję i posty. Wykorzystuje wyłącznie ID potwierdzonej sesji; dotychczasowe widoki API pozostają dostępne. Liczniki są oddzielne. Odczyty są rejestrowane w istniejących tabelach; nie usuwamy postów ani korespondencji administracji. Odświeżenie po powrocie i po zmianie konta. Odczyt pełnego wpisu bezpośrednio w Społeczności również próbuje oznaczyć jego powiadomienie jako przeczytane przez istniejącą autoryzowaną operację.
- Usuwanie konta dostępne w Ustawieniach bez przechodzenia do dokumentów prawnych. Nadal wymaga dotychczasowej weryfikacji e-mail/wniosku; właściciel nie może sam skasować konta. Formularz dla zablokowanych kont i narzędzia właściciela pozostają w oddzielnym panelu. Dotychczasowe wnioski nie są usuwane.
- W polityce prywatności skrócone dwie sekcje, zachowane prawa, kontakt, termin i informacja o organie nadzorczym. Nie zmieniono zasad retencji, zabezpieczeń, limitów ani konfiguracji D1/R2.
- Testy SQL wykorzystują lokalną SQLite; testy przeglądarkowe (jeśli wykonane) korzystają z symulowanych odpowiedzi API. CI i produkcyjna obsługa sesji, SMTP i R2 są odrębnymi kontrolami.
