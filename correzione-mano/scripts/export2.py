import sys, json, numpy as np
sys.path.insert(0,'/tmp/work/scripts')
from geo import vertex_normals, weld_groups
def export_mesh(name, pos, nor, uv, idx, tex=None, nrm=None, outdir='/tmp/work/view'):
    json.dump({'pos': np.round(pos,6).ravel().tolist(), 'nor': np.round(nor,4).ravel().tolist(),
               'uv': np.round(uv,6).ravel().tolist(), 'idx': np.asarray(idx).ravel().tolist()}, open(f'{outdir}/{name}.json','w'))
    import shutil
    if tex: shutil.copy(tex, f'{outdir}/{name}_tex.jpg')
    if nrm: shutil.copy(nrm, f'{outdir}/{name}_nrm.jpg')
