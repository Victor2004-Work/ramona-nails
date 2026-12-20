import numpy as np
def plane_section(X, F, p0, n, keep=None):
    d = (X - p0) @ n
    sgn = d[F] > 0
    cut = sgn.any(1) & ~sgn.all(1)
    if keep is not None: cut &= keep[F].any(1)
    T = F[cut]; segs = []
    for tri in T:
        pts = []
        for a, b in ((0,1),(1,2),(2,0)):
            i, j = tri[a], tri[b]
            if (d[i] > 0) != (d[j] > 0):
                t = d[i]/(d[i]-d[j]); pts.append(X[i] + t*(X[j]-X[i]))
        if len(pts) == 2: segs.append(pts)
    return np.array(segs) if segs else np.zeros((0,2,3))
def loop_near(segs, p0, rmax):
    if len(segs) == 0: return segs
    mid = segs.mean(1); keep = np.linalg.norm(mid-p0, axis=1) < rmax
    return segs[keep]
def centroid(segs):
    L = np.linalg.norm(segs[:,1]-segs[:,0], axis=1); mid = segs.mean(1)
    return (mid*L[:,None]).sum(0)/L.sum()
def finger_centerline(X, F, f, flen, n_iter=3, step=0.08, rmax=0.22):
    """X welded positions (app units), f geodesic from tip (orig units). Returns s (from tip), centers, dirs, extents"""
    fin = f < flen + 1.0
    # initial axis from slab centroids
    lv = np.linspace(0.5, flen-0.3, 12)
    C0 = np.array([X[(f > a-0.25)&(f < a+0.25)].mean(0) for a in lv])
    tip = X[f < 0.15].mean(0)
    for it in range(n_iter):
        # resample polyline at uniform spacing
        P = np.vstack([tip, C0]); seg = np.linalg.norm(np.diff(P,axis=0),axis=1); s = np.r_[0, np.cumsum(seg)]
        S = np.arange(step*1.5, s[-1], step)
        Cs = np.array([np.interp(S, s, P[:,c]) for c in range(3)]).T
        D = np.gradient(Cs, axis=0); D /= np.linalg.norm(D,axis=1,keepdims=True)
        # smooth directions
        Ds = D.copy()
        for i in range(len(D)): Ds[i] = D[max(0,i-2):i+3].mean(0)
        Ds /= np.linalg.norm(Ds,axis=1,keepdims=True)
        newC=[]; ext=[]
        for c, n in zip(Cs, Ds):
            sg = loop_near(plane_section(X, F, c, n, keep=fin), c, rmax)
            if len(sg) < 4: newC.append(c); ext.append((np.nan,np.nan)); continue
            cc = centroid(sg); newC.append(cc)
            pts = sg.reshape(-1,3) - cc
            ext.append((pts, n))
        C0 = np.array(newC); tip = tip
    return S, C0, Ds, ext
