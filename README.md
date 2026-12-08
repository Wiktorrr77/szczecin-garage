# Szczecin Garage 🏁

Gra 3D w przeglądarce: kupuj i tuninguj auta, a potem ścigaj się ulicami **centrum Szczecina**.
Mapa (ulice, kamienice, parki, Odra) jest generowana z danych **OpenStreetMap**.

▶ **Zagraj:** https://wiktorrr77.github.io/szczecin-garage/

## Co jest w grze
- **5 aut na start w salonie:** FSO Polonez Atu, VW Golf V GTI, BMW M3 Coupe (E46), Subaru Impreza WRX STI, Ford Mustang GT. Prawdziwe modele 3D ze Sketchfab (CC BY) z oryginalnymi znaczkami, fabrycznymi felgami (skręcają i się kręcą) i zmiennym lakierem.
- **Garaż:** lakier (kolory + wykończenie: połysk, metalik, mat, chrom), felgi (5 wzorów + kolor), spoilery, przyciemniane szyby, obniżenie, neony, naklejki (pasy, numer startowy, płomienie, biało-czerwone, szachownica, własny napis).
- **Tuning wpływający na jazdę:** silnik, opony, zawieszenie, hamulce, odchudzanie (po 3 poziomy).
- **Wiele zapisanych aut:** każde auto ma osobną konfigurację, zapis w `localStorage` przeglądarki.
- **5 wyścigów** z punktami kontrolnymi na prawdziwych ulicach: Wały Chrobrego, pl. Grunwaldzki, Jasne Błonia, Trasa Zamkowa i Wielka Pętla. 3 przeciwników AI.
- **Ekonomia:** nagrody za miejsca na podium → nowe auta i części.
- Jazda swobodna po mieście z fotoradarami, minimapa, dźwięk silnika (WebAudio), obsługa pada i ekranu dotykowego.
- **Realistyczne miasto:** chodniki z krawężnikami, asfalt, linie i przejścia dla pieszych, szpalery drzew i latarnie.
- **Ruch uliczny:** 40 aut jeżdżących prawym pasem, zwalniających na skrzyżowaniach i przed przeszkodami.
- **Fizyka:** model opon (kąty znoszenia), przenoszenie masy, elipsa tarcia, napęd FWD/RWD/AWD, ręczny, zawieszenie.
- **Zniszczenia:** latarnie i drzewa przewracają się po uderzeniu, auta dostają wgnieceń, dymią, tracą moc i ściągają na bok; naprawa w garażu.
- **Ukształtowanie terenu:** prawdziwe wysokości z modelu terenu (SRTM/EU-DEM przez AWS Terrain Tiles), np. skarpa Wałów Chrobrego; auta zwalniają pod górę.
- **Mosty z OSM:** Trasa Zamkowa, Most Portowy, Most Zielony i pozostałe przeprawy z mapy – pomosty, balustrady i filary nad płynącą Odrą.
- **Dworzec Szczecin Główny:** ceglany budynek z oknami w łukach, wieża z zegarem, napis, perony z wiatami, tory na podsypce i kursujący pociąg.

## Sterowanie
| Klawisz | Akcja |
|---|---|
| W / ↑ | gaz |
| S / ↓ | hamulec / wsteczny |
| A, D / ←, → | skręt |
| Spacja | ręczny (drift) |
| C | kamera |
| R | powrót na drogę |
| M | dźwięk |
| Esc / P | pauza |

