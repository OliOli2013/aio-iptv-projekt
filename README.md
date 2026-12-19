# AIO TunerHub

[Otwórz stronę](https://aio-iptv-projekt.pages.dev/) · [Projekty](https://aio-iptv-projekt.pages.dev/projects-aio) · [Wtyczki i skórki](https://aio-iptv-projekt.pages.dev/plugins) · [Poradniki](https://aio-iptv-projekt.pages.dev/guides) · [Zgłoś błąd](https://aio-iptv-projekt.pages.dev/report-error)

Serwis dla użytkowników Enigma2. W katalogu znajdziesz numer wydania, datę, wymagania i pliki. Autorskie wtyczki i skórki AIO Team są dostępne bez logowania. Warunki dostępu do pozostałych materiałów sprawdzisz przy konkretnym pliku.

## Wydania Enigma2

| Projekt i kod | Wersja i pobieranie | Data | Zastosowanie |
| --- | --- | --- | --- |
| [AIO Napisy PL](https://github.com/OliOli2013/AIO-Napisy-PL) | [2.0.0](https://aio-iptv-projekt.pages.dev/plugin-aio-napisy-pl) | 17.12.2026 | Lokalne tłumaczenie napisów i mowy na polski z użyciem komputera w sieci domowej |
| [AIO Panel](https://github.com/OliOli2013/PanelAIO-Plugin) | [18.2.4](https://aio-iptv-projekt.pages.dev/plugin-aio-panel) | 13.12.2026 | Instalacja dodatków, skórek i list z pilota |
| [AIOHD NEXT](https://github.com/OliOli2013/AIOHD-NEXT-Skin) | [5.0.0-r0](https://aio-iptv-projekt.pages.dev/skin-aiohd-next) | 11.12.2026 | Skórka Full HD dla OpenATV |
| [Simple IPTV EPG](https://github.com/OliOli2013/SimpleIPTV_EPG) | [4.0.3-r1](https://aio-iptv-projekt.pages.dev/plugin-simple-iptv-epg) | 14.12.2026 | Przewodnik TV i picony dla list IPTV |
| [MyUpdater](https://github.com/OliOli2013/MyUpdater-Plugin) | [5.3](https://aio-iptv-projekt.pages.dev/plugin-myupdater) | 17.12.2026 | Aktualizacja list kanałów z kilku źródeł |
| [E2 Doctor](https://github.com/OliOli2013/E2-Doctor-Plugin) | [3.1.1](https://aio-iptv-projekt.pages.dev/plugin-e2-doctor) | 17.12.2026 | Diagnostyka odbiornika i naprawa indeksów nagrań |
| [NeoRadio](https://github.com/OliOli2013/NeoRadio) | [3.3.1](https://aio-iptv-projekt.pages.dev/plugin-neoradio) | 19.12.2026 | Głośność co 1, wskaźnik wyciszenia i wyszukiwanie stacji |
| [Picon Updater](https://github.com/OliOli2013/PiconUpdater) | [2.0.2](https://aio-iptv-projekt.pages.dev/plugin-picon-updater) | 13.12.2026 | Pobieranie i wymiana logotypów kanałów |
| [PP Channel Sync](https://github.com/OliOli2013/PPChannelSync-Plugin) | [2.1.2](https://aio-iptv-projekt.pages.dev/plugin-pp-channel-sync) | 13.12.2026 | Sprawdzanie parametrów kanałów satelitarnych i korekta bukietów |
| [IPTV Dream](https://github.com/OliOli2013/IPTV-Dream-Plugin) | [9.0.0](https://aio-iptv-projekt.pages.dev/plugin-iptv-dream) | 22.11.2026 | Odtwarzanie IPTV, archiwum i VOD |
| [OpenCamView](https://github.com/OliOli2013/OpenCamView-Plugin) | [2.0.3](https://aio-iptv-projekt.pages.dev/plugin-opencamview) | 01.11.2026 | Podgląd kamer IP na telewizorze |

**AIOHD NEXT** ma też [wersję testową 5.1.0-r0](https://github.com/OliOli2013/AIOHD-NEXT-Skin/releases/tag/5.1.0-r0). W tabeli podano wersję stabilną. AIO Napisy PL 2.0.0 pobierz z [karty projektu](https://aio-iptv-projekt.pages.dev/plugin-aio-napisy-pl). Instalator w AIO Panel 18.2.4 wskazuje jeszcze wersję 1.0.0.

## Listy AIO Team

[Wybierz układ satelitów](https://aio-iptv-projekt.pages.dev/channel-lists) · [Katalog i archiwa ZIP](https://github.com/OliOli2013/PanelAIO-Lists) · [Instalacja AIO TVP Live](https://aio-iptv-projekt.pages.dev/channel-lists#aio-iptv-tvp)

Pierwszy bukiet IPTV w trzech wariantach AIO Team to **AIO-IPTV TVP**. Zawiera 42 pozycje, w tym 16 regionalnych TVP3. Do odtwarzania potrzebna jest lokalna usługa AIO TVP Live. Przed wymianą listy wykonaj kopię własnych bukietów.

## Aktualizacja katalogu

1. Wpisz wersję i datę w [projektach](data/projects.json). Porównaj je z metadanymi pakietu i [pobraniami](data/downloads.json). Dla nowej publikacji użyj [rejestru wydań](data/aio-publications-v1.json).
2. Sprawdź podgląd w [katalogu grafik](assets/js/aio-command-catalog.mjs). Starsze zrzuty podpisz numerem wersji, z której pochodzą.
3. Uruchom `python3 scripts/aio_catalog_v1.py build`, potem `python3 scripts/aio_catalog_v1.py check`. Dołącz wygenerowane karty i katalog do tego samego commitu.
4. Sprawdź zestaw testów `node --test tests/aio-ia-regression-v1.mjs tests/aio-command-center-v1.mjs tests/aio-live-v1.mjs`.

[Historia poprzednich wydań i opisy projektu](docs/archive/README-pre-catalog.md)

Paweł Pawełek · AIO Team
