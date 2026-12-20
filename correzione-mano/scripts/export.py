import sys, json, numpy as np
sys.path.insert(0,'/tmp/work/scripts')
import hm
def export(d, name, outdir='/tmp/work/view'):
    pos = d['pos']; idx = d['idx']
    # recompute smooth normals for clay comparisons too
    json.dump({'pos': np.round(pos,6).ravel().tolist(), 'nor': np.round(d['nor'],4).ravel().tolist(),
               'uv': np.round(d['uv'],6).ravel().tolist(), 'idx': idx.ravel().tolist()}, open(f'{outdir}/{name}.json','w'))
    open(f'{outdir}/{name}_tex.jpg','wb').write(d['tex']); open(f'{outdir}/{name}_nrm.jpg','wb').write(d['nrm'])
if __name__ == '__main__':
    for v in sys.argv[1:]:
        export(hm.load(f'/tmp/work/versions/{v}.html'), v)
