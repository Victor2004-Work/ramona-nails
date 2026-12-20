import sys; sys.path.insert(0,'/tmp/work/scripts')
from common import *; from geo import *
from rings import NAMES
def build(cur_path='/tmp/work/versions/17cc7db.html'):
    o = load_orig(); cur = hm.load(cur_path); mp = uvmap(o, cur)
    al = np.load('/tmp/work/align_palm.npz')
    O = al['s']*o['pos'][mp]@al['R'].T + al['t']; C = cur['pos'].copy()
    g = weld_groups(o['pos'][mp], 1e-4); n = g.max()+1
    def collapse(X): Y=np.zeros((n,3)); c=np.zeros(n); np.add.at(Y,g,X); np.add.at(c,g,1); return Y/c[:,None]
    Ow, Cw = collapse(O), collapse(C)
    F = g[cur['idx']]
    Gw = np.zeros((5,n)); G = np.load('/tmp/work/orig_geod.npy')
    for i in range(5): Gw[i][g] = G[i][mp]
    return dict(o=o, cur=cur, mp=mp, O=O, C=C, g=g, n=n, Ow=Ow, Cw=Cw, F=F, Gw=Gw)
