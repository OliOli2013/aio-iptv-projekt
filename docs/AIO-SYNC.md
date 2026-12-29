# Publikacja wtyczek AIO TunerHub

## Jak wydać nową wersję

1. W repozytorium wtyczki opublikuj stabilne wydanie GitHub z nowym numerem i kompletem IPK oraz DEB. Zachowaj dotychczasowe nazwy plików. Zaczekaj na zakończenie wysyłania obu pakietów. Sam commit lub tag nie uruchamia publikacji na stronie.
2. W opisie wydania napisz po polsku, co zmienia się dla użytkownika. Pierwszą linię przeznacz na krótki opis, a kolejne na szczegóły. Możesz wydzielić sekcję pod nagłówkiem `## AIO TunerHub`. Wpis pomija linki, nazwy źródeł i polecenia. Przy braku użytecznego opisu ukaże się krótka informacja o wydaniu.
3. Jeżeli masz aktualny zrzut ekranu, dołącz go jako plik WebP do wydania albo zapisz w katalogu docs/screenshots na domyślnej gałęzi wtyczki. Nazwa to identyfikator projektu, łącznik i pełna wersja pakietu. Przykładowe nazwy to picon-updater-2.1.0.webp, simple-iptv-epg-4.1.0-r1.webp i iptv-dream-9.1.0.webp. Dozwolony jest nieruchomy obraz od 240 × 128 do 4096 × 2160 pikseli, do 4 MiB. Strona kopiuje go bez przeróbek. Do czasu dostarczenia grafiki pozostaje poprzedni podgląd z podpisem wskazującym jego wersję. Późniejsze dodanie obrazu bieżącej wersji odświeża stronę i wpis bez ponownej publikacji.

## Zakres i kontrola

Automat obsługuje dziesięć publicznych wtyczek z data/aio-release-sources-v1.json. Są to AIO Napisy PL, AIO Panel, E2 Doctor, IPTV Dream, MyUpdater, NeoRadio, OpenCamView, PiconUpdater, PP Channel Sync i Simple IPTV EPG. Skórka AIOHD NEXT ma osobne kanały. Materiały VIP i projekty bez własnych wydań GitHub zachowują dotychczasową ścieżkę publikacji.

Harmonogram AIO TunerHub sprawdza aktualizacje co 15 minut. Workflow porównuje 30 ostatnich wydań każdego projektu. Sprawdza nazwę repozytorium, tag, status, rozmiar do 12 MiB, SHA-256, nazwę pakietu, wersję i architekturę obu plików. Program nie instaluje pakietów. Test działania na tunerze wymaga osobnego potwierdzenia. Przy korekcie plików użyj nowego numeru wydania.

Wszystkie zmiany trafiają do jednego commitu po testach. Strona odświeża opisy, metadane, katalog, pobrania, sumy, wyszukiwarkę, bieżące karty i historię. Każda wersja ma oddzielny wpis. Pierwsze otwarcie aktualności, wpisu lub listy tematów na produkcji zapisuje nowe wpisy w D1. Po wysłaniu zmian workflow wywołuje stronę i sprawdza dostępność nowych postów. Znacznik wydania chroni przed ponownym utworzeniem usuniętego wpisu oraz nadpisaniem ręcznych zmian w treści.

Profil OliOli2013 ma własny harmonogram co 15 minut, przesunięty o pięć minut. Pobiera dane z jednej rewizji strony. Zachowuje autorską treść poza oznaczonymi sekcjami. Każde repozytorium zapisuje zmiany wyłącznie u siebie.

## Gdy wydanie nie pojawia się na stronie

W Actions otwórz „AIO TunerHub • synchronizacja wydań wtyczek” i sprawdź podsumowanie ostatniej próby. Błąd pobrania lub niespójny pakiet zatrzyma publikację danej wtyczki. Błąd testów całej strony wstrzyma commit. Po poprawieniu problemu możesz poczekać na kolejny cykl albo wybrać Run workflow na gałęzi main. Gdy wysyłanie do GitHub się udało, a kontrola strony zgłasza błąd, sprawdź wdrożenie Cloudflare Pages i status bazy D1. Do odświeżenia profilu służy „AIO • synchronizacja profilu GitHub” w repozytorium OliOli2013.
