"""Griglia di verifica a ~300%: 7 forme x Media/Lunga/Extra lunga (+ riga con gli assi di ?debug=1).

    python3 tools/mano-2d/verifica/griglia.py jobs  OUT_DIR [dita]   # scrive OUT_DIR/jobs.json
    node    tools/mano-2d/verifica/app.js OUT_DIR/jobs.json           # rende le tessere PNG
    python3 tools/mano-2d/verifica/griglia.py monta OUT_DIR [dita]    # monta OUT_DIR/griglia_<dito>.jpg

dita: elenco separato da virgole (indice,medio,anulare,mignolo); predefinito: mignolo.
Per il mignolo rende anche la vista sul dito intero (Lunga ed Extra lunga): OUT_DIR/dito_mignolo.jpg.
Le inquadrature (centro x, y e scala in pixel della foto) sono in CEN.
"""
import json, os, sys

SET = ("(function(){var s=__ramona.state; s.applica='tutte'; s.sel=[]; s.nails.forEach(function(n){Object.assign(n,%s)});"
       " __ramona.sync(); document.getElementById('stageHint').classList.add('hide'); return 1})()")
BASE = {"len": "s", "forma": "squoval", "colore": "#C24E6A", "finish": "lucido", "decor": "nessuno", "punta": "#FFFFFF", "art": "nessuna"}
FORME = ["quadrata", "squoval", "ovale", "tonda", "mandorla", "ballerina", "stiletto"]
LUNG = ["m", "l", "xl"]
NOMI = {"m": "Media", "l": "Lunga", "xl": "Extra lunga", "dbg": "Extra lunga + assi"}
CEN = {"indice": (410, 930, 0.95), "medio": (505, 1115, 1.0), "anulare": (605, 1280, 1.05), "mignolo": (735, 1440, 1.2)}
DITO_MIGNOLO = (880, 1300, 0.6)
TW, TH = 480, 600


def cfg(**k):
    d = dict(BASE); d.update(k); return json.dumps(d)


def shot(cx, cy, s, ui):
    return "__ramona.engine._hand._debug.shot(%g,%g,%g,%d,%d,%s)" % (cx, cy, s, TW, TH, "true" if ui else "false")


def jobs(out, dita):
    steps = [{"eval": "__ramona.setPhase('config')"}, {"wait": 2500}, {"eval": "__ramona.engine._hand.setDebug(false)"}]
    for f in FORME:
        for ln in LUNG:
            steps += [{"eval": SET % cfg(forma=f, len=ln)}, {"wait": 500}]
            for k in dita:
                x, y, s = CEN[k]
                steps.append({"png": shot(x, y, s, False), "out": os.path.join(out, "g_%s_%s_%s.png" % (k, f, ln))})
            if "mignolo" in dita and ln in ("l", "xl"):
                x, y, s = DITO_MIGNOLO
                steps.append({"png": shot(x, y, s, False), "out": os.path.join(out, "g_mignolo_%s_%s_dito.png" % (f, ln))})
            if ln == "xl":
                steps.append({"eval": "__ramona.engine._hand.setDebug(true)"})
                for k in dita:
                    x, y, s = CEN[k]
                    steps.append({"png": shot(x, y, s, True), "out": os.path.join(out, "g_%s_%s_dbg.png" % (k, f))})
                steps.append({"eval": "__ramona.engine._hand.setDebug(false)"})
    p = os.path.join(out, "jobs.json")
    json.dump([{"w": 390, "h": 844, "dpr": 2, "q": "?debug=1", "steps": steps}], open(p, "w"))
    print(p)


def monta(out, dita):
    from PIL import Image, ImageDraw, ImageFont
    try:
        F = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 24)
        F2 = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 34)
    except OSError:
        F = F2 = ImageFont.load_default()

    def foglio(nome, righe, file_di, titolo):
        top = 60
        W = Image.new("RGB", (TW * len(FORME), top + TH * len(righe)), (250, 246, 244)); d = ImageDraw.Draw(W)
        d.text((12, 12), titolo, fill=(90, 40, 55), font=F2)
        for r, ln in enumerate(righe):
            for c, f in enumerate(FORME):
                im = Image.open(file_di(f, ln)).convert("RGB"); dd = ImageDraw.Draw(im)
                lab = "%s · %s" % ("Ballerina/coffin" if f == "ballerina" else f.capitalize(), NOMI[ln])
                dd.rectangle([0, 0, TW, 36], fill=(0, 0, 0)); dd.text((8, 5), lab, fill=(255, 255, 255), font=F)
                W.paste(im, (c * TW, top + r * TH))
        p = os.path.join(out, nome); W.save(p, quality=88); print(p)

    for k in dita:
        foglio("griglia_%s.jpg" % k, LUNG + ["dbg"],
               lambda f, ln: os.path.join(out, "g_%s_%s_%s.png" % (k, f, ln)), "%s – ingrandimento ~300%%" % k.upper())
    if "mignolo" in dita:
        foglio("dito_mignolo.jpg", ["l", "xl"],
               lambda f, ln: os.path.join(out, "g_mignolo_%s_%s_dito.png" % (f, ln)), "MIGNOLO – dito intero")


if __name__ == "__main__":
    cmd, out = sys.argv[1], sys.argv[2]
    dita = sys.argv[3].split(",") if len(sys.argv) > 3 else ["mignolo"]
    os.makedirs(out, exist_ok=True)
    {"jobs": jobs, "monta": monta}[cmd](out, dita)
