# usage: sheet.py out.png cols size  label1=path1 label2=path2 ...
import sys
from PIL import Image, ImageDraw, ImageFont
out, cols, size = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
items = [a.split('=',1) for a in sys.argv[4:]]
rows = (len(items)+cols-1)//cols; lh = 24
W = Image.new('RGB', (cols*size, rows*(size+lh)), 'white'); d = ImageDraw.Draw(W)
try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 16)
except Exception: font = ImageFont.load_default()
for i,(lab,p) in enumerate(items):
    r,c = divmod(i,cols)
    if p != '-':
        im = Image.open(p).convert('RGB'); im.thumbnail((size,size)); W.paste(im, (c*size, r*(size+lh)+lh))
    d.text((c*size+6, r*(size+lh)+3), lab, fill='black', font=font)
W.save(out)
