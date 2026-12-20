import sys, json; sys.path.insert(0,'/tmp/work/scripts')
from metrics import *
COLS = np.array([[1,0,0],[0,1,0],[0,0,1],[1,1,0],[1,0,1]],float); PALM = np.array([0,1,1.])
def id_colors(o_index_of_vertex, G):
    n = len(o_index_of_vertex); col = np.tile(PALM,(n,1))
    for fi,k in enumerate(NAMES):
        f = G[fi][o_index_of_vertex]; col[f < FLEN[k]] = COLS[fi]
    return col
def export_ids(name, pos, idx, oi, G):
    col = id_colors(oi, G)
    json.dump({'pos': np.round(pos,6).ravel().tolist(), 'nor': np.zeros(pos.size).tolist(), 'uv': np.zeros(len(pos)*2).tolist(), 'idx': np.asarray(idx).ravel().tolist(), 'col': col.ravel().tolist()}, open(f'/tmp/work/view/{name}.json','w'))
    import shutil; shutil.copy('/tmp/work/view/orig_tex.jpg', f'/tmp/work/view/{name}_tex.jpg'); shutil.copy('/tmp/work/view/orig_nrm.jpg', f'/tmp/work/view/{name}_nrm.jpg')
if __name__ == '__main__':
    o = load_orig(); G = np.load('/tmp/work/orig_geod.npy'); al = np.load('/tmp/work/align_palm.npz')
    export_ids('ids_orig', al['s']*o['pos']@al['R'].T+al['t'], o['idx'], np.arange(len(o['pos'])), G)
    for v in V:
        d = hm.load(f'/tmp/work/versions/{v}.html'); export_ids('ids_'+v, d['pos'], d['idx'], uvmap(o,d), G)
