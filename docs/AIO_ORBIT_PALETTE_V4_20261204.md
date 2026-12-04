# AIO Orbit Palette V4 — migracja kolorów źródłowych

Baza: merge PR #21 `1e0c3071475400f2f3c8bf959e1199801c1ad0e8` (2026-12-04).
Raport bazowy: https://github.com/OliOli2013/aio-iptv-projekt/actions/runs/47410370110/artifacts/15880474050

## Przyczyna

Raport Chromium V3 z 404 widoków wykazał 3 824 wystąpienia niebieskich powierzchni na 96 z 101 szablonów (188 różnych oznaczeń elementów). Po wyłączeniu wspólnego `details.nav-more` pozostaje 85 szablonów. Są to kandydaci do analizy, a nie liczba udowodnionych błędów. Raport nie mierzy wszystkich tekstów, gradientów ani stanów zalogowanych. Na przykład `assets/css/one-liner-v2.css` posiada źródłowe tła #0b3a4b i rgba(4,25,37,.66), których wcześniejsze warstwy nie pokryły.

## Rozwiązanie

- Migracja deklaracji kolorów w istniejących arkuszach CSS, a także w statycznych blokach `<style>` i atrybutach `style` szablonów Orbit, przez parser CSS. Nie jest to globalny filtr kolorystyczny.
- 14 wspólnych tokenów RGB z palety Orbit; poza Orbit fallback zachowuje kanały starego koloru. Zachowanie przezroczystości, geometrii gradientów, adresów obrazów, układu, identyfikatorów i selektorów.
- Wyłączenia: warianty statusowe, czerwone/zielone/żółte oznaczenia, kolorowe zakładki konta, focus/disabled, elementy SVG/canvas/img, podglądy, klawisze pilota, maskotka i grafiki marek. Klasyfikacja jest zachowawcza; nie zmienia niejednoznacznych jaskrawych wypełnień, których kontrastu nie można ustalić lokalnie.
- Dwa potwierdzone neutralne okna pobierania w `user-premium.js` otrzymują tokeny zamiast starego niebieskiego tła; logika pobierania bez zmian. Nie wykonujemy hurtowej zamiany kolorów w JavaScript.
- Aktualizacja wersji wspólnych zasobów Orbit we wszystkich aktywnych szablonach. Pozostałe pliki CSS mają dotychczasową politykę cache 300 s; po wdrożeniu użyć twardego odświeżenia Ctrl+F5.
- Dotychczasowy audyt 404 widoków pozostaje. Nowy test sprawdza realne źródłowe arkusze One-Liner oraz zakładek konta; nowy raport `PALETTE-V4-COMPARISON.md` pokazuje różnicę w wykrytych kandydatach dla każdej strony. Nie wyłącza istniejących testów ani nie uznaje wszystkich odcieni niebieskiego za błąd.

## Instalacja (Linux / GitKraken)

```bash
cd "$HOME/AIO projekt/aio-iptv-projekt" &&
git switch main &&
git pull --ff-only &&
git switch -c fix/aio-orbit-palette-v4 &&
unzip -o "$HOME/Pobrane/AIO_Orbit_Palette_V4_20261204_GitKraken.zip" -d "$HOME/Pobrane" &&
bash "$HOME/Pobrane/AIO_Orbit_Palette_V4_20261204/PRZYGOTUJ.sh" "$PWD"
```

Wymagany Python 3.10+ oraz Node. Jeśli parser `tinycss2` nie jest dostępny, instalator spróbuje pobrać `tinycss2==1.5.1` do tymczasowego katalogu (wymaga pip i dostępu do PyPI); nie zmienia pakietów systemowych. Przed zapisem sprawdzany jest czysty working tree, osobna gałąź i zgodność plików z audytowanym commitem. Skrypt nie robi commita, pusha, merge ani zmian konfiguracji Cloudflare/D1/R2. Raport lokalnej liczby przemapowanych tokenów powstaje w katalogu paczki jako `MIGRACJA_LOKALNA.json`.

Commit: `fix(ui): migrate legacy colors to shared Orbit palette V4`

Po push otwórz PR i sprawdź Orbit Layout oraz nowy raport porównawczy. Zmiany wielu arkuszy i szablonów mogą przekroczyć limit recenzji CodeRabbit. Nie ignoruj innych błędów CI.

## Ograniczenia

Pełna migracja zostanie wykonana na faktycznym lokalnym checkoutcie użytkownika. W środowisku przygotowania nie było kompletnego checkoutu repozytorium i przeglądarka nie miała sieci do produkcji. Testy lokalne obejmowały parser i izolowany model z wybranymi deklaracjami z repozytorium. Dopiero GitHub Actions wyrenderuje rzeczywiste zmienione szablony. Nie ma gwarancji kompletności kolorów tworzonych przez dynamiczny JavaScript, złożone selektory chronione i zewnętrzne widgety. Pozostające niejednoznaczne kolory będą wykazane w raporcie. Nie zmieniano API, uprawnień, zabezpieczeń ani reguł transferu.
