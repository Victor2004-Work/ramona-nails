"""Calendario 2027 di San Cipriano Po: due letture indipendenti, poi raccolta/calendar.json.

Uso: python3 tools/raccolta/estrai.py IMMAGINE [--scrivi]

Lettura 1: testo delle celle, trascritto a occhio mese per mese (LETTURA_TESTO).
Lettura 2: colore di fondo di ogni cella, misurato sui pixel dell'immagine.
Se le due letture non coincidono in tutte le 365 celle, non viene scritto nulla.
"""
import calendar, json, sys
from pathlib import Path
from PIL import Image

NOMI = {"U": "UMIDO", "I": "INDIFFERENZIATO", "C": "CARTA", "P": "PLASTICA", "V": "VERDE"}

# Una lettera per giorno, dal giorno 1; "." = cella vuota.
LETTURA_TESTO = [
    ".....UICU...UIPU...UICU...UIPU.",
    "..UICU...UIPU...UICU...UIPU.",
    "..UICU..VUIPU...UICU..VUIPU...U",
    "ICU..VUIPU...UICU..VUIPU...UIC",
    "...VUIPU...UICU..VUIPU...UICU..",
    "VUIPU...UICU..VUIPU...UICU..VU",
    "IPU...UICU..VUIPU...UICU..VUIPU",
    "...UICU..VUIPU...UICU..VUIPU...",
    "UICU..VUIPU...UICU..VUIPU...UI",
    "CU..VUIPU...UICU..VUIPU...UICU.",
    ".VUIPU...UICU..VUIPU...UICU..V",
    "UIPU...UICU...UIPU...UIC..U.UIP",
]

# Geometria dell'immagine 1179x1620: x (inizio, fine) delle celle di ogni mese,
# y del bordo alto del giorno 1 e del bordo basso del giorno 31.
X = [(73, 186), (215, 327), (357, 469), (498, 611), (640, 753), (781, 894),
     (75, 191), (222, 338), (369, 485), (515, 632), (662, 779), (808, 925)]
Y = [(122.5, 664), (940, 1497)]

# Colori presi dalla legenda stampata, compresa la voce doppia.
LEGENDA = {"I": (217, 217, 217), "C": (219, 240, 252), "P": (255, 255, 204),
           "U": (240, 178, 10), "V": (217, 242, 208), ".": (255, 255, 255)}


def lettura_colore(im):
    mesi, peggiore = [], 0
    for m in range(12):
        y0, y1 = Y[m // 6]
        passo = (y1 - y0) / 31
        x1 = X[m][1]
        riga = ""
        for g in range(calendar.monthrange(2027, m + 1)[1]):
            cy = round(y0 + passo * (g + .5))
            # Meta' destra della cella: li' non c'e' mai testo.
            px = [im.getpixel((x, y)) for x in range(x1 - 40, x1 - 6) for y in range(cy - 3, cy + 4)]
            media = [sum(p[i] for p in px) / len(px) for i in range(3)]
            dist = sorted((sum((a - b) ** 2 for a, b in zip(media, c)) ** .5, k) for k, c in LEGENDA.items())
            assert dist[0][0] < 12 and dist[1][0] > 2 * dist[0][0], f"colore dubbio {g+1}/{m+1}: {media} {dist[:2]}"
            peggiore = max(peggiore, dist[0][0])
            riga += dist[0][1]
        mesi.append(riga)
    print(f"scarto di colore massimo dalla legenda: {peggiore:.1f}")
    return mesi


im = Image.open(sys.argv[1]).convert("RGB")
assert im.size == (1179, 1620), im.size
colore = lettura_colore(im)
diversi = 0
for m, (a, b) in enumerate(zip(LETTURA_TESTO, colore), 1):
    assert len(a) == len(b) == calendar.monthrange(2027, m)[1], (m, len(a), len(b))
    for g, (x, y) in enumerate(zip(a, b), 1):
        if x != y:
            diversi += 1
            print(f"DIVERSO {g}/{m}: testo={x} colore={y}")
    print(f"{m:2} {b} " + " ".join(f"{k}={b.count(k)}" for k in "UICPV"))
print("celle diverse:", diversi, "su", sum(map(len, colore)))
if diversi:
    sys.exit(1)
if "--scrivi" in sys.argv:
    voci = [f'  "2027-{m:02}-{g:02}": {json.dumps([NOMI[c]] if c != "." else [])}'
            for m, r in enumerate(LETTURA_TESTO, 1) for g, c in enumerate(r, 1)]
    Path(__file__).parents[2].joinpath("raccolta/calendar.json").write_text("{\n" + ",\n".join(voci) + "\n}\n")
    print("scritto raccolta/calendar.json")
