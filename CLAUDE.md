# Ramona Nails – note per Claude

Web app in un solo file (`index.html`) per scegliere colori, forme, lunghezze e decorazioni delle unghie su una
foto vera di mano, poi mandare la scelta su WhatsApp. La usano Ramona e le clienti, quasi sempre da telefono.
Si parla in italiano con Victor: risposte brevi, prima il risultato.

## Regole di Victor (valgono sempre)

- **Non pubblicare nulla senza il suo ok.** GitHub Pages pubblica da `main`
  (https://victor2004-work.github.io/ramona-nails/). Prima gli mostri gli screenshot, poi aspetti l'ok.
  Vale per ogni correzione ("mostrami gli screenshot prima di pubblicare").
- Si lavora sul branch `claude/project-thread-eewjay`. Pubblicare = portare quel branch su `main`
  (fast-forward, nessuna PR) solo dopo l'ok. Ricordargli che per pubblicare a mano serve tutta la cartella
  (`index.html` + `assets/`), non solo l'HTML.
- Realismo prima di tutto.
- Non cambiano: domande iniziali, console a tab, ordine delle opzioni, riepilogo, WhatsApp, «Salva immagine»,
  stile, layout mobile.
- Solo la foto base sta in base64 dentro `index.html`; la galleria «Idee» è in `assets/esempi/` (webp, miniature, lazy).
- Le foto Idee restano solo riferimento: niente pulsante «Prova sul modello» (provato e tolto su sua richiesta).
- Pollice: nella foto è di taglio, non si simula. Victor aggiungerà `thumb.webp` (procedura in `tools/mano-2d/README.md`);
  fino ad allora nel riepilogo il pollice «segue le stesse scelte».
- Misure di riferimento (storie IG IMG_6133–6152 tra le foto esempi): «long nails» = Lunga dell'app;
  «short nails» tra Corta e Media, più vicine a Corta. La lunghezza naturale nella foto = Corta.
- Punte: verso la fine l'unghia si restringe un po' (non «a pala»), per tutte le forme.
- Asse di ogni unghia parallelo al dito, estensione simmetrica, taglio perpendicolare all'asse.
- Estensione = continuazione del corpo dell'unghia: alla giunzione stessa direzione e stessa larghezza, lati senza
  scalino. Per seguire il dito solo una rotazione graduale di pochi gradi lungo l'estensione, mai di colpo.
  Il mignolo è di scorcio: l'estensione va accorciata come l'unghia, e il mignolo è il dito più corto.
- Se una correzione non riesce dopo 2 tentativi, dirglielo e proporre alternative.

## Stato al 29/12/2026

- `main` (pubblicato) = `486d800`: mano 2D fotorealistica, cuticole corrette, punte che si restringono.
- Branch = `5288c6c` + note e strumenti: assi delle unghie paralleli al dito, estensioni simmetriche, bordo libero più
  morbido e traslucido, nail art con riflesso del top coat e piccola ombra, modalità `?debug=1`.
  Victor ha **approvato** indice, medio, anulare, bordo libero e fiori. **Non pubblicato** perché il mignolo non è approvato.
- **Problema aperto: il mignolo.**
  - Primo giro (asse −48°): piega visibile alla giunzione, perché il corpo dell'unghia va a circa −33° e l'estensione
    partiva ~15° diversa; contorno della maschera irregolare.
  - Tentativo 1 (`5288c6c`): contorno pulito (inviluppo convesso + Fourier), asse −32° (direzione dei lati), curva −7°
    graduale oltre il bordo libero, lunghezza 0,85. Il 25/12 Victor ha risposto «no non va ancora bene» senza dire
    cosa, e ha chiesto il link del debug per regolarlo lui con gli slider:
    https://raw.githack.com/victor2004-work/ramona-nails/5288c6c4c43b9d94976b3e8c43477688f7327ab9/index.html?debug=1
  - Prossimo passo: chiedergli cosa non va (o la tabella di «Stampa valori»), applicarla, rifare la griglia a 300%
    (7 forme × Media/Lunga/Extra lunga + vista sul dito intero) e mandargli le immagini. È il tentativo 2: se non basta,
    proporre alternative (es. estensione dritta a −33° senza curva; mignolo più corto; ritoccare l'unghia del mignolo
    nella foto o ridisegnarne il contorno con `tools/mask-editor.html`; un'altra foto base con il mignolo meno di scorcio).
  - Misure: linea cuticola → bordo libero −33,4°; lati dell'unghia (contorno pulito) −32°; falange distale circa −30°;
    dito intero (falange media) circa −50°. La direzione del dito dalla maschera della pelle non è affidabile (le dita si toccano).

## Tecnica

- Configurazione in cima a `index.html` (primo `<script>`): numero WhatsApp, colori, opzioni e la tabella
  `GEOMETRIA_UNGHIE` (`asse`, `curva`, `sposta`, `largh`, `lung` per indice, medio, anulare, mignolo).
  Valori attuali: indice −33, medio −41, anulare −45, mignolo −32 con curva −7 e lung 0,85.
  Se cambia `asse`, stesso valore in `_angoli` di `tools/mano-2d/poligoni/mano.json` e rifare la mano.
- `?debug=1`: contorno vero, linea cuticola → bordo libero, asse usato, contorno dell'estensione, pannello con slider
  per dito e «Stampa valori» (console + appunti).
- Motore: `tools/mano-2d/engine.js`, incorporato in `index.html` tra `/*@@MOTORE-FOTO@@*/` e `/*@@FINE-MOTORE-FOTO@@*/`.
  Dopo ogni modifica: `python3 tools/mano-2d/embed.py` (con `--pollice nessuno` finché il pollice non c'è).
  `window.__ramona = {state, engine, mode, setPhase, sync}` per gli script di prova.
- Asset: `tools/mano-2d/build_assets.py` sulla foto `tools/mano-2d/foto/Base-Mano.webp` (1440×1800). Comandi in
  `tools/mano-2d/README.md`.
- Screenshot di verifica: `tools/mano-2d/verifica/` (harness Playwright + griglia a 300%), istruzioni nel README.
- Contorno del mignolo prima della pulizia: `git show 7129d9e:tools/mano-2d/poligoni/mano.json`.
- Vecchia mano 3D (abbandonata il 20/12): commit `80ed190` di questo branch.
- Punti deboli noti: perlato un po' «aerografato», nude troppo coprente, velocità da provare su un telefono vero.
