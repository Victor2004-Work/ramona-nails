"""Incorpora in index.html il motore foto, gli asset della mano (e del pollice) e l'elenco della galleria "Idee".

uso (dalla cartella del progetto):
  python3 tools/mano-2d/embed.py --mano build/mano/asset.json [--pollice build/pollice/asset.json]

- Il motore viene da tools/mano-2d/engine.js.
- La galleria viene letta da assets/esempi/*.webp (con le miniature in assets/esempi/mini/).
- Rilanciarlo è sicuro: sostituisce solo i blocchi tra i segnaposto."""
import argparse, json, os, re, sys
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
ap = argparse.ArgumentParser()
ap.add_argument('--index', default=os.path.join(ROOT, 'index.html'))
ap.add_argument('--mano', help='asset.json della mano (senza: lascia quello che c\'è)')
ap.add_argument('--pollice', help='asset.json del pollice (thumb.webp); "nessuno" per toglierlo')
ap.add_argument('--engine', default=os.path.join(HERE, 'engine.js'))
args = ap.parse_args()

html = open(args.index, encoding='utf-8').read()

def put_json(html, el_id, obj_text):
    pat = re.compile(r'(<script type="application/json" id="%s">)(.*?)(</script>)' % el_id, re.S)
    if not pat.search(html): sys.exit('segnaposto mancante: ' + el_id)
    return pat.sub(lambda m: m.group(1) + obj_text.replace('</', '<\\/') + m.group(3), html, count=1)

def put_block(html, start, end, text):
    i, j = html.find(start), html.find(end)
    if i < 0 or j < 0: sys.exit('segnaposto mancante: ' + start)
    return html[:i + len(start)] + '\n' + text.strip('\n') + '\n' + html[j:]

if args.mano:
    a = json.load(open(args.mano)); html = put_json(html, 'manoAsset', json.dumps(a, separators=(',', ':')))
if args.pollice:
    txt = 'null' if args.pollice == 'nessuno' else json.dumps(json.load(open(args.pollice)), separators=(',', ':'))
    html = put_json(html, 'polliceAsset', txt)

html = put_block(html, '/*@@MOTORE-FOTO@@*/', '/*@@FINE-MOTORE-FOTO@@*/', open(args.engine, encoding='utf-8').read())

gal = []
gdir = os.path.join(ROOT, 'assets', 'esempi')
orig = {}
if os.path.exists(os.path.join(gdir, 'originali.json')): orig = json.load(open(os.path.join(gdir, 'originali.json')))
if os.path.isdir(gdir):
    for f in sorted(os.listdir(gdir)):
        if not f.endswith('.webp'): continue
        mini = os.path.join(gdir, 'mini', f)
        if not os.path.exists(mini): continue
        w, h = Image.open(os.path.join(gdir, f)).size; tw, th = Image.open(mini).size
        gal.append([f[:-5], w, h, tw, th, orig.get(f[:-5], f[:-5] + '.jpeg')])
html = put_block(html, '/*@@GALLERIA@@*/', '/*@@FINE-GALLERIA@@*/',
                 '// [nome, larghezza, altezza, larghezza miniatura, altezza miniatura, file originale]\nvar GALLERIA = ' + json.dumps(gal, separators=(',', ':')) + ';')
open(args.index, 'w', encoding='utf-8').write(html)
print('ok: index.html %d KB, galleria %d foto' % (len(html.encode()) // 1024, len(gal)))
