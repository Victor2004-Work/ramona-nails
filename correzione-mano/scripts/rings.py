import sys; sys.path.insert(0,'/tmp/work/scripts')
from common import *
from geo import *
NAMES = ['pollice','indice','medio','anulare','mignolo']
def ring_struct(P, E, f, lv):
    a, b = E[:,0], E[:,1]; fa, fb = f[a], f[b]
    m = (fa-lv)*(fb-lv) < 0
    t = (lv - fa[m])/(fb[m]-fa[m])
    return a[m], b[m], t
def ring_pts(P, rs):
    a,b,t = rs; return P[a] + t[:,None]*(P[b]-P[a])
def finger_rings(o, step=0.2, maxlv=12):
    P = o['pos']; adj, E = adjacency(P, o['idx']); tips = np.load('/tmp/work/orig_tips.npy')
    out = {}
    for k,t in zip(NAMES, tips):
        f = dijkstra(adj, t); R = []
        for lv in np.arange(0.4, maxlv, step):
            rs = ring_struct(P, E, f, lv)
            if len(rs[0]) < 6: continue
            pts = ring_pts(P, rs); c = pts.mean(0); r = np.linalg.norm(pts-c,axis=1)
            if r.max() > 2.2: break
            R.append((lv, rs))
        out[k] = (f, R)
    return out, E
