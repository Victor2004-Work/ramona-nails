import sys
from PIL import Image, ImageDraw, ImageFont
# usage: cropsheet.py out cols size frac label=path...
out, cols, size, frac = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), float(sys.argv[4])
items = [a.split('=',1) for a in sys.argv[5:]]
rows = (len(items)+cols-1)//cols; lh = 24
W = Image.new('RGB', (cols*size, rows*(size+lh)), 'white'); d = ImageDraw.Draw(W)
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 16)
for i,(lab,p) in enumerate(items):
    r,c = divmod(i,cols); im = Image.open(p).convert('RGB'); w,h = im.size; s = min(w,h)*frac
    cx, cy = w/2, h/2
    im = im.crop((int(cx-s/2), int(cy-s/2), int(cx+s/2), int(cy+s/2))).resize((size,size), Image.LANCZOS)
    W.paste(im, (c*size, r*(size+lh)+lh)); d.text((c*size+6, r*(size+lh)+3), lab, fill='black', font=font)
W.save(out)
