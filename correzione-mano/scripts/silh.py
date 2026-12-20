import sys, math, json; sys.path.insert(0,'/tmp/work/scripts')
import numpy as np
from PIL import Image
COLS = np.array([[255,0,0],[0,255,0],[0,0,255],[255,255,0],[255,0,255]])
NAMES = ['pollice','indice','medio','anulare','mignolo']
def analyze(path, pxmm, trim0=4, trim1=10):
    im = np.asarray(Image.open(path).convert('RGB')).astype(int)
    res = {}
    for fi,k in enumerate(NAMES):
        m = (np.abs(im-COLS[fi]).sum(2) < 60)
        ys, xs = np.nonzero(m)
        if len(xs) < 100: continue
        P = np.c_[xs, ys].astype(float); c = P.mean(0)
        U = np.linalg.svd(P-c, full_matrices=False)[2]; ax = U[0]
        if ax[1] > 0: ax = -ax   # point up (tip at smaller y)
        nr = np.array([ax[1], -ax[0]])  # to the right in image when ax points up
        s = (P-c)@ax; l = (P-c)@nr
        S = np.arange(s.min()+trim0*pxmm, s.max()-trim1*pxmm, 1.0)
        L=[]; R=[]
        for v in S:
            mm_ = np.abs(s-v) < 0.6
            if mm_.sum()==0: L.append(np.nan); R.append(np.nan); continue
            L.append(l[mm_].min()); R.append(l[mm_].max())
        L=np.array(L); R=np.array(R)
        def kink(e, scale=3.0):
            h = int(scale*pxmm); out = np.zeros(len(e))
            for i in range(h, len(e)-h):
                a1 = math.degrees(math.atan2(e[i]-e[i-h], h)); a2 = math.degrees(math.atan2(e[i+h]-e[i], h)); out[i] = a2-a1
            return out
        kL, kR = kink(L), kink(R)
        res[k] = dict(axis=math.degrees(math.atan2(ax[0], -ax[1])), kinkL=float(np.nanmax(np.abs(kL))), kinkR=float(np.nanmax(np.abs(kR))),
                      kL_at=float((S[np.nanargmax(np.abs(kL))]-S.min())/pxmm), kR_at=float((S[np.nanargmax(np.abs(kR))]-S.min())/pxmm),
                      width=float(np.nanmedian(R-L)/pxmm), wmin=float(np.nanmin((R-L)[int(len(S)*0.3):])/pxmm), length=float((S.max()-S.min())/pxmm))
    return res
