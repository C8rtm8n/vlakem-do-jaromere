# Vlakem do Jaroměře
3D simulátor trati Hradec Králové – Jaroměř v prohlížeči (Three.js).

Spuštění: `cd app && python3 -m http.server 8000`, pak otevřít http://localhost:8000

- `app/` – hra: `world.js` (krajina), `train.js` (souprava, fyzika, jízdní řád), `main.js` (kamera, zvuk, ovládání)
- `app/data/` – data vygenerovaná z otevřených zdrojů
- `build/` – `fetch_overture.py`, `fetch_raster.py` (stažení, argument = cílová složka), `bake.py` (převod; `RAW=<složka> python3 bake.py ../app/data`)

Data: © přispěvatelé OpenStreetMap a Overture Maps (ODbL), Copernicus DEM GLO-30, Sentinel-2 L2A (13. 6. 2025), ESA WorldCover 2021.
Odhadnuto pro hru: jízdní řád, návěstidla, rychlosti ve stanicích, poloha stožárů, vzhled budov, odstavené vozy.
