"""Prepara la galleria "Idee": ridimensiona le foto (lato lungo max 1400 px), le converte in webp ~80%,
crea le miniature e toglie i dati EXIF (posizione GPS ecc.).

uso (dalla cartella del progetto):  python3 tools/mano-2d/galleria.py esempi/
poi:                                python3 tools/mano-2d/embed.py   (aggiorna l'elenco dentro index.html)"""
import os, sys, json
from PIL import Image, ImageOps
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, 'esempi')
dst = os.path.join(ROOT, 'assets', 'esempi'); os.makedirs(os.path.join(dst, 'mini'), exist_ok=True)
orig = {}
for f in sorted(os.listdir(src)):
    if not f.lower().endswith(('.jpg', '.jpeg', '.png', '.webp', '.heic')): continue
    try: im = ImageOps.exif_transpose(Image.open(os.path.join(src, f))).convert('RGB')
    except Exception as e: print('salto', f, e); continue
    name = os.path.splitext(f)[0]; w, h = im.size; s = min(1.0, 1400 / max(w, h))
    big = im.resize((round(w * s), round(h * s)), Image.LANCZOS) if s < 1 else im
    big.save(os.path.join(dst, name + '.webp'), 'WEBP', quality=80, method=6)
    t = im.copy(); t.thumbnail((420, 420), Image.LANCZOS); t.save(os.path.join(dst, 'mini', name + '.webp'), 'WEBP', quality=72, method=6)
    orig[name] = f
json.dump(orig, open(os.path.join(dst, 'originali.json'), 'w'), indent=0)
print(len(orig), 'foto pronte in', dst)