## Technologia
- [three.js](https://threejs.org) (WebGL), czysty JavaScript (moduły ES), bez kroku budowania.
- `scripts/fetch-osm.mjs` pobiera dane z API OpenStreetMap i zapisuje je w `data/szczecin.json` (uruchamiane przez GitHub Actions: *Fetch OSM data*).
- Hosting: GitHub Pages (workflow `pages.yml`).

### Uruchomienie lokalnie
```bash
python3 -m http.server 8000
# otwórz http://localhost:8000
```

### Struktura
```
src/main.js      pętla gry, kamera, HUD, stany
src/world.js     budowa miasta z danych OSM, kolizje, graf ulic
src/physics.js   model jazdy (przyczepność, napędy FWD/RWD/AWD, drift)
src/carModel.js  wczytywanie modeli aut (glTF) + części z tuningu; proceduralne auta dla ruchu ulicznego
models/          modele aut .glb (pobierane Akcją "Fetch car models" z tokenem SKETCHFAB_TOKEN) + credits.json
src/cars.js      katalog aut, części, ceny i osiągi
src/race.js      trasy wyścigów (Dijkstra po grafie ulic), checkpointy, AI
src/ui.js        menu, garaż, salon, lista wyścigów
src/save.js      zapis gry
src/audio.js     dźwięk silnika i efekty
src/props.js     niszczalne drzewa i latarnie
src/traffic.js   ruch uliczny
src/effects.js   dym, iskry, odłamki, ślady opon
src/terrain.js   wysokość terenu (AWS Terrain Tiles), mosty: pomosty, balustrady, filary
src/railway.js   tory, perony, wiaty, dworzec Szczecin Główny, pociąg
```

## Licencje
- Dane mapy © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licencja ODbL.
- three.js – licencja MIT (`vendor/three-LICENSE`).
- Tekstury i niebo (CC0, Poly Haven i ambientCG): [clean_asphalt](https://polyhaven.com/a/clean_asphalt), [asphalt_02](https://polyhaven.com/a/asphalt_02), [floor_tiles_09](https://polyhaven.com/a/floor_tiles_09), [bark_platanus](https://polyhaven.com/a/bark_platanus), [white_stucco_02](https://polyhaven.com/a/white_stucco_02), [red_bricks_02](https://polyhaven.com/a/red_bricks_02), [clay_roof_tiles_02](https://polyhaven.com/a/clay_roof_tiles_02), [kloofendal_48d_partly_cloudy_puresky](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky), [Grass004](https://ambientcg.com/a/Grass004), [LeafSet024](https://ambientcg.com/a/LeafSet024). Przetworzone skryptem (pomniejszone, kępy liści złożone z atlasu).
- Modele aut 3D (Sketchfab):
  - [FSO Polonez Atu 1996-1997](https://sketchfab.com/3d-models/fso-polonez-atu-1996-1997-ff3fecdbd70149508eb778954e5003ee) – autor: [Merc_TV](https://sketchfab.com/szymonpasterczyk), licencja [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Zmiany: skalowanie, kompresja, podmiana materiałów lakieru i szyb.
  - [vw golf 5 gti](https://sketchfab.com/3d-models/vw-golf-5-gti-4389c32f54964b5ab01aa8462419b6c1) – autor: [Preview2SEbIT69](https://sketchfab.com/Preview2SEBIT69), licencja [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Zmiany: skalowanie, kompresja, podmiana materiałów lakieru i szyb.
  - [BMW M3 Coupe (E46)](https://sketchfab.com/3d-models/bmw-m3-coupe-e46-f5f00aecf89845709d02be03a8007752) – autor: [Mona x Supercars](https://sketchfab.com/Car2022), licencja [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Zmiany: skalowanie, kompresja, podmiana materiałów lakieru i szyb.
  - [2006 Subaru Impreza WRX STI](https://sketchfab.com/3d-models/2006-subaru-impreza-wrx-sti-d2a7a11fec074476a797fec81ac4b0e8) – autor: [iammoney45](https://sketchfab.com/iammoney45), licencja [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Zmiany: skalowanie, kompresja, podmiana materiałów lakieru i szyb.
  - [2005 Ford Mustang GT](https://sketchfab.com/3d-models/2005-ford-mustang-gt-26b6b60cf2804370ac3c64424242dc1f) – autor: [Ricy](https://sketchfab.com/ngon_3d), licencja [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Zmiany: skalowanie, kompresja, podmiana materiałów lakieru i szyb.
- Nazwy modeli aut są użyte wyłącznie opisowo; gra nie jest powiązana z producentami.
