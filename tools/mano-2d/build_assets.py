"""Pipeline: foto + contorni delle unghie -> asset per il motore foto 2D (JSON con immagini base64).

uso:  python3 build_assets.py FOTO POLIGONI.json CARTELLA_USCITA [--focus x0,y0,x1,y1]

POLIGONI.json (lo scarica tools/mask-editor.html):
  { "indice": [[x,y],...], "medio": [...], ...,      # una chiave per unghia: pollice, indice, medio, anulare, mignolo
    "_escludi": [[[x,y],...]],                       # facoltativo: zone da non ricolorare (es. un pollice di taglio)
    "_angoli": {"indice": -24, ...} }                # facoltativo: direzione dell'unghia in gradi (verso la punta)
Senza _angoli la direzione viene stimata dalla forma dell'unghia (va bene se la punta è verso il basso).
Uscita: asset.json (da incorporare con embed.py) + immagini di controllo."""
import sys, os, json, base64, io, argparse, numpy as np, cv2
np.seterr(divide="ignore", invalid="ignore")
from PIL import Image
ap = argparse.ArgumentParser(); ap.add_argument('foto'); ap.add_argument('poligoni'); ap.add_argument('uscita'); ap.add_argument('--focus', default='')
args = ap.parse_args(); photo, polyf, outd = args.foto, args.poligoni, args.uscita
os.makedirs(outd, exist_ok=True)
def raster_soft(poly, H, W, ss=4, blur=0.6):
    P = (np.array(poly)*ss).round().astype(np.int32)
    big = np.zeros((H*ss, W*ss), np.uint8); cv2.fillPoly(big, [P], 255, lineType=cv2.LINE_8)
    m = cv2.resize(big.astype(np.float32)/255, (W,H), interpolation=cv2.INTER_AREA)
    if blur: m = cv2.GaussianBlur(m, (0,0), blur)
    return m
img = cv2.imread(photo); H,W = img.shape[:2]
polys = json.load(open(polyf))
NAMES = [k for k in ['pollice','indice','medio','anulare','mignolo'] if k in polys and not k.startswith('_')]
excl = polys.get('_escludi', [])          # unghie visibili ma non modificabili (es. pollice di taglio)
lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32); L = lab[...,0]*100/255
Y,X = np.mgrid[0:H,0:W].astype(np.float32)

def pca_angle(P):
    P = np.array(P, float); q = P - P.mean(0); w, V = np.linalg.eigh(q.T @ q); ax = V[:, 1]
    if ax[1] < 0: ax = -ax                      # verso il basso della foto (punta in basso)
    return float(np.degrees(np.arctan2(ax[0], ax[1])))
def fit_frame(P, guess, span=2):
    P = np.array(P); best=None
    for ang in np.radians(np.arange(guess-span, guess+span+0.1, 0.5)):
        d = np.array([np.sin(ang), np.cos(ang)]); n = np.array([d[1], -d[0]])
        t = P@d; s = P@n; t0,t1 = t.min(), t.max(); Ln = t1-t0
        bins = np.linspace(t0+0.25*Ln, t0+0.8*Ln, 12); lt=[];ls=[];rt=[];rs=[]
        for a,b in zip(bins[:-1],bins[1:]):
            m=(t>=a)&(t<b)
            if m.sum()<2: continue
            ss=s[m]; tt=t[m]; lt.append(tt[np.argmin(ss)]); ls.append(ss.min()); rt.append(tt[np.argmax(ss)]); rs.append(ss.max())
        pl=np.polyfit(lt,ls,1); pr=np.polyfit(rt,rs,1)
        res = np.std(np.array(ls)-np.polyval(pl,lt)) + np.std(np.array(rs)-np.polyval(pr,rt))
        cost = res + 8*abs(pl[0]+pr[0]) + 0.02*abs(np.degrees(ang)-guess)
        if best is None or cost<best[0]: best=(cost,ang,d,n,t0,t1,pl,pr)
    _,ang,d,n,t0,t1,pl,pr = best
    return dict(d=d.tolist(), n=n.tolist(), t0=float(t0), t1=float(t1), pl=[float(x) for x in pl], pr=[float(x) for x in pr])
