# Raccolta differenziata San Cipriano Po, 2027

App in `raccolta/`: solo HTML, CSS e JavaScript, installabile e funzionante offline.

- `raccolta/calendar.json`: data di ritiro -> rifiuti. Lista vuota = nessun ritiro.
- `estrai.py IMMAGINE [--scrivi]`: confronta le due letture del calendario stampato e rigenera `calendar.json`.
- `node --test tools/raccolta/logica.test.mjs`: test delle regole.
- Per provare un'ora qualsiasi: `raccolta/?ora=2027-01-05T20:00` (ora di Roma).
- Se si aggiungono o rinominano file dell'app, aggiornare l'elenco `FILE` in `raccolta/sw.js`.
