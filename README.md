# Szczecin Garage 🏁

Gra 3D w przeglądarce: kupuj i tuninguj auta, a potem ścigaj się ulicami **centrum Szczecina**.
Mapa (ulice, kamienice, parki, Odra) jest generowana z danych **OpenStreetMap**.

▶ **Zagraj:** https://wiktorrr77.github.io/szczecin-garage/

## Co jest w grze
- **5 aut na start w salonie:** FSO Polonez Caro, VW Golf GTI, BMW E46 330Ci, Subaru Impreza WRX STI, Ford Mustang GT (własne modele low-poly, bez logo).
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
src/carModel.js  proceduralne modele aut + części wizualne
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
- Nazwy modeli aut są użyte wyłącznie opisowo; gra nie jest powiązana z producentami.
