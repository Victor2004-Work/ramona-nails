import sys, json; sys.path.insert(0,'/tmp/work/scripts')
from fix import *
def heat_export(S, name, Qw, Wm, vmax=0.3):
    e = np.sqrt(energy_per_vertex(S['Ow'], Qw, Wm))
    t = np.clip(e/vmax, 0, 1)
    # white -> yellow -> red
    col = np.c_[np.ones_like(t), 1-0.5*t- 0.5*np.clip(t-0.5,0,1)*2*0 , 1-t]
    col = np.c_[np.ones_like(t), np.clip(1.6-1.6*t,0,1)*0.0 + (1-t)**0.7, (1-t)**2]
    Q = Qw[S['g']]; C = col[S['g']]
    json.dump({'pos': np.round(Q,6).ravel().tolist(), 'nor': vertex_normals(Q, S['cur']['idx'], S['g']).round(4).ravel().tolist(), 'uv': S['cur']['uv'].round(6).ravel().tolist(), 'idx': S['cur']['idx'].ravel().tolist(), 'col': C.ravel().tolist()}, open(f'/tmp/work/view/{name}.json','w'))
    import shutil; shutil.copy('/tmp/work/view/17cc7db_tex.jpg', f'/tmp/work/view/{name}_tex.jpg'); shutil.copy('/tmp/work/view/17cc7db_nrm.jpg', f'/tmp/work/view/{name}_nrm.jpg')
