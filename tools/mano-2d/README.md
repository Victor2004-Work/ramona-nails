# Mano 2D fotorealistica – come si rifanno gli asset

Il modello dell'app è una foto vera della mano (`tools/mano-2d/foto/Base-Mano.webp`, 1440×1800). Le unghie vengono
ridisegnate in tempo reale sopra la foto dal motore in `engine.js`, usando le mappe preparate qui
(maschera di ogni unghia, ombreggiatura, riflessi, asse dell'unghia, maschera della pelle).

Serve Python 3 con `pip install opencv-python pillow numpy`. I comandi si lanciano dalla cartella del progetto.

## Rifare la mano

```
python3 tools/mano-2d/build_assets.py tools/mano-2d/foto/Base-Mano.webp tools/mano-2d/poligoni/mano.json build/mano --focus 190,570,1170,1750
python3 tools/mano-2d/embed.py --mano build/mano/asset.json
```

`build/mano/` contiene anche le immagini di controllo (`ctrl_full.png`, `nail_masks.png`, `skin_mask.png`).

## Aggiungere il pollice (thumb.webp)

1. Apri `tools/mask-editor.html` nel browser, poi «Apri foto» → `thumb.webp`.
2. Scegli «Pollice», tocca i punti tutto intorno all'unghia, poi «📍 Segna la punta» e tocca il centro del bordo libero.
3. «Scarica JSON» e salvalo come `tools/mano-2d/poligoni/pollice.json`.
4. ```
   python3 tools/mano-2d/build_assets.py thumb.webp tools/mano-2d/poligoni/pollice.json build/pollice
   python3 tools/mano-2d/embed.py --pollice build/pollice/asset.json
   ```

L'app mostra da sola il selettore «Mano | Pollice» e il pollice diventa selezionabile.
Per toglierlo: `python3 tools/mano-2d/embed.py --pollice nessuno`.

## Asse delle unghie e calibrazione

La direzione di ogni unghia (e della sua estensione) è nella tabella `GEOMETRIA_UNGHIE`, in cima alla
configurazione di `index.html`: `asse` in gradi, `sposta` in pixel della foto, `largh` come scala della larghezza.
Aprendo l'app con `?debug=1` (es. `index.html?debug=1`) compaiono sulle unghie il contorno vero, la linea
cuticola → bordo libero misurata sulla maschera, l'asse usato e il contorno dell'estensione, più un pannello con
gli slider per ogni unghia. «Stampa valori» scrive in console la tabella da incollare in `index.html`.
Se cambi `asse`, metti lo stesso valore in `_angoli` di `poligoni/mano.json` e rifai la mano (la pelle ricostruita
sotto la punta segue quell'asse).

## Correggere i contorni della mano

Con l'editor si può aprire `tools/mano-2d/foto/Base-Mano.webp` insieme a `tools/mano-2d/poligoni/mano.json` («Apri JSON»),
spostare i punti e riscaricare il file. Poi si rifà la mano come sopra.

## Galleria «Idee»

```
python3 tools/mano-2d/galleria.py esempi/
python3 tools/mano-2d/embed.py
```

Ridimensiona le foto (lato lungo 1400 px), le converte in webp all'80%, crea le miniature in
`assets/esempi/mini/` e toglie i dati EXIF. Se la cartella `assets/esempi/` non c'è, l'app nasconde la sezione.

## Screenshot di verifica

Serve Node con Playwright (`require('playwright')`) e Pillow. La griglia a ~300% (7 forme × Media/Lunga/Extra lunga,
più una riga con gli assi di `?debug=1`) si rifà così:

```
python3 tools/mano-2d/verifica/griglia.py jobs  /tmp/griglia mignolo
node    tools/mano-2d/verifica/app.js /tmp/griglia/jobs.json
python3 tools/mano-2d/verifica/griglia.py monta /tmp/griglia mignolo
```

Al posto di `mignolo` si può dare `indice,medio,anulare,mignolo`. Per il mignolo esce anche la vista sul dito intero.
`app.js` serve il repo come `http://app.local/` e accetta job con passi `eval`, `wait`, `shot`, `png` (un dataURL salvato
su file, per esempio da `__ramona.engine._hand._debug.shot(cx, cy, scala, w, h, conUI)`), `tap`, `click`.

## Pubblicare

Va caricata tutta la cartella: `index.html` **e** `assets/`. La cartella `tools/` non serve all'app.
