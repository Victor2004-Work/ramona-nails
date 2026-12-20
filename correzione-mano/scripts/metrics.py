import sys, math; sys.path.insert(0,'/tmp/work/scripts')
from rings import *
MM = 185/2.7
FLEN = {'pollice':6.0,'indice':8.0,'medio':8.6,'anulare':7.8,'mignolo':6.6}
def cam_basis(ph=1.42, th=-0.1):
    d = np.array([math.sin(ph)*math.sin(th), math.cos(ph), math.sin(ph)*math.cos(th)])
    up = np.array([0,1,0.]); x = np.cross(up, d); x/=np.linalg.norm(x); y = np.cross(d, x)
    return x, y, d
def contour(Q2, ax, nrm, s0, s1, step):
    out=[]
    for s in np.arange(s0, s1, step):
        m = (Q2@ax > s-step) & (Q2@ax < s+step)
        if m.sum() < 3: out.append((s,np.nan,np.nan)); continue
        l = Q2[m]@nrm; out.append((s, l.min(), l.max()))
    return np.array(out)
def turn(c):
    # max turning angle (deg) of a polyline given (s, lateral)
    p = c[~np.isnan(c[:,1])]
    v = np.diff(p, axis=0); a = np.degrees(np.arctan2(v[:,1], v[:,0]))
    return np.abs(np.diff(a))
def finger_metrics(Q, G, o_valid, k, fi):
    x,y,d = cam_basis(); f = G[fi]
    sel = np.where((f < FLEN[k]) & o_valid)[0]
    Q2 = np.c_[Q[sel]@x, Q[sel]@y]*MM
    c = Q2.mean(0); U = np.linalg.svd(Q2-c)[2]; ax = U[0]
    tipc = Q2[(f[sel] < 0.5)].mean(0)
    if (tipc-c)@ax < 0: ax = -ax
    nrm = np.array([-ax[1], ax[0]])
    s = (Q2-c)@ax
    cont = contour(Q2-c, ax, nrm, s.min()+3, s.max()-6, 1.5)
    tl = turn(cont[:,[0,1]]); tr = turn(cont[:,[0,2]])
    width = (cont[:,2]-cont[:,1])
    return dict(axis_deg=math.degrees(math.atan2(-ax[0], ax[1])), kinkL=np.nanmax(tl), kinkR=np.nanmax(tr), wmed=np.nanmedian(width), cont=cont, ax=ax)