VF = 0.8   # larghezza 'congelata' oltre questo punto (estensioni parallele)
def uv_of(f, Xa, Ya):
    d=f['d']; n=f['n']; t = Xa*d[0]+Ya*d[1]; s = Xa*n[0]+Ya*n[1]
    v = (t-f['t0'])/(f['t1']-f['t0']); tt = np.minimum(t, f['t0']+VF*(f['t1']-f['t0']))
    sl = f['pl'][0]*tt+f['pl'][1]; sr = f['pr'][0]*tt+f['pr'][1]
    mid = (sl+sr)/2 + (t-tt)*(f['pl'][0]+f['pr'][0])/2
    return (s-mid)/((sr-sl)/2), v
def feats(u,v,deg=4):
    return np.stack([(u**i)*(v**j) for i in range(deg+1) for j in range(deg+1-i)],-1)
def png_b64(arr, mode):
    b = io.BytesIO(); Image.fromarray(arr, mode).save(b, 'PNG', optimize=True); return base64.b64encode(b.getvalue()).decode()
def webp_b64(arr_bgr, q):
    b = io.BytesIO(); Image.fromarray(cv2.cvtColor(arr_bgr, cv2.COLOR_BGR2RGB)).save(b, 'WEBP', quality=q, method=6); return base64.b64encode(b.getvalue()).decode()

