import sys, math, numpy as np
from PIL import Image
from scipy import ndimage
COLS = {'pollice':(255,0,0),'indice':(0,255,0),'medio':(0,0,255),'anulare':(255,255,0),'mignolo':(255,0,255)}
def edges_along(P, u, n, s_vals, tol=0.7):
    s = P@u; l = P@n; out=[]
    for v in s_vals:
        m = np.abs(s-v) < tol
        out.append((v, l[m].min(), l[m].max()) if m.sum() >= 2 else (v, np.nan, np.nan))
    return np.array(out)
def analyze(path):
    im = np.asarray(Image.open(path).convert('RGB')).astype(int)
    black = (im.sum(2) < 60); lab, nl = ndimage.label(black)
    res = {}
    for k, c in COLS.items():
        F = (np.abs(im-np.array(c)).sum(2) < 40)
        if F.sum() < 200: continue
        Fd = ndimage.binary_dilation(F, iterations=4)
        cnt = np.bincount(lab[Fd & black], minlength=nl+1); cnt[0] = 0
        if cnt.max() == 0: continue
        Nm = lab == cnt.argmax()
        ys, xs = np.nonzero(Nm); NP = np.c_[xs, ys].astype(float); nc = NP.mean(0)
        u = np.linalg.svd(NP-nc, full_matrices=False)[2][0]
        fy, fx = np.nonzero(F); FP = np.c_[fx, fy].astype(float); fc = FP.mean(0)
        if (nc-fc)@u < 0: u = -u
        n = np.array([-u[1], u[0]])
        sN = NP@u; base = sN.min()
        # finger width at the nail base
        e0 = edges_along(FP, u, n, [base-3])[0]; W = e0[2]-e0[1]
        # distal finger midline: from base-1.6W to base-0.15W
        S = np.arange(base-1.6*W, base-0.15*W, 1.0); E = edges_along(FP, u, n, S); E = E[~np.isnan(E[:,1])]
        mid = (E[:,1]+E[:,2])/2; A = np.polyfit(E[:,0], mid, 1)  # lateral = a*s + b
        ang_d = math.degrees(math.atan(A[0]))
        # whole finger midline (from 25% of finger length above its base up to nail base)
        sF = FP@u; S2 = np.arange(sF.min() + 0.25*(base-sF.min()), base-0.15*W, 1.0); E2 = edges_along(FP, u, n, S2); E2 = E2[~np.isnan(E2[:,1])]
        mid2 = (E2[:,1]+E2[:,2])/2; A2 = np.polyfit(E2[:,0], mid2, 1); ang_w = math.degrees(math.atan(A2[0]))
        # nail center at 25% into the nail
        En = edges_along(NP, u, n, [base + 0.25*W])[0]; ncen = (En[1]+En[2])/2; nw = En[2]-En[1]
        off = (ncen - np.polyval(A, base + 0.25*W))/W*100
        res[k] = dict(ang_nail_vs_distal=ang_d, ang_nail_vs_finger=ang_w, offset_pct=off, nail_w_pct=nw/W*100, finger_w_px=W)
    return res
if __name__ == '__main__':
    for p in sys.argv[1:]:
        r = analyze(p); print(p)
        for k, m in r.items():
            print('  %-8s nail vs distal axis %+5.1f°  vs whole finger %+5.1f°  centre offset %+5.1f%% of width  nail width %4.0f%%' % (k, m['ang_nail_vs_distal'], m['ang_nail_vs_finger'], m['offset_pct'], m['nail_w_pct']))