guess = json.load(open(polyf)).get('_angoli', {})
nails = {}; hole_all = np.zeros((H,W),np.uint8); base = img.copy(); rngn = np.random.default_rng(3)
mask_all = np.zeros((H,W),np.float32)
ctrl = img.copy()
for k in NAMES:
    span = 4 if '_punte' in polys else 2          # punte segnate a mano nell'editor: direzione approssimativa
    P = polys[k]; f = fit_frame(P, guess[k], span) if k in guess else fit_frame(P, pca_angle(P), 8)
    m = raster_soft(P, H, W, blur=0.6); mask_all = np.maximum(mask_all, m)
    mb = (m>0.02).astype(np.uint8)
    ys,xs = np.where(m>0.003); x0,x1,y0,y1 = int(xs.min())-2, int(xs.max())+3, int(ys.min())-2, int(ys.max())+3
    u,v = uv_of(f, X[y0:y1,x0:x1], Y[y0:y1,x0:x1]); mm = m[y0:y1,x0:x1]; Lc = L[y0:y1,x0:x1]
    inner = cv2.erode((mm>0.5).astype(np.uint8), np.ones((7,7),np.uint8))>0
    A = feats(u[inner], v[inner]); b = Lc[inner]; w = np.ones_like(b)
    for it in range(8):
        coef,*_ = np.linalg.lstsq(A*w[:,None], b*w, rcond=None)
        r = b - A@coef; sig = 1.4826*np.median(np.abs(r)); w = np.where(r > 1.5*sig, 0.05, 1.0)
    fit = feats(u,v)@coef; resid = Lc - fit
    ramp = np.clip((resid - 2.0)/4.0, 0, 1)
    pos = np.maximum(0, resid - 1.0)*ramp
    N = Lc - pos
    N = cv2.GaussianBlur(N.astype(np.float32), (0,0), 1.6)   # toglie la grana della compressione
    alpha = np.clip(pos/np.maximum(1, 100 - N), 0, 1)
    alpha = cv2.GaussianBlur(alpha, (0,0), 0.5)
    Lref = float(np.percentile(N[inner], 60))
    # natural outline in uv
    Pa = np.array(P); uu, vv = uv_of(f, Pa[:,0], Pa[:,1])
    Lp = f['t1']-f['t0']; tf = f['t0']+VF*Lp; h = (np.polyval(f['pr'], tf) - np.polyval(f['pl'], tf))/2
    maps = np.dstack([np.clip(N*2.55,0,255), np.clip(alpha*255,0,255), np.clip(mm*255,0,255)]).round().astype(np.uint8)
    nails[k] = dict(frame=f, box=[x0,y0,x1-x0,y1-y0], Lp=round(Lp,2), h=round(float(h),2), Lref=round(Lref*2.55,2),
                    uv=np.c_[uu,vv].round(4).tolist(), maps=png_b64(maps,'RGB'))
    if polys.get('_curva', {}).get(k): nails[k]['bend'] = float(polys['_curva'][k])   # estensione che piega verso l'asse del dito
    # --- pelle sotto l'unghia (per "extra corta" e angoli tagliati) ---
    Uf, Vf = uv_of(f, X, Y)
    near = cv2.dilate(mb, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)))*(Vf>0.45).astype(np.uint8)
    far = cv2.dilate(mb, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(23,23)))*(Vf>0.86).astype(np.uint8)*(np.abs(Uf)<1.3).astype(np.uint8)
    mid = cv2.dilate(mb, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(11,11)))*(Vf>0.72).astype(np.uint8)
    hole = np.maximum(np.maximum(near, far), mid)
    ring = cv2.dilate(mb, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(41,41))) & (1-cv2.dilate(mb, cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(17,17))))
    sel = (ring>0)&(lab[...,0]>=np.percentile(lab[...,0][ring>0],50))
    sL,sA,sB = [float(np.median(lab[...,c][sel])) for c in range(3)]
    hh,ww = fit.shape
    patch = np.zeros((hh,ww,3),np.float32); fn = fit*2.55; fm = np.median(fn[inner])
    patch[...,0] = np.clip(sL*fn/fm,0,255); patch[...,1]=sA; patch[...,2]=sB
    nz = cv2.GaussianBlur(rngn.normal(0,1,(hh,ww)).astype(np.float32),(0,0),0.8); patch[...,0] += nz/nz.std()*1.2
    src = base.copy(); src[y0:y1,x0:x1] = cv2.cvtColor(np.clip(patch,0,255).astype(np.uint8), cv2.COLOR_LAB2BGR)
    # extend patch outside crop for the far band: use the nearest crop value
    hy,hx = np.where(hole>0); bx0,bx1,by0,by1 = hx.min()-2,hx.max()+3,hy.min()-2,hy.max()+3
    big = np.zeros((H,W,3),np.float32); bigm = np.zeros((H,W),np.float32)
    big[y0:y1,x0:x1] = src[y0:y1,x0:x1]; bigm[y0:y1,x0:x1] = 1
    if (bx0<x0) or (by0<y0) or (bx1>x1) or (by1>y1):
        # fill outside the crop with inpaint of the patch itself
        tmp = src.copy(); miss = ((hole>0)&(bigm==0)).astype(np.uint8)*255
        tmp = cv2.inpaint(tmp, miss, 5, cv2.INPAINT_TELEA); src = tmp
    base = cv2.seamlessClone(src[by0:by1,bx0:bx1], base, (hole[by0:by1,bx0:bx1]*255).astype(np.uint8), ((bx0+bx1)//2,(by0+by1)//2), cv2.NORMAL_CLONE)
    hole_all |= hole
    cnts,_ = cv2.findContours(mb, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE); cv2.drawContours(ctrl, cnts, -1, (0,255,0), 1)
    print(k, 'Lp %.1f h %.1f Lref %.1f sigma %.2f box %s'%(Lp,h,Lref,sig,nails[k]['box']))

# --- mano / pelle ---
f32 = img.astype(np.float32); chroma = f32[...,2]-(f32[...,1]+f32[...,0])/2
gm = np.full((H,W), cv2.GC_PR_BGD, np.uint8)
fg = (chroma>16).astype(np.uint8); bg = (chroma<6).astype(np.uint8)
gm[(fg>0)] = cv2.GC_PR_FGD; gm[cv2.erode(fg,np.ones((9,9),np.uint8))>0] = cv2.GC_FGD; gm[cv2.erode(bg,np.ones((9,9),np.uint8))>0] = cv2.GC_BGD
gm[mask_all>0.02] = cv2.GC_FGD
small = cv2.resize(img,(W//2,H//2)); ms = cv2.resize(gm,(W//2,H//2),interpolation=cv2.INTER_NEAREST)
bgdM=np.zeros((1,65)); fgdM=np.zeros((1,65)); cv2.grabCut(small, ms, None, bgdM, fgdM, 4, cv2.GC_INIT_WITH_MASK)
hand = cv2.resize((((ms==1)|(ms==3))*255).astype(np.uint8),(W,H),interpolation=cv2.INTER_LINEAR)
n,labc,st,_ = cv2.connectedComponentsWithStats((hand>127).astype(np.uint8)); kk = 1+np.argmax(st[1:,cv2.CC_STAT_AREA])
hand = (labc==kk).astype(np.uint8)
inv = 1-hand; n,labc,st,_ = cv2.connectedComponentsWithStats(inv)
for i in range(1,n):
    x,y,w_,h_,a = st[i]
    if x>0 and y>0 and x+w_<W and y+h_<H: hand[labc==i]=1
hand = cv2.dilate(hand, np.ones((3,3),np.uint8)).astype(np.float32)
hand = cv2.GaussianBlur(hand,(0,0),1.2)
ex = np.zeros((H,W),np.float32)
for P in excl: ex = np.maximum(ex, raster_soft(P,H,W,blur=1.0))
ex = cv2.GaussianBlur(cv2.dilate(ex, np.ones((3,3),np.uint8)),(0,0),0.8)
recolor = np.clip(hand*(1-ex),0,1)                    # pelle + unghie ridisegnate (coperte dal motore)
skin = np.clip(hand*(1-ex)*(1-mask_all),0,1)          # sola pelle (consegna: maschera pelle)
# riferimento pelle (zone illuminate, esclusa ombra e riflessi)
Lk = lab[...,0][skin>0.9]; lo,hi = np.percentile(Lk,[55,90])
selk = (skin>0.9)&(lab[...,0]>=lo)&(lab[...,0]<=hi)
ref = [float(np.median(lab[...,c][selk])) for c in range(3)]
print('skin ref lab(cv)', ref, 'hand frac', (hand>0.5).mean())
cv2.imwrite(outd+'/base_inpainted.png', base)
cv2.imwrite(outd+'/skin_mask.png', (skin*255).astype(np.uint8))
cv2.imwrite(outd+'/recolor_mask.png', (recolor*255).astype(np.uint8))
cv2.imwrite(outd+'/nail_masks.png', (mask_all*255).astype(np.uint8))
for P in excl:
    Pi = np.array(P).round().astype(np.int32); cv2.polylines(ctrl,[Pi],True,(0,200,255),1)
cv2.imwrite(outd+'/ctrl_full.png', ctrl)
if args.focus: focus = [int(v) for v in args.focus.split(',')]
else:   # inquadratura iniziale: le unghie con spazio per le estensioni lunghe
    bx = np.array([nails[k]['box'] for k in nails]); x0 = bx[:,0].min(); y0 = bx[:,1].min(); x1 = (bx[:,0]+bx[:,2]).max(); y1 = (bx[:,1]+bx[:,3]).max()
    m = 0.45*max(x1-x0, y1-y0); focus = [int(max(0,x0-m)), int(max(0,y0-m)), int(min(W,x1+m)), int(min(H,y1+m))]
asset = dict(w=W, h=H, focus=focus, photo=webp_b64(base, 88), recolor=png_b64((recolor*255).astype(np.uint8),'L'),
             skinRef=[round(ref[0]*100/255,2), round(ref[1]-128,2), round(ref[2]-128,2)], nails=nails)
json.dump(asset, open(outd+'/asset.json','w'))
print('asset json KB', len(json.dumps(asset))//1024, 'photo KB', len(asset['photo'])*3//4//1024, 'recolor KB', len(asset['recolor'])*3//4//1024,
      'maps KB', sum(len(v['maps']) for v in nails.values())*3//4//1024)
